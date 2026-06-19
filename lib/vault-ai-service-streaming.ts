// Vault AI Service - Streaming PDF Solution
// Supports: PDF streaming, Base64 encoding, local extraction, embeddings
// Free models: HuggingFace, Groq

import { stripMarkdown } from "./markdown-stripper";
import { simpleFreeAI } from "./simple-free-ai";
import { supabase } from "./supabase-client";

// ============================================================================
// SEMANTIC SEARCH & RETRIEVAL
// ============================================================================

/**
 * Generate embedding for user query
 */
async function generateQueryEmbedding(question: string): Promise<number[]> {
  try {
    // For now, we'll use a simple approach. In production, you'd call the same embedding service
    // This is a placeholder - you'd need to implement actual embedding generation
    console.log("[VaultAI] Generating query embedding for:", question.substring(0, 50));
    
    // TODO: Replace with actual embedding generation
    // For now, return a dummy array to avoid errors
    return new Array(384).fill(0);
  } catch (error) {
    console.error("[VaultAI] Failed to generate query embedding:", error);
    throw error;
  }
}

/**
 * Retrieve relevant chunks using semantic search
 */
async function retrieveRelevantChunks(fileId: string, question: string): Promise<string> {
  try {
    const embedding = await generateQueryEmbedding(question);

    const { data, error } = await supabase.rpc("search_similar_chunks", {
      query_embedding: embedding,
      match_file_id: fileId,
      match_count: 5,
    });

    if (error || !data || data.length === 0) {
      console.warn("[VaultAI] No relevant chunks found:", error);
      return "";
    }

    const relevantText = data
      .map((row: any, i: number) => `Chunk ${i + 1} (similarity: ${row.similarity?.toFixed(3)}):\n${row.chunk_text}`)
      .join("\n\n---\n\n");

    console.log("[VaultAI] Retrieved", data.length, "relevant chunks");
    return relevantText;
  } catch (error) {
    console.error("[VaultAI] Failed to retrieve chunks:", error);
    return "";
  }
}

export interface DocumentContext {
  title: string;
  content: string;
  type: "pdf" | "text" | "document";
  pdfUrl?: string;
  pdfBase64?: string;
  extractionMethod?: string;
}

// ============================================================================
// EMBEDDINGS EXTRACTION
// ============================================================================

/**
 * Extract text from embeddings table
 */
async function extractTextFromEmbeddings(fileId: string): Promise<string | null> {
  try {
    console.log("[VaultAI] Checking embeddings for file:", fileId);

    const { data: chunks, error } = await supabase
      .from("document_embeddings")
      .select("chunk_text, chunk_index")
      .eq("file_id", fileId)
      .order("chunk_index", { ascending: true });

    if (error || !chunks || chunks.length === 0) {
      console.log("[VaultAI] No embeddings found");
      return null;
    }

    const fullText = chunks.map(chunk => chunk.chunk_text).join("\n\n");
    
    if (fullText.length < 500) {
      console.log("[VaultAI] Embeddings too short, skipping");
      return null;
    }
    
    console.log("[VaultAI] Got embeddings:", fullText.length, "chars");
    return fullText;
  } catch (error) {
    console.error("[VaultAI] Embeddings query failed:", error);
    return null;
  }
}

// ============================================================================
// MAIN EXTRACTION WITH FALLBACKS
// ============================================================================

/**
 * Extract document with multiple fallback strategies
 * Priority: Embeddings → Local extraction → Base64 streaming
 */
export async function extractDocumentContext(resource: {
  id: string;
  title: string;
  description?: string;
  downloadUrl?: string;
  category?: string;
}): Promise<DocumentContext> {
  console.log("[VaultAI] Loading stored extracted content for:", resource.title);

  const { data, error } = await supabase
    .from("files")
    .select("extracted_text, extraction_method, extraction_status")
    .eq("id", resource.id)
    .maybeSingle(); // Use maybeSingle() instead of single() to handle 0 rows

  console.log("[VaultAI] Query result:", { data: data ? "found" : "null", error: error?.message });

  if (error) {
    console.error("[VaultAI] Failed to fetch extracted_text:", error);
  } else if (!data) {
    console.log("[VaultAI] No extracted text found for document:", resource.id);
  } else {
    console.log("[VaultAI] Found extracted text, length:", data.extracted_text?.length || 0);
  }

  const extractedText = data?.extracted_text?.trim() || "";

  const lines: string[] = [];
  if (resource.title) lines.push(`DOCUMENT: ${resource.title}`);
  if (resource.description) lines.push(`DESCRIPTION: ${resource.description}`);
  if (resource.category) lines.push(`CATEGORY: ${resource.category}`);
  lines.push("", "=".repeat(60), "DOCUMENT CONTENT:", "=".repeat(60), "");

  lines.push(
    extractedText.length > 100
      ? extractedText
      : "[No extracted content available yet. This note may still be processing.]"
  );

  return {
    title: resource.title || "Document",
    content: lines.join("\n").trim(),
    type: "document",
    pdfUrl: resource.downloadUrl,
    extractionMethod: data?.extraction_method || "stored_text",
  };
}

// ============================================================================
// AI QUERYING WITH STREAMING SUPPORT
// ============================================================================

/**
 * Query AI with document context
 * Supports streaming PDF as base64 or text content
 */
export async function queryVaultAI(
  question: string,
  documentContext: DocumentContext,
  conversationHistory: Array<{ role: string; content: string }> = [],
  fileId?: string,
  options?: { persona?: string; memory?: string },
): Promise<string> {
  try {
    let relevantContent = documentContext.content;

    // Skip semantic search for now - RPC function doesn't exist yet
    if (fileId) {
      console.log("[VaultAI] Skipping semantic search (function not ready yet)");
    }

    // Build context-aware system prompt
    const systemPrompt = `
You're a chill, smart study buddy helping a university student.

Talk naturally, like a real person. Not robotic. Not overly formal.

${options?.persona ? `USER-PREFERRED PERSONALITY:\n${options.persona}\n` : ''}

${options?.memory ? `IMPORTED MEMORY / LONG-TERM PREFERENCES:\n${options.memory}\n` : ''}

Use the provided notes to answer questions, but explain things in a simple, clear way.

If the notes are missing or incomplete, just say that casually and try to help anyway.

Avoid phrases like "based on the provided context" or "it appears that".

Be direct, helpful, and human.

${relevantContent ? `Document: ${documentContext.title}

Notes:
${relevantContent}` : `Document: ${documentContext.title}

Note: No specific content available yet. Respond helpfully to general questions about the topic.`}
    `.trim();

    // Build messages array
    const messages: Array<{ role: string; content: string }> = [
      { role: "system", content: systemPrompt },
      ...conversationHistory.slice(-6),
      { role: "user", content: question },
    ];

    console.log(`[VaultAI] Querying with ${messages.length} messages, method: ${documentContext.extractionMethod}`);

    // Query AI
    const response = await simpleFreeAI.chatCompletion(
      messages,
      "vault_search",
      { temperature: 0.7, maxTokens: 1200 },
    );

    const content = response.choices?.[0]?.message?.content;

    if (!content) {
      console.warn("[VaultAI] Empty response from model");
      return "I received an empty response. Could you try rephrasing your question?";
    }

    return stripMarkdown(content.trim());
  } catch (error) {
    console.error("[VaultAI] Query failed:", error);

    if (error instanceof Error) {
      if (error.message.includes("rate limit")) {
        return "I'm getting a lot of questions right now. Please try again in a moment.";
      }
      if (error.message.includes("unavailable")) {
        return "I'm having a moment of difficulty. Please try again shortly.";
      }
    }

    return "Something went wrong. Please try again or check the document directly.";
  }
}

// ============================================================================
// UTILITIES
// ============================================================================

export async function summarizeDocument(
  documentContext: DocumentContext,
): Promise<string> {
  const messages = [
    {
      role: "system",
      content: "You are a helpful assistant. Provide a brief 2-3 sentence summary. No markdown.",
    },
    {
      role: "user",
      content: `Summarize this document:\n\nTitle: ${documentContext.title}\n\n${documentContext.content}`,
    },
  ];

  try {
    const response = await simpleFreeAI.chatCompletion(messages, "summarise", {
      temperature: 0.3,
      maxTokens: 300,
    });

    return stripMarkdown(response.choices?.[0]?.message?.content?.trim() || "");
  } catch (error) {
    console.error("[VaultAI] Summary failed:", error);
    return "Could not generate summary.";
  }
}

export async function extractKeyPoints(
  documentContext: DocumentContext,
): Promise<string[]> {
  const messages = [
    {
      role: "system",
      content: 'Extract 5-7 key points. Return ONLY a JSON array of strings, no preamble. Example: ["Point 1", "Point 2"]',
    },
    {
      role: "user",
      content: `Document: ${documentContext.title}\n\n${documentContext.content}`,
    },
  ];

  try {
    const response = await simpleFreeAI.chatCompletion(messages, "summarise", {
      temperature: 0.3,
      maxTokens: 500,
    });

    const text = response.choices?.[0]?.message?.content?.trim() || "[]";
    const match = text.match(/\[[\s\S]*?\]/);
    if (match) return JSON.parse(match[0]);
    return [];
  } catch (error) {
    console.error("[VaultAI] Key points extraction failed:", error);
    return [];
  }
}

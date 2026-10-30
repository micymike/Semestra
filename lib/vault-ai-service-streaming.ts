// Vault AI Service - Streaming PDF Solution
// Supports: PDF streaming, Base64 encoding, local extraction, embeddings
// Free models: HuggingFace, Groq

import { BACKEND_URL } from "./api-config";
import { authorizedFetch } from "./backend-auth";
import { stripMarkdown } from "./markdown-stripper";
import { simpleFreeAI } from "./simple-free-ai";
import { supabase } from "./supabase-client";
import { hfEmbeddings } from "./huggingface-embeddings";
import { enhancedAIContext } from "./enhanced-ai-context.service";

// ============================================================================
// SEMANTIC SEARCH & RETRIEVAL
// ============================================================================

/**
 * Generate embedding for user query using HuggingFace
 */
async function generateQueryEmbedding(question: string): Promise<number[]> {
  try {
    console.log("[VaultAI] generateQueryEmbedding START - question:", question.substring(0, 80));
    console.log("[VaultAI] Calling hfEmbeddings.generateEmbedding()...");
    const startTime = Date.now();
    const embedding = await hfEmbeddings.generateEmbedding(question);
    const elapsed = Date.now() - startTime;
    console.log("[VaultAI] generateQueryEmbedding SUCCESS - dimension:", embedding.length, "| time:", elapsed + "ms");
    console.log("[VaultAI] First 5 values:", embedding.slice(0, 5));
    console.log("[VaultAI] Sample values (indices 0,100,200,300,383):", embedding[0], embedding[100], embedding[200], embedding[300], embedding[383]);
    return embedding;
  } catch (error) {
    console.error("[VaultAI] generateQueryEmbedding FAILED:", error instanceof Error ? error.message : error);
    console.error("[VaultAI] Full error:", JSON.stringify(error, Object.getOwnPropertyNames(error)));
    throw error;
  }
}

/**
 * Retrieve relevant chunks using semantic search via RPC
 */
async function retrieveRelevantChunks(fileId: string, question: string): Promise<string> {
  try {
    console.log("[VaultAI] retrieveRelevantChunks START - fileId:", fileId, "| question:", question.substring(0, 50));
    const embedding = await generateQueryEmbedding(question);

    console.log("[VaultAI] Calling supabase.rpc(search_similar_chunks) with embedding dim:", embedding.length, "| fileId:", fileId);
    const rpcStart = Date.now();
    const { data, error } = await supabase.rpc("search_similar_chunks", {
      query_embedding: embedding,
      match_file_id: fileId,
      match_count: 5,
    });
    const rpcElapsed = Date.now() - rpcStart;

    if (error) {
      console.warn("[VaultAI] RPC search_similar_chunks FAILED after", rpcElapsed + "ms -", error.message);
      return "";
    }

    if (!data || data.length === 0) {
      console.log("[VaultAI] RPC search_similar_chunks returned 0 results after", rpcElapsed + "ms");
      return "";
    }

    console.log("[VaultAI] RPC search_similar_chunks SUCCESS -", data.length, "results in", rpcElapsed + "ms");
    data.forEach((row: any, i: number) => {
      console.log(`[VaultAI]   Result ${i + 1}: similarity=${row.similarity?.toFixed(4)} | chunk_index=${row.chunk_index} | text_preview="${(row.chunk_text || "").substring(0, 60)}..."`);
    });

    const relevantText = data
      .map((row: any, i: number) => `Chunk ${i + 1} (similarity: ${row.similarity?.toFixed(3)}):\n${row.chunk_text}`)
      .join("\n\n---\n\n");

    return relevantText;
  } catch (error) {
    console.error("[VaultAI] retrieveRelevantChunks EXCEPTION:", error instanceof Error ? error.message : error);
    return "";
  }
}

/**
 * Cosine similarity between two vectors
 */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Local semantic search: fetch embeddings from DB and rank by cosine similarity.
 * Works even when the embedding column is TEXT (JSON string) and the RPC is unavailable.
 */
async function localSemanticSearch(
  fileId: string,
  queryEmbedding: number[],
  maxResults: number = 5,
): Promise<string> {
  try {
    console.log("[VaultAI] localSemanticSearch START - fileId:", fileId, "| maxResults:", maxResults);
    console.log("[VaultAI] Query embedding first 5 values:", queryEmbedding.slice(0, 5));

    const dbStart = Date.now();
    const { data: chunks, error } = await supabase
      .from("document_embeddings")
      .select("chunk_text, chunk_index, embedding")
      .eq("file_id", fileId)
      .order("chunk_index", { ascending: true });
    const dbElapsed = Date.now() - dbStart;

    if (error) {
      console.log("[VaultAI] localSemanticSearch DB query FAILED after", dbElapsed + "ms -", error.message);
      return "";
    }

    if (!chunks || chunks.length === 0) {
      console.log("[VaultAI] localSemanticSearch - no document_embeddings rows found for fileId:", fileId);
      return "";
    }

    console.log("[VaultAI] localSemanticSearch - fetched", chunks.length, "chunks in", dbElapsed + "ms");

    const scored = chunks
      .map((chunk: any) => {
        let embedding: number[] = [];
        if (chunk.embedding) {
          try {
            embedding = JSON.parse(
              typeof chunk.embedding === "string" ? chunk.embedding : JSON.stringify(chunk.embedding),
            );
          } catch (parseErr) {
            console.log("[VaultAI] localSemanticSearch - failed to parse embedding for chunk", chunk.chunk_index, "| type:", typeof chunk.embedding, "| preview:", String(chunk.embedding).substring(0, 40));
          }
        }
        const hasEmbedding = embedding.length > 0;
        const score = hasEmbedding ? cosineSimilarity(queryEmbedding, embedding) : 0;
        if (chunk.chunk_index < 3 || chunk.chunk_index === Math.floor(chunks.length / 2)) {
          console.log(`[VaultAI] localSemanticSearch - chunk ${chunk.chunk_index}: has_embedding=${hasEmbedding} | embedding_len=${embedding.length} | score=${score.toFixed(4)}`);
        }
        return { text: chunk.chunk_text, index: chunk.chunk_index, score };
      })
      .filter((c: any) => c.score > 0.3)
      .sort((a: any, b: any) => b.score - a.score)
      .slice(0, maxResults);

    console.log("[VaultAI] localSemanticSearch - scored chunks above threshold:", scored.length);
    if (scored.length > 0) {
      scored.forEach((c: any, i: number) => {
        console.log(`[VaultAI]   Top ${i + 1}: chunk_index=${c.index} | score=${c.score.toFixed(4)} | preview="${(c.text || "").substring(0, 60)}..."`);
      });
    }

    if (scored.length === 0) return "";

    return scored
      .map(
        (c: any, i: number) =>
          `Chunk ${i + 1} (similarity: ${c.score.toFixed(3)}):\n${c.text}`,
      )
      .join("\n\n---\n\n");
  } catch (error) {
    console.error("[VaultAI] localSemanticSearch EXCEPTION:", error instanceof Error ? error.message : error);
    return "";
  }
}

/**
 * Fallback: search across all user documents via enhanced context
 */
async function searchAllDocuments(
  question: string,
  fileId: string,
  currentContent: string,
): Promise<string> {
  try {
    console.log("[VaultAI] searchAllDocuments - calling enhancedAIContext.semanticSearch...");
    const ssStart = Date.now();
    const results = await enhancedAIContext.semanticSearch(question, undefined, {
      threshold: 0.5,
      maxResults: 5,
      includeContent: true,
    });
    console.log("[VaultAI] searchAllDocuments - semanticSearch returned", results.length, "results in", (Date.now() - ssStart) + "ms");
    if (results.length > 0) {
      results.forEach((r: any, i: number) => {
        console.log(`[VaultAI]   Result ${i + 1}: title="${r.note?.title}" | score=${r.relevanceScore?.toFixed(3)} | matchType=${r.matchType}`);
      });
    }

    if (results.length === 0) {
      console.log("[VaultAI] searchAllDocuments - no results, falling back to base content");
      return currentContent;
    }

    const relevantDocs = results
      .filter((r: any) => r.note.id !== fileId)
      .slice(0, 3);

    if (relevantDocs.length === 0) {
      console.log("[VaultAI] searchAllDocuments - all results match current file, no extra docs to add");
      return currentContent;
    }

    console.log("[VaultAI] searchAllDocuments - adding", relevantDocs.length, "related documents as context");
    let extraContext = "\n\n--- RELATED DOCUMENTS ---\n\n";
    relevantDocs.forEach((r: any, i: number) => {
      extraContext += `[${r.note.title}] (relevance: ${(r.relevanceScore * 100).toFixed(0)}%)\n`;
      if (r.matchedChunks?.length) {
        extraContext += r.matchedChunks[0].substring(0, 500) + "\n\n";
      }
    });

    return currentContent + extraContext;
  } catch (error) {
    console.error("[VaultAI] Fallback search failed:", error);
    return currentContent;
  }
}

export interface DocumentContext {
  title: string;
  content: string;
  type: "pdf" | "text" | "document";
  pdfUrl?: string;
  pdfBase64?: string;
  extractionMethod?: string;
  /** False when no usable document text exists (content then holds an instruction, not notes). */
  hasContent?: boolean;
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

/** Stored text shorter than this is treated as unusable. */
const MIN_USABLE_TEXT = 100;

/**
 * Keeps a single request from blowing the model's context window. A 300-page PDF
 * extracts to hundreds of KB, which would fail the call outright.
 */
const MAX_CONTEXT_CHARS = 40000;

function clampContext(text: string): string {
  if (text.length <= MAX_CONTEXT_CHARS) return text;
  return `${text.slice(0, MAX_CONTEXT_CHARS)}\n\n[Document truncated at ${MAX_CONTEXT_CHARS} characters.]`;
}

// Rebuild tracking: allow retries after 5 minutes in case of transient failures
const rebuiltFiles = new Map<string, number>(); // fileId -> timestamp of last attempt
const REBUILD_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Rebuild a document's text through the backend, which downloads the file,
 * extracts it and persists `files.extracted_text` plus its embeddings. This is
 * the repair path for uploads whose initial AI processing never completed —
 * without it the model is handed a placeholder instead of the document.
 */
async function rebuildDocumentText(file: {
  id: string;
  title: string;
  fileUrl?: string;
  fileType?: string;
  unitId?: string;
}): Promise<string> {
  const lastAttempt = rebuiltFiles.get(file.id);
  if (lastAttempt && (Date.now() - lastAttempt) < REBUILD_COOLDOWN_MS) return "";
  rebuiltFiles.set(file.id, Date.now());

  if (!file.fileUrl) {
    console.warn("[VaultAI] Cannot rebuild text for", file.id, "- no file URL on record");
    return "";
  }

  try {
    console.log("[VaultAI] No usable stored text - rebuilding via /file-extraction/process:", file.id);
    const started = Date.now();
    const response = await authorizedFetch(`${BACKEND_URL}/file-extraction/process`, {
      method: "POST",
      body: JSON.stringify({
        fileId: file.id,
        fileName: file.title || file.id,
        fileUrl: file.fileUrl,
        unitId: file.unitId || "",
        mimeType: file.fileType || "application/pdf",
      }),
    });

    const result = await response.json().catch(() => ({} as any));
    if (!response.ok || !result?.success) {
      console.warn(
        "[VaultAI] Rebuild failed after", (Date.now() - started) + "ms:",
        result?.error || result?.message || `HTTP ${response.status}`,
      );
      // Failed attempt → don't poison the cooldown; let the next message retry
      // (a transient backend hiccup would otherwise block for REBUILD_COOLDOWN_MS).
      rebuiltFiles.delete(file.id);
      return "";
    }

    const text = String(result?.data?.extractedText || "").trim();
    console.log("[VaultAI] Rebuild produced", text.length, "chars in", (Date.now() - started) + "ms");
    return text;
  } catch (error) {
    console.warn("[VaultAI] Rebuild error:", error instanceof Error ? error.message : error);
    rebuiltFiles.delete(file.id);
    return "";
  }
}

/**
 * Build the model's document context.
 *
 * Reads the text persisted on the file. If it is missing (the usual cause of
 * "I don't have any notes" answers) it rebuilds it on demand, so the current
 * request still gets real content rather than a placeholder.
 */
export async function extractDocumentContext(resource: {
  id: string;
  title: string;
  description?: string;
  downloadUrl?: string;
  category?: string;
  /**
   * Full document text handed in directly (e.g. the note body from a local
   * upload) — used when the files row has no text and rebuild comes up short.
   */
  fallbackText?: string;
}): Promise<DocumentContext> {
  console.log("[VaultAI] Loading stored extracted content for:", resource.title);

  const { data, error } = await supabase
    .from("files")
    .select("extracted_text, extraction_method, extraction_status, file_url, file_type, unit_id")
    .eq("id", resource.id)
    .maybeSingle(); // Use maybeSingle() instead of single() to handle 0 rows

  if (error) {
    console.error("[VaultAI] Failed to fetch extracted_text:", error);
  } else if (!data) {
    console.log("[VaultAI] No file row found for document:", resource.id);
  } else {
    console.log("[VaultAI] Stored text length:", data.extracted_text?.length || 0, "| extraction_status:", data.extraction_status);
  }

  let extractedText = data?.extracted_text?.trim() || "";
  let extractionMethod = data?.extraction_method || "stored_text";

  if (extractedText.length < MIN_USABLE_TEXT) {
    const rebuilt = await rebuildDocumentText({
      id: resource.id,
      title: resource.title,
      fileUrl: data?.file_url || resource.downloadUrl,
      fileType: data?.file_type,
      unitId: data?.unit_id,
    });
    if (rebuilt.length > extractedText.length) {
      extractedText = rebuilt;
      extractionMethod = "rebuilt_on_demand";
    }
  }

  // Direct pass: some flows already have the full text in hand (the notes
  // upload extracts client-side) — use it before giving up entirely.
  if (extractedText.length < MIN_USABLE_TEXT) {
    const fallback = (resource.fallbackText || "").trim();
    if (fallback.length >= MIN_USABLE_TEXT) {
      extractedText = fallback;
      extractionMethod = "local_note";
      console.log("[VaultAI] Using caller-provided text:", fallback.length, "chars");
    }
  }

  const hasContent = extractedText.length >= MIN_USABLE_TEXT;
  console.log("[VaultAI] Usable document content:", hasContent ? `${extractedText.length} chars` : "NONE");

  const lines: string[] = [];
  if (resource.title) lines.push(`DOCUMENT: ${resource.title}`);
  if (resource.description) lines.push(`DESCRIPTION: ${resource.description}`);
  if (resource.category) lines.push(`CATEGORY: ${resource.category}`);
  lines.push("", "=".repeat(60), "DOCUMENT CONTENT:", "=".repeat(60), "");

  lines.push(
    hasContent
      ? clampContext(extractedText)
      : "[The text of this file could not be read, so there is no document content for this request. Tell the user plainly that this file's text could not be extracted and they should re-upload it, instead of guessing at its contents.]"
  );

  return {
    title: resource.title || "Document",
    content: lines.join("\n").trim(),
    type: "document",
    pdfUrl: resource.downloadUrl,
    extractionMethod: hasContent ? extractionMethod : "unavailable",
    hasContent,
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
  options?: { persona?: string; memory?: string; customInstructions?: string; action?: string; imageDataUrl?: string },
): Promise<string> {
  try {
    let relevantContent = documentContext.content;

    // Semantic search with fallbacks
    if (fileId) {
      console.log("[VaultAI] === SEMANTIC SEARCH START ===");
      console.log("[VaultAI] fileId:", fileId, "| question:", question.substring(0, 80));
      console.log("[VaultAI] Tier 1: Trying RPC (search_similar_chunks)...");
      const rpcStart = Date.now();
      const chunks = await retrieveRelevantChunks(fileId, question);
      if (chunks) {
        console.log("[VaultAI] Tier 1 SUCCESS - RPC returned chunks in", (Date.now() - rpcStart) + "ms");
        relevantContent = documentContext.content + "\n\n--- RELEVANT EXCERPTS ---\n\n" + chunks;
      } else {
        console.log("[VaultAI] Tier 1 FAILED after", (Date.now() - rpcStart) + "ms, trying Tier 2: local cosine similarity...");
        const tier2Start = Date.now();
        const embedding = await generateQueryEmbedding(question).catch((e) => {
          console.log("[VaultAI] Tier 2 embedding generation failed:", e?.message);
          return null;
        });
        let localChunks = "";
        if (embedding) {
          localChunks = await localSemanticSearch(fileId, embedding, 5);
        }
        if (localChunks) {
          console.log("[VaultAI] Tier 2 SUCCESS - local search returned chunks in", (Date.now() - tier2Start) + "ms");
          relevantContent = documentContext.content + "\n\n--- RELEVANT EXCERPTS ---\n\n" + localChunks;
        } else {
          console.log("[VaultAI] Tier 2 FAILED after", (Date.now() - tier2Start) + "ms, trying Tier 3: broader document search...");
          const tier3Start = Date.now();
          relevantContent = await searchAllDocuments(question, fileId, documentContext.content);
          console.log("[VaultAI] Tier 3 completed in", (Date.now() - tier3Start) + "ms");
        }
      }
      console.log("[VaultAI] === SEMANTIC SEARCH END ===");
    } else {
      // No fileId — try broader semantic search across all documents
      try {
        const results = await enhancedAIContext.semanticSearch(question, undefined, {
          threshold: 0.5,
          maxResults: 3,
          includeContent: true,
        });
        if (results.length > 0) {
          let extra = "\n\n--- RELATED DOCUMENTS ---\n\n";
          results.forEach((r, i) => {
            extra += `[${r.note.title}] (relevance: ${(r.relevanceScore * 100).toFixed(0)}%)\n`;
            if (r.matchedChunks?.length) {
              extra += r.matchedChunks[0].substring(0, 500) + "\n\n";
            }
          });
          relevantContent = documentContext.content + extra;
          console.log("[VaultAI] Found", results.length, "related documents via semantic search");
        }
      } catch (e) {
        console.log("[VaultAI] Broader semantic search unavailable, using base context");
      }
    }

    // Build context-aware system prompt
    const systemPrompt = `
You're a chill, smart study buddy helping a university student.

Talk naturally, like a real person. Not robotic. Not overly formal.

${options?.persona ? `USER-PREFERRED PERSONALITY:\n${options.persona}\n` : ''}

${options?.memory ? `IMPORTED MEMORY / LONG-TERM PREFERENCES:\n${options.memory}\n` : ''}

${options?.customInstructions ? `CUSTOM INSTRUCTIONS (highest priority — always follow these):\n${options.customInstructions}\n` : ''}

Use the provided notes to answer questions, but explain things in a simple, clear way.

If the notes are missing or incomplete, just say that casually and try to help anyway.

Avoid phrases like "based on the provided context" or "it appears that".

Be direct, helpful, and human.

CAPABILITIES - You can help with ALL of the following:
- CODE & SCRIPTS: Write complete, runnable code in any language. Always use proper code blocks with language tags.
- MATH & FORMULAS: Solve equations step by step. Write math in plain text or LaTeX.
- TRANSLATION: Translate between any languages. Detect the language if unsure.
- COMPARISONS: Create side-by-side comparison tables for concepts or theories.
- CITATIONS: Format references in APA, MLA, Chicago, Harvard, or IEEE style.
- DATA & STATISTICS: Help with data analysis, statistical tests, and research methods.
- BRAINSTORMING: Generate ideas for essays, research topics, and projects.
- PROOFREADING: Check grammar and academic writing quality.
- EXPLANATIONS: Break down complex topics into simple parts with examples.


${documentContext.hasContent !== false ? `Document: ${documentContext.title}

Notes:
${clampContext(relevantContent)}` : `Document: ${documentContext.title}

Note: The text of this file could not be extracted, so there are no notes to work from. Say so plainly and offer to help with the topic in general.`}
    `.trim();

    // Build messages array. When an image is attached, the user message
    // becomes a multimodal content array (text + image_url) which the backend
    // routes to the vision deployment (AZURE_VISION_DEPLOYMENT_NAME).
    const userContent = options?.imageDataUrl
      ? [
          { type: "text" as const, text: question },
          { type: "image_url" as const, image_url: { url: options.imageDataUrl } },
        ]
      : question;

    const messages: Array<{ role: string; content: any }> = [
      { role: "system", content: systemPrompt },
      ...conversationHistory.slice(-6),
      { role: "user", content: userContent },
    ];

    console.log(`[VaultAI] Querying with ${messages.length} messages, method: ${documentContext.extractionMethod}`);

    // Query AI
    const response = await simpleFreeAI.chatCompletion(
      messages,
      "vault_search",
      {
        temperature: 0.7,
        maxTokens: 4096,
        action: (options?.action as any) || "ai_chat",
      },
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
      if (/not authenticated|upgrade|limit|subscription|forbidden/i.test(error.message)) {
        return error.message;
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

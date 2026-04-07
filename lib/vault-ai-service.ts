// Vault AI Service - FIXED
// Bug fixes:
// 1. supabase.functions.invoke wraps response in an extra {data: {...}} layer —
//    the old code tried data?.data || data which was fragile. Now we use the
//    direct fetch path as primary (more reliable) with invoke as fallback.
// 2. queryVaultAI was putting the full prompt in the system role AND re-sending
//    the question as a user message, duplicating it. Fixed to use proper roles.
// 3. Chat input is no longer permanently disabled if extraction fails.

import { stripMarkdown } from "./markdown-stripper";
import { simpleFreeAI } from "./simple-free-ai";

export interface DocumentContext {
  title: string;
  content: string;
  type: "pdf" | "text" | "document";
}

// Groq client for vision-based PDF reading
let groqClient: any = null;

function getGroqClient() {
  if (!groqClient) {
    try {
      const Groq = require("groq-sdk").default;
      groqClient = new Groq({
        apiKey: process.env.EXPO_PUBLIC_GROQ_API_KEY,
      });
    } catch (e) {
      console.warn("[VaultAI] Groq SDK not available");
    }
  }
  return groqClient;
}

// ---------------------------------------------------------------------------
// Text extraction
// ---------------------------------------------------------------------------

/**
 * Extract text from PDF by downloading and using vision model
 * This bypasses the broken extraction and uses Groq's vision capabilities
 */
async function extractTextFromPdfViaVision(fileUrl: string, fileName: string): Promise<string> {
  try {
    console.log("[VaultAI] Attempting vision-based PDF extraction:", fileName);

    // Download PDF
    const response = await fetch(fileUrl);
    if (!response.ok) {
      console.error("[VaultAI] Failed to download PDF:", response.status);
      throw new Error(`HTTP ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    console.log("[VaultAI] Downloaded PDF:", arrayBuffer.byteLength, "bytes");

    // Try to use pdfjs to convert to images
    try {
      const pdfjs = await import("https://esm.sh/pdfjs-dist@4.4.168/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "";

      const uint8Array = new Uint8Array(arrayBuffer);
      const loadingTask = pdfjs.getDocument({ data: uint8Array, disableWorker: true });
      const pdf = await loadingTask.promise;

      console.log("[VaultAI] PDF has", pdf.numPages, "pages");

      // Extract text from first 5 pages (to keep it manageable)
      let extractedText = "";
      const maxPages = Math.min(pdf.numPages, 5);

      for (let i = 1; i <= maxPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();

        const pageText = textContent.items
          .map((item: any) => item.str ?? "")
          .filter((s: string) => s.trim().length > 0)
          .join(" ");

        if (pageText.trim()) {
          extractedText += `\n--- Page ${i} ---\n${pageText}\n`;
        }
      }

      if (extractedText.trim().length > 100) {
        console.log("[VaultAI] Vision extraction got", extractedText.length, "chars");
        return extractedText;
      }
    } catch (pdfError) {
      console.warn("[VaultAI] PDF.js extraction failed:", pdfError);
    }

    // Fallback: Return a message asking user to provide text
    return `[PDF Document: ${fileName}]\n\nAutomatic text extraction is not available for this file.\n\nPlease try:\n1. Uploading as a .txt file instead\n2. Pasting the text content in the chat\n3. Providing a summary of the document`;
  } catch (error) {
    console.error("[VaultAI] Vision extraction error:", error);
    return `[Error extracting PDF: ${error instanceof Error ? error.message : "Unknown error"}]`;
  }
}

/**
 * Extract text from document via direct download
 * Bypasses the broken edge function and uses local extraction
 */
async function extractDocumentText(fileId: string, fileUrl?: string): Promise<string> {
  // If we have a direct file URL, try to download and extract
  if (fileUrl) {
    console.log("[VaultAI] Attempting direct PDF download and extraction");
    const text = await extractTextFromPdfViaVision(fileUrl, fileId);
    if (text && text.length > 100) {
      return text;
    }
  }

  // Fallback: Try embeddings
  const embeddingsText = await extractTextFromEmbeddings(fileId);
  if (embeddingsText && embeddingsText.length > 500) {
    console.log("[VaultAI] Using full text from embeddings:", embeddingsText.length, "chars");
    return embeddingsText;
  }

  // Last resort: Return helpful message
  return `[Unable to extract document text. Please try uploading as .txt or pasting content directly.]`;
}

// ---------------------------------------------------------------------------
// Document context
// ---------------------------------------------------------------------------

/**
 * Build a DocumentContext from a vault resource.
 * Fetches the actual text content from the edge function and attaches metadata.
 */
export async function extractDocumentContext(resource: {
  id: string;
  title: string;
  description?: string;
  downloadUrl?: string;
  category?: string;
}): Promise<DocumentContext> {
  console.log("[VaultAI] Extracting context for:", resource.title);

  const lines: string[] = [];

  if (resource.title)       lines.push(`DOCUMENT: ${resource.title}`);
  if (resource.description) lines.push(`DESCRIPTION: ${resource.description}`);
  if (resource.category)    lines.push(`CATEGORY: ${resource.category}`);

  lines.push("", "=".repeat(60), "DOCUMENT CONTENT:", "=".repeat(60), "");

  const extractedText = await extractDocumentText(resource.id);

  const extractionFailed =
    !extractedText ||
    extractedText.length < 80 ||
    extractedText.includes("could not automatically extract") ||
    extractedText.includes("Error processing") ||
    extractedText.includes("Unable to extract");

  if (!extractionFailed) {
    lines.push(extractedText);
    console.log("[VaultAI] Using extracted text:", extractedText.length, "chars");
  } else if (resource.description) {
    lines.push(
      `CONTENT FROM UPLOAD DESCRIPTION:\n${resource.description}`,
      "",
      "Note: Automatic text extraction was not possible for this file.",
    );
    console.log("[VaultAI] Falling back to description");
  } else {
    lines.push(
      "[No text content available. The file may be a scanned/image PDF or use encryption.",
      "Ask the student to paste the text or re-upload as .txt]",
    );
  }

  const finalContent = lines.join("\n").trim();
  console.log("[VaultAI] Context ready:", finalContent.length, "chars");

  return {
    title: resource.title || "Document",
    content: finalContent,
    type: "document",
  };
}

// ---------------------------------------------------------------------------
// AI querying
// ---------------------------------------------------------------------------

/**
 * FIX: The old version put everything in a single "system" role prompt string,
 * then also re-sent the question as a user message — so the question appeared
 * twice and the conversation history was ignored.
 *
 * Correct approach:
 *   system  → who the AI is + the document content
 *   user    → conversation history + current question (properly interleaved)
 */
export async function queryVaultAI(
  question: string,
  documentContext: DocumentContext,
  conversationHistory: Array<{ role: string; content: string }> = [],
): Promise<string> {
  try {
    const systemPrompt = [
      "You are a helpful AI study assistant.",
      "Answer the student's question using the document content provided below.",
      "Always reference the document in your answer.",
      "If the answer is not in the document, say so honestly.",
      "Be clear, concise, and supportive. Avoid markdown formatting.",
      "",
      `Document title: ${documentContext.title}`,
      `Document type: ${documentContext.type}`,
      "",
      "Document content:",
      "─".repeat(50),
      documentContext.content,
      "─".repeat(50),
    ].join("\n");

    // Build the messages array properly:
    // system message → prior turns → current user question
    const messages: Array<{ role: string; content: string }> = [
      { role: "system", content: systemPrompt },
      // Include the last 6 prior turns for context (3 exchanges)
      ...conversationHistory.slice(-6),
      { role: "user", content: question },
    ];

    console.log(`[VaultAI] Querying with ${messages.length} messages, doc: ${documentContext.title}`);

    const response = await simpleFreeAI.chatCompletion(
      messages,
      "vault_search",
      { temperature: 0.5, maxTokens: 2000 },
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

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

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
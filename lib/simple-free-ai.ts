// Simple Free AI Service - Multi-Model Fallback with Vision Support
import { HfInference } from "@huggingface/inference";

// API Keys
const HF_API_KEY =
  process.env.HF_API_KEY ||
  process.env.HUGGINGFACE_API_KEY ||
  process.env.HF_TOKEN ||
  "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";
const GROQ_API_KEY = process.env.EXPO_PUBLIC_GROQ_API_KEY || process.env.GROQ_API_KEY;

// Initialize HuggingFace client
const hfClient = new HfInference(HF_API_KEY);

// Intent types
type IntentType =
  | "deadline"
  | "summarise"
  | "explain"
  | "encouragement"
  | "quiz"
  | "study_plan"
  | "missed_content"
  | "exam_tips"
  | "vault_search"
  | "vision"
  | "general";

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Strips the data-URL prefix so we get raw base64.
 * Accepts both "data:image/jpeg;base64,<data>" and plain base64 strings.
 */
function stripDataUrlPrefix(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(",");
  return commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

/**
 * Returns a properly formatted data-URL (adds prefix if missing).
 */
function toDataUrl(base64: string, mimeType = "image/jpeg"): string {
  if (base64.startsWith("data:")) return base64;
  return `data:${mimeType};base64,${base64}`;
}

// ── Provider class ────────────────────────────────────────────────────────────
export class SimpleFreeAI {
  // ── HuggingFace text-only ────────────────────────────────────────────────
  async callHFModel(
    model: string,
    messages: Array<{ role: string; content: any }>,
    options: any = {},
  ) {
    try {
      const validMessages = messages
        .filter((m) => m && m.role && m.content)
        .map((m) => ({
          role: m.role === "system" ? "user" : m.role,
          content: Array.isArray(m.content)
            ? m.content
                .map((c: any) => (typeof c === "string" ? c.substring(0, 2500) : c))
            : typeof m.content === "string"
            ? m.content.substring(0, 2500)
            : m.content,
        }));

      if (validMessages.length === 0) throw new Error("No valid messages to send");

      console.log(`[HF-${model}] Calling with ${validMessages.length} messages`);

      const response = await hfClient.chatCompletion({
        model,
        messages: validMessages as any,
        max_tokens: Math.min(options.maxTokens || 600, 4096),
        temperature: Math.max(0, Math.min(options.temperature || 0.7, 2)),
      });

      const text = response.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error(`${model} returned empty response`);
      if (/couldn'?t generate a response/i.test(text))
        throw new Error(`${model} returned failure message`);

      console.log(`[HF-${model}] Success (${text.length} chars)`);
      return {
        choices: [{ message: { content: text } }],
        usage: response.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      };
    } catch (error) {
      console.error(`[HF-${model}] Error:`, error instanceof Error ? error.message : error);
      throw error;
    }
  }

  // ── Groq text-only ───────────────────────────────────────────────────────
  async callGroq(
    messages: Array<{ role: string; content: any }>,
    options: any = {},
  ) {
    if (!GROQ_API_KEY) throw new Error("Groq API key not configured");

    const validMessages = messages
      .filter((m) => m && m.role && m.content)
      .map((m) => ({
        role: m.role,
        content: Array.isArray(m.content)
          ? m.content.map((c: any) => (typeof c === "string" ? c.substring(0, 2500) : c))
          : typeof m.content === "string"
          ? m.content.substring(0, 2500)
          : m.content,
      }));

    if (validMessages.length === 0) throw new Error("No valid messages to send");
    console.log(`[Groq] Calling with ${validMessages.length} messages`);

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: validMessages,
        max_tokens: Math.min(options.maxTokens || 600, 4096),
        temperature: Math.max(0, Math.min(options.temperature || 0.6, 2)),
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[Groq] HTTP ${response.status}:`, errorText);
      throw new Error(`Groq API error: ${response.status}`);
    }

    const data = (await response.json()) as any;
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error("Groq returned empty response");

    console.log(`[Groq] Success (${text.length} chars)`);
    return data;
  }

  // ── Groq Vision ──────────────────────────────────────────────────────────
  /**
   * Sends a text prompt + base64 image to Groq's vision model.
   * Groq supports: meta-llama/llama-4-scout-17b-16e-instruct (current)
   */
  async callGroqVision(
    userText: string,
    imageBase64: string,
    imageMimeType = "image/jpeg",
    systemPrompt?: string,
    options: any = {},
  ) {
    if (!GROQ_API_KEY) throw new Error("Groq API key not configured");

    const dataUrl = toDataUrl(imageBase64, imageMimeType);

    const messages: any[] = [];

    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }

    // Multimodal user turn: text + image
    messages.push({
      role: "user",
      content: [
        { type: "text", text: userText },
        { type: "image_url", image_url: { url: dataUrl } },
      ],
    });

    console.log("[Groq Vision] Calling meta-llama/llama-4-scout-17b-16e-instruct");

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "meta-llama/llama-4-scout-17b-16e-instruct",
        messages,
        max_tokens: Math.min(options.maxTokens || 1024, 4096),
        temperature: Math.max(0, Math.min(options.temperature || 0.5, 2)),
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[Groq Vision] HTTP ${response.status}:`, errorText);
      throw new Error(`Groq Vision API error: ${response.status} — ${errorText}`);
    }

    const data = (await response.json()) as any;
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error("Groq Vision returned empty response");

    console.log(`[Groq Vision] Success (${text.length} chars)`);
    return data;
  }

  // ── HuggingFace Vision fallback (Idefics / similar) ─────────────────────
  async callHFVision(
    userText: string,
    imageBase64: string,
    imageMimeType = "image/jpeg",
    options: any = {},
  ) {
    const dataUrl = toDataUrl(imageBase64, imageMimeType);

    // HF multimodal chat format
    const messages = [
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: dataUrl } },
          { type: "text", text: userText },
        ],
      },
    ];

    // Try Idefics3 or similar vision model
    const visionModels = [
      "HuggingFaceM4/idefics2-8b",
      "Qwen/Qwen2-VL-7B-Instruct",
    ];

    for (const model of visionModels) {
      try {
        console.log(`[HF Vision] Trying ${model}`);
        const response = await hfClient.chatCompletion({
          model,
          messages: messages as any,
          max_tokens: Math.min(options.maxTokens || 800, 2048),
          temperature: Math.max(0, Math.min(options.temperature || 0.5, 2)),
        });
        const text = response.choices?.[0]?.message?.content?.trim();
        if (!text) throw new Error("Empty response");
        console.log(`[HF Vision] ${model} success (${text.length} chars)`);
        return { choices: [{ message: { content: text } }] };
      } catch (err) {
        console.warn(`[HF Vision] ${model} failed:`, err instanceof Error ? err.message : err);
        continue;
      }
    }

    throw new Error("All HF vision models failed");
  }

  // ── Main entry: text-only ────────────────────────────────────────────────
  async chatCompletion(
    messages: Array<{ role: string; content: any }>,
    intent: IntentType = "general",
    options?: { temperature?: number; maxTokens?: number },
  ): Promise<any> {
    console.log(`[SimpleFreeAI] Processing intent: ${intent}`);

    if (GROQ_API_KEY) {
      try {
        return await this.callGroq(messages, options);
      } catch (err) {
        console.warn("[SimpleFreeAI] Groq failed:", err instanceof Error ? err.message : err);
      }
    }

    const models = [
      "deepseek-ai/DeepSeek-V4-Flash",
      "mistralai/Mistral-7B-Instruct-v0.3",
      "meta-llama/Llama-2-7b-chat-hf",
    ];

    for (const model of models) {
      try {
        return await this.callHFModel(model, messages, options);
      } catch (err) {
        console.warn(`[SimpleFreeAI] ${model} failed:`, err instanceof Error ? err.message : err);
      }
    }

    throw new Error("All AI providers failed");
  }

  // ── Main entry: vision ───────────────────────────────────────────────────
  async visionCompletion(
    userText: string,
    imageBase64: string,
    imageMimeType = "image/jpeg",
    systemPrompt?: string,
    options?: { temperature?: number; maxTokens?: number },
  ): Promise<any> {
    console.log("[SimpleFreeAI] Processing vision request");

    // 1. Groq Vision (best quality, free tier available)
    if (GROQ_API_KEY) {
      try {
        return await this.callGroqVision(userText, imageBase64, imageMimeType, systemPrompt, options);
      } catch (err) {
        console.warn("[SimpleFreeAI] Groq Vision failed:", err instanceof Error ? err.message : err);
      }
    }

    // 2. HuggingFace vision models
    try {
      return await this.callHFVision(userText, imageBase64, imageMimeType, options);
    } catch (err) {
      console.warn("[SimpleFreeAI] HF Vision failed:", err instanceof Error ? err.message : err);
    }

    // 3. Last resort: describe image metadata via text-only model
    console.warn("[SimpleFreeAI] Falling back to text-only for vision request");
    const fallbackMessages = [
      {
        role: "system",
        content:
          systemPrompt ||
          "You are a helpful AI tutor. The user has shared an image but vision processing is temporarily unavailable. Acknowledge this gracefully and offer to help with text-based follow-up questions.",
      },
      {
        role: "user",
        content: `[Image analysis requested — vision unavailable]\n\nUser message: ${userText}`,
      },
    ];
    return await this.chatCompletion(fallbackMessages, "vision", options);
  }

  // ── Health check ─────────────────────────────────────────────────────────
  async healthCheck() {
    const results = [];
    const testMessage = [{ role: "user", content: "Say hello" }];

    for (const model of ["deepseek-ai/DeepSeek-V4-Flash", "mistralai/Mistral-7B-Instruct-v0.3"]) {
      try {
        await this.callHFModel(model, testMessage);
        results.push({ provider: model, status: "healthy" as const });
      } catch {
        results.push({ provider: model, status: "unhealthy" as const });
      }
    }

    if (GROQ_API_KEY) {
      try {
        await this.callGroq(testMessage);
        results.push({ provider: "Groq-Llama-3.3-70B", status: "healthy" as const });
      } catch {
        results.push({ provider: "Groq-Llama-3.3-70B", status: "unhealthy" as const });
      }

      try {
        // Tiny test image (1×1 transparent PNG in base64)
        const tinyPng =
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        await this.callGroqVision("Describe this image briefly.", tinyPng, "image/png");
        results.push({ provider: "Groq-Vision", status: "healthy" as const });
      } catch {
        results.push({ provider: "Groq-Vision", status: "unhealthy" as const });
      }
    }

    return results;
  }
}

// ── Singleton & exports ───────────────────────────────────────────────────────
export const simpleFreeAI = new SimpleFreeAI();
export type { IntentType };

// ── queryAI — top-level helper called by the screen ──────────────────────────
/**
 * @param content   The user's text message.
 * @param context   Extra context (vault, conversation history, etc.).
 * @param imageData Optional base64 image string (with or without data-URL prefix).
 *                  When provided, the request is routed through a vision model.
 */
export async function queryAI(
  content: string,
  context: Record<string, any> = {},
  imageData?: string,
): Promise<string> {
  const systemPrompt = buildSystemPrompt(context);

  try {
    let response: any;

    if (imageData) {
      // ── Vision path ──────────────────────────────────────────────────────
      // Strip data-URL prefix so we only pass raw base64 to the helper
      const rawBase64 = stripDataUrlPrefix(imageData);
      const mimeType = imageData.startsWith("data:")
        ? (imageData.split(";")[0].split(":")[1] ?? "image/jpeg")
        : "image/jpeg";

      response = await simpleFreeAI.visionCompletion(
        content,
        rawBase64,
        mimeType,
        systemPrompt,
        { maxTokens: 1024, temperature: 0.5 },
      );
    } else {
      // ── Text-only path ───────────────────────────────────────────────────
      const conversationHistory: Array<{ role: string; content: string }> =
        context.conversationHistory || [];

      const messages: Array<{ role: string; content: string }> = [
        { role: "system", content: systemPrompt },
        ...conversationHistory,
        { role: "user", content: buildUserPrompt(content, context) },
      ];

      response = await simpleFreeAI.chatCompletion(messages, detectIntent(content), {
        maxTokens: 800,
        temperature: 0.7,
      });
    }

    const text: string =
      response?.choices?.[0]?.message?.content?.trim() ?? "";

    if (!text) throw new Error("Empty AI response");
    return text;
  } catch (error) {
    console.error("[queryAI] Failed:", error);
    throw error;
  }
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function buildSystemPrompt(context: Record<string, any>): string {
  const parts: string[] = [
    "You are Semestra AI, a helpful and encouraging academic tutor.",
    "Be concise, clear, and supportive.",
  ];

  if (context.unitName && context.unitName !== "Main Dashboard") {
    parts.push(`You are currently helping with the unit: ${context.unitName}.`);
  }

  if (context.vaultContext) {
    parts.push(`\nRelevant context from the student's vault:\n${context.vaultContext}`);
  }

  if (context.academicContext) {
    parts.push(`\nStudent academic context:\n${JSON.stringify(context.academicContext)}`);
  }

  if (context.units?.length) {
    const units = context.units
      .slice(0, 20)
      .map((unit: any, index: number) => `${index + 1}. ${unit.code ? `${unit.code} - ` : ""}${unit.name}`)
      .join("\n");
    parts.push(`\nStudent units:\n${units}`);
  }

  if (context.retrievedContext) {
    parts.push(`\nRetrieved file content:\n${context.retrievedContext}`);
  }

  if (context.announcements) {
    parts.push(`\nAnnouncements:\n${JSON.stringify(context.announcements)}`);
  }

  if (context.notifications) {
    parts.push(`\nRecent notifications:\n${JSON.stringify(context.notifications)}`);
  }

  return parts.join("\n");
}

function buildUserPrompt(content: string, context: Record<string, any>): string {
  return content;
}

function detectIntent(text: string): IntentType {
  const t = text.toLowerCase();
  if (t.includes("deadline") || t.includes("when is") || t.includes("due")) return "deadline";
  if (t.includes("summarise") || t.includes("summarize") || t.includes("summary")) return "summarise";
  if (t.includes("explain") || t.includes("what is") || t.includes("how does")) return "explain";
  if (t.includes("exam") && (t.includes("tip") || t.includes("help"))) return "exam_tips";
  if (t.includes("quiz") || t.includes("test me")) return "quiz";
  if (t.includes("study plan") || t.includes("schedule")) return "study_plan";
  if (t.includes("missed") || t.includes("notification")) return "missed_content";
  if (t.includes("vault") || t.includes("notes") || t.includes("search")) return "vault_search";
  return "general";
}

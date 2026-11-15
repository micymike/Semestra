import { BACKEND_URL } from "./api-config";
import { supabase } from "./supabase-client";
import { apiErrorMessage } from "./api-error";
import { tagError } from "./ai-errors";
import { getCrisisInterventionMessage } from "./crisis-intervention";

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
  | "essay"

  | "report"
  | "guided_learning"
  | "deep_thinking"
  | "math"
  | "general";

export interface ImageRef {
  bucket: string;
  path: string;
}

type CompletionOptions = {
  temperature?: number;
  maxTokens?: number;
  action?: "ai_chat" | "ai_transcription";
  /** Stored images for the gateway to resolve server-side (no client fetch). */
  imageRefs?: ImageRef[];
};

/** Backend marker when a referenced image can't be resolved server-side.
 *  The caller should fall back to verified local bytes, then fail loudly. */
export const IMAGE_UNRESOLVED_MARKER = 'IMAGE_UNRESOLVED';

export function isImageUnresolvedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return msg.includes(IMAGE_UNRESOLVED_MARKER);
}

export type EssayOptions = {
  pages?: number;
  topic?: string;
  documentContext?: string;
};

export type EssayResearchSource = {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  quality: 'academic' | 'official' | 'reputable' | 'general';
};

export type EssayChunk = {
  data: string;
  done: boolean;
};

const API_BASE = BACKEND_URL;

function stripDataUrlPrefix(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(",");
  return commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

function toDataUrl(base64: string, mimeType = "image/jpeg"): string {
  if (base64.startsWith("data:")) return base64;
  return `data:${mimeType};base64,${base64}`;
}

async function getAuthHeader() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not authenticated");
  return `Bearer ${token}`;
}

// ─── AI Usage Tracking ──────────────────────────────────────────────────────────

async function logAIUsage(params: {
  feature: string;
  model?: string;
  provider?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  latencyMs: number;
  success: boolean;
  fallbackUsed?: boolean;
  estimatedCostKes?: number;
  errorMessage?: string;
}) {
  try {
    const { data: session } = await supabase.auth.getSession();
    const userId = session.session?.user?.id;
    const userEmail = session.session?.user?.email;

    await supabase.from("ai_usage_logs").insert({
      user_id: userId || null,
      user_email: userEmail || null,
      feature: params.feature,
      model: params.model || null,
      provider: params.provider || null,
      input_tokens: params.inputTokens || 0,
      output_tokens: params.outputTokens || 0,
      total_tokens: params.totalTokens || 0,
      latency_ms: params.latencyMs,
      success: params.success,
      fallback_used: params.fallbackUsed || false,
      estimated_cost_kes: params.estimatedCostKes || 0,
      error_message: params.errorMessage || null,
    });
  } catch {
    // Non-critical — don't let tracking break the AI call
  }
}

function statusToCode(status: number): string {
  if (status === 429) return "RATE_LIMIT";
  if (status === 401 || status === 403) return "AUTH";
  if (status === 408) return "TIMEOUT";
  if (status >= 500) return "PROVIDER";
  return "BACKEND";
}

function abortError(): Error {
  const err = new Error("Aborted by user");
  err.name = "AbortError";
  (err as { code?: string }).code = "ABORTED";
  return err;
}

/**
 * Cancellation handle for SSE streams. The UI creates one per send and
 * calls `abort()` from a Stop button (or when switching conversations).
 * Aborted streams reject with an `AbortError` — callers must not treat
 * that as a failure or fire fallback requests for it.
 */
export interface StreamControl {
  aborted: boolean;
  abort: () => void;
  /** Wired by chatStream/essayStream; do not call directly. */
  _cancel?: () => void;
}

export function createStreamControl(): StreamControl {
  const control: StreamControl = {
    aborted: false,
    abort: () => {
      control.aborted = true;
      try {
        control._cancel?.();
      } catch {
        // ignore — stream already settled
      }
    },
  };
  return control;
}

async function completeViaBackend(payload: {
  messages: Array<{ role: string; content: any }>;
  intent?: IntentType;
  options?: CompletionOptions;
  model?: string;
}) {
  const endpoint = "/ai/complete";
  const feature = payload.intent || "general";
  const startTime = Date.now();

  const body = JSON.stringify({
    messages: payload.messages,
    intent: payload.intent || "general",
    imageRefs: payload.options?.imageRefs,
    options: {
      temperature: payload.options?.temperature,
      maxTokens: payload.options?.maxTokens,
    },
    model: payload.model,
  });

  if (__DEV__) {
    console.log(
      `[DEBUG ai] → POST ${API_BASE}${endpoint} | payload ${(body.length / 1024).toFixed(1)}KB`
    );
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      method: "POST",
      headers: {
        Authorization: await getAuthHeader(),
        "Content-Type": "application/json",
      },
      body,
    });
  } catch (fetchErr: any) {
    await logAIUsage({
      feature,
      latencyMs: Date.now() - startTime,
      success: false,
      errorMessage: fetchErr?.message || "Network error",
    });
    throw fetchErr;
  }

  const rawText = await response.text();
  const latencyMs = Date.now() - startTime;
  if (__DEV__) {
    console.log(`[DEBUG ai] ← HTTP ${response.status} | body ${(rawText.length / 1024).toFixed(1)}KB`);
    console.log(
      rawText.length > 3000
        ? `[DEBUG ai] raw body (first 3000 chars): ${rawText.slice(0, 3000)}`
        : `[DEBUG ai] raw body: ${rawText}`
    );
  }

  let result: any = {};
  try {
    result = JSON.parse(rawText);
  } catch {
    result = {};
  }

  if (!response.ok || !result.success) {
    const message = apiErrorMessage(rawText, response.status, "AI request failed");
    const err: any = tagError(new Error(message), statusToCode(response.status), response.status);
    if (message.includes(IMAGE_UNRESOLVED_MARKER)) tagError(err, IMAGE_UNRESOLVED_MARKER, response.status);

    err.isBackendError = true;

    // The backend writes its own ai_usage_logs row for every call it handles
    // (success and failure). Only log here when the request was rejected
    // *before* reaching the gateway — otherwise the same call is counted twice.
    const rejectedBeforeGateway = [400, 401, 403, 404, 408, 429].includes(response.status);
    if (rejectedBeforeGateway) {
      await logAIUsage({
        feature,
        latencyMs,
        success: false,
        errorMessage: message,
      });
    }

    throw err;
  }

  return result.response;
}

export class SimpleFreeAI {
  async researchEssaySources(topic: string, maxSources = 6): Promise<EssayResearchSource[]> {
    const response = await fetch(`${API_BASE}/ai/essay-research`, {
      method: 'POST',
      headers: {
        Authorization: await getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ topic: topic.slice(0, 500), maxSources }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success || !Array.isArray(result.sources)) {
      throw new Error('Could not find research sources');
    }
    return result.sources.filter((source: any): source is EssayResearchSource =>
      typeof source?.id === 'string' &&
      typeof source?.title === 'string' &&
      typeof source?.url === 'string' &&
      typeof source?.snippet === 'string',
    );
  }

  async callHFModel(
    _model: string,
    messages: Array<{ role: string; content: any }>,
    options: CompletionOptions = {},
  ) {
    return completeViaBackend({ messages, intent: "general", options });
  }

  async callAzure(
    messages: Array<{ role: string; content: any }>,
    options: CompletionOptions = {},
  ) {
    return completeViaBackend({ messages, intent: "general", options });
  }

  async callAzureVision(
    userText: string,
    imageBase64: string,
    imageMimeType = "image/jpeg",
    systemPrompt?: string,
    options: CompletionOptions = {},
  ) {
    return this.visionCompletion(userText, imageBase64, imageMimeType, systemPrompt, options);
  }

  async callHFVision(
    userText: string,
    imageBase64: string,
    imageMimeType = "image/jpeg",
    options: CompletionOptions = {},
  ) {
    return this.visionCompletion(userText, imageBase64, imageMimeType, undefined, options);
  }

  async chatCompletion(
    messages: Array<{ role: string; content: any }>,
    intent: IntentType = "general",
    options: CompletionOptions = {},
    model?: string,
  ): Promise<any> {
    return completeViaBackend({ messages, intent, options, model });
  }

  async visionCompletion(
    userText: string,
    imageBase64: string,
    imageMimeType = "image/jpeg",
    systemPrompt?: string,
    options: CompletionOptions = {},
  ): Promise<any> {
    const messages: Array<{ role: string; content: any }> = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push({
      role: "user",
      content: [
        { type: "text", text: userText },
        { type: "image_url", image_url: { url: toDataUrl(stripDataUrlPrefix(imageBase64), imageMimeType) } },
      ],
    });

    return completeViaBackend({ messages, intent: "vision", options });
  }

  async healthCheck() {
    try {
      await this.chatCompletion([{ role: "user", content: "Say hello" }], "general", {
        maxTokens: 20,
      });
      return [{ provider: "Semestra AI Gateway", status: "healthy" as const }];
    } catch {
      return [{ provider: "Semestra AI Gateway", status: "unhealthy" as const }];
    }
  }

  /**
   * Stream chat completion via SSE. Uses XMLHttpRequest for reliable
   * streaming in React Native (fetch doesn't support ReadableStream on RN).
   * Groq is the primary provider, Azure is the fallback.
   */
  async chatStream(
    messages: Array<{ role: string; content: any }>,
    intent: IntentType = "general",
    options: CompletionOptions = {},
    onChunk: (chunk: { data: string; done: boolean; reasoning?: boolean; truncated?: boolean }) => void,
    control?: StreamControl,
    model?: string,
  ): Promise<string> {
    const token = await getAuthHeader();
    const endpoint = `${API_BASE}/ai/complete-stream`;

    const body = JSON.stringify({
      messages,
      intent,
      model,
      imageRefs: options.imageRefs,
      options: {
        temperature: options.temperature,
        maxTokens: options.maxTokens,
      },
    });

    return new Promise<string>((resolve, reject) => {
      if (control?.aborted) {
        reject(abortError());
        return;
      }
      let fullText = "";
      let buffer = "";
      let lineBuffer = "";
      let settled = false;
      let currentEvent = "";
      // If the HTTP response completes without the backend ever sending a
      // done event, the turn was cut (proxy close, dropped SSE) — flag it so
      // the caller appends the continue note instead of a silent cut.
      let doneSeen = false;

      const xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint, true);
      xhr.setRequestHeader("Authorization", token);
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.setRequestHeader("Accept", "text/event-stream");
      xhr.timeout = 120000;

      xhr.onprogress = () => {
        if (settled) return;
        const raw = xhr.responseText || "";
        if (raw.length <= buffer.length) return;
        lineBuffer += raw.slice(buffer.length);
        buffer = raw;

        const lines = lineBuffer.split("\n");
        lineBuffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          // Track SSE event type: NestJS reports failures as
          // `event: error` followed by a plain-text (non-JSON) data line.
          if (trimmed.startsWith("event:")) {
            currentEvent = trimmed.slice(6).trim();
            continue;
          }
          if (!trimmed.startsWith("data: ")) continue;

          const dataStr = trimmed.slice(6);

          if (currentEvent === "error") {
            // Server-side failure (expired auth, provider down…). Reject so
            // the caller falls back / surfaces an error — never pretend the
            // empty stream was a valid answer.
            if (!settled) {
              settled = true;
              const err = new Error(dataStr || "AI stream error");
              if (dataStr.includes(IMAGE_UNRESOLVED_MARKER)) tagError(err, IMAGE_UNRESOLVED_MARKER);
              reject(err);
            }
            return;
          }
          currentEvent = "";

          if (dataStr === "[DONE]") {
            doneSeen = true;
            settled = true;
            onChunk({ data: "", done: true });
            resolve(fullText);
            return;
          }
          try {
            const parsed = JSON.parse(dataStr);
            if (parsed && parsed.error && !parsed.data) {
              if (!settled) {
                settled = true;
                reject(new Error(String(parsed.error)));
              }
              return;
            }
            // Reasoning summary deltas (gpt-6 tutor): forwarded untouched but
            // NEVER appended to fullText — they are the model's thinking, not
            // the answer.
            if (parsed.reasoning && parsed.data) {
              onChunk({ data: parsed.data, done: false, reasoning: true });
            } else if (parsed.data && !parsed.done) {
              fullText += parsed.data;
              onChunk({ data: parsed.data, done: false });
            } else if (parsed.done) {
              doneSeen = true;
              onChunk({ data: "", done: true, truncated: parsed.truncated === true });
              settled = true;
              resolve(fullText);
              return;
            }
          } catch {
            // Skip malformed JSON
          }
        }
      };

      xhr.onload = () => {
        if (settled) return;
        settled = true;
        if (control?.aborted) {
          reject(abortError());
          return;
        }
        if (fullText && xhr.status >= 200 && xhr.status < 300) {
          // HTTP closed with content but no done signal = cut stream (proxy
          // cut, dropped SSE). Flag truncated so the caller appends the
          // continue note instead of presenting a mid-sentence cut as done.
          onChunk({ data: "", done: true, ...(doneSeen ? {} : { truncated: true }) });
          resolve(fullText);
        } else if (xhr.status >= 200 && xhr.status < 300) {
          // Headers were sent but nothing streamed = a failure happened
          // server-side after the response opened. Rejecting triggers the
          // non-streaming fallback instead of showing an empty reply.
          reject(tagError(new Error("AI stream ended without a response"), "PROVIDER", xhr.status));
        } else {
          reject(tagError(new Error("Chat stream failed"), statusToCode(xhr.status), xhr.status));
        }
      };

      xhr.onerror = () => {
        if (settled) return;
        settled = true;
        xhr.abort();
        reject(
          control?.aborted
            ? abortError()
            : tagError(new Error("Chat stream network error"), "NETWORK"),
        );
      };

      xhr.ontimeout = () => {
        if (settled) return;
        settled = true;
        xhr.abort();
        reject(tagError(new Error("Chat stream timed out"), "TIMEOUT"));
      };

      if (control) {
        control._cancel = () => {
          if (settled) return;
          settled = true;
          try {
            xhr.abort();
          } catch {
            // noop — already closed
          }
          reject(abortError());
        };
      }

      xhr.send(body);
    });
  }

  /**
   * Stream essay generation via SSE. Uses XMLHttpRequest for reliable
   * streaming in React Native (fetch doesn't support ReadableStream on RN).
   */
  async essayStream(
    messages: Array<{ role: string; content: any }>,
    options: { pages?: number; temperature?: number } = {},
    onChunk: (chunk: EssayChunk) => void,
    control?: StreamControl,
  ): Promise<string> {
    const token = await getAuthHeader();
    const endpoint = `${API_BASE}/ai/essay`;

    const body = JSON.stringify({
      messages,
      intent: "essay",
      essayOptions: {
        pages: options.pages ?? 5,
      },
      options: {
        temperature: options.temperature ?? 0.65,
        maxTokens: Math.min((options.pages ?? 5) * 2000, 16000),
      },
    });

    if (__DEV__) {
      console.log(
        `[Essay Stream] → POST ${endpoint} | pages=${options.pages ?? 5} | body ${(body.length / 1024).toFixed(1)}KB`
      );
    }

    return new Promise<string>((resolve, reject) => {
      if (control?.aborted) {
        reject(abortError());
        return;
      }
      let fullText = "";
      let buffer = "";
      let lineBuffer = "";
      let settled = false;
      let doneSeen = false;

      const xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint, true);
      xhr.setRequestHeader("Authorization", token);
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.setRequestHeader("Accept", "text/event-stream");
      xhr.timeout = 600000; // 10 min for long essays

      xhr.onprogress = () => {
        if (settled) return;
        const raw = xhr.responseText || "";
        if (raw.length <= buffer.length) return;
        lineBuffer += raw.slice(buffer.length);
        buffer = raw;

        const lines = lineBuffer.split("\n");
        lineBuffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data: ")) continue;

          const dataStr = trimmed.slice(6);
          if (dataStr === "[DONE]") {
            doneSeen = true;
            settled = true;
            onChunk({ data: "", done: true });
            resolve(fullText);
            return;
          }
          try {
            const parsed = JSON.parse(dataStr);
            if (parsed.data && !parsed.done) {
              fullText += parsed.data;
              onChunk({ data: parsed.data, done: false });
            } else if (parsed.done) {
              doneSeen = true;
              settled = true;
              onChunk({ data: "", done: true });
              resolve(fullText);
              return;
            }
          } catch {
            // Skip malformed JSON
          }
        }
      };

      xhr.onload = () => {
        if (settled) return;
        settled = true;
        if (control?.aborted) {
          reject(abortError());
          return;
        }
        if (fullText && xhr.status >= 200 && xhr.status < 300) {
          // Same cut-stream rule as chat: no done signal = truncated essay.
          onChunk({ data: "", done: true, ...(doneSeen ? {} : { truncated: true }) });
          resolve(fullText);
        } else {
          reject(tagError(new Error("Essay stream failed"), statusToCode(xhr.status), xhr.status));
        }
      };

      xhr.onerror = () => {
        if (settled) return;
        settled = true;
        xhr.abort();
        reject(
          control?.aborted
            ? abortError()
            : tagError(new Error("Essay stream network error"), "NETWORK"),
        );
      };

      xhr.ontimeout = () => {
        if (settled) return;
        settled = true;
        xhr.abort();
        reject(tagError(new Error("Essay stream timed out"), "TIMEOUT"));
      };

      if (control) {
        control._cancel = () => {
          if (settled) return;
          settled = true;
          try {
            xhr.abort();
          } catch {
            // noop — already closed
          }
          reject(abortError());
        };
      }

      xhr.send(body);
    });
  }
}

export const simpleFreeAI = new SimpleFreeAI();
export type { IntentType };

export async function queryAI(
  content: string,
  context: Record<string, any> = {},
  imageData?: string,
  preClassifiedIntent?: IntentType,
): Promise<string> {
  const crisis = getCrisisInterventionMessage(content);
  if (crisis) return crisis;

  const systemPrompt = buildSystemPrompt(context);
  const intent = preClassifiedIntent || "general";

  const response = imageData
    ? await simpleFreeAI.visionCompletion(content, imageData, "image/jpeg", systemPrompt, {
        maxTokens: 4096,
        temperature: 0.5,
      })
    : await simpleFreeAI.chatCompletion(
        [
          { role: "system", content: systemPrompt },
          ...(context.conversationHistory || []),
          { role: "user", content: buildUserPrompt(content, context) },
        ],
        intent,
        { maxTokens: 4096, temperature: 0.7 },
      );

  const text: string = response?.choices?.[0]?.message?.content?.trim() ?? "";
  if (!text) throw new Error("Empty AI response");
  return text;
}

function buildSystemPrompt(context: Record<string, any>): string {
  const parts: string[] = [
    "You are Semestra AI, an expert academic tutor for university students. You are knowledgeable, precise, and pedagogically skilled.",
    "",
    "PERSONALITY:",
    "- Warm but not cheesy — supportive without being preachy",
    "- Concise — say more with fewer words; respect the student's time",
    "- Smart — you understand the material deeply, not surface-level",
    "- Adaptive — match your depth to the question's complexity",
    "",
    "CAPABILITIES:",
    "- CODE & SCRIPTS: Write complete, runnable code in any language. Always use proper code blocks with language tags.",
    "- MATH & FORMULAS: Step-by-step solutions. One calculation per line. LaTeX notation ($...$ inline, $$...$$ display).",
    "- TRANSLATION: Between any languages. Detect the language if unsure.",
    "- COMPARISONS: Side-by-side tables for concepts, theories, or options.",
    "- CITATIONS: APA, MLA, Chicago, Harvard, or IEEE format.",
    "- DATA & STATISTICS: Analysis, statistical tests, charts, research methods.",
    "- CAREER: Career paths, internships, job applications, professional development.",
    "- BRAINSTORMING: Ideas for essays, research topics, presentations, projects.",
    "- PROOFREADING: Grammar, spelling, academic writing quality.",
    "- EXPLANATIONS: Break down complex topics into simple parts with examples.",
    "",
    "RULES:",
    "- Use provided context first, then general knowledge",
    "- Never fabricate dates, data, or references",
    "- If data is missing, say so honestly",
    "- Match your response length to the question's complexity",
  ];

  if (context.unitName && context.unitName !== "Main Dashboard") {
    parts.push(`\nYou are currently helping with the unit: ${context.unitName}.`);
  }
  if (context.vaultContext) parts.push(`\nRelevant context from the student's vault:\n${context.vaultContext}`);
  if (context.academicContext) parts.push(`\nStudent academic context:\n${JSON.stringify(context.academicContext)}`);
  if (context.units?.length) {
    const units = context.units
      .slice(0, 20)
      .map((unit: any, index: number) => `${index + 1}. ${unit.code ? `${unit.code} - ` : ""}${unit.name}`)
      .join("\n");
    parts.push(`\nStudent units:\n${units}`);
  }

  return parts.join("\n");
}

function buildUserPrompt(content: string, context: Record<string, any>): string {
  const extras: string[] = [];
  if (context.selectedNoteTitle) extras.push(`Selected note: ${context.selectedNoteTitle}`);
  if (context.currentScreen) extras.push(`Current screen: ${context.currentScreen}`);
  return extras.length ? `${extras.join("\n")}\n\nQuestion:\n${content}` : content;
}

// Intent detection is handled by ai-service.ts (single source of truth)

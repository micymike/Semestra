import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, InternalServerErrorException, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHash } from 'crypto';
import { Observable, Observer } from 'rxjs';
import { RedisService } from '../common/redis/redis.service';
import { REDIS_KEYS, REDIS_TTL } from '../common/redis/redis.constants';
import { selectStudyDenseContent } from '../common/study-content';
import { SupabaseService } from '../supabase/supabase.service';
import { estimateCostKes } from './model-pricing';
import { MemoriesService } from '../memories/memories.service';
import { WRITE_MEMORY_TOOL, executeWriteMemory } from '../memories/write-memory.tool';
import { HelpSemestraService } from './help-semestra/help-semestra.service';
import {
  anthropicHelpSemestraToolDefinition,
  createHelpSemestraTool,
  HELP_SEMESTRA_TOOL_NAME,
  HELP_SEMESTRA_TOOL_SCHEMA,
} from './help-semestra/help-semestra.tool';
import { SEMESTRA_HELP_KNOWLEDGE_VERSION } from './help-semestra/semestra-help.knowledge';

type AiToolCall = { id: string; type?: string; function?: { name?: string; arguments?: string | Record<string, unknown> } };
type AiMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: unknown;
  tool_call_id?: string;
  tool_calls?: AiToolCall[];
};

const STUDENT_MEMORY_MARKER = 'STUDENT MEMORY (durable, user-curated facts';
const REMEMBER_SIGNAL_RE = /\b(remember|don['’]t forget|dont forget|do not forget|never forget|keep in mind|note that|save that|add to memory|save to memory)\b/i;

/** Last user turn as plain text, whichever content shape the client sent. */
function lastUserText(messages: AiMessage[]): string {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) return '';
  if (typeof lastUser.content === 'string') return lastUser.content;
  if (Array.isArray(lastUser.content)) {
    return (lastUser.content as Array<Record<string, unknown>>)
      .filter((p) => p?.type === 'text' && typeof p.text === 'string')
      .map((p) => p.text as string)
      .join('\n');
  }
  return String(lastUser.content ?? '');
}

/** Product-help questions use the bounded, tool-capable completion path. */
function hasSemestraHelpSignal(messages: AiMessage[]): boolean {
  const text = lastUserText(messages);
  const productTerm = /\b(semestra|app|study hub|ai tutor|my notes|flashcards?|quizzes?|mock exams?|notes summary|visuals|google drive|pdf|docx|attachment|upload)\b/i;
  const helpIntent = /\b(how|where|find|open|use|navigate|access|attach|upload|turn on|set up|setup)\b/i;
  return productTerm.test(text) && helpIntent.test(text);
}

/** Server-derived remember signal — the model's own flags are never trusted. */
export function hasRememberSignal(messages: AiMessage[]): boolean {
  return REMEMBER_SIGNAL_RE.test(lastUserText(messages));
}

export interface NormalizedToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

function parseToolArgs(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

/** OpenAI/Groq/Azure shape, or the Anthropic-normalized shape callAnthropic returns. */
export function extractToolCalls(result: any): NormalizedToolCall[] {
  if (!result) return [];
  const calls: NormalizedToolCall[] = [];
  if (Array.isArray(result.choices)) {
    for (const choice of result.choices) {
      const toolCalls = choice?.message?.tool_calls;
      if (Array.isArray(toolCalls)) {
        for (const tc of toolCalls) {
          if (tc?.function?.name) {
            calls.push({
              id: tc.id || 'call_memory',
              name: tc.function.name,
              args: parseToolArgs(tc.function.arguments),
            });
          }
        }
      }
    }
  }
  if (Array.isArray(result.toolUseBlocks)) {
    for (const block of result.toolUseBlocks) {
      if (block?.type === 'tool_use' && block?.name) {
        calls.push({
          id: block.id || 'call_memory',
          name: block.name,
          args: parseToolArgs(block.input),
        });
      }
    }
  }
  return calls;
}

/** Anthropic Messages API tool shape for write_memory, derived from the shared definition. */
function anthropicToolDefs(): Array<Record<string, unknown>> {
  return [
    {
      name: WRITE_MEMORY_TOOL.function.name,
      description: WRITE_MEMORY_TOOL.function.description,
      input_schema: WRITE_MEMORY_TOOL.function.parameters,
    },
    anthropicHelpSemestraToolDefinition(),
  ];
}

function openAiToolDefs(): Array<Record<string, unknown>> {
  return [WRITE_MEMORY_TOOL, HELP_SEMESTRA_TOOL_SCHEMA];
}

type ContentPart = { type: string };

/** True when a message carries an image_url content part (multimodal request). */
function containsImagePart(content: unknown): boolean {
  if (!Array.isArray(content)) return false;
  return content.some(
    (part) => part && typeof part === 'object' && (part as ContentPart).type === 'image_url',
  );
}

/** Client-side reference to a stored image — the server fetches the bytes
 *  itself (service role, internal network: no CORS, no edge cache), so
 *  retries never depend on the phone re-downloading a public URL. */
export interface ImageRef {
  bucket: string;
  path: string;
}

/** Buckets a client may ask the gateway to resolve. Keep this tight: `files`
 *  holds chat images. Never add private buckets without an ownership check. */
const IMAGE_REF_ALLOWED_BUCKETS = new Set(['files']);
/** Largest image the gateway will inline (keeps provider payloads sane). */
const IMAGE_REF_MAX_BYTES = 10 * 1024 * 1024;

/** Hash messages to a stable cache key. The model is part of the key so a
 * model-override caller can never receive a cached response from a
 * different model. */
function messagesHash(messages: AiMessage[], action?: string, model?: string): string {
  const payload = JSON.stringify({ action, model: model || '', messages: messages.map((m) => ({ r: m.role, c: m.content })) });
  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

/**
 * Chat deployments the tutor model picker may request. Unknown ids fall back
 * to default routing — a stale client can never break prod. `multimodal`
 * gates image traffic: text-only picks with images reroute to the vision
 * deployment instead of erroring. Embeddings are intentionally absent.
 */
const AZURE_CHAT_DEPLOYMENTS: Record<string, { provider: 'azure-openai' | 'anthropic'; multimodal: boolean }> = {
  'gpt-6-luna': { provider: 'azure-openai', multimodal: true }, // serves image traffic via chat completions
  'gpt-4.1-mini-2': { provider: 'azure-openai', multimodal: true },
  'gpt-4.1-mini': { provider: 'azure-openai', multimodal: true },
  'gpt-5-nano': { provider: 'azure-openai', multimodal: true },
  'DeepSeek-V4-Flash': { provider: 'azure-openai', multimodal: false },
  'gpt-5-mini': { provider: 'azure-openai', multimodal: true },
  'DeepSeek-V3.2': { provider: 'azure-openai', multimodal: false },
  'Phi-4-multimodal-instruct': { provider: 'azure-openai', multimodal: true },
  'claude-haiku-5-5': { provider: 'anthropic', multimodal: true },
};

/**
 * Default tutor model when AZURE_TUTOR_MODEL is unset. Claude Haiku won the
 * same-prompt vibe comparison (Nov 2026): the warmest teacher with sharp depth.
 */
const DEFAULT_TUTOR_MODEL = 'claude-haiku-5-5';

// Groq fallback chain: default model → qwen (verified live against the
// Groq models endpoint + a real chat call) → Azure default.
// Override with GROQ_FALLBACK_MODEL if Groq ships something better later.
const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';
const GROQ_FALLBACK_MODEL_DEFAULT = 'qwen/qwen3.8-27b';

@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);

  /**
   * The tutor default: AZURE_TUTOR_MODEL when set, else Claude Haiku.
   * Flipping this (or the env var) moves every Auto-tutor turn.
   */
  private defaultTutorModel(): string {
    return this.config.get<string>('AZURE_TUTOR_MODEL') || DEFAULT_TUTOR_MODEL;
  }

  /**
   * Groq model candidates in try-order: explicit pick (or the configured
   * default) first, then the qwen fallback. Student picks are never
   * rewritten — they stay the first attempt; qwen only fires when the
   * first attempt fails or comes back empty.
   */
  private groqModelCandidates(firstChoice?: string): string[] {
    const primary =
      firstChoice || this.config.get<string>('GROQ_MODEL') || GROQ_DEFAULT_MODEL;
    const fallback =
      this.config.get<string>('GROQ_FALLBACK_MODEL') || GROQ_FALLBACK_MODEL_DEFAULT;
    return primary === fallback ? [primary] : [primary, fallback];
  }

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly supabaseService: SupabaseService,
    @Optional() @Inject(MemoriesService) private readonly memories?: MemoriesService,
    @Optional() @Inject(HelpSemestraService) helpSemestra?: HelpSemestraService,
  ) {
    this.helpSemestraTool = helpSemestra ? createHelpSemestraTool(helpSemestra) : undefined;
  }

  private readonly helpSemestraTool?: ReturnType<typeof createHelpSemestraTool>;

  /**
   * Prepend the row-level STUDENT MEMORY block so the model treats it as
   * durable background. Fail-soft: a missing service or store error leaves
   * the prompt untouched (the legacy textarea still rides along client-side).
   * Idempotent — a second call never stacks the block twice.
   */
  /**
   * Resolve client image references to inline vision parts, server-side.
   * The phone sends `{bucket, path}` (no bytes, no CORS, no edge cache);
   * the gateway downloads with the service key over the internal network
   * and inlines base64. Ownership is enforced by path scoping: chat images
   * live under `chat-images/<userId>/`, so a user can only resolve their own.
   * Any failure throws IMAGE_UNRESOLVED — the client then falls back to its
   * verified local copy instead of us guessing with a text-only answer.
   */
  async resolveImageRefs(
    userId: string,
    refs: ImageRef[],
  ): Promise<Array<{ type: 'image_url'; image_url: { url: string } }>> {
    const out: Array<{ type: 'image_url'; image_url: { url: string } }> = [];
    for (const ref of (refs || []).slice(0, 3)) {
      const bucket = typeof ref?.bucket === 'string' ? ref.bucket : '';
      const path = typeof ref?.path === 'string' ? ref.path : '';
      const bad = () => {
        throw new BadRequestException(`IMAGE_UNRESOLVED ${bucket}/${path}`);
      };
      if (!IMAGE_REF_ALLOWED_BUCKETS.has(bucket) || !path || path.includes('..')) bad();
      if (!path.startsWith(`chat-images/${userId}/`)) bad();
      const { data, error } = await this.supabaseService
        .getClient()
        .storage.from(bucket)
        .download(path);
      if (error || !data) bad();
      const buf = Buffer.from(await (data as Blob).arrayBuffer());
      if (!buf.length || buf.length > IMAGE_REF_MAX_BYTES) bad();
      const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
      const isPng = buf[0] === 0x89 && buf[1] === 0x50;
      const isWebp = buf[0] === 0x52 && buf[1] === 0x49;
      const isGif = buf[0] === 0x47 && buf[1] === 0x49;
      if (!isJpeg && !isPng && !isWebp && !isGif) bad();
      const mime = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/gif';
      out.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${buf.toString('base64')}` } });
    }
    return out;
  }

  /**
   * Attach resolved image parts to the last user turn. String content is
   * upgraded to a parts array; existing parts are appended to (never replaced).
   */
  private attachImageParts(messages: AiMessage[], parts: Array<{ type: 'image_url'; image_url: { url: string } }>): AiMessage[] {
    if (!parts.length) return messages;
    const next = [...messages];
    for (let i = next.length - 1; i >= 0; i--) {
      if (next[i].role === 'user') {
        const m = next[i];
        const content = Array.isArray(m.content)
          ? [...(m.content as unknown[])]
          : [{ type: 'text', text: typeof m.content === 'string' ? m.content : '' }];
        next[i] = { ...m, content: [...content, ...parts] };
        return next;
      }
    }
    return [...next, { role: 'user' as const, content: parts }];
  }

  async withStudentMemoryBlock(userId: string, messages: AiMessage[]): Promise<AiMessage[]> {    if (!this.memories || !userId || !messages.length) return messages;
    try {
      const block = await this.memories.buildStudentMemoryBlock(userId, 1200);
      if (!block?.trim()) return messages;
      const systemIdx = messages.findIndex((m) => m.role === 'system');
      if (systemIdx >= 0) {
        const sys = messages[systemIdx];
        const content = typeof sys.content === 'string' ? sys.content : JSON.stringify(sys.content ?? '');
        if (content.includes(STUDENT_MEMORY_MARKER)) return messages;
        const next = [...messages];
        next[systemIdx] = { ...sys, content: `${block}\n\n${content}` };
        return next;
      }
      return [{ role: 'system' as const, content: block }, ...messages];
    } catch (err) {
      this.logger.debug(`Student memory block injection skipped (non-critical): ${err instanceof Error ? err.message : err}`);
      return messages;
    }
  }

  async complete(input: {
    userId: string;
    messages: AiMessage[];
    action?: string;
    /** Label written to ai_usage_logs (e.g. the client's intent). Falls back to `action`. */
    feature?: string;
    options?: { temperature?: number; maxTokens?: number };
    model?: string;
    /** Stored-image references to resolve server-side (no client bytes needed). */
    imageRefs?: ImageRef[];
  }) {
    if (!input.messages?.length) throw new BadRequestException('AI messages are required');

    // Per-user rate limiting: 30 AI requests per 60s window.
    // Rejections are logged client-side (rejected-before-gateway), so the
    // gateway stays silent here to avoid double-counting the same event.
    const rlCount = await this.redis.incrementRateLimit(`ai-gen:${input.userId}`);
    if (rlCount > 30) {
      throw new HttpException(
        'You are sending requests too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Quiz generation sends entire lecture documents. Trim oversized user text
    // to study-dense content (same approach as flashcards) so requests stay far
    // under Azure's TPM limit instead of 429-ing on every attempt.
    let messages = input.messages;
    if (input.action === 'quiz_generator') {
      messages = input.messages.map((m) => {
        if (m.role === 'user' && typeof m.content === 'string' && m.content.length > 20000) {
          return { ...m, content: selectStudyDenseContent(m.content) };
        }
        return m;
      });
    }

    // Row-level student memory: server-side block so new facts take effect
    // without a client release (the legacy textarea still rides along).
    if ((input.action || 'ai_chat') === 'ai_chat') {
      messages = await this.withStudentMemoryBlock(input.userId, messages);
    }

    // Server-side vision: image refs resolve to inline bytes here, so a
    // retry never depends on the phone re-downloading a public URL.
    if (input.imageRefs?.length) {
      const parts = await this.resolveImageRefs(input.userId, input.imageRefs);
      messages = this.attachImageParts(messages, parts);
    }

    // --- Redis cache check (skip for vision requests) ---
    // The tutor's cached replies are per-model: bumping AZURE_TUTOR_MODEL must
    // not keep serving answers phrased by the previous model.
    const hasImages = messages.some((m) => containsImagePart(m.content));
    const action = input.action || 'ai_chat';
    const feature = input.feature || action;
    const tutorModel = this.defaultTutorModel();
    const cacheAction = action === 'ai_chat' && tutorModel
      ? `${action}#${tutorModel}#help-${SEMESTRA_HELP_KNOWLEDGE_VERSION}`
      : action;
    const cacheable = !hasImages && (action === 'ai_chat' || action === 'quiz_generator');

    if (cacheable) {
      const key = REDIS_KEYS.AI_RESPONSE + ':' + input.userId + ':' + messagesHash(messages, cacheAction, input.model);
      const cached = await this.redis.get<{ response: any }>(key);
      if (cached) {
        this.logger.debug(`Cache HIT for ${action} (${key})`);
        // A cache hit is still a real user request — log it so request counts
        // stay accurate, but tag provider 'cache' (0 tokens / 0 cost).
        this.logUsage(input.userId, feature, 'cache', 'redis-cache', 0, 0, 0, 0, true, 0).catch(() => {});
        return cached.response;
      }
    }

    // Provider order depends on the surface:
    //   AI tutor chat (action 'ai_chat', text-only): the tutor model
    //   (AZURE_TUTOR_MODEL, default Claude Haiku) is the PRIMARY — the
    //   tutor is the flagship feature and Haiku beats gpt-oss-120b on
    //   warmth and depth (same-prompt comparison, Nov 2026).
    //   Everything else (quiz gen, flashcards, summaries, essays): Groq first
    //   (free), Azure DeepSeek (global deployment) fallback.
    //   Vision must use Azure — Groq's text models can't take image_url parts.
    let result: any;
    let provider = 'azure';
    let modelUsed = '';
    const startTime = Date.now();
    let success = true;

    const runningAzureDefault = this.config.get<string>('AZURE_DEPLOYMENT_NAME')
      || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME') || 'unknown';
    const groqConfigured = !!this.config.get<string>('GROQ_API_KEY');

    // `fallback_used` in ai_usage_logs means "the request did not complete on
    // its surface's primary provider" — kept honest per surface below.
    const tutorProvider = AZURE_CHAT_DEPLOYMENTS[tutorModel]?.provider === 'anthropic' ? 'anthropic' : 'azure';
    const fallbackUsed = () => (action === 'ai_chat' && !hasImages
      ? provider !== tutorProvider
      : provider === 'azure');

    const runOnce = async (currentMessages: AiMessage[], withTools: boolean): Promise<{ result: any; provider: string; modelUsed: string }> => {
      let runResult: any;
      let runProvider = 'azure';
      let runModelUsed = '';

      if (!hasImages && action === 'ai_chat') {
        // Tutor: default model → Groq (default → qwen) → Azure default (DeepSeek).
        try {
          if (tutorProvider === 'anthropic') {
            runResult = await this.callAnthropic(currentMessages, input.options, tutorModel, withTools);
            runProvider = 'anthropic';
          } else {
            runResult = await this.callAzure(currentMessages, input.options, tutorModel, withTools);
            runProvider = 'azure';
          }
          runModelUsed = runResult?.model || tutorModel;
        } catch (err: any) {
          this.logger.warn(
            `Tutor primary call (${tutorModel}) failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Groq`,
          );
        }

        if (!runResult && groqConfigured) {
          try {
            runResult = await this.callGroq(currentMessages, input.options, input.model, withTools);
            runProvider = 'groq';
            runModelUsed = runResult?.model || this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';
          } catch (err: any) {
            this.logger.warn(
              `Groq call failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure default`,
            );
          }
        }
      } else if (!hasImages && groqConfigured) {
        try {
          runResult = await this.callGroq(currentMessages, input.options, input.model);
          runProvider = 'groq';
          runModelUsed = runResult?.model || this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';
        } catch (err: any) {
          this.logger.warn(
            `Groq call failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure`,
          );
        }
      }

      if (!runResult) {
        try {
          runResult = await this.callAzure(currentMessages, input.options);
          runProvider = 'azure';
          runModelUsed = runResult?.model || runningAzureDefault;
        } catch (err: any) {
          success = false;
          // Failures used to vanish from ai_usage_logs — log them so success
          // rate and request counts reflect reality.
          this.logUsage(
            input.userId,
            feature,
            runProvider,
            runModelUsed,
            0,
            0,
            0,
            Date.now() - startTime,
            false,
            0,
            err?.message || 'provider call failed',
            true, // every provider on the chain failed — nothing served on a primary
          ).catch(() => {});
          throw err;
        }
      }

      return { result: runResult, provider: runProvider, modelUsed: runModelUsed };
    };

    // Tutor tools (product-help RAG and durable memory) are available only for
    // authenticated, text-only AI chat. The current gateway remains the
    // provider orchestrator; LangChain tools execute the grounded help search.
    const toolsEnabled = (!!this.memories || !!this.helpSemestraTool) && action === 'ai_chat' && !hasImages;
    if (!toolsEnabled) {
      const once = await runOnce(messages, false);
      result = once.result;
      provider = once.provider;
      modelUsed = once.modelUsed;
    } else {
      let currentMessages = messages;
      let toolRounds = 0;
      while (true) {
        const once = await runOnce(currentMessages, toolRounds === 0);
        result = once.result;
        provider = once.provider;
        modelUsed = once.modelUsed;

        const toolCalls = extractToolCalls(result);
        if (!toolCalls.length || toolRounds >= 2) break;

        const rememberSignal = hasRememberSignal(messages);
        const toolMessages: AiMessage[] = [];
        for (const call of toolCalls) {
          let toolResult: string;
          if (call.name === HELP_SEMESTRA_TOOL_NAME) {
            if (!this.helpSemestraTool) {
              toolResult = JSON.stringify({ found: false, reason: 'Semestra product help is unavailable.' });
            } else {
              try {
                toolResult = await this.helpSemestraTool.invoke({
                  question: typeof call.args.question === 'string' ? call.args.question : '',
                });
              } catch (error) {
                this.logger.warn(`help_semestra failed: ${error instanceof Error ? error.message : 'unknown error'}`);
                toolResult = JSON.stringify({ found: false, reason: 'Semestra product help search failed.' });
              }
            }
          } else if (call.name === WRITE_MEMORY_TOOL.function.name && this.memories) {
            toolResult = await executeWriteMemory(this.memories, input.userId, {
              text: typeof call.args.text === 'string' ? call.args.text : '',
              kind: typeof call.args.kind === 'string' ? call.args.kind : undefined,
              source_conversation_id:
                typeof call.args.source_conversation_id === 'string' ? call.args.source_conversation_id : undefined,
              rememberSignal,
              sourceIsDocument: false,
            });
          } else {
            toolResult = JSON.stringify({ saved: false, reason: `Unknown tool: ${call.name}` });
          }
          toolMessages.push({ role: 'tool' as const, content: toolResult, tool_call_id: call.id });
        }

        const assistantMessage: AiMessage = {
          role: 'assistant' as const,
          content: result?.choices?.[0]?.message?.content ?? null,
          tool_calls: toolCalls.map((c) => ({
            id: c.id,
            type: 'function',
            function: { name: c.name, arguments: JSON.stringify(c.args) },
          })),
        };
        currentMessages = [...currentMessages, assistantMessage, ...toolMessages];
        toolRounds += 1;
      }
    }

    // --- Log usage to Supabase ---
    const latencyMs = Date.now() - startTime;
    const usage = result?.usage;
    const inputTokens = usage?.prompt_tokens || 0;
    const outputTokens = usage?.completion_tokens || 0;
    const totalTokens = usage?.total_tokens || (inputTokens + outputTokens);
    const costKes = estimateCostKes({ provider, model: modelUsed, inputTokens, outputTokens });

    this.logUsage(input.userId, feature, provider, modelUsed, inputTokens, outputTokens, totalTokens, latencyMs, success, costKes, undefined, fallbackUsed()).catch(() => {});

    // --- Cache the response ---
    if (cacheable) {
      const key = REDIS_KEYS.AI_RESPONSE + ':' + input.userId + ':' + messagesHash(messages, cacheAction, input.model);
      const ttl = action === 'quiz_generator' ? REDIS_TTL.AI_QUIZ : REDIS_TTL.AI_CHAT;
      await this.redis.set(key, { response: result }, ttl);
      this.logger.debug(`Cached ${action} response (${key}, TTL ${ttl}s)`);
    }

    return result;
  }

  /**
   * Streaming chat completion - returns an Observable that emits SSE-style
   * chunks as the model generates text. Groq is the primary provider (native
   * streaming), Azure is the fallback (also streamed, or non-streaming emitted
   * as a single chunk if streaming fails).
   * NOTE: Streaming responses are never cached.
   */
  completeStream(input: {
    userId: string;
    messages: AiMessage[];
    options?: { temperature?: number; maxTokens?: number };
    /** Label written to ai_usage_logs (e.g. the client's intent). Defaults to 'ai_chat_stream'. */
    feature?: string;
    /** Tutor model picker selection (deployment id). Unknown ids are ignored. */
    model?: string;
    /** Stored-image references to resolve server-side (no client bytes needed). */
    imageRefs?: ImageRef[];
  }): Observable<{ data: string; done: boolean; reasoning?: boolean; truncated?: boolean }> {
    if (!input.messages?.length) throw new BadRequestException('AI messages are required');

    return new Observable((observer: Observer<{ data: string; done: boolean; reasoning?: boolean; truncated?: boolean }>) => {
      void (async () => {
        // Row-level student memory: makes streamed tutor turns memory-aware.
        let streamMessages = await this.withStudentMemoryBlock(input.userId, input.messages);
        // Server-side vision: resolve stored-image refs before routing, so
        // the provider choice below sees the real multimodal request.
        // resolveImageRefs THROWS on unresolvable refs — catch it here and
        // forward as an SSE error. An uncaught throw escapes as an unhandled
        // rejection and takes down the whole Node process (seen in prod:
        // restart loop). The client falls back to local bytes on this error.
        if (input.imageRefs?.length) {
          try {
            const parts = await this.resolveImageRefs(input.userId, input.imageRefs);
            streamMessages = this.attachImageParts(streamMessages, parts);
          } catch (err) {
            observer.error(err);
            return;
          }
        }
        const hasImages = streamMessages.some((m) => containsImagePart(m.content));
        if (!hasImages && hasSemestraHelpSignal(streamMessages) && this.helpSemestraTool) {
          // Provider streaming APIs don't share one portable tool-call format.
          // Route product-help turns through the gateway's normalized tool loop,
          // then emit its grounded short answer as one completed stream chunk.
          try {
            const result = await this.complete({
              userId: input.userId,
              messages: streamMessages,
              action: 'ai_chat',
              feature: input.feature,
              options: input.options,
              model: input.model,
            });
            const content = result?.choices?.[0]?.message?.content ?? '';
            observer.next({ data: content, done: false });
            observer.next({ data: '', done: true, ...(result?.choices?.[0]?.finish_reason === 'length' ? { truncated: true } : {}) });
            observer.complete();
            return;
          } catch (error) {
            this.logger.warn(`Semestra help tool turn failed (${error instanceof Error ? error.message : 'unknown error'})`);
            observer.next({ data: "I couldn't look up the official Semestra steps just now. Please try again in a moment.", done: false });
            observer.next({ data: '', done: true });
            observer.complete();
            return;
          }
        }
        let chunksEmitted = false;
        let provider = 'azure';
        let modelUsed = '';
        let collectedText = '';
        const startTime = Date.now();
        let usageLogged = false;
        let visionReroute = false;
        // Assigned during routing: the intended primary's provider (explicit
        // pick, else the tutor default) — fallback_used compares against it.
        let intendedProvider = 'azure';
        // Real token counts from the Responses API stream (response.completed),
        // replacing the chars/4 estimate when the tutor runs on a gpt/o model.
        let realUsage: { inputTokens?: number; outputTokens?: number; cachedTokens?: number } | null = null;

        const logStreamUsage = (success: boolean) => {
          if (usageLogged) return;
          usageLogged = true;
          const latencyMs = Date.now() - startTime;
          const outputTokens = realUsage?.outputTokens ?? Math.ceil(collectedText.length / 4);
          const inputTokens = realUsage?.inputTokens ?? Math.ceil(JSON.stringify(input.messages).length / 4);
          const totalTokens = inputTokens + outputTokens;
          const costKes = estimateCostKes({
            provider,
            model: modelUsed,
            inputTokens,
            outputTokens,
            cachedTokens: realUsage?.cachedTokens,
          });
          this.logUsage(input.userId, input.feature || 'ai_chat_stream', provider, modelUsed, inputTokens, outputTokens, totalTokens, latencyMs, success, costKes, undefined, (provider !== intendedProvider) || visionReroute).catch(() => {});
        };

        const trackingObserver: Observer<{ data: string; done: boolean; truncated?: boolean }> = {
          next: (val) => { if (val.data) { chunksEmitted = true; collectedText += val.data; } observer.next(val); },
          error: (err) => { logStreamUsage(false); observer.error(err); },
          complete: () => { logStreamUsage(true); observer.complete(); },
        };

        try {
          // Explicit remember turns go through the non-streaming tool path so
          // write_memory can actually execute (streaming tool deltas are not
          // consumed by this gateway). Emitted as one chunk, contract intact.
          if (!hasImages && !!this.memories && hasRememberSignal(streamMessages)) {
            try {
              const result = await this.complete({
                userId: input.userId,
                messages: streamMessages,
                action: 'ai_chat',
                feature: input.feature,
                options: input.options,
                model: input.model,
              });
              const content = result?.choices?.[0]?.message?.content ?? '';
              const finishReason = result?.choices?.[0]?.finish_reason;
              trackingObserver.next({ data: content, done: false });
              trackingObserver.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
              return;
            } catch (err) {
              this.logger.warn(
                `Streaming write_memory delegate failed (${err instanceof Error ? err.message : err}); falling back to stream`,
              );
            }
          }

          // Tutor chat: gpt/o-series tutor models stream on the RESPONSES API
          // so the app gets live reasoning summaries before the answer.
          // Failures fall back to the chat chain (primary → Groq → DeepSeek).
          const tutorModel = this.defaultTutorModel();
          // Model selection (AI tutor picker): only allowlisted deployments;
          // anything else falls back to default routing so a stale client
          // can never break prod.
          const selectedModel =
            input.model && AZURE_CHAT_DEPLOYMENTS[input.model] ? input.model : undefined;
          // Default experience (Responses API + thinking UI) when nothing is
          // selected, or when the tutor model itself is picked.
          const defaultPath = !selectedModel || selectedModel === tutorModel;
          const primaryChat = selectedModel ?? tutorModel;
          intendedProvider = AZURE_CHAT_DEPLOYMENTS[primaryChat]?.provider === 'anthropic' ? 'anthropic' : 'azure';
          const primaryOk =
            !!primaryChat && (!hasImages || AZURE_CHAT_DEPLOYMENTS[primaryChat]?.multimodal === true);
          // Images + text-only pick: reroute to the vision deployment (logged
          // as a fallback) instead of erroring.
          visionReroute = hasImages && !!selectedModel && !primaryOk;
          if (!hasImages && defaultPath && /^(gpt-[5-9]|o[1-4])/i.test(tutorModel)) {
            try {
              provider = 'azure';
              modelUsed = tutorModel;
              realUsage = await this.streamTutorResponses(
                streamMessages,
                input.options,
                trackingObserver,
                (tokens) => { realUsage = tokens; },
              );
              return;
            } catch (err: any) {
              this.logger.warn(
                `Azure tutor responses-api stream (${tutorModel}) failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to chat-completions chain`,
              );
              // If the primary already emitted partial data, don't fallback — emit error to avoid garbled output
              if (chunksEmitted) {
                observer.next({ data: '\n\n[Connection interrupted. Please try again.]', done: true });
                logStreamUsage(false);
                observer.complete();
                return;
              }
            }
          }

          // Primary chat stream: explicit pick, else the tutor model.
          // Anthropic models (pick or default) stream via the Messages API.
          if (primaryOk && primaryChat) {
            try {
              provider = AZURE_CHAT_DEPLOYMENTS[primaryChat]?.provider === 'anthropic' ? 'anthropic' : 'azure';
              modelUsed = primaryChat;
              if (provider === 'anthropic') {
                await this.streamAnthropic(streamMessages, input.options, trackingObserver, primaryChat);
              } else {
                await this.streamAzure(streamMessages, input.options, trackingObserver, primaryChat);
              }
              return;
            } catch (err: any) {
              this.logger.warn('Primary chat stream (' + primaryChat + ') failed (' + (err?.response?.status ?? err?.message ?? 'error') + '); falling back');
              if (chunksEmitted) {
                observer.next({ data: '\n\n[Connection interrupted. Please try again.]', done: true });
                logStreamUsage(false);
                observer.complete();
                return;
              }
            }
          }

          // Groq is the primary LLM for non-tutor surfaces — stream first
          if (!hasImages && !selectedModel && this.config.get<string>('GROQ_API_KEY')) {
            try {
              provider = 'groq';
              modelUsed = await this.streamGroq(streamMessages, input.options, trackingObserver);
              return;
            } catch (err: any) {
              this.logger.warn(
                `Groq streaming failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure`,
              );
              // If Groq already emitted partial data, don't fallback — emit error to avoid garbled output
              if (chunksEmitted) {
                observer.next({ data: '\n\n[Connection interrupted. Please try again.]', done: true });
                logStreamUsage(false);
                observer.complete();
                return;
              }
            }
          }

          // Azure fallback — try streaming first
          try {
            provider = 'azure';
            modelUsed = this.config.get<string>('AZURE_DEPLOYMENT_NAME') || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME') || 'unknown';
            await this.streamAzure(streamMessages, input.options, trackingObserver);
            return;
          } catch (err: any) {
            this.logger.warn(
              `Azure streaming failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to non-streaming`,
            );
          }

          // Last resort: Azure non-streaming emitted as a single chunk
          const result = await this.callAzure(streamMessages, input.options);
          const content = result?.choices?.[0]?.message?.content ?? '';
          provider = 'azure';
          modelUsed = result?.model || this.config.get<string>('AZURE_DEPLOYMENT_NAME') || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME') || 'unknown';
          collectedText = content;
          observer.next({ data: content, done: true, ...(result?.choices?.[0]?.finish_reason === 'length' ? { truncated: true } : {}) });
          logStreamUsage(true);
          observer.complete();
        } catch (err) {
          logStreamUsage(false);
          observer.error(err);
        }
      })();
    });
  }

  /**
   * Tutor streaming via the RESPONSES API (gpt-5/6 + o-series only).
   * Differences from chat completions that matter here:
   *  - `reasoning: { summary: 'auto' }` makes the model's reasoning SUMMARY
   *    stream live BEFORE the answer (`response.reasoning_summary_text.delta`
   *    events) — verified Oct 27: ~40s→4.9s to first summary delta.
   *  - System prompts go in `instructions`; roles in `input`.
   *  - `store: false` — the tutor's conversations must not be retained by the
   *    provider for 30 days (the default).
   * Emits reasoning deltas tagged `reasoning: true` so the client can render
   * "thinking" before the answer, and resolves with the real token usage.
   */
  private async streamTutorResponses(
    messages: AiMessage[],
    options: { temperature?: number; maxTokens?: number } | undefined,
    observer: Observer<{ data: string; done: boolean; reasoning?: boolean; truncated?: boolean }>,
    /** Called with the real token usage BEFORE the observer completes, so
     *  the caller's usage logging never races the stream close. */
    onUsage?: (tokens: { inputTokens?: number; outputTokens?: number; cachedTokens?: number }) => void,
  ): Promise<{ inputTokens?: number; outputTokens?: number; cachedTokens?: number }> {
    const apiKey = this.config.get<string>('AZURE_API_KEY') || this.config.get<string>('EXPO_PUBLIC_AZURE_API_KEY');
    const baseUrl = this.config.get<string>('AZURE_BASE_URL') || this.config.get<string>('EXPO_PUBLIC_AZURE_BASE_URL');
    const tutorModel = this.defaultTutorModel();
    if (!apiKey || !baseUrl || !tutorModel) {
      throw new InternalServerErrorException('Azure OpenAI configuration is incomplete');
    }

    const systemParts = messages
      .filter((m) => m.role === 'system')
      .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
    const input = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const body: Record<string, unknown> = {
      model: tutorModel,
      stream: true,
      store: false,
      // Reasoning tokens count toward the output budget — floor at 2048 so a
      // small intent budget can't leave the actual answer starved.
      ...(options?.maxTokens != null ? { max_output_tokens: Math.max(2048, Math.min(options.maxTokens, 16000)) } : {}),
      reasoning: { summary: 'auto' },
    };
    if (systemParts.length) body.instructions = systemParts.join('\n\n');
    if (input.length) body.input = input;

    const url = `${baseUrl.replace(/\/$/, '')}/responses`;
    const response = await axios.post(url, body, {
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      timeout: 120000,
      responseType: 'stream',
    });

    const stream = response.data;
    let buffer = '';
    // If the upstream closes without response.completed (proxy cut, provider
    // drop), the turn is NOT complete even though bytes arrived — flag it so
    // the client shows the continue note instead of a silent mid-sentence cut.
    let completedSeen = false;

    return new Promise<{ inputTokens?: number; outputTokens?: number; cachedTokens?: number }>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const dataStr = trimmed.slice(6);
          if (dataStr === '[DONE]') continue;
          let evt: any;
          try {
            evt = JSON.parse(dataStr);
          } catch {
            continue;
          }
          switch (evt?.type) {
            case 'response.reasoning_summary_text.delta':
              if (evt.delta) {
                observer.next({ data: evt.delta, done: false, reasoning: true });
              }
              break;
            case 'response.output_text.delta':
              if (evt.delta) {
                observer.next({ data: evt.delta, done: false });
              }
              break;
            case 'response.completed': {
              const usage = evt.response?.usage;
              const tokens = {
                inputTokens: usage?.input_tokens,
                outputTokens: usage?.output_tokens,
                cachedTokens: usage?.input_tokens_details?.cached_tokens,
              };
              onUsage?.(tokens);
              completedSeen = true;
              // Any non-completed status is a cut turn, whatever the reason
              // string says — not just max_output_tokens.
              const respStatus = evt.response?.status;
              const truncReason = evt.response?.incomplete_details?.reason;
              const truncated =
                (typeof respStatus === 'string' && respStatus !== 'completed') ||
                (typeof truncReason === 'string' && truncReason.length > 0);
              observer.next({ data: '', done: true, ...(truncated ? { truncated: true } : {}) });
              observer.complete();
              resolve(tokens);
              return;
            }
            case 'response.failed':
            case 'response.error':
            case 'error':
              observer.error(new Error(evt?.error?.message || evt?.response?.error?.message || 'Responses stream failed'));
              reject(new Error('Responses stream failed'));
              return;
            default:
              break;
          }
        }
      });

      stream.on('end', () => {
        // Graceful close without a completed event means the turn was cut
        // (proxy/provider closed early) — never report it as complete.
        if (completedSeen) return;
        observer.next({ data: '', done: true, truncated: true });
        observer.complete();
        resolve({});
      });

      stream.on('error', (err: Error) => {
        observer.error(err);
        reject(err);
      });
    });
  }

  /**
   * Stream from Azure OpenAI using SSE (stream: true).
   */
  private async streamAzure(
    messages: AiMessage[],
    options: { temperature?: number; maxTokens?: number } | undefined,
    observer: Observer<{ data: string; done: boolean; truncated?: boolean }>,
    deploymentOverride?: string,
  ) {
    const apiKey = this.config.get<string>('AZURE_API_KEY') || this.config.get<string>('EXPO_PUBLIC_AZURE_API_KEY');
    const baseUrl = this.config.get<string>('AZURE_BASE_URL') || this.config.get<string>('EXPO_PUBLIC_AZURE_BASE_URL');
    const deployment = this.config.get<string>('AZURE_DEPLOYMENT_NAME') || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME');
    const visionDeployment =
      this.config.get<string>('AZURE_VISION_DEPLOYMENT_NAME') ||
      this.config.get<string>('EXPO_PUBLIC_AZURE_VISION_DEPLOYMENT_NAME');
    if (!apiKey || !baseUrl || !deployment) {
      throw new InternalServerErrorException('Azure OpenAI configuration is incomplete');
    }

    const hasImages = messages.some((m) => containsImagePart(m.content));
    const overrideEntry = deploymentOverride ? AZURE_CHAT_DEPLOYMENTS[deploymentOverride] : undefined;
    let model: string;
    if (deploymentOverride && (!hasImages || overrideEntry?.multimodal === true)) {
      model = deploymentOverride;
    } else if (hasImages) {
      model = visionDeployment as string;
    } else {
      model = deployment;
    }
    // gpt-5/6 families and all o-series reasoning models reject `max_tokens`
    // (400 "unsupported_parameter") — they take `max_completion_tokens` and
    // no `temperature`. Verified live against gpt-6-luna (Oct 27).
    const isNewModelFamily = /^(gpt-[5-9]|o[1-4])/i.test(model);
    const tokenLimitParam = isNewModelFamily ? 'max_completion_tokens' : 'max_tokens';

    // Oct 10: gpt-5-nano burns ~3k reasoning tokens before emitting (verified
    // on prod: 2,944 reasoning + 396 text). Vision on the new family gets a
    // 10k default (cap 16k) or replies come back EMPTY.
    const tokenBudget =
      options?.maxTokens != null
        ? Math.min(options.maxTokens, 16000)
        : hasImages && isNewModelFamily
          ? 16000
          : undefined;

    const body: Record<string, unknown> = {
      model,
      messages,
      ...(tokenBudget != null ? { [tokenLimitParam]: tokenBudget } : {}),
      stream: true,
    };
    if (!isNewModelFamily) {
      body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.6, 2));
    }

    const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

    const response = await axios.post(url, body, {
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      timeout: 120000,
      responseType: 'stream',
    });

    const stream = response.data;
    let buffer = '';
    let finishReason: string | undefined;
    // A clean TCP close with no [DONE] and no finish_reason is a cut turn,
    // not a complete one — track what the provider actually signalled.
    let doneSignalled = false;

    return new Promise<void>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const data = trimmed.slice(6);
          if (data === '[DONE]') {
            doneSignalled = true;
            observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
            observer.complete();
            resolve();
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            const fr = parsed.choices?.[0]?.finish_reason;
            if (typeof fr === 'string' && fr) { finishReason = fr; doneSignalled = true; }
            if (delta) {
              observer.next({ data: delta, done: false });
            }
          } catch {}
        }
      });

      stream.on('end', () => {
        // Flush any complete trailing event the data handler never saw
        // (cut streams often end on a line with no trailing newline).
        if (buffer.trim()) {
          const lines = buffer.split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data: ')) continue;
            const data = trimmed.slice(6);
            if (data === '[DONE]') { doneSignalled = true; break; }
            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta?.content;
              const fr = parsed.choices?.[0]?.finish_reason;
              if (typeof fr === 'string' && fr) { finishReason = fr; doneSignalled = true; }
              if (delta) observer.next({ data: delta, done: false });
            } catch {}
          }
        }
        // End without any provider completion signal = cut turn, not success.
        const cut = !doneSignalled && !finishReason;
        observer.next({ data: '', done: true, ...((finishReason === 'length' || cut) ? { truncated: true } : {}) });
        observer.complete();
        resolve();
      });

      stream.on('error', (err: Error) => {
        observer.error(err);
        reject(err);
      });
    });
  }

  /**
   * Streaming essay generation - returns an Observable that emits SSE-style
   * chunks as the model generates text. Falls back to non-streaming if the
   * provider doesn't support streaming.
   * NOTE: Streaming responses are never cached (tokens arrive incrementally).
   */
  completeEssay(input: {
    userId: string;
    messages: AiMessage[];
    options?: { temperature?: number; maxTokens?: number };
  }): Observable<{ data: string; done: boolean }> {
    if (!input.messages?.length) throw new BadRequestException('AI messages are required');

    return new Observable((observer: Observer<{ data: string; done: boolean }>) => {
      void (async () => {
        const hasImages = input.messages.some((m) => containsImagePart(m.content));
        let chunksEmitted = false;
        let provider = 'azure';
        let modelUsed = '';
        let collectedText = '';
        const startTime = Date.now();
        let usageLogged = false;

        const logStreamUsage = (success: boolean) => {
          if (usageLogged) return;
          usageLogged = true;
          const latencyMs = Date.now() - startTime;
          const outputTokens = Math.ceil(collectedText.length / 4);
          const inputTokens = Math.ceil(JSON.stringify(input.messages).length / 4);
          const totalTokens = inputTokens + outputTokens;
          const costKes = estimateCostKes({ provider, model: modelUsed, inputTokens, outputTokens });
          this.logUsage(input.userId, 'essay_stream', provider, modelUsed, inputTokens, outputTokens, totalTokens, latencyMs, success, costKes).catch(() => {});
        };

        const trackingObserver: Observer<{ data: string; done: boolean }> = {
          next: (val) => { if (val.data) { chunksEmitted = true; collectedText += val.data; } observer.next(val); },
          error: (err) => { logStreamUsage(false); observer.error(err); },
          complete: () => { logStreamUsage(true); observer.complete(); },
        };

        try {
        // Try streaming with Groq first (supports streaming natively)
        if (!hasImages && this.config.get<string>('GROQ_API_KEY')) {
          try {
            provider = 'groq';
            modelUsed = await this.streamGroq(input.messages, input.options, trackingObserver);
            return;
          } catch (err: any) {
            this.logger.warn(
              `Groq streaming failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure`,
            );
            if (chunksEmitted) {
              observer.next({ data: '\n\n[Connection interrupted. Please try again.]', done: true });
              logStreamUsage(false);
              observer.complete();
              return;
            }
          }
        }

        // Fallback: Azure non-streaming (we'll emit it as a single chunk)
        const result = await this.callAzure(input.messages, input.options);
        const content = result?.choices?.[0]?.message?.content ?? '';
        provider = 'azure';
        modelUsed = result?.model || this.config.get<string>('AZURE_DEPLOYMENT_NAME') || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME') || 'unknown';
        collectedText = content;
        observer.next({ data: content, done: true });
        logStreamUsage(true);
        observer.complete();
        } catch (err) {
          logStreamUsage(false);
          observer.error(err);
        }
      })();
    });
  }

  private async streamGroq(
    messages: AiMessage[],
    options: { temperature?: number; maxTokens?: number } | undefined,
    observer: Observer<{ data: string; done: boolean; truncated?: boolean }>,
  ): Promise<string> {
    // Model-by-model retry: a later model only ever runs when nothing has
    // been shown yet. Partial output is never duplicated or orphaned.
    let lastErr: any = new InternalServerErrorException('Groq streaming failed on all models');
    for (const model of this.groqModelCandidates()) {
      let emitted = 0;
      let completion: { data: string; done: boolean; truncated?: boolean } | null = null;
      const guard: Observer<{ data: string; done: boolean; truncated?: boolean }> = {
        next: (v) => {
          if (v && v.data) {
            emitted += 1;
            observer.next(v);
          } else {
            completion = v;
          }
        },
        error: () => {},
        complete: () => {},
      };
      try {
        await this.attemptStreamGroq(model, messages, options, guard);
      } catch (err: any) {
        if (emitted > 0) {
          // Partial output is already live — surface the failure exactly
          // like before (callers emit their interrupted-stream note).
          observer.error(err);
          throw err;
        }
        this.logger.warn(
          `Groq stream ${model} failed (${err?.response?.status ?? err?.message ?? 'error'}); trying next Groq model`,
        );
        lastErr = err;
        continue;
      }
      if (emitted === 0) {
        this.logger.warn(`Groq stream ${model} ended with no content; trying next Groq model`);
        lastErr = new InternalServerErrorException('Groq returned an empty response');
        continue;
      }
      if (completion) observer.next(completion);
      observer.complete();
      return model;
    }
    throw lastErr;
  }

  private async attemptStreamGroq(
    model: string,
    messages: AiMessage[],
    options: { temperature?: number; maxTokens?: number } | undefined,
    observer: Observer<{ data: string; done: boolean; truncated?: boolean }>,
  ) {
    const apiKey = this.config.get<string>('GROQ_API_KEY');

    const isGptOss = /^openai\/gpt-oss/i.test(model);
    const tokenLimitParam = isGptOss ? 'max_completion_tokens' : 'max_tokens';
    const body: Record<string, unknown> = {
      model,
      messages,
      ...(options?.maxTokens != null ? { [tokenLimitParam]: Math.min(options.maxTokens, 16000) } : {}),
      stream: true,
    };
    if (isGptOss) {
      body.reasoning_effort = options?.temperature !== undefined && options.temperature <= 0.2 ? 'low' : 'medium';
      body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.65, 2));
    } else {
      body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.65, 2));
    }

    const response = await axios.post('https://api.groq.com/openai/v1/chat/completions', body, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 180000,
      responseType: 'stream',
    });

    const stream = response.data;
    let buffer = '';
    let finishReason: string | undefined;
    // Same cut-turn rule as streamAzure: no [DONE] and no finish_reason at
    // TCP close = truncated, not complete.
    let groqDoneSignalled = false;

    return new Promise<void>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const data = trimmed.slice(6);
          if (data === '[DONE]') {
            groqDoneSignalled = true;
            observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
            observer.complete();
            resolve();
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            const fr = parsed.choices?.[0]?.finish_reason;
            if (typeof fr === 'string' && fr) { finishReason = fr; groqDoneSignalled = true; }
            if (delta) {
              observer.next({ data: delta, done: false });
            }
          } catch {}
        }
      });

      stream.on('end', () => {
        if (buffer.trim()) {
          const lines = buffer.split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data: ')) continue;
            const data = trimmed.slice(6);
            if (data === '[DONE]') {
              groqDoneSignalled = true;
              observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
              observer.complete();
              resolve();
              return;
            }
            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta?.content;
              const fr = parsed.choices?.[0]?.finish_reason;
              if (typeof fr === 'string' && fr) { finishReason = fr; groqDoneSignalled = true; }
              if (delta) {
                observer.next({ data: delta, done: false });
              }
            } catch {}
          }
        }
        const cut = !groqDoneSignalled && !finishReason;
        observer.next({ data: '', done: true, ...((finishReason === 'length' || cut) ? { truncated: true } : {}) });
        observer.complete();
        resolve();
      });

      stream.on('error', (err: Error) => {
        observer.error(err);
        reject(err);
      });
    });
  }

  /**
   * Shared OpenAI → Anthropic message conversion: system prompts become the
   * top-level `system` string; same-role turns merge and leading non-user
   * turns drop (Anthropic 400s on both); image_url parts become image blocks.
   */
  private toAnthropicMessages(messages: AiMessage[]): { system: string; converted: Array<{ role: 'user' | 'assistant'; content: unknown[] }> } {
    // System prompt is top-level in Anthropic API, never a message.
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => (typeof m.content === 'string' ? m.content : ''))
      .filter(Boolean)
      .join('\n\n');
    // Convert OpenAI parts; merge consecutive same-role turns and drop any
    // leading non-user turn — Anthropic rejects both with a 400.
    const converted: Array<{ role: 'user' | 'assistant'; content: unknown[] }> = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      const blocks: unknown[] = [];

      // write_memory round-trip: convert OpenAI tool_calls/tool messages to
      // Anthropic tool_use/tool_result blocks so the next Anthropic call can
      // see the outcome.
      if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
        const text = typeof m.content === 'string' && m.content ? m.content : '';
        if (text) blocks.push({ type: 'text', text });
        for (const tc of m.tool_calls) {
          if (tc.function?.name) {
            const args = parseToolArgs(tc.function.arguments);
            blocks.push({ type: 'tool_use', id: tc.id || 'call_memory', name: tc.function.name, input: args });
          }
        }
        if (blocks.length === 0) continue;
        converted.push({ role: 'assistant', content: blocks });
        continue;
      }
      if (m.role === 'tool') {
        const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
        blocks.push({ type: 'tool_result', tool_use_id: m.tool_call_id || 'call_memory', content });
        converted.push({ role: 'user', content: blocks });
        continue;
      }

      const role = m.role === 'assistant' ? 'assistant' : 'user';
      const parts = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : ((m.content as any[]) || []);
      for (const p of parts as any[]) {
        if (p?.type === 'text' && p.text) blocks.push({ type: 'text', text: p.text });
        else if (p?.type === 'image_url') {
          const url = typeof p.image_url === 'string' ? p.image_url : p.image_url?.url || '';
          const dataMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(url);
          if (dataMatch) {
            blocks.push({ type: 'image', source: { type: 'base64', media_type: dataMatch[1], data: dataMatch[2] } });
          } else if (url) {
            blocks.push({ type: 'image', source: { type: 'url', url } });
          }
        }
      }
      if (blocks.length === 0) continue;
      const prev = converted[converted.length - 1];
      if (prev && prev.role === role) prev.content.push(...blocks);
      else converted.push({ role, content: blocks });
    }
    while (converted.length > 0 && converted[0].role !== 'user') converted.shift();
    if (converted.length === 0) throw new Error('Anthropic: no user content to send');
    return { system, converted };
  }

  /**
   * Anthropic Messages API via Azure Foundry (Anthropic picks + the default).
   * Wire shape differs from OpenAI: system is top-level, images are
   * base64/url blocks, roles must alternate starting with user, SSE uses
   * message events, and max_tokens is REQUIRED (callers that pass none get
   * a high default — the removed output caps do not apply here).
   */
  private async streamAnthropic(
    messages: AiMessage[],
    options: { temperature?: number; maxTokens?: number } | undefined,
    observer: Observer<{ data: string; done: boolean; truncated?: boolean }>,
    deployment: string,
  ): Promise<void> {
    const baseUrl = (this.config.get<string>('ANTHROPIC_BASE_URL') ||
      'https://sasapay-ai.services.ai.azure.com/anthropic').replace(/\/$/, '');
    const apiKey = this.config.get<string>('ANTHROPIC_API_KEY') || this.config.get<string>('AZURE_API_KEY');
    const { system, converted } = this.toAnthropicMessages(messages);
    const body: Record<string, unknown> = {
      model: deployment,
      messages: converted,
      stream: true,
      max_tokens: options?.maxTokens ?? 8000,
    };
    if (system) body.system = system;
    // Never send temperature: Foundry rejects it ("`temperature` is deprecated for this model").
    const res = await axios.post(baseUrl + '/v1/messages', body, {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      responseType: 'stream',
      timeout: 120000,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error('Anthropic stream rejected (HTTP ' + res.status + ') for ' + deployment);
    }
    let buffer = '';
    let currentEvent = '';
    let stopReason: string | undefined;
    // Same cut-turn rule as the OpenAI streamers: end without message_stop
    // means the turn was cut, not completed.
    let messageStopSeen = false;
    return new Promise<void>((resolve, reject) => {
      const stream = res.data;
      const finish = (truncated: boolean) => {
        observer.next({ data: '', done: true, ...(truncated ? { truncated: true } : {}) });
        observer.complete();
        resolve();
      };
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line || line.startsWith(':')) continue;
          if (line.startsWith('event:')) { currentEvent = line.slice(6).trim(); continue; }
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const evt = JSON.parse(payload);
            if (currentEvent === 'content_block_delta' && evt.delta?.type === 'text_delta' && evt.delta.text) {
              observer.next({ data: evt.delta.text, done: false });
            } else if (currentEvent === 'message_delta') {
              if (evt.delta?.stop_reason) stopReason = evt.delta.stop_reason;
            } else if (currentEvent === 'message_stop') {
              messageStopSeen = true;
              finish(stopReason === 'max_tokens');
              return;
            }
          } catch { /* partial JSON — wait for more */ }
        }
      });
      stream.on('end', () => finish(stopReason === 'max_tokens' || !messageStopSeen));
      stream.on('error', (err: Error) => { observer.error(err); reject(err); });
    });
  }

  /**
   * Non-streaming Anthropic Messages API via Azure Foundry. Returns an
   * OpenAI-shaped result so usage logging, caching, and controllers work
   * unchanged. Thinking blocks are dropped — only text is surfaced.
   */
  private async callAnthropic(messages: AiMessage[], options: { temperature?: number; maxTokens?: number } | undefined, deployment: string, withTools = false) {
    const baseUrl = (this.config.get<string>('ANTHROPIC_BASE_URL') ||
      'https://sasapay-ai.services.ai.azure.com/anthropic').replace(/\/$/, '');
    const apiKey = this.config.get<string>('ANTHROPIC_API_KEY') || this.config.get<string>('AZURE_API_KEY');
    const { system, converted } = this.toAnthropicMessages(messages);
    const body: Record<string, unknown> = {
      model: deployment,
      messages: converted,
      max_tokens: options?.maxTokens ?? 8000,
    };
    if (system) body.system = system;
    if (withTools) {
      body.tools = anthropicToolDefs();
      body.tool_choice = { type: 'auto' };
    }
    // No temperature: Foundry rejects it for this model family.
    const res = await axios.post(baseUrl + '/v1/messages', body, {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      timeout: 90000,
    });
    const data = res.data ?? {};
    const blocks = (data.content as any[]) || [];
    const toolUseBlocks = blocks.filter((b) => b && b.type === 'tool_use');
    const text = blocks
      .filter((b) => b && b.type === 'text' && b.text)
      .map((b) => b.text)
      .join('\n');
    if (!text && toolUseBlocks.length === 0) {
      // Empty-200 diagnostics (Nov 9: ~13% of tutor primaries): log the shape
      // so we learn WHY instead of just falling back blind.
      const blk = blocks.map((b: any) => `${b?.type}:${(b?.text || '').length}`).join(',');
      const chars = converted.reduce((n, m) => n + JSON.stringify(m.content).length, 0);
      this.logger.warn(
        `Anthropic empty (model=${data.model || deployment}, stop=${data.stop_reason}, blocks=[${blk}], turns=${converted.length}, chars=${chars})`,
      );
      throw new InternalServerErrorException('Anthropic returned an empty response');
    }
    const message: Record<string, unknown> = { content: text || null };
    if (toolUseBlocks.length) {
      message.tool_calls = toolUseBlocks.map((b: any) => ({
        id: b.id || 'call_memory',
        type: 'function',
        function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
      }));
    }
    return {
      model: data.model || deployment,
      choices: [{ message, finish_reason: data.stop_reason === 'max_tokens' ? 'length' : 'stop' }],
      usage: {
        prompt_tokens: data.usage?.input_tokens || 0,
        completion_tokens: data.usage?.output_tokens || 0,
        total_tokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
      },
      ...(toolUseBlocks.length ? { toolUseBlocks } : {}),
    };
  }

  private async callGroq(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }, modelOverride?: string, withTools = false) {
    const apiKey = this.config.get<string>('GROQ_API_KEY');

    let lastErr: any = new InternalServerErrorException('Groq request failed on all models');
    for (const model of this.groqModelCandidates(modelOverride)) {
      const isGptOss = /^openai\/gpt-oss/i.test(model);
      const tokenLimitParam = isGptOss ? 'max_completion_tokens' : 'max_tokens';
      const body: Record<string, unknown> = {
        model,
        messages,
        ...(options?.maxTokens != null ? { [tokenLimitParam]: Math.min(options.maxTokens, 16000) } : {}),
      };
      if (isGptOss) {
        body.reasoning_effort = options?.temperature !== undefined && options.temperature <= 0.2 ? 'low' : 'medium';
        body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.6, 2));
      } else {
        body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.6, 2));
      }
      if (withTools) {
        body.tools = openAiToolDefs();
        body.tool_choice = 'auto';
      }

      try {
        const res = await axios.post('https://api.groq.com/openai/v1/chat/completions', body, {
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          timeout: 60000,
        });

        if (!res.data?.choices?.[0]?.message?.content && !(res.data?.choices?.[0]?.message?.tool_calls?.length)) {
          const ch = res.data?.choices?.[0] || {};
          this.logger.warn(
            `Groq empty (model=${model}, finish=${ch.finish_reason}, keys=[${Object.keys(ch.message || {}).join(',')}], reason_len=${((ch.message as any)?.reasoning_content || '').length})`,
          );
          throw new InternalServerErrorException('Groq returned an empty response');
        }

        return res.data;
      } catch (err: any) {
        this.logger.warn(
          `Groq model ${model} failed (${err?.response?.status ?? err?.message ?? 'error'}); trying next Groq model`,
        );
        lastErr = err;
      }
    }

    throw lastErr;
  }

  private async callAzure(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }, deploymentOverride?: string, withTools = false) {
    const apiKey = this.config.get<string>('AZURE_API_KEY') || this.config.get<string>('EXPO_PUBLIC_AZURE_API_KEY');
    const baseUrl = this.config.get<string>('AZURE_BASE_URL') || this.config.get<string>('EXPO_PUBLIC_AZURE_BASE_URL');
    const deployment = this.config.get<string>('AZURE_DEPLOYMENT_NAME') || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME');
    const visionDeployment =
      this.config.get<string>('AZURE_VISION_DEPLOYMENT_NAME') ||
      this.config.get<string>('EXPO_PUBLIC_AZURE_VISION_DEPLOYMENT_NAME');
    if (!apiKey || !baseUrl || !deployment) {
      throw new InternalServerErrorException('Azure OpenAI configuration is incomplete');
    }

    const hasImages = messages.some((m) => containsImagePart(m.content));
    if (hasImages && !visionDeployment) {
      throw new InternalServerErrorException(
        'Vision requests require AZURE_VISION_DEPLOYMENT_NAME to point at a multimodal deployment (e.g. gpt-5-nano, gpt-4o-mini, gpt-5-mini).',
      );
    }
    const overrideEntry = deploymentOverride ? AZURE_CHAT_DEPLOYMENTS[deploymentOverride] : undefined;
    let model: string;
    if (deploymentOverride && (!hasImages || overrideEntry?.multimodal === true)) {
      model = deploymentOverride;
    } else if (hasImages) {
      model = visionDeployment as string;
    } else {
      model = deployment;
    }

    // Same new-family rule as streamAzure (verified live against gpt-6-luna).
    const isNewModelFamily = /^(gpt-[5-9]|o[1-4])/i.test(model);
    const tokenLimitParam = isNewModelFamily ? 'max_completion_tokens' : 'max_tokens';

    // Oct 10: same reasoning-budget rule as streamAzure — nano needs 10k.
    const tokenBudget =
      options?.maxTokens != null
        ? Math.min(options.maxTokens, 16000)
        : hasImages && isNewModelFamily
          ? 16000
          : undefined;

    const body: Record<string, unknown> = {
      model,
      messages,
      ...(tokenBudget != null ? { [tokenLimitParam]: tokenBudget } : {}),
    };
    if (!isNewModelFamily) {
      body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.6, 2));
    }
    if (withTools) {
      body.tools = openAiToolDefs();
      body.tool_choice = 'auto';
    }

    const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

    const MAX_ATTEMPTS = 4;
    let data: any;
    let lastError: any;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const res = await axios.post(url, body, {
          headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
          timeout: 90000,
        });
        data = res.data;
        break;
      } catch (err: any) {
        lastError = err;
        const status = err?.response?.status;
        const retryable = status === 429 || (status >= 500 && status < 600) || !err?.response;
        if (!retryable || attempt === MAX_ATTEMPTS) throw err;

        const retryAfterSec = Number(err?.response?.headers?.['retry-after']);
        const delayMs = Math.min(
          (Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : 0) || attempt * attempt * 1500,
          15000,
        );
        this.logger.warn(
          `Azure call (${model}) attempt ${attempt}/${MAX_ATTEMPTS} failed with ${
            status ?? 'network error'
          }; retrying in ${Math.round(delayMs / 1000)}s`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    if (!data) throw lastError ?? new Error('Azure call failed');

    if (!data?.choices?.[0]?.message?.content && !(data?.choices?.[0]?.message?.tool_calls?.length)) {
      const choice = data?.choices?.[0];
      throw new InternalServerErrorException(
        `Azure OpenAI returned an empty response (model=${model}, finish_reason=${
          choice?.finish_reason ?? 'n/a'
        }, refusal=${choice?.message?.refusal ?? 'none'}).`,
      );
    }

    return data;
  }

  private async logUsage(
    userId: string,
    feature: string,
    provider: string,
    model: string,
    inputTokens: number,
    outputTokens: number,
    totalTokens: number,
    latencyMs: number,
    success: boolean,
    estimatedCostKes: number,
    errorMessage?: string,
    fallbackUsed?: boolean,
  ): Promise<void> {
    try {
      const client = this.supabaseService.getClient();

      let userEmail: string | null = null;
      if (userId) {
        const { data: userRow } = await client
          .from('users')
          .select('email')
          .eq('id', userId)
          .single();
        userEmail = userRow?.email ?? null;
      }

      await client.from('ai_usage_logs').insert({
        user_id: userId || null,
        user_email: userEmail,
        feature,
        model: model || null,
        provider: provider || null,
        input_tokens: inputTokens || 0,
        output_tokens: outputTokens || 0,
        total_tokens: totalTokens || 0,
        latency_ms: latencyMs || 0,
        success,
        fallback_used: fallbackUsed ?? provider === 'azure',
        estimated_cost_kes: estimatedCostKes || 0,
        error_message: errorMessage || null,
      });
    } catch (err) {
      this.logger.debug(`logUsage failed (non-critical): ${err}`);
    }
  }

  /**
   * LLM listwise reranker for attachment RAG: given a question and numbered
   * candidate passages, return the indices that actually help answer it, in
   * order of relevance. Runs on Groq first (fast, ~300-600ms) with Azure as
   * fallback — same chain as the tutor chat. Returns null on any failure so
   * the caller keeps its hybrid-ranking order instead of losing the turn.
   */
  async rerankPassages(
    userId: string | null,
    query: string,
    passages: string[],
  ): Promise<number[] | null> {
    if (passages.length === 0) return null;

    const numbered = passages
      .map((p, i) => `[${i + 1}] ${p.replace(/\s+/g, ' ').slice(0, 700)}`)
      .join('\n\n');
    const messages: AiMessage[] = [
      {
        role: 'system',
        content:
          'You are a precision reranker for study-material retrieval. Judge which passages contain the information needed to answer the question. Reply with ONLY a JSON array of passage numbers, most relevant first, including ONLY passages that help answer. Example: [3, 1, 5]. If none help, reply [].',
      },
      {
        role: 'user',
        content: `Question: ${query.slice(0, 600)}\n\nPassages:\n\n${numbered}`,
      },
    ];

    const started = Date.now();
    let content: string | null = null;
    let provider = 'groq';
    try {
      const res = await this.callGroq(messages, { temperature: 0, maxTokens: 120 });
      content = res?.choices?.[0]?.message?.content || null;
    } catch (err) {
      this.logger.warn(`rerank Groq failed (${err instanceof Error ? err.message : String(err)}); trying Azure`);
      try {
        const res = await this.callAzure(messages, { temperature: 0, maxTokens: 120 });
        content = res?.choices?.[0]?.message?.content || null;
        provider = 'azure';
      } catch (err2) {
        this.logger.warn(`rerank Azure failed too (${err2 instanceof Error ? err2.message : String(err2)})`);
        return null;
      }
    }
    if (!content) return null;

    const match = /\[[\s\S]*\]/.exec(content);
    if (!match) return null;
    let indices: number[] = [];
    try {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed)) {
        indices = parsed
          .map((n: any) => Math.floor(Number(n)))
          .filter((n: number) => Number.isFinite(n) && n >= 1 && n <= passages.length)
          .map((n: number) => n - 1);
      }
    } catch {
      return null;
    }

    const inputTokens = Math.ceil((query.length + numbered.length) / 4);
    const outputTokens = Math.ceil(content.length / 4);
    void this.logUsage(
      userId || '',
      'attachment_rerank',
      provider,
      provider === 'groq' ? (this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b') : 'azure-chat',
      inputTokens,
      outputTokens,
      inputTokens + outputTokens,
      Date.now() - started,
      true,
      0,
    ).catch(() => {});

    return indices;
  }
}

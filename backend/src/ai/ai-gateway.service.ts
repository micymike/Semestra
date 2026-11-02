import { BadRequestException, HttpException, HttpStatus, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHash } from 'crypto';
import { Observable, Observer } from 'rxjs';
import { RedisService } from '../common/redis/redis.service';
import { REDIS_KEYS, REDIS_TTL } from '../common/redis/redis.constants';
import { selectStudyDenseContent } from '../common/study-content';
import { SupabaseService } from '../supabase/supabase.service';
import { estimateCostKes } from './model-pricing';

type AiMessage = { role: 'system' | 'user' | 'assistant'; content: unknown };

type ContentPart = { type: string };

/** True when a message carries an image_url content part (multimodal request). */
function containsImagePart(content: unknown): boolean {
  if (!Array.isArray(content)) return false;
  return content.some(
    (part) => part && typeof part === 'object' && (part as ContentPart).type === 'image_url',
  );
}

/** Hash messages to a stable cache key. The model is part of the key so a
 * model-override caller can never receive a cached response from a
 * different model. */
function messagesHash(messages: AiMessage[], action?: string, model?: string): string {
  const payload = JSON.stringify({ action, model: model || '', messages: messages.map((m) => ({ r: m.role, c: m.content })) });
  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly supabaseService: SupabaseService,
  ) {}

  async complete(input: {
    userId: string;
    messages: AiMessage[];
    action?: string;
    /** Label written to ai_usage_logs (e.g. the client's intent). Falls back to `action`. */
    feature?: string;
    options?: { temperature?: number; maxTokens?: number };
    model?: string;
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

    // --- Redis cache check (skip for vision requests) ---
    // The tutor's cached replies are per-model: bumping AZURE_TUTOR_MODEL must
    // not keep serving answers phrased by the previous model.
    const hasImages = messages.some((m) => containsImagePart(m.content));
    const action = input.action || 'ai_chat';
    const feature = input.feature || action;
    const tutorModel = this.config.get<string>('AZURE_TUTOR_MODEL');
    const cacheAction = action === 'ai_chat' && tutorModel ? `${action}#${tutorModel}` : action;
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
    //   AI tutor chat (action 'ai_chat', text-only): gpt-6-luna (AZURE_TUTOR_MODEL)
    //   is the PRIMARY — the tutor is the flagship feature and a GPT-6-class
    //   reasoning model is a materially better teacher than gpt-oss-120b.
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
    const fallbackUsed = () => (tutorModel && action === 'ai_chat' && !hasImages
      ? provider !== 'azure'
      : provider === 'azure');

    if (tutorModel && !hasImages && action === 'ai_chat') {
      // Tutor: Azure gpt-6-luna → Groq → Azure default (DeepSeek).
      try {
        result = await this.callAzure(messages, input.options, tutorModel);
        provider = 'azure';
        modelUsed = result?.model || tutorModel;
      } catch (err: any) {
        this.logger.warn(
          `Azure tutor call (${tutorModel}) failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Groq`,
        );
      }

      if (!result && groqConfigured) {
        try {
          result = await this.callGroq(messages, input.options, input.model);
          provider = 'groq';
          modelUsed = result?.model || this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';
        } catch (err: any) {
          this.logger.warn(
            `Groq call failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure default`,
          );
        }
      }
    } else if (!hasImages && groqConfigured) {
      try {
        result = await this.callGroq(messages, input.options, input.model);
        provider = 'groq';
        modelUsed = result?.model || this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';
      } catch (err: any) {
        this.logger.warn(
          `Groq call failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure`,
        );
      }
    }

    if (!result) {
      try {
        result = await this.callAzure(messages, input.options);
        provider = 'azure';
        modelUsed = result?.model || runningAzureDefault;
      } catch (err: any) {
        success = false;
        // Failures used to vanish from ai_usage_logs — log them so success
        // rate and request counts reflect reality.
        this.logUsage(
          input.userId,
          feature,
          provider,
          modelUsed,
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
  }): Observable<{ data: string; done: boolean; reasoning?: boolean; truncated?: boolean }> {
    if (!input.messages?.length) throw new BadRequestException('AI messages are required');

    return new Observable((observer: Observer<{ data: string; done: boolean; reasoning?: boolean; truncated?: boolean }>) => {
      void (async () => {
        const hasImages = input.messages.some((m) => containsImagePart(m.content));
        let chunksEmitted = false;
        let provider = 'azure';
        let modelUsed = '';
        let collectedText = '';
        const startTime = Date.now();
        let usageLogged = false;
        const lunaPrimary = !hasImages && !!this.config.get<string>('AZURE_TUTOR_MODEL');
        // Real token counts from the Responses API stream (response.completed),
        // replacing the chars/4 estimate when the tutor runs on luna.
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
          this.logUsage(input.userId, input.feature || 'ai_chat_stream', provider, modelUsed, inputTokens, outputTokens, totalTokens, latencyMs, success, costKes, undefined, lunaPrimary ? provider !== 'azure' : provider === 'azure').catch(() => {});
        };

        const trackingObserver: Observer<{ data: string; done: boolean; truncated?: boolean }> = {
          next: (val) => { if (val.data) { chunksEmitted = true; collectedText += val.data; } observer.next(val); },
          error: (err) => { logStreamUsage(false); observer.error(err); },
          complete: () => { logStreamUsage(true); observer.complete(); },
        };

        try {
          // Tutor chat: gpt-6 family streams on the RESPONSES API so the app
          // gets live reasoning summaries before the answer. Failures fall
          // back to the chat-completions chain (luna → Groq → DeepSeek).
          const tutorModel = this.config.get<string>('AZURE_TUTOR_MODEL');
          if (!hasImages && tutorModel && /^(gpt-[5-9]|o[1-4])/i.test(tutorModel)) {
            try {
              provider = 'azure';
              modelUsed = tutorModel;
              realUsage = await this.streamTutorResponses(
                input.messages,
                input.options,
                trackingObserver,
                (tokens) => { realUsage = tokens; },
              );
              return;
            } catch (err: any) {
              this.logger.warn(
                `Azure tutor responses-api stream (${tutorModel}) failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to chat-completions chain`,
              );
              // If luna already emitted partial data, don't fallback — emit error to avoid garbled output
              if (chunksEmitted) {
                observer.next({ data: '\n\n[Connection interrupted. Please try again.]', done: true });
                logStreamUsage(false);
                observer.complete();
                return;
              }
            }
          }

          // Tutor chat streams from Azure gpt-6-luna first (same reasoning as
          // complete()); Groq free tier is the streaming fallback.
          if (!hasImages && tutorModel) {
            try {
              provider = 'azure';
              modelUsed = tutorModel;
              await this.streamAzure(input.messages, input.options, trackingObserver, tutorModel);
              return;
            } catch (err: any) {
              this.logger.warn(
                `Azure tutor stream (${tutorModel}) failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Groq`,
              );
              // If luna already emitted partial data, don't fallback — emit error to avoid garbled output
              if (chunksEmitted) {
                observer.next({ data: '\n\n[Connection interrupted. Please try again.]', done: true });
                logStreamUsage(false);
                observer.complete();
                return;
              }
            }
          }

          // Groq is the primary LLM for non-tutor surfaces — stream first
          if (!hasImages && this.config.get<string>('GROQ_API_KEY')) {
            try {
              provider = 'groq';
              modelUsed = this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';
              await this.streamGroq(input.messages, input.options, trackingObserver);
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
            await this.streamAzure(input.messages, input.options, trackingObserver);
            return;
          } catch (err: any) {
            this.logger.warn(
              `Azure streaming failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to non-streaming`,
            );
          }

          // Last resort: Azure non-streaming emitted as a single chunk
          const result = await this.callAzure(input.messages, input.options);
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
    const tutorModel = this.config.get<string>('AZURE_TUTOR_MODEL');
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
              const truncated =
                evt.response?.status === 'incomplete' ||
                evt.response?.incomplete_details?.reason === 'max_output_tokens';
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
        // Graceful close without a completed event (shouldn't happen, but an
        // unhandled 'end' would hang the observer forever).
        observer.next({ data: '', done: true });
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
    const model = hasImages ? (visionDeployment as string) : (deploymentOverride || deployment);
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
            observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
            observer.complete();
            resolve();
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            const fr = parsed.choices?.[0]?.finish_reason;
            if (typeof fr === 'string' && fr) finishReason = fr;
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
            if (data === '[DONE]') break;
            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta?.content;
              const fr = parsed.choices?.[0]?.finish_reason;
              if (typeof fr === 'string' && fr) finishReason = fr;
              if (delta) observer.next({ data: delta, done: false });
            } catch {}
          }
        }
        observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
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
            modelUsed = this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';
            await this.streamGroq(input.messages, input.options, trackingObserver);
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
  ) {
    const apiKey = this.config.get<string>('GROQ_API_KEY');
    const model = this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';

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
            observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
            observer.complete();
            resolve();
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            const fr = parsed.choices?.[0]?.finish_reason;
            if (typeof fr === 'string' && fr) finishReason = fr;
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
              observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
              observer.complete();
              resolve();
              return;
            }
            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta?.content;
              const fr = parsed.choices?.[0]?.finish_reason;
              if (typeof fr === 'string' && fr) finishReason = fr;
              if (delta) {
                observer.next({ data: delta, done: false });
              }
            } catch {}
          }
        }
        observer.next({ data: '', done: true, ...(finishReason === 'length' ? { truncated: true } : {}) });
        observer.complete();
        resolve();
      });

      stream.on('error', (err: Error) => {
        observer.error(err);
        reject(err);
      });
    });
  }

  private async callGroq(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }, modelOverride?: string) {
    const apiKey = this.config.get<string>('GROQ_API_KEY');
    const model = modelOverride || this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';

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

    const res = await axios.post('https://api.groq.com/openai/v1/chat/completions', body, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 60000,
    });

    if (!res.data?.choices?.[0]?.message?.content) {
      throw new InternalServerErrorException('Groq returned an empty response');
    }

    return res.data;
  }

  private async callAzure(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }, deploymentOverride?: string) {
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
    const model = hasImages ? (visionDeployment as string) : (deploymentOverride || deployment);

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

    if (!data?.choices?.[0]?.message?.content) {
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
}

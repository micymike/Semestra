import { BadRequestException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Observable, Observer } from 'rxjs';
import { selectStudyDenseContent } from '../common/study-content';

type AiMessage = { role: 'system' | 'user' | 'assistant'; content: unknown };

type ContentPart = { type: string };

/** True when a message carries an image_url content part (multimodal request). */
function containsImagePart(content: unknown): boolean {
  if (!Array.isArray(content)) return false;
  return content.some(
    (part) => part && typeof part === 'object' && (part as ContentPart).type === 'image_url',
  );
}

@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);

  constructor(
    private readonly config: ConfigService,
  ) {}

  async complete(input: {
    userId: string;
    messages: AiMessage[];
    action?: string;
    options?: { temperature?: number; maxTokens?: number };
  }) {
    if (!input.messages?.length) throw new BadRequestException('AI messages are required');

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

    // Text requests go to Groq first (cheaper/faster); Azure is the fallback.
    // Vision must use Azure — Groq's text models can't take image_url parts.
    const hasImages = messages.some((m) => containsImagePart(m.content));
    if (!hasImages && this.config.get<string>('GROQ_API_KEY')) {
      try {
        return await this.callGroq(messages, input.options);
      } catch (err: any) {
        this.logger.warn(
          `Groq call failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure`,
        );
      }
    }

    return this.callAzure(messages, input.options);
  }

  /**
   * Streaming essay generation — returns an Observable that emits SSE-style
   * chunks as the model generates text. Falls back to non-streaming if the
   * provider doesn't support streaming.
   */
  completeEssay(input: {
    userId: string;
    messages: AiMessage[];
    options?: { temperature?: number; maxTokens?: number };
  }): Observable<{ data: string; done: boolean }> {
    if (!input.messages?.length) throw new BadRequestException('AI messages are required');

    return new Observable((observer: Observer<{ data: string; done: boolean }>) => {
      void (async () => {
        try {
          const hasImages = input.messages.some((m) => containsImagePart(m.content));

        // Try streaming with Groq first (supports streaming natively)
        if (!hasImages && this.config.get<string>('GROQ_API_KEY')) {
          try {
            await this.streamGroq(input.messages, input.options, observer);
            return;
          } catch (err: any) {
            this.logger.warn(
              `Groq streaming failed (${err?.response?.status ?? err?.message ?? 'error'}); falling back to Azure`,
            );
          }
        }

        // Fallback: Azure non-streaming (we'll emit it as a single chunk)
        const result = await this.callAzure(input.messages, input.options);
        const content = result?.choices?.[0]?.message?.content ?? '';
        observer.next({ data: content, done: true });
        observer.complete();
        } catch (err) {
          observer.error(err);
        }
      })();
    });
  }

  private async streamGroq(
    messages: AiMessage[],
    options: { temperature?: number; maxTokens?: number } | undefined,
    observer: Observer<{ data: string; done: boolean }>,
  ) {
    const apiKey = this.config.get<string>('GROQ_API_KEY');
    const model = this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';

    const isGptOss = /^openai\/gpt-oss/i.test(model);
    const body: Record<string, unknown> = {
      model,
      messages,
      max_completion_tokens: Math.min(options?.maxTokens ?? 16000, 16000),
      stream: true,
    };
    if (isGptOss) {
      body.reasoning_effort = 'low';
    } else {
      body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.65, 2));
    }

    const response = await axios.post('https://api.groq.com/openai/v1/chat/completions', body, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 180000, // 3 min for long essays
      responseType: 'stream',
    });

    const stream = response.data;
    let buffer = '';

    return new Promise<void>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        // Process complete SSE lines
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // Keep incomplete line in buffer

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const data = trimmed.slice(6);
          if (data === '[DONE]') {
            observer.next({ data: '', done: true });
            observer.complete();
            resolve();
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              observer.next({ data: delta, done: false });
            }
          } catch {
            // Skip malformed JSON lines
          }
        }
      });

      stream.on('end', () => {
        // Process any remaining buffer
        if (buffer.trim()) {
          const lines = buffer.split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data: ')) continue;
            const data = trimmed.slice(6);
            if (data === '[DONE]') {
              observer.next({ data: '', done: true });
              observer.complete();
              resolve();
              return;
            }
            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta?.content;
              if (delta) {
                observer.next({ data: delta, done: false });
              }
            } catch {}
          }
        }
        observer.next({ data: '', done: true });
        observer.complete();
        resolve();
      });

      stream.on('error', (err: Error) => {
        observer.error(err);
        reject(err);
      });
    });
  }

  private async callGroq(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }) {
    const apiKey = this.config.get<string>('GROQ_API_KEY');
    const model = this.config.get<string>('GROQ_MODEL') || 'openai/gpt-oss-120b';

    const isGptOss = /^openai\/gpt-oss/i.test(model);
    const body: Record<string, unknown> = {
      model,
      messages,
      max_completion_tokens: Math.min(options?.maxTokens ?? 1000, 4096),
    };
    // gpt-oss are reasoning models: they reject a custom temperature and, by
    // default, spend most of the token budget on hidden reasoning (slow, and it
    // eats the free tier's TPM). Keep reasoning minimal.
    if (isGptOss) {
      body.reasoning_effort = 'low';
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

  private async callAzure(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }) {
    const apiKey = this.config.get<string>('AZURE_API_KEY') || this.config.get<string>('EXPO_PUBLIC_AZURE_API_KEY');
    const baseUrl = this.config.get<string>('AZURE_BASE_URL') || this.config.get<string>('EXPO_PUBLIC_AZURE_BASE_URL');
    const deployment = this.config.get<string>('AZURE_DEPLOYMENT_NAME') || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME');
    const visionDeployment =
      this.config.get<string>('AZURE_VISION_DEPLOYMENT_NAME') ||
      this.config.get<string>('EXPO_PUBLIC_AZURE_VISION_DEPLOYMENT_NAME');
    if (!apiKey || !baseUrl || !deployment) {
      throw new InternalServerErrorException('Azure OpenAI configuration is incomplete');
    }

    // Image requests must go to a multimodal deployment. A text-only model
    // (e.g. DeepSeek-V3.2) can't see the image and would fabricate an answer
    // from the prompt text alone, so fail loudly instead of returning garbage.
    const hasImages = messages.some((m) => containsImagePart(m.content));
    if (hasImages && !visionDeployment) {
      throw new InternalServerErrorException(
        'Vision requests require AZURE_VISION_DEPLOYMENT_NAME to point at a multimodal deployment (e.g. gpt-4o-mini, gpt-5-mini).',
      );
    }
    const model = hasImages ? (visionDeployment as string) : deployment;

    // GPT-5 / o-series models reject `max_tokens` and custom `temperature`
    // (only the default is supported) — they require `max_completion_tokens`.
    // Older models (DeepSeek, GPT-4o) are the opposite.
    const isNewModelFamily = /^gpt-5|^o[1-4]/i.test(model);
    const tokenLimitParam = isNewModelFamily ? 'max_completion_tokens' : 'max_tokens';

    const body: Record<string, unknown> = {
      model,
      messages,
      [tokenLimitParam]: Math.min(options?.maxTokens ?? 1000, 4096),
    };
    if (!isNewModelFamily) {
      body.temperature = Math.max(0, Math.min(options?.temperature ?? 0.6, 2));
    }

    const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

    // Azure throttles (429) and hiccups (5xx/network) — retry with backoff so
    // a single rate-limit blip doesn't kill quiz/flashcard/chat generation.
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
}

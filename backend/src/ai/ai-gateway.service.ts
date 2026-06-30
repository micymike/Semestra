import { BadRequestException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { SubscriptionManagerService } from '../subscriptions/subscription-manager.service';

type AiMessage = { role: 'system' | 'user' | 'assistant'; content: unknown };

@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly subscriptionManager: SubscriptionManagerService,
  ) {}

  async complete(input: {
    userId: string;
    messages: AiMessage[];
    action?: string;
    options?: { temperature?: number; maxTokens?: number };
  }) {
    if (!input.messages?.length) throw new BadRequestException('AI messages are required');

    // Server-side credit consumption keeps clients from bypassing paid AI limits.
    await this.subscriptionManager.consumeAiCredit(input.userId, input.action || 'ai_chat');

    return this.callGroq(input.messages, input.options).catch(async (groqError) => {
      this.logger.warn(`Groq failed, trying OpenRouter: ${groqError?.message || groqError}`);
      return this.callOpenRouter(input.messages, input.options);
    });
  }

  private async callGroq(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }) {
    const apiKey = this.config.get<string>('GROQ_API_KEY');
    if (!apiKey) throw new InternalServerErrorException('GROQ_API_KEY is not configured');

    const hasVisionContent = messages.some((message) => Array.isArray(message.content));
    const model = hasVisionContent
      ? 'meta-llama/llama-4-scout-17b-16e-instruct'
      : 'llama-3.3-70b-versatile';

    const { data } = await axios.post(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        model,
        messages,
        temperature: Math.max(0, Math.min(options?.temperature ?? 0.6, 2)),
        max_tokens: Math.min(options?.maxTokens ?? 1000, 4096),
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 45000,
      },
    );

    if (!data?.choices?.[0]?.message?.content) {
      throw new InternalServerErrorException('Groq returned an empty response');
    }

    return data;
  }

  private async callOpenRouter(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }) {
    const apiKey = this.config.get<string>('OPENROUTER_API_KEY');
    if (!apiKey) throw new InternalServerErrorException('OPENROUTER_API_KEY is not configured');

    const textOnlyMessages = messages.map((message) => ({
      role: message.role,
      content: Array.isArray(message.content)
        ? message.content
            .map((part: any) => part?.text || '[Image omitted: vision fallback unavailable]')
            .join('\n')
        : message.content,
    }));

    const { data } = await axios.post(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        model: 'openrouter/free',
        messages: textOnlyMessages,
        temperature: Math.max(0, Math.min(options?.temperature ?? 0.6, 2)),
        max_tokens: Math.min(options?.maxTokens ?? 1000, 4096),
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://semestra.app',
          'X-Title': 'Semestra',
        },
        timeout: 45000,
      },
    );

    if (!data?.choices?.[0]?.message?.content) {
      throw new InternalServerErrorException('OpenRouter returned an empty response');
    }

    return data;
  }
}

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

    return this.callAzure(input.messages, input.options);
  }

  private async callAzure(messages: AiMessage[], options?: { temperature?: number; maxTokens?: number }) {
    const apiKey = this.config.get<string>('AZURE_API_KEY') || this.config.get<string>('EXPO_PUBLIC_AZURE_API_KEY');
    const baseUrl = this.config.get<string>('AZURE_BASE_URL') || this.config.get<string>('EXPO_PUBLIC_AZURE_BASE_URL');
    const deployment = this.config.get<string>('AZURE_DEPLOYMENT_NAME') || this.config.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME');
    if (!apiKey || !baseUrl || !deployment) {
      throw new InternalServerErrorException('Azure OpenAI configuration is incomplete');
    }

    const { data } = await axios.post(
      `${baseUrl.replace(/\/$/, '')}/chat/completions`,
      {
        model: deployment,
        messages,
        temperature: Math.max(0, Math.min(options?.temperature ?? 0.6, 2)),
        max_tokens: Math.min(options?.maxTokens ?? 1000, 4096),
      },
      {
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
        timeout: 45000,
      },
    );

    if (!data?.choices?.[0]?.message?.content) {
      throw new InternalServerErrorException('Azure OpenAI returned an empty response');
    }

    return data;
  }
}

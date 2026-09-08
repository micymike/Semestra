import { BadRequestException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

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
    return this.callAzure(input.messages, input.options);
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

    const { data } = await axios.post(
      `${baseUrl.replace(/\/$/, '')}/chat/completions`,
      body,
      {
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
        timeout: 45000,
      },
    );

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

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { RedisService } from '../common/redis/redis.service';

const MAX_TOPICS = 8;
// Topic suggestion is one cheap call, but cap bursts anyway.
const MAX_SUGGEST_PER_WINDOW = 10;

function parseTopics(raw: string, count: number): string[] {
  const out: string[] = [];
  const push = (t: string) => {
    const clean = t.replace(/^[\d\-\*\.)\s\[]+/, '').trim().slice(0, 120);
    if (clean.length > 2 && !out.includes(clean)) out.push(clean);
  };
  try {
    const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const parsed = JSON.parse((fence ? fence[1] : raw).trim());
    const arr = Array.isArray(parsed) ? parsed : parsed?.topics;
    if (Array.isArray(arr)) for (const t of arr) if (typeof t === 'string') push(t);
  } catch {
    // Fall through to line-splitting below.
  }
  if (out.length === 0) {
    for (const line of raw.split('\n')) push(line);
  }
  return out.slice(0, count);
}

@Injectable()
export class DiagnosticService {
  constructor(
    private readonly gateway: AiGatewayService,
    private readonly redis: RedisService,
  ) {}

  async suggestTopics(userId: string, unitName: string, count = 6): Promise<{ topics: string[] }> {
    const clean = (unitName || '').trim().slice(0, 200);
    if (clean.length < 2) throw new BadRequestException('Tell me which unit to diagnose.');
    const n = Math.min(Math.max(Number(count) || 6, 2), MAX_TOPICS);

    const rlCount = await this.redis.incrementRateLimit(`diagnostic-topics:${userId}`);
    if (rlCount > MAX_SUGGEST_PER_WINDOW) {
      throw new HttpException(
        'Too many requests. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const result = await this.gateway.complete({
      userId,
      messages: [
        {
          role: 'system',
          content:
            'You plan diagnostics for university courses. Reply with ONLY a JSON array of strings — no markdown, no explanation.',
        },
        {
          role: 'user',
          content: `List the ${n} most exam-relevant subtopics of this university unit, from foundational to advanced. Each must be short (2-6 words). Unit: "${clean}"`,
        },
      ],
      action: 'diagnostic_topics',
      feature: 'diagnostic',
    });
    const topics = parseTopics(result?.choices?.[0]?.message?.content || '', n);
    if (topics.length === 0) {
      throw new BadRequestException('Could not break this unit into topics. Try the full unit name.');
    }
    return { topics };
  }
}

/**
 * planner.service.ts — Stage A: content planning (LLM call).
 *
 * Calls the model for a STRICT JSON deck spec, validates with Zod, and
 * retries ONCE with the validation errors fed back. Either returns a valid
 * DeckSpec or throws a PlannnerError the service maps to a 502.
 */
import { Injectable, Logger } from '@nestjs/common';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { buildPlanUserPrompt, buildRetryUserPrompt, PlanRequest, SLIDE_SYSTEM_PROMPT } from './prompts';
import { validateDeckSpec, DeckSpec } from './slide-spec';
import { SLIDES_CONFIG } from './slides.config';

export class PlannerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlannerError';
  }
}

type GatewayCall = (messages: Array<{ role: string; content: unknown }>) => Promise<any>;

function contentOf(response: any): string {
  if (typeof response === 'string') return response;
  return (
    response?.choices?.[0]?.message?.content ??
    response?.content ??
    ''
  );
}

/**
 * Pure planning loop (no Nest DI) — unit-testable with a stubbed gateway.
 * maxTokens should fit ~700 tokens/slide + theme overhead.
 */
export async function planDeckWithRetry(
  callGateway: GatewayCall,
  req: PlanRequest,
  maxTokens: number,
): Promise<DeckSpec> {
  const first = await callGateway([
    { role: 'system', content: SLIDE_SYSTEM_PROMPT },
    { role: 'user', content: buildPlanUserPrompt(req) },
  ]);
  const firstText = contentOf(first);
  const firstCheck = validateDeckSpec(firstText);
  if (firstCheck.ok && firstCheck.deck) return firstCheck.deck;

  const retry = await callGateway([
    { role: 'system', content: SLIDE_SYSTEM_PROMPT },
    { role: 'user', content: buildPlanUserPrompt(req) },
    { role: 'assistant', content: firstText.slice(0, 16000) },
    { role: 'user', content: buildRetryUserPrompt(firstCheck.errors) },
  ]);
  const retryCheck = validateDeckSpec(contentOf(retry));
  if (retryCheck.ok && retryCheck.deck) return retryCheck.deck;

  throw new PlannerError(
    `Deck planning failed validation twice: ${retryCheck.errors.slice(0, 5).join(' | ')}`,
  );
}

@Injectable()
export class PlannerService {
  private readonly logger = new Logger(PlannerService.name);

  constructor(private readonly gateway: AiGatewayService) {}

  async plan(userId: string, req: PlanRequest): Promise<DeckSpec> {
    const maxTokens = Math.min(
      SLIDES_CONFIG.maxPlanTokens,
      Math.max(2000, req.slideCount * SLIDES_CONFIG.tokensPerSlide + 1200),
    );
    try {
      return await planDeckWithRetry(
        (messages) =>
          this.gateway.complete({
            userId,
            messages: messages as Array<{ role: 'system' | 'user' | 'assistant'; content: unknown }>,
            action: 'slides_planner',
            feature: 'slides',
            options: { temperature: SLIDES_CONFIG.planTemperature, maxTokens },
          }),
        req,
        maxTokens,
      );
    } catch (e: any) {
      if (e instanceof PlannerError) throw e;
      this.logger.error(`Planner gateway call failed: ${e?.message || e}`);
      throw new PlannerError('Slide planning service unavailable. Please try again.');
    }
  }
}

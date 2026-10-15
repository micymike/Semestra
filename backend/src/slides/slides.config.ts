/**
 * slides.config.ts — deck size limits, timeouts, and error-handling knobs.
 * Env-overridable; every value has a safe default so the endpoint works
 * with zero configuration in development.
 */

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw === '1' || raw.toLowerCase() === 'true';
}

export const SLIDES_CONFIG = {
  /** Slide-count bounds enforced on the request. */
  minSlides: num('SLIDES_MIN', 3),
  maxSlides: num('SLIDES_MAX', 12),
  defaultSlides: num('SLIDES_DEFAULT', 6),
  /** Planning LLM budget. */
  maxPlanTokens: num('SLIDES_PLAN_MAX_TOKENS', 8000),
  tokensPerSlide: num('SLIDES_TOKENS_PER_SLIDE', 700),
  planTemperature: 0.2,
  /** QA loop. */
  maxQaIterations: num('SLIDES_QA_ITERATIONS', 2),
  sofficeTimeoutMs: num('SLIDES_SOFFICE_TIMEOUT_MS', 120000),
  visionTimeoutMs: num('SLIDES_VISION_TIMEOUT_MS', 60000),
  /** When true, missing soffice/pdftoppm fails the request instead of
      shipping after structural QA only. Default ships (classroom-first). */
  requireVisualQa: bool('SLIDES_REQUIRE_VISUAL_QA', false),
  /** Fallback when the full renderer throws: single-column typographic deck. */
  simpleLayoutFallback: bool('SLIDES_SIMPLE_FALLBACK', true),
  /** R2 key prefix for finished decks. */
  r2Prefix: process.env.SLIDES_R2_PREFIX || 'slides',
} as const;

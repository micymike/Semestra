/**
 * Pricing for `ai_usage_logs.estimated_cost_kes`.
 *
 * Rates are USD per 1M tokens (input / output) for each deployment the gateway
 * can reach. Matching is a case-insensitive substring test against the model
 * name the provider returns — which for Azure is the deployment name — so
 * swapping the deployment in .env only needs a matching row here. Anything
 * missing falls back to FALLBACK rates and warns once, so a newly deployed
 * model can never silently log KES 0.
 *
 * Groq's gpt-oss models run on the free tier and Redis cache hits never reach
 * a provider, so both are logged at KES 0.
 */

interface ModelRate {
  /** Case-insensitive substring of the model/deployment name. Order matters:
   *  more specific patterns must sit above shorter ones (gpt-4o-mini before gpt-4o). */
  match: string;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  /** Discounted rate for input tokens served from the provider's cache.
   *  Optional — when absent, cached input bills at the full input rate. */
  cachedInputUsdPerMillion?: number;
}

const MODEL_RATES: ModelRate[] = [
  // ── Azure AI Foundry — text chat (EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME) ──────
  { match: 'deepseek-v4-flash', inputUsdPerMillion: 0.19, outputUsdPerMillion: 0.51 },
  { match: 'deepseek-v3.2', inputUsdPerMillion: 0.58, outputUsdPerMillion: 1.68 },

  // ── Azure AI Foundry — AI tutor (AZURE_TUTOR_MODEL) ─────────────────────
  // GPT-6 Luna, Global Standard SHORT-context rates ($0.10/$0.01 cached/
  // $0.125 cache-write/$0.50 out per 1M) — tutor requests never exceed the
  // 272K short-context threshold. Cache WRITES ($0.125) aren't billable from
  // what providers surface, so they stay unpriced (slight underestimate).
  // Long-context ($0.20/$0.75) not applicable.
  { match: 'gpt-6-luna', inputUsdPerMillion: 0.10, cachedInputUsdPerMillion: 0.01, outputUsdPerMillion: 0.5 },

  // ── Azure AI Foundry — vision / OCR (AZURE_VISION_DEPLOYMENT_NAME) ──────
  // Oct 10: gpt-5-nano verified for OCR on prod files (1,292 clean chars off
  // a Zoology screenshot). Reasoning eats ~3k tokens/call — budgets for the
  // gpt-5 family live with the callers (10k), not here.
  { match: 'gpt-5-nano', inputUsdPerMillion: 0.05, outputUsdPerMillion: 0.4 },
  { match: 'gpt-5-mini', inputUsdPerMillion: 0.25, outputUsdPerMillion: 2.0 },
  { match: 'gpt-4o-mini', inputUsdPerMillion: 0.15, outputUsdPerMillion: 0.6 },
  { match: 'gpt-4o', inputUsdPerMillion: 2.5, outputUsdPerMillion: 10.0 },

  // ── Google AI Studio — TTS (GEMINI_TTS_MODEL) ───────────────────────────
  // Gemini 2.5 Flash Preview TTS: $0.50 / $10.00 per 1M tokens. Audio bills
  // ~25 tokens/sec, so a 5-min overview ≈ 7,500 output tokens ≈ $0.076.
  { match: 'flash-preview-tts', inputUsdPerMillion: 0.5, outputUsdPerMillion: 10.0 },
  { match: 'flash-lite-tts', inputUsdPerMillion: 0.3, outputUsdPerMillion: 6.0 },

  // ── Azure embeddings (AZURE_EMBEDDING_DEPLOYMENT) — input tokens only ─────
  { match: 'text-embedding-3-large', inputUsdPerMillion: 0.13, outputUsdPerMillion: 0 },
  { match: 'text-embedding-3-small', inputUsdPerMillion: 0.02, outputUsdPerMillion: 0 },

  // ── Azure AI Foundry — Anthropic (ANTHROPIC_BASE_URL) ───────────────────
  // Claude Haiku 5-5, SHORT prompts (under 100K tokens): input $0.10, output
  // $0.50, cache read $0.01 per 1M. The over-100K tier bills higher, but tutor
  // requests never approach 100K input, so only this tier is priced. Cache
  // writes are unpriced (see note above).
  { match: 'claude-haiku-5-5', inputUsdPerMillion: 0.10, cachedInputUsdPerMillion: 0.01, outputUsdPerMillion: 0.5 },
];

/**
 * Rate for deployments with no row above: the flat 0.14 USD/1M the gateway
 * used to charge against total tokens (kept so historical rows stay comparable).
 */
const FALLBACK: ModelRate = {
  match: 'fallback',
  inputUsdPerMillion: 0.14,
  outputUsdPerMillion: 0.14,
};

/** Providers that cost nothing: Groq free tier, Redis cache hits. */
const FREE_PROVIDERS = new Set(['groq', 'cache']);

/** One warning per unknown model instead of one per request. */
const warnedModels = new Set<string>();

function rateFor(model: string): ModelRate {
  const key = (model || '').toLowerCase();
  const found = MODEL_RATES.find((rate) => key.includes(rate.match));
  if (found) return found;
  if (model && !warnedModels.has(model)) {
    warnedModels.add(model);
    console.warn(
      `[pricing] No rate for model "${model}" — charging the ` +
        `${FALLBACK.inputUsdPerMillion} USD/1M fallback. ` +
        'Add a row to backend/src/ai/model-pricing.ts.',
    );
  }
  return FALLBACK;
}

/** KES per USD for `estimated_cost_kes`. Override with USD_KES_RATE in .env. */
function usdToKesRate(): number {
  const raw = Number(process.env.USD_KES_RATE);
  return Number.isFinite(raw) && raw > 0 ? raw : 150;
}

/**
 * Estimated cost in KES for one AI call. Input and output tokens are priced
 * separately — output is materially more expensive than input on every model
 * we run, so a blended rate (the old totalTokens × 0.14) skews the dashboard.
 */
export function estimateCostKes(params: {
  provider?: string | null;
  model?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  /** Input tokens served from the provider's cache (billed at the cached rate). */
  cachedTokens?: number;
}): number {
  const inputTokens = params.inputTokens || 0;
  const outputTokens = params.outputTokens || 0;
  if (inputTokens <= 0 && outputTokens <= 0) return 0;

  const provider = (params.provider || '').toLowerCase();
  if (FREE_PROVIDERS.has(provider)) return 0;

  const rate = rateFor(params.model || '');
  const cachedTokens = Math.min(params.cachedTokens || 0, inputTokens);
  const billableInput = inputTokens - cachedTokens;
  const cachedRateUsd = rate.cachedInputUsdPerMillion ?? rate.inputUsdPerMillion;
  const usd =
    (billableInput / 1_000_000) * rate.inputUsdPerMillion +
    (cachedTokens / 1_000_000) * cachedRateUsd +
    (outputTokens / 1_000_000) * rate.outputUsdPerMillion;
  return usd * usdToKesRate();
}

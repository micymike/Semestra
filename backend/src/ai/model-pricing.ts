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
  { match: 'deepseek-v4-flash', inputUsdPerMillion: 0.19, cachedInputUsdPerMillion: 0.028, outputUsdPerMillion: 0.51 },
  { match: 'deepseek-v4.1-flash', inputUsdPerMillion: 0.30, cachedInputUsdPerMillion: 0.006, outputUsdPerMillion: 1.20 },
  { match: 'deepseek-v3.2', inputUsdPerMillion: 0.58, outputUsdPerMillion: 1.68 },

  // ── Azure AI Foundry — AI tutor (AZURE_TUTOR_MODEL) ─────────────────────
  // GPT-6 Luna, Global Standard SHORT-context rates ($0.10/$0.01 cached/
  // $0.125 cache-write/$0.50 out per 1M) — tutor requests never exceed the
  // 272K short-context threshold. Cache WRITES ($0.125) aren't billable from
  // what providers surface, so they stay unpriced (slight underestimate).
  // Long-context ($0.20/$0.75) not applicable.
  { match: 'gpt-6-luna', inputUsdPerMillion: 0.10, cachedInputUsdPerMillion: 0.01, outputUsdPerMillion: 0.5 },
  { match: 'gpt-6-luna-long', inputUsdPerMillion: 0.20, cachedInputUsdPerMillion: 0.02, outputUsdPerMillion: 0.75 },

  // ── Azure AI Foundry — vision / OCR (AZURE_VISION_DEPLOYMENT_NAME) ──────
  // Oct 10: gpt-5-nano verified for OCR on prod files (1,292 clean chars off
  // a Zoology screenshot). Reasoning eats ~3k tokens/call — budgets for the
  // gpt-5 family live with the callers (10k), not here.
  { match: 'gpt-5-nano', inputUsdPerMillion: 0.05, cachedInputUsdPerMillion: 0.005, outputUsdPerMillion: 0.4 },
  // NOTE: gpt-4.1-mini must sit ABOVE gpt-4o-mini — 'gpt-4.1-mini-2' is a
  // second deployment label for the SAME model (quota/failover pair), same $0.40/$1.60 rate.
  { match: 'gpt-4.1-mini', inputUsdPerMillion: 0.40, cachedInputUsdPerMillion: 0.10, outputUsdPerMillion: 1.6 },
  { match: 'gpt-5-mini', inputUsdPerMillion: 0.25, cachedInputUsdPerMillion: 0.025, outputUsdPerMillion: 2.0 },
  { match: 'gpt-4o-mini', inputUsdPerMillion: 0.15, cachedInputUsdPerMillion: 0.075, outputUsdPerMillion: 0.6 },
  { match: 'gpt-4o', inputUsdPerMillion: 2.5, cachedInputUsdPerMillion: 1.25, outputUsdPerMillion: 10.0 },

  // ── Google AI Studio — TTS (GEMINI_TTS_MODEL) ───────────────────────────
  // Gemini 2.5 Flash Preview TTS: $0.50 / $10.00 per 1M tokens. Audio bills
  // ~25 tokens/sec, so a 5-min overview ≈ 7,500 output tokens ≈ $0.076.
  { match: 'flash-preview-tts', inputUsdPerMillion: 0.5, outputUsdPerMillion: 10.0 },
  // NOTE (Nov 2026): 2.5-lite bills $0.50/$10.00 like flash-preview; the old
  // 0.30/6.0 conflated it with 3.8-lite ($0.50/$6.00 thru Dec 31 2026).
  // ALSO: gemini-2.5-flash-preview-tts shuts down Nov 17, 2026 — migrate
  // GEMINI_TTS_MODEL to a 3.x model before then.
  { match: 'flash-lite-tts', inputUsdPerMillion: 0.5, outputUsdPerMillion: 10.0 },
  { match: 'flash-lite-3.8-tts', inputUsdPerMillion: 0.5, outputUsdPerMillion: 6.0 },

  // ── Azure embeddings (AZURE_EMBEDDING_DEPLOYMENT) — input tokens only ─────
  // Azure bills OpenAI-direct +10%: $0.143 / $0.022 per 1M (not 0.13 / 0.02).
  { match: 'text-embedding-3-large', inputUsdPerMillion: 0.143, outputUsdPerMillion: 0 },
  { match: 'text-embedding-3-small', inputUsdPerMillion: 0.022, outputUsdPerMillion: 0 },

  // ── Azure AI Foundry — Anthropic (ANTHROPIC_BASE_URL) ───────────────────
  // Claude Haiku 5-5, SHORT prompts (under 100K tokens): input $0.10, output
  // $0.50, cache read $0.01 per 1M. The over-100K tier bills higher, but tutor
  // requests never approach 100K input, so only this tier is priced. Cache
  // writes are unpriced (see note above).
  { match: 'claude-haiku-5-5', inputUsdPerMillion: 0.10, cachedInputUsdPerMillion: 0.01, outputUsdPerMillion: 0.5 },
  { match: 'claude-haiku-5-5-long', inputUsdPerMillion: 0.50, cachedInputUsdPerMillion: 0.05, outputUsdPerMillion: 2.5 },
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
  // Longest match wins: '-long' tier rows must beat their short-context
  // parents ('gpt-6-luna-long' contains 'gpt-6-luna').
  let found: ModelRate | null = null;
  for (const rate of MODEL_RATES) {
    if (key.includes(rate.match) && (!found || rate.match.length > found.match.length)) {
      found = rate;
    }
  }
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

/**
 * Azure Neural TTS (standard voices: Jenny, Guy, Andrew, Rafiki…) bills
 * PER CHARACTER ($15/1M chars incl. spaces), not per token — token math
 * undercounts a 10-min episode ~100x. Pass the raw character count
 * (SSML markup included: Azure bills the tags too).
 */
export const AZURE_TTS_USD_PER_MILLION_CHARS = 15;

export function estimateTtsCostKes(params: {
  chars: number;
}): number {
  const chars = Math.max(0, params.chars || 0);
  if (!chars) return 0;
  return (chars / 1_000_000) * AZURE_TTS_USD_PER_MILLION_CHARS * usdToKesRate();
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

  // Long-context cliffs: Luna bills the long tier past 272K input tokens,
  // Haiku 5-5 past 100K prompt tokens (5x). Tutor traffic never approaches
  // either, but a pasted-textbook turn could — price what actually billed.
  let modelKey = params.model || '';
  const key = modelKey.toLowerCase();
  if (key.includes('gpt-6-luna') && !key.includes('-long') && inputTokens > 272000) {
    modelKey = modelKey + '-long';
  } else if (key.includes('claude-haiku') && !key.includes('-long') && inputTokens > 100000) {
    modelKey = modelKey + '-long';
  }
  const rate = rateFor(modelKey);
  const cachedTokens = Math.min(params.cachedTokens || 0, inputTokens);
  const billableInput = inputTokens - cachedTokens;
  const cachedRateUsd = rate.cachedInputUsdPerMillion ?? rate.inputUsdPerMillion;
  const usd =
    (billableInput / 1_000_000) * rate.inputUsdPerMillion +
    (cachedTokens / 1_000_000) * cachedRateUsd +
    (outputTokens / 1_000_000) * rate.outputUsdPerMillion;
  return usd * usdToKesRate();
}

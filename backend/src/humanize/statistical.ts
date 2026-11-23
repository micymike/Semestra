/**
 * Real perplexity / burstiness signal from a small local language model.
 *
 * One forward pass over the whole token sequence gives per-position log-probs
 * (causal LM property — no T sequential calls needed):
 *   perplexity  = exp(mean NLL)            — how "surprised" the model is
 *   burstiness  = CV of per-sentence mean NLL — how much surprise varies
 *
 * Model: GPT-2 (124M) ONNX + a pure-TS GPT-2 BPE tokenizer. Small enough for
 * CPU, no GPU needed, no data ever leaves the server.
 *
 * This module is strictly optional: if `onnxruntime-node`, `gpt-tokenizer`,
 * or the model files are missing, `scoreText` returns null and the fusion
 * layer re-weights the remaining signals. Nothing throws at import time or
 * at boot — the first call attempts a lazy load, caches the outcome, and
 * never retries a failed load within the process lifetime.
 *
 * Model layout (override with HUMANIZE_MODEL_DIR):
 *   $HUMANIZE_MODEL_DIR/model.onnx
 *   (tokenizer is bundled in code via gpt-tokenizer — same GPT-2 BPE)
 * Download once, e.g.: Xenova/gpt-2 ONNX from Hugging Face.
 */

export interface StatisticalResult {
  /** 0..1 AI-likeness from perplexity (lower ppl = more machine-like). */
  score: number;
  perplexity: number;
  /** CV of per-sentence mean NLL (higher = more human-like rhythm). */
  burstiness: number;
  tokens: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

let loadAttempted = false;

interface OrtSession {
  run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: unknown; dims: number[] }>>;
}
interface OrtModule {
  InferenceSession: {
    create: (modelPath: string, options?: unknown) => Promise<OrtSession>;
  };
}

let session: OrtSession | null = null;
let encodeIds: null | ((text: string) => number[]) = null;

function modelDir(): string {
  return process.env.HUMANIZE_MODEL_DIR || '/models/gpt2';
}

async function loadModel(): Promise<boolean> {
  if (loadAttempted) return session !== null;
  loadAttempted = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ort = require('onnxruntime-node') as OrtModule;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const tok = require('gpt-tokenizer') as { encode?: (text: string) => number[] } | undefined;
    if (typeof tok?.encode !== 'function') return false;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('node:path') as { join: (...parts: string[]) => string };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('node:fs') as { existsSync: (p: string) => boolean };
    const modelPath = path.join(modelDir(), 'model.onnx');
    if (!fs.existsSync(modelPath)) return false;
    const s = await ort.InferenceSession.create(modelPath, { logSeverityLevel: 3 });
    session = s;
    encodeIds = (text: string) => tok.encode(text);
    return true;
  } catch {
    session = null;
    encodeIds = null;
    return false;
  }
}

function softmaxNll(logits: Float32Array | number[], vocab: number, row: number, targetId: number): number {
  const off = row * vocab;
  let max = -Infinity;
  for (let i = 0; i < vocab; i++) {
    const v = logits[off + i] as number;
    if (v > max) max = v;
  }
  let sum = 0;
  for (let i = 0; i < vocab; i++) sum += Math.exp((logits[off + i] as number) - max);
  const logProb = (logits[off + targetId] as number) - max - Math.log(sum);
  return -logProb;
}

/** Map perplexity → 0..1 AI-likeness (log-space ramp; provisional pending calibration). */
export function perplexityToScore(ppl: number): number {
  if (!Number.isFinite(ppl) || ppl <= 0) return 0.5;
  const lo = Math.log(20); // below this: almost certainly machine-like
  const hi = Math.log(200); // above this: almost certainly human-like
  return clamp01((hi - Math.log(ppl)) / (hi - lo));
}

async function nllPerPosition(tokenIds: number[]): Promise<number[] | null> {
  if (!session || !encodeIds) return null;
  try {
    const inputIds = new BigInt64Array(tokenIds.length);
    for (let i = 0; i < tokenIds.length; i++) inputIds[i] = BigInt(tokenIds[i]);
    const attentionMask = new BigInt64Array(tokenIds.length).fill(BigInt(1));
    const out = await session.run({ input_ids: inputIds, attention_mask: attentionMask });
    const firstKey = Object.keys(out)[0];
    const logits = out[firstKey].data as Float32Array | number[];
    const vocab = out[firstKey].dims[2];
    const nlls: number[] = [];
    for (let pos = 0; pos < tokenIds.length - 1; pos++) {
      nlls.push(softmaxNll(logits, vocab, pos, tokenIds[pos + 1]));
    }
    return nlls;
  } catch {
    return null;
  }
}

function splitForBurstiness(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…])\s+(?=[A-Z0-9"“])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Score text with real model perplexity. Returns null when the model is
 * unavailable (missing files/deps) — the caller must re-weight, not zero-fill.
 */
export async function scoreText(text: string): Promise<StatisticalResult | null> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (countApproxTokens(clean) < 40) return null; // too short: NLL statistics are noise
  const ok = await loadModel();
  if (!ok || !encodeIds) return null;

  const ids = encodeIds(clean).slice(0, 2048);
  if (ids.length < 40) return null;
  const nlls = await nllPerPosition(ids);
  if (!nlls || nlls.length === 0) return null;

  const mean = nlls.reduce((a, b) => a + b, 0) / nlls.length;
  const perplexity = Math.exp(mean);

  // Burstiness: per-sentence mean NLL, then coefficient of variation.
  const sentences = splitForBurstiness(clean);
  let burstiness = 0;
  if (sentences.length >= 3) {
    const sentMeans: number[] = [];
    let offset = 0;
    for (const s of sentences) {
      const sIds = encodeIds!(s);
      const slice = nlls.slice(offset, offset + Math.max(0, sIds.length - 1));
      offset += Math.max(0, sIds.length - 1);
      if (slice.length >= 3) sentMeans.push(slice.reduce((a, b) => a + b, 0) / slice.length);
    }
    if (sentMeans.length >= 3) {
      const m = sentMeans.reduce((a, b) => a + b, 0) / sentMeans.length;
      const v = sentMeans.reduce((a, b) => a + (b - m) ** 2, 0) / sentMeans.length;
      burstiness = m > 0 ? Math.sqrt(v) / m : 0;
    }
  }

  // Low burstiness corroborates machine-likeness; high burstiness pulls human.
  // Blend: 70% perplexity score, 30% (1 - burstiness mapped).
  const pplScore = perplexityToScore(perplexity);
  const burstScore = clamp01(1 - burstiness / 0.5);
  return {
    score: clamp01(0.7 * pplScore + 0.3 * burstScore),
    perplexity,
    burstiness,
    tokens: ids.length,
  };
}

function countApproxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Test seam: pure-math mapping checks without loading any model. */
export const _testing = { perplexityToScore, softmaxNll };

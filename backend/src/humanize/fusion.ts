/**
 * Fusion: combine independent signals into one honest verdict.
 *
 * Rules that keep this trustworthy:
 * 1. Signals that abstain (null) are re-weighted out — never zero-filled.
 *    A zero-fill would silently drag scores toward "human" and hide that the
 *    detector was flying blind.
 * 2. Agreement sets the confidence. When signals disagree, the verdict says
 *    UNCERTAIN instead of picking a confident-sounding middle number.
 * 3. Every number ships with its evidence strings. A score without receipts
 *    is just a vibe.
 */

import type { JudgeVerdict } from './llm-judge';
import type { StatisticalResult } from './statistical';

export interface FusedSentenceFlag {
  index: number;
  text: string;
  reasons: string[];
  votes: number;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface FusedVerdict {
  /** 0-100 estimated % AI-generated. */
  score: number;
  /** Human-readable band. */
  band: 'likely_human' | 'mixed_or_uncertain' | 'likely_ai_assisted' | 'likely_ai';
  label: string;
  confidence: ConfidenceLevel;
  /** Why this confidence (agreement state). */
  confidenceNote: string;
  /** Per-signal contributions actually used. */
  contributions: { signal: string; score: number; weight: number }[];
  evidence: string[];
  sentenceFlags: FusedSentenceFlag[];
  model: string;
}

export const BANDS = {
  likely_human: { max: 15, label: 'Reads as human-written' },
  mixed_or_uncertain: { max: 40, label: 'Mixed or uncertain — some machine-like passages' },
  likely_ai_assisted: { max: 70, label: 'Likely AI-assisted — substantial machine-like writing' },
  likely_ai: { max: 100, label: 'Likely AI-generated — reads strongly machine-made' },
} as const;

export function bandFor(score: number): FusedVerdict['band'] {
  if (score < 15) return 'likely_human';
  if (score < 40) return 'mixed_or_uncertain';
  if (score < 70) return 'likely_ai_assisted';
  return 'likely_ai';
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function fuse(params: {
  judge: JudgeVerdict;
  statistical: StatisticalResult | null;
  linguisticScore: number | null;
  linguisticEvidence: string[];
  linguisticSentenceFlags: { index: number; reasons: string[] }[];
  sentenceTexts: string[];
  model: string;
}): FusedVerdict {
  const parts: { signal: string; score: number; weight: number }[] = [
    // Aggressive preset (Nov 27): deterministic signals carry more weight so
    // the verdict leans on measurable style tells, not just the judge's word.
    { signal: 'llm_judge', score: params.judge.score, weight: 0.5 },
  ];
  if (params.statistical) {
    parts.push({ signal: 'perplexity_model', score: params.statistical.score * 100, weight: 0.25 });
  }
  if (params.linguisticScore !== null) {
    parts.push({ signal: 'linguistics', score: params.linguisticScore * 100, weight: 0.25 });
  }
  const totalW = parts.reduce((a, p) => a + p.weight, 0);
  const score = Math.round(parts.reduce((a, p) => a + p.score * p.weight, 0) / totalW * 10) / 10;

  // Agreement across present signals drives confidence — not the score value.
  const values = parts.map((p) => p.score);
  const spread = Math.max(...values) - Math.min(...values);
  let confidence: ConfidenceLevel;
  let confidenceNote: string;
  if (parts.length === 1) {
    confidence = 'low';
    confidenceNote = 'Only one signal could score this text — treat as a rough hint.';
  } else if (spread <= 18) {
    confidence = 'high';
    confidenceNote = 'Independent signals agree with each other.';
  } else if (spread <= 35) {
    confidence = 'medium';
    confidenceNote = 'Signals partly agree — read the evidence, not just the number.';
  } else {
    confidence = 'low';
    confidenceNote = 'Signals disagree sharply — this verdict is uncertain. Human review needed; do not act on the number alone.';
  }
  // Judge self-reported uncertainty caps overall confidence.
  if (params.judge.confidence < 0.4 && confidence === 'high') {
    confidence = 'medium';
    confidenceNote = 'Independent signals agree, but the text is short, technical, or translation-like — confidence capped.';
  }

  // Merge sentence flags: judge votes first, linguistic tells appended.
  const merged = new Map<number, { reasons: string[]; votes: number }>();
  for (const f of params.judge.flags) {
    merged.set(f.sentence, { reasons: [`Judge (${f.votes}/3 samples): ${f.reason}`], votes: f.votes });
  }
  for (const f of params.linguisticSentenceFlags) {
    const entry = merged.get(f.index) || { reasons: [], votes: 0 };
    entry.reasons.push(...f.reasons.map((r) => `Style: ${r}`));
    entry.votes += 1;
    merged.set(f.index, entry);
  }
  const sentenceFlags: FusedSentenceFlag[] = [...merged.entries()]
    .filter(([i]) => i >= 0 && i < params.sentenceTexts.length)
    .map(([index, v]) => ({ index, text: params.sentenceTexts[index], reasons: v.reasons, votes: v.votes }))
    .sort((a, b) => b.votes - a.votes || a.index - b.index)
    .slice(0, 8);

  const evidence: string[] = [
    ...params.judge.tells.map((t) => `Judge: ${t}`),
    ...params.linguisticEvidence.map((e) => `Style: ${e}`),
  ];
  if (params.statistical) {
    evidence.unshift(
      `Model perplexity ${params.statistical.perplexity.toFixed(1)} across ${params.statistical.tokens} tokens (lower = more predictable).`,
    );
  }
  evidence.push(`Band thresholds: <15 human · 15–40 mixed · 40–70 assisted · ≥70 AI. These cutoffs are provisional — see CALIBRATION.md.`);

  const band = bandFor(score);
  return {
    score: clamp(score, 0, 100),
    band,
    label: BANDS[band].label,
    confidence,
    confidenceNote,
    contributions: parts,
    evidence: evidence.slice(0, 12),
    sentenceFlags,
    model: params.model,
  };
}

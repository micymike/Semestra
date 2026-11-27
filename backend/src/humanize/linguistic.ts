/**
 * Deterministic linguistic signals for AI-generated-text estimation.
 *
 * These are pure functions (no model, no network): fast, explainable, and
 * fully unit-tested. Each signal returns an AI-likeness score in [0, 1]
 * (higher = more machine-like) plus human-readable evidence strings.
 * A score of `null` means "abstain" — the text is too short for this signal
 * to say anything, and the fusion layer must ignore it rather than treat it
 * as 0. Abstaining beats guessing: this is where false positives are born.
 */

export interface LinguisticSignal {
  name: string;
  /** 0..1 AI-likeness, or null when the text is too short to judge. */
  score: number | null;
  weight: number;
  evidence: string[];
}

export interface SentenceSpan {
  index: number;
  text: string;
  words: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Split into sentences. Handles common abbreviations, decimals, quotes. */
export function splitSentences(text: string): SentenceSpan[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const abbrev = /^(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|Fig|Eq|al|No|pp?|Vol|Ch|Sec)\.?$/i;
  const parts = cleaned.split(/(?<=[.!?…]["'”’)\]]*)\s+(?=[A-Z0-9"'“‘(\[])/);
  const out: SentenceSpan[] = [];
  let buf = '';
  for (const part of parts) {
    const chunk = (buf ? buf + ' ' : '') + part;
    const lastToken = (part.match(/(\S+)[.!?…]["'”’)\]]*$/) || [])[1] || '';
    if (abbrev.test(lastToken) && !/[!?…]$/.test(part)) {
      buf = chunk; // abbreviation, not a sentence end — keep accumulating
      continue;
    }
    buf = '';
    const words = countWords(chunk);
    if (words > 0) out.push({ index: out.length, text: chunk.trim(), words });
  }
  if (buf.trim() && countWords(buf) > 0) {
    out.push({ index: out.length, text: buf.trim(), words: countWords(buf) });
  }
  return out;
}

export function countWords(s: string): number {
  const m = s.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g);
  return m ? m.length : 0;
}

function alphaTokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]+(?:['’][a-z]+)?/g) || []) as string[];
}

/** Coefficient of variation of sentence word-counts (0 = metronomic). */
export function sentenceLengthCV(sentences: SentenceSpan[]): number | null {
  if (sentences.length < 3) return null;
  const lens = sentences.map((s) => s.words);
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
  if (mean === 0) return null;
  const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length;
  return Math.sqrt(variance) / mean;
}

/** Phrases statistically over-represented in model output (weak alone, useful in ensemble). */
const AI_PHRASES = [
  'delve', 'delves', 'delving', 'delved into', 'tapestry', 'vibrant', 'bustling', 'nestled',
  'captivating', 'realm', 'furthermore', 'moreover', 'additionally', 'consequently',
  'in conclusion', 'in summary', 'overall,', 'it is important to note', 'it is worth noting',
  'in today\'s fast-paced', 'in today\'s digital age', 'game-changer', 'game changer',
  'unlock the', 'unleash', 'embark', 'navigate the complexities', 'ever-evolving',
  'cutting-edge', 'seamless', 'testament to', 'boasts', 'pivotal', 'firstly,', 'secondly,',
  'lastly,', 'key takeaways', 'in a nutshell', 'a myriad of', 'utilize', 'utilizes',
  'showcase', 'showcases', 'elevate', 'foster', 'crucial role', 'plays a vital role',
];

const HEDGE_WORDS = [
  'may', 'might', 'could', 'would', 'arguably', 'potentially', 'perhaps', 'possibly',
  'on the other hand', 'from both sides', 'it depends', 'nuanced', 'multifaceted',
];

function densityPer100Words(text: string, hits: number): number {
  const words = Math.max(1, countWords(text));
  return (hits * 100) / words;
}

function countOccurrences(haystack: string, needles: string[]): { count: number; matched: string[] } {
  const lower = ` ${haystack.toLowerCase()} `;
  let count = 0;
  const matched: string[] = [];
  for (const n of needles) {
    // Word-boundary match that also tolerates trailing punctuation in prose.
    const re = new RegExp(`(?<![a-z])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`, 'g');
    const found = lower.match(re);
    if (found) {
      count += found.length;
      if (matched.length < 5) matched.push(n);
    }
  }
  return { count, matched };
}

export function analyzeLinguistics(text: string): { signals: LinguisticSignal[]; sentenceFlags: { index: number; reasons: string[] }[] } {
  const sentences = splitSentences(text);
  const signals: LinguisticSignal[] = [];
  const flagMap = new Map<number, string[]>();
  const flag = (i: number, reason: string) => {
    if (!flagMap.has(i)) flagMap.set(i, []);
    flagMap.get(i)!.push(reason);
  };

  // 1. Sentence-length uniformity (burstiness proxy). Weight: high — the single
  // most robust cheap signal (metronomic rhythm is the classic model tell).
  const cv = sentenceLengthCV(sentences);
  if (cv === null) {
    signals.push({ name: 'uniformity', score: null, weight: 0.3, evidence: ['Too few sentences to judge rhythm.'] });
  } else {
    // Human prose CV ~0.4-0.8; model output ~0.15-0.35. Linear ramp between.
    const score = clamp01((0.55 - cv) / 0.4);
    signals.push({
      name: 'uniformity',
      score,
      weight: 0.3,
      evidence: score > 0.6 ? [`Sentence lengths barely vary (spread ${cv.toFixed(2)} — most human writing varies more).`] : [`Sentence rhythm varies naturally (spread ${cv.toFixed(2)}).`],
    });
  }

  // 2. AI-phrase density.
  const phrases = countOccurrences(text, AI_PHRASES);
  {
    const d = densityPer100Words(text, phrases.count);
    signals.push({
      name: 'ai_phrases',
      score: clamp01(d / 2.5),
      weight: 0.2,
      evidence: phrases.count === 0
        ? ['No known AI-tell phrases found.']
        : [`${phrases.count} AI-tell phrase${phrases.count === 1 ? '' : 's'} (${d.toFixed(1)}/100 words): ${phrases.matched.join(', ')}${phrases.count > phrases.matched.length ? ', …' : ''}.`],
    });
  }

  // 3. Em/en-dash density + per-sentence flags (models overuse — as a clause joiner).
  {
    const dashRe = /(\u2014|\u2013| -- )/g;
    const dashCount = (text.match(dashRe) || []).length;
    const d = densityPer100Words(text, dashCount);
    signals.push({
      name: 'em_dashes',
      score: clamp01(d / 1.5),
      weight: 0.15,
      evidence: dashCount === 0 ? ['No em/en-dash runs.'] : [`${dashCount} em/en-dash${dashCount === 1 ? '' : 'es'} (${d.toFixed(1)}/100 words).`],
    });
    if (dashCount > 0) {
      sentences.forEach((s, i) => {
        if (dashRe.test(s.text)) {
          dashRe.lastIndex = 0;
          flag(i, 'Em-dash clause join (common model habit)');
        }
      });
    }
  }

  // 4. Formulaic framing (canned openings/closings, enumerated transitions).
  {
    const openers = /^(in conclusion|in summary|overall,|to summarize|in this essay|throughout history)\b/i;
    const closers = /(in conclusion|in summary|to sum up|all in all)[^.]{0,60}[.!?]$/i;
    const enumerators = /\b(firstly|secondly|thirdly|lastly),\b/gi;
    const enumCount = (text.match(enumerators) || []).length;
    const hits: string[] = [];
    if (openers.test(text.trim())) hits.push('canned opening');
    if (closers.test(text.trim())) hits.push('canned closing');
    if (enumCount >= 2) hits.push(`enumerated transitions (${enumCount}x firstly/secondly/…)`);
    const score = hits.length === 0 ? 0 : hits.length === 1 ? 0.5 : 1;
    signals.push({
      name: 'formulaic_framing',
      score,
      weight: 0.15,
      evidence: hits.length === 0 ? ['No canned framing detected.'] : [`Formulaic structure: ${hits.join('; ')}. `],
    });
  }

  // 5. Hedging density (compulsive both-sides balancing).
  {
    const hedges = countOccurrences(text, HEDGE_WORDS);
    const d = densityPer100Words(text, hedges.count);
    signals.push({
      name: 'hedging',
      score: clamp01(Math.max(0, d - 1.5) / 4),
      weight: 0.1,
      evidence: d <= 1.5 ? ['Balanced certainty — no hedging pile-up.'] : [`Heavy hedging (${d.toFixed(1)}/100 words): ${hedges.matched.join(', ')}. `],
    });
  }

  // 6. Vocabulary repetition (type-token ratio; needs enough text to mean anything).
  {
    const toks = alphaTokens(text);
    if (toks.length < 80) {
      signals.push({ name: 'repetition', score: null, weight: 0.1, evidence: ['Too short to judge vocabulary range.'] });
    } else {
      const ttr = new Set(toks).size / toks.length;
      // Academic prose ~0.45-0.65; model output often <0.45 on long passages.
      const score = clamp01((0.52 - ttr) / 0.28);
      signals.push({
        name: 'repetition',
        score,
        weight: 0.1,
        evidence: score > 0.6
          ? [`Narrow vocabulary for this length (type-token ratio ${ttr.toFixed(2)} — distinctive words repeat a lot).`]
          : [`Healthy vocabulary range (type-token ratio ${ttr.toFixed(2)}).`],
      });
    }
  }

  // 7. Contraction rate (Grammarly-style tell): human prose contracts
  // ("don't", "it's", "they're"); model-expanded prose systematically avoids
  // it. Absence alone is weak, but combined with 8-9 it sharpens the ensemble.
  {
    const contractionRe = /\w+n['’]t\b|\w+['’](?:re|ve|ll|m)\b|\b(?:it|that|there|let|what|who|here)['’]s\b/gi;
    const cCount = (text.match(contractionRe) || []).length;
    const d = densityPer100Words(text, cCount);
    signals.push({
      name: 'contractions',
      score: clamp01((0.8 - d) / 0.8),
      weight: 0.1,
      evidence: d >= 0.8
        ? [`Natural contraction rate (${d.toFixed(1)}/100 words).`]
        : [cCount === 0 ? 'Zero contractions — expanded verb forms throughout (models avoid contracting; humans don\'t).' : `Very few contractions (${d.toFixed(1)}/100 words).`],
    });
  }

  // 8. Passive-voice density: models lean on passive constructions
  // ("is characterized by", "was implemented") far more than student prose.
  {
    const passiveRe = /\b(?:is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?\w+(?:ed|en)\b/gi;
    const pCount = (text.match(passiveRe) || []).length;
    const d = densityPer100Words(text, pCount);
    signals.push({
      name: 'passive_voice',
      score: clamp01(Math.max(0, d - 1.2) / 2.5),
      weight: 0.1,
      evidence: d <= 1.2
        ? ['Active-voice dominant — reads direct.']
        : [`Heavy passive voice (${pCount} constructions, ${d.toFixed(1)}/100 words).`],
    });
    if (pCount > 0) {
      sentences.forEach((s, i) => {
        passiveRe.lastIndex = 0;
        const hits = s.text.match(passiveRe);
        if (hits && hits.length >= 2) flag(i, 'Passive-voice pile-up (models overuse the passive)');
      });
    }
  }

  // 9. Sentence-opener repetition: models restart sentences with the same
  // frame ("The…", "This…", "It…") far more than human writers vary.
  {
    if (sentences.length < 5) {
      signals.push({ name: 'opener_repetition', score: null, weight: 0.1, evidence: ['Too few sentences to judge openers.'] });
    } else {
      const openerCounts = new Map<string, number>();
      for (const s of sentences) {
        const opener = (s.text.match(/^([A-Za-z']+)/) || [])[1]?.toLowerCase() || '';
        if (opener) openerCounts.set(opener, (openerCounts.get(opener) || 0) + 1);
      }
      const top = [...openerCounts.entries()].sort((a, b) => b[1] - a[1])[0];
      const topFrac = top ? top[1] / sentences.length : 0;
      // Human top opener ~15-20% of sentences; model output 30-45%.
      const score = clamp01((topFrac - 0.22) / 0.28);
      signals.push({
        name: 'opener_repetition',
        score,
        weight: 0.1,
        evidence: score > 0.5
          ? [`Sentences keep starting with "${top[0]}" (${Math.round(topFrac * 100)}% of sentences — human writing varies openers more).`]
          : ['Sentence openers vary naturally.'],
      });
    }
  }

  const sentenceFlags = [...flagMap.entries()].map(([index, reasons]) => ({ index, reasons }));
  return { signals, sentenceFlags };
}

/** Weighted mean of non-null signals; null when every signal abstains. */
export function combineLinguistic(signals: LinguisticSignal[]): { score: number | null; evidence: string[] } {
  const present = signals.filter((s) => s.score !== null && s.weight > 0);
  if (present.length === 0) return { score: null, evidence: ['Not enough text for linguistic analysis.'] };
  const totalW = present.reduce((a, s) => a + s.weight, 0);
  const score = present.reduce((a, s) => a + (s.score as number) * s.weight, 0) / totalW;
  return { score, evidence: present.flatMap((s) => s.evidence) };
}

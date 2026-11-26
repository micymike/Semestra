/**
 * Note sources for AI Tutor answers.
 *
 * Whenever the tutor's prompt includes uploaded-note content — via an
 * @-mention, an attached document, or auto-retrieved vault notes — the send
 * records WHICH notes were injected so the answer can show a "Sources" row.
 * Deterministic by design: these are the notes that actually rode along in
 * the prompt, never titles the model free-associated, so a source chip can
 * never cite a note that was not consulted.
 */

export type TutorNoteSourceVia = 'mention' | 'attached' | 'vault';

export interface TutorNoteSource {
  /** files.id for vault/mentioned notes; `attached:<name>` for ad-hoc uploads. */
  id: string;
  title: string;
  /** Short passage that was fed to the model (shown on chip expand). */
  excerpt?: string;
  /** Full note text for the source sheet (in-memory; trimmed on load). */
  content?: string;
  via: TutorNoteSourceVia;
  /**
   * Stable 1-based citation number (position in the prompt's SOURCE blocks).
   * Assigned by verifyNoteSources so filtering never shifts [N] markers —
   * chips, sheet tabs and taps resolve by n, never by array index.
   */
  n?: number;
  /** ai_attachments.id when this source is a persistent indexed attachment. */
  attachmentId?: string;
  /** Chunk indexes the retrieval fed to the model (in-context citation preview). */
  chunkIndexes?: number[];
}

/** Chips stay readable: explicit references first, then vault retrievals. */
export const TUTOR_NOTE_SOURCE_LIMIT = 6;

const MAX_EXCERPT_CHARS = 300;

/** Collapse whitespace and cap length for chip-expansion display. */
export function toExcerpt(text: string | null | undefined): string | undefined {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  return clean.length > MAX_EXCERPT_CHARS ? `${clean.slice(0, MAX_EXCERPT_CHARS)}…` : clean;
}

export function collectNoteSources(parts: {
  mentioned?: Array<{ id: string; title: string; excerpt?: string }>;
  attached?: { id: string; title: string; excerpt?: string } | null;
  vault?: TutorNoteSource[];
}): TutorNoteSource[] {
  const out: TutorNoteSource[] = [];
  const seen = new Set<string>();
  const push = (source: TutorNoteSource) => {
    if (!source.id || seen.has(source.id) || out.length >= TUTOR_NOTE_SOURCE_LIMIT) return;
    seen.add(source.id);
    out.push(source);
  };
  for (const m of parts.mentioned || []) {
    push({ id: m.id, title: m.title || 'Untitled', excerpt: m.excerpt, via: 'mention' });
  }
  if (parts.attached) {
    push({ id: parts.attached.id, title: parts.attached.title || 'Attached document', excerpt: parts.attached.excerpt, via: 'attached' });
  }
  for (const v of parts.vault || []) push(v);
  return out;
}

/** Injected note text a consulted source is verified against (send-scoped, never persisted). */
export interface SourceEvidence {
  id: string;
  text: string;
}

interface WordToken {
  word: string;
  start: number;
  end: number;
}

const SHINGLE_WORDS = 5;
/** A run must read as real phrasing, not filler ("and the of the a"). */
const MIN_LONG_TOKENS_PER_RUN = 2;
const LONG_TOKEN_CHARS = 4;
/** Verify outright: one long verbatim passage, or two shorter ones. */
const VERIFY_MAX_RUN_TOKENS = 8;
const VERIFY_MIN_RUNS = 2;
const VERIFY_TOTAL_RUN_TOKENS = 12;
/** Title named in prose lowers the bar — the model pointed at this note. */
const ASSIST_MAX_RUN_TOKENS = 5;
const ASSIST_TOTAL_RUN_TOKENS = 8;
const MIN_TITLE_MATCH_CHARS = 6;

const SUPER_SUB_DIGITS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
};

/** Super/subscript digits carry values (`x²` = `x^2`), so map them to spaced ASCII instead of dropping them. */
function unfoldScripts(text: string): string {
  return text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/g, (ch) => ` ${SUPER_SUB_DIGITS[ch]}`);
}

/** Lowercase alphanumeric words with char offsets; LaTeX markup is stripped so `$x^2$` matches `x²`. */
function tokenizeWithOffsets(text: string): WordToken[] {
  const lowered = unfoldScripts(text).toLowerCase().replace(/[$\\{}^_]/g, ' ');
  const out: WordToken[] = [];
  const re = /[a-z0-9]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lowered)) !== null) {
    out.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function normalizeFlat(text: string): string {
  return unfoldScripts(text)
    .toLowerCase()
    .replace(/[$\\{}^_]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface MatchedRun {
  startChar: number;
  endChar: number;
  tokens: number;
}

/** Maximal spans of the evidence whose 5-word shingles all appear in the answer. */
function findRuns(evidenceTokens: WordToken[], answerShingles: Set<string>): MatchedRun[] {
  const hits: boolean[] = [];
  for (let i = 0; i + SHINGLE_WORDS <= evidenceTokens.length; i++) {
    let key = '';
    for (let k = 0; k < SHINGLE_WORDS; k++) {
      key += (k > 0 ? '' : '') + evidenceTokens[i + k].word;
    }
    hits.push(answerShingles.has(key));
  }
  const runs: MatchedRun[] = [];
  let i = 0;
  while (i < hits.length) {
    if (!hits[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < hits.length && hits[j + 1]) j++;
    const startTok = i;
    const endTok = j + SHINGLE_WORDS;
    const span = evidenceTokens.slice(startTok, endTok);
    const longCount = span.filter((t) => t.word.length >= LONG_TOKEN_CHARS).length;
    if (longCount >= MIN_LONG_TOKENS_PER_RUN) {
      runs.push({
        startChar: span[0].start,
        endChar: span[span.length - 1].end,
        tokens: endTok - startTok,
      });
    }
    i = j + 1;
  }
  return runs;
}

/**
 * Numbers the model actually cited: bare [N] markers in 1..maxN, mirroring
 * what the renderer turns into taps. Markdown links, code spans and math
 * spans are not citations and are excluded.
 */
export function extractCitedNumbers(text: string, maxN: number): number[] {
  if (!text || maxN < 1) return [];
  const stripped = text
    .replace(/`[^`]*`/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\\\[[\s\S]*?\\\]/g, ' ')
    .replace(/\\\([\s\S]*?\\\)/g, ' ')
    .replace(/(^|[^\\])\$(?!\$)[^$]*?\$/g, '$1 ');
  const found = new Set<number>();
  const re = /\[(\d{1,2})\](?!\()/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stripped)) !== null) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= maxN) found.add(n);
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * Remove [N] markers the attribution gate did not verify, so every marker
 * left in the text opens a real chip. Out-of-range numbers are model slips
 * outside our numbering — left untouched (taps on them are already ignored).
 *
 * Math spans, code spans/blocks and markdown links are stashed first and
 * restored verbatim: [N] inside `$a[1]$`, `` `[1]` `` or `[1](url)` is
 * content, not a citation, and stripping it corrupts math rendering in
 * document-grounded answers. Mirrors the regions extractCitedNumbers ignores.
 */
export function stripDeadMarkers(text: string, validN: Set<number>, maxN: number): string {
  if (!text || maxN < 1) return text;
  const saved: string[] = [];
  const stash = (match: string): string => `\u0000${saved.push(match) - 1}\u0000`;
  const guarded = text
    .replace(/```[\s\S]*?```/g, stash)
    .replace(/`[^`]*`/g, stash)
    .replace(/\$\$[\s\S]*?\$\$/g, stash)
    .replace(/\\\[[\s\S]*?\\\]/g, stash)
    .replace(/\\\([\s\S]*?\\\)/g, stash)
    .replace(/(^|[^\\])\$(?!\$)[^$]*?\$/g, (m, prefix: string) => prefix + stash(m.slice(prefix.length)))
    .replace(/\[[^\]]+\]\([^)]+\)/g, stash);
  let out = guarded;
  for (let n = 1; n <= maxN; n++) {
    if (validN.has(n)) continue;
    // Eat one adjacent space (prefer preceding) so "energy [2]." → "energy."
    out = out
      .replace(new RegExp(` \\[${n}\\](?!\\()`, 'g'), '')
      .replace(new RegExp(`\\[${n}\\] (?!\\()`, 'g'), '')
      .replace(new RegExp(`\\[${n}\\](?!\\()`, 'g'), '');
  }
  out = out.replace(/[ \t]{2,}/g, ' ');
  return out.replace(/\u0000(\d+)\u0000/g, (_m, index: string) => saved[Number(index)] ?? '');
}

/**
 * Attribution gate: keep only consulted sources the final answer demonstrably
 * draws on — verbatim passages shared with the injected note text.
 *
 * When `cited` is provided (normal flow: the model emitted [N] markers), a
 * source must be cited AND back it with a quotable phrase — the prompt's own
 * standard ("only cite a source you could quote a phrase from"). Without it
 * (essay flow: no markers), the bar is higher: a long passage, two passages,
 * or a named title plus a passage.
 *
 * A heavily paraphrased answer with no shared phrasing verifies nothing, and
 * the UI then shows no Sources row at all: honest silence beats a fake
 * citation. Verified sources carry the matched passage as their excerpt and
 * keep their original 1-based number in `n`.
 */
export function verifyNoteSources(
  answer: string,
  consulted: TutorNoteSource[],
  evidence?: SourceEvidence[],
  cited?: Set<number>,
): TutorNoteSource[] {
  const answerTokens = tokenizeWithOffsets(answer || '');
  if (answerTokens.length < SHINGLE_WORDS) return [];
  const answerShingles = new Set<string>();
  for (let i = 0; i + SHINGLE_WORDS <= answerTokens.length; i++) {
    let key = '';
    for (let k = 0; k < SHINGLE_WORDS; k++) {
      key += (k > 0 ? '' : '') + answerTokens[i + k].word;
    }
    answerShingles.add(key);
  }
  const flatAnswer = normalizeFlat(answer);
  const evidenceById = new Map((evidence || []).map((e) => [e.id, e.text || '']));

  const out: TutorNoteSource[] = [];
  for (let idx = 0; idx < consulted.length; idx++) {
    const source = consulted[idx];
    if (out.length >= TUTOR_NOTE_SOURCE_LIMIT) break;
    if (cited !== undefined && !cited.has(idx + 1)) continue;
    // Explicit evidence wins; otherwise the source's own carried text.
    const text = evidenceById.get(source.id) ?? source.content ?? source.excerpt ?? '';
    if (text.length < 20) continue;
    const runs = findRuns(tokenizeWithOffsets(text), answerShingles);
    if (runs.length === 0) continue;
    const maxRun = Math.max(...runs.map((r) => r.tokens));
    const total = runs.reduce((sum, r) => sum + r.tokens, 0);
    let verified: boolean;
    if (cited !== undefined) {
      // Cited mode: the marker is the claim and a content-bearing run (5+
      // words by construction) is the quotable phrase that proves it.
      // Reaching here means both hold, so this is always true.
      verified = true;
    } else {
      const flatTitle = normalizeFlat((source.title || '').replace(/^@/, ''));
      const titleNamed = flatTitle.length >= MIN_TITLE_MATCH_CHARS && flatAnswer.includes(flatTitle);
      verified =
        maxRun >= VERIFY_MAX_RUN_TOKENS ||
        (runs.length >= VERIFY_MIN_RUNS && total >= VERIFY_TOTAL_RUN_TOKENS) ||
        (titleNamed && (maxRun >= ASSIST_MAX_RUN_TOKENS || total >= ASSIST_TOTAL_RUN_TOKENS));
    }
    if (!verified) continue;
    const best = runs.reduce((a, b) => (b.tokens > a.tokens ? b : a));
    const passage = toExcerpt(text.slice(Math.max(0, best.startChar - 80), best.endChar + 80));
    out.push({ ...source, n: idx + 1, excerpt: passage || source.excerpt });
  }
  return out;
}

/**
 * Hover-preview payload for [N] chips, indexed by citation number - 1.
 * Sparse by design: only sources with a stable n (post-verify) appear.
 */
export function citePreviewFromSources(sources: TutorNoteSource[]): { title?: string; excerpt?: string }[] {
  const out: { title?: string; excerpt?: string }[] = [];
  for (const s of sources) {
    if (!s.n || s.n < 1) continue;
    out[s.n - 1] = { title: s.title, excerpt: s.excerpt };
  }
  return out;
}

/**
 * Validate sources read back from storage (Supabase JSONB / AsyncStorage).
 * Drops malformed entries instead of throwing — a corrupt row must never
 * break history rendering.
 */
export function parseNoteSources(value: unknown): TutorNoteSource[] {
  if (!Array.isArray(value)) return [];
  const out: TutorNoteSource[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { id, title, excerpt, via, content, n, attachmentId, chunkIndexes } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !id || typeof title !== 'string' || !title) continue;
    if (via !== 'mention' && via !== 'attached' && via !== 'vault') continue;
    out.push({
      id,
      title,
      ...(typeof excerpt === 'string' && excerpt ? { excerpt: excerpt.slice(0, 500) } : {}),
      // Full text survives a save/load round-trip (trimmed) so old answers
      // still verify; the sheet lazy-refetches when it's absent.
      ...(typeof content === 'string' && content.trim() ? { content: content.slice(0, 8000) } : {}),
      via,
      // Stable citation number survives so [N] taps resolve after reload.
      ...(typeof n === 'number' && Number.isInteger(n) && n >= 1 ? { n } : {}),
      ...(typeof attachmentId === 'string' && attachmentId ? { attachmentId } : {}),
      ...(Array.isArray(chunkIndexes)
        ? { chunkIndexes: chunkIndexes.filter((c): c is number => typeof c === 'number' && Number.isInteger(c) && c >= 0).slice(0, 12) }
        : {}),
    });
    if (out.length >= TUTOR_NOTE_SOURCE_LIMIT) break;
  }
  return out;
}

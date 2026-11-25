import { storage } from './storage';

/**
 * Frustration meter — adaptive roast system (campus peer voice).
 *
 * LATENCY CONTRACT (see also practice-session.tsx handleSubmit):
 * --------------------------------------------------------------
 * Wrong-answer feedback must be INSTANT. That is achieved because:
 *  - gradeAnswerLocal() in practice-service.ts is pure string match, no network.
 *  - pickLine() / buildRoast() in this file is a local template lookup — no LLM call.
 *  - Meter increments are in-memory cache updates (synchronous) with AsyncStorage
 *    writes fired in the background (fire-and-forget, cancelable on unmount).
 * Any TTS or AI explanation is explicitly NOT on the submit critical path:
 * PracticeSession prefetches TTS for the previewed lines while the question
 * renders (previewRoastForWrong) and plays cached audio on the tap, with a
 * generation token so navigating away cancels it. Therefore a slow
 * Azure/TTS call can never delay the roast the user sees.
 *
 * METER MODEL (logging only):
 *  - Per-topicId score 0..100, persisted in AsyncStorage (@semestra_frustration_meters).
 *  - +15 per wrong answer (in-memory sync), reset to 0 on correct.
 *  - getTier() still maps meter → natural tier 0 TEACH / 1 LIGHT / 2 ROAST / 3 SAVAGE,
 *    but the SERVED line no longer waits for the meter: every wrong answers at
 *    Roast energy immediately (see servedTierForMeter). The meter is kept for
 *    logging/tiers only — never shown on screen ("meter X/100" retired;
 *    the roast box shows "Roast level" / "Savage level" without a number),
 *  - Roasting target: the ANSWER, never the person. Bans enforced by isSafeLine().
 *  - Voice: dry, peer-to-peer, first-person exasperation (older student who
 *    has seen slide 4 five times). No kindergarten sing-song, no baby talk.
 *
 * ANALOGY RULE (bile-only fridge):
 *   The liver/fridge analogy is biology-specific. It appears ONLY when the
 *   workedSolution/hint (or topic) is bile/gallbladder-related. Banks
 *   themselves are topic-neutral and never hardcode fridge/liver. The
 *   {analogy} clause is derived from workedSolution/hint content: bile →
 *   fridge clause; other topics → their own explanation sentence; missing
 *   workedSolution → generic campus banter (never bile).
 *
 * Example that MUST be preserved as a documented unit test (bile/gallbladder fridge):
 *   Q: Where is bile made?  User: "Gallbladder."
 *   WorkedSolution: "Bile is made in the LIVER and stored in the gallbladder."
 *   Roast must point out: gallbladder is just the fridge, LIVER is the kitchen.
 *   IMMEDIATE: a SINGLE wrong on a fresh topic already contains "fridge"+"liver",
 *   served at Roast tier, ≤2 sentences, ≤200 chars for TTS.
 *   (See __tests__/frustration.test.ts bile block)
 *   Non-biology topics (e.g. assembly) must NEVER contain "liver"/"fridge".
 */

export type FrustrationTier = 0 | 1 | 2 | 3;

export const TIER_NAMES: Record<FrustrationTier, string> = {
  0: 'Teach',
  1: 'Light',
  2: 'Roast',
  3: 'Savage',
};

export const TIER_THRESHOLDS = [0, 31, 61, 91] as const;

export const METER_STEP_WRONG = 15;
export const METER_MAX = 100;
export const METER_KEY = '@semestra_frustration_meters';

/** In-memory cache for synchronous reads on the submit path (no await needed to render). */
const meterCache = new Map<string, number>();

/** Banned substrings — enforced at render time by isSafeLine(). */
const BANNED_SUBSTRINGS = ['moron', 'idiot', 'dumb', 'stupid', 'slur'];

/**
 * Line banks — ~8 per tier. All target the ANSWER.
 * Format: ≤2 short sentences per line, campus peer voice. Served tiers (2/3)
 * deliberately vary their shape (reaction-first, pick-first, question
 * opener, answer-last) so consecutive wrongs never read like Mad-Libs.
 * Placeholders (tiers 1–3):
 *   {topic}   — topic name, budgeted to ~28 chars (or "this one" fallback)
 *   {correct} — the correct answer (truncated if long)
 *   {wrong}   — the user's wrong pick if supplied, else "that"
 *   {analogy} — short clause derived from workedSolution/hint (bile → fridge,
 *               other topics → their own explanation, missing → generic banter).
 *               Lowercase-first so it flows mid-sentence after "—"/"because".
 *   {Analogy} — same clause with a capital start, for templates that put the
 *               teaching clause in its own sentence.
 *               Banks never hardcode fridge/liver — the clause carries it only
 *               for bile topics.
 *
 * Tiers 0/1 banks are kept only so pickLine(0|1) callers/tests keep working;
 * getRoastForWrong never serves them anymore (see servedTierForMeter).
 * Tier 0 is pure teach, no roast. Tiers 2/3 are the served roast (campus voice).
 */
export const FRUSTRATION_BANKS: Record<FrustrationTier, string[]> = {
  0: [
    "Let's sort this one out. {correct} is what we were after — let's look at why together.",
    "Not quite yet. The answer is {correct}. Here's the quick version:",
    "Close spirit, wrong paperwork. {correct} is the one we want.",
    "That's a teaching moment. {correct} — and now you'll see the trick.",
    "Okay, first miss on {topic}. {correct} is the answer — let's make it stick.",
    "No sting here, just learning. {correct} is correct; let's walk it step by step.",
    "Good effort. The right answer is {correct}. One more look and it's yours.",
    "Let's reset and nail {topic}. {correct} is the target.",
  ],
  1: [
    "Almost — it's {correct}. You picked {wrong} — {analogy}.",
    "Close, but it's {correct}. You picked {wrong} — {analogy}.",
    "Not quite — it's {correct}. You picked {wrong} — {analogy}.",
    "Quick correction, it's {correct}. You picked {wrong} — {analogy}.",
    "One more look, it's {correct}. You picked {wrong} — {analogy}.",
    "Straight up, it's {correct}. You picked {wrong} — {analogy}.",
    "Let's fix it, it's {correct}. You picked {wrong} — {analogy}.",
    "Small miss, it's {correct}. You picked {wrong} — {analogy}.",
  ],
  2: [
    "I can't believe this shit — you picked {wrong}, but it's {correct}. {Analogy}.",
    "Damn, I saw you picked {wrong}. It's {correct} — {analogy}.",
    "You picked {wrong}?? Damn, I'm crying — it's {correct}, {analogy}.",
    "Bro, I'm embarrassed — you picked {wrong} and it's literally {correct}. {Analogy}.",
    "We've been over this crap and you still picked {wrong} — it's {correct}, {analogy}.",
    "Nah, that pick was trash — I know it's {correct}, not {wrong}. {Analogy}.",
    "I swear I just taught you this — it's {correct}, yet you picked {wrong}. {Analogy}.",
    "That answer is crap and I'm tired — you picked {wrong} when it's {correct}. {Analogy}.",
  ],
  3: [
    "I gotta ask, what the fuck did you study for {topic} — it's {correct}, and you picked {wrong}. {Analogy}.",
    "I'm sorry, but what the fuck — you picked {wrong}? It's {correct}, {analogy}.",
    "You picked {wrong} and I felt that shit — it's {correct}. {Analogy}.",
    "Bro, I've taught a brick wall faster — you picked {wrong} but it's {correct}. {Analogy}.",
    "This shit is easy and I know you know — it's {correct}. You picked {wrong} though: {Analogy}.",
    "What the hell are we even doing — you picked {wrong}. It's {correct}, because {analogy}.",
    "I'm genuinely pissed — you picked {wrong} for {topic}. It's {correct}: {Analogy}.",
    "Fuck it, I'm saying it slow — it's {correct}. You picked {wrong}, so {analogy}.",
  ],
};

/** Truncate long answers for roast lines so we stay ≤2 lines. Uses Unicode ellipsis (not "...") so TTS sentence-counting is unaffected. */
function shortAnswer(ans: string): string {
  const t = (ans || '').trim().replace(/\s+/g, ' ');
  if (t.length <= 80) return t || '—';
  const cut = t.slice(0, 79);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > 40) return cut.slice(0, lastSpace).trimEnd() + '…';
  return cut.trimEnd() + '…';
}

/**
 * Shorten any string to `max` chars (ellipsis if cut). Prefers a clause edge
 * past the halfway mark so clipping lands on a thought boundary ("…at run
 * time…") instead of mid-phrase ("…at run…"), then falls back to a word
 * boundary. Periods never count as edges (they'd fake a sentence break),
 * and neither do digit-flanked commas ("3,14" stays intact).
 */
function shorten(s: string, max: number): string {
  const t = (s || '').trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  if (max <= 4) return t.slice(0, max);
  const cut = t.slice(0, max - 1);
  let edge = Math.max(cut.lastIndexOf(';'), cut.lastIndexOf('—'), cut.lastIndexOf('–'));
  let ci = cut.lastIndexOf(',');
  while (ci > 0 && /\d/.test(cut[ci - 1]) && /\d/.test(t[ci + 1] ?? '')) ci = cut.lastIndexOf(',', ci - 1);
  edge = Math.max(edge, ci);
  if (edge > max * 0.5) return cut.slice(0, edge).trimEnd() + '…';
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > max * 0.5) return cut.slice(0, lastSpace).trimEnd() + '…';
  return cut.trimEnd() + '…';
}

/** Bile detection — fridge analogy applies only to bile/gallbladder topics. */
function isBileRelated(text: string): boolean {
  const lower = (text || '').toLowerCase();
  return lower.includes('bile') || lower.includes('gallbladder');
}

/** Generic campus-banter clauses — topic-neutral, never bile. Used only when workedSolution is missing. */
const GENERIC_ANALOGIES = [
  "you've seen this in the lecture, stop winging it",
  'this was literally slide 4, check the notes',
  'everyone in class got this one, lock in',
  "you did this in tutorial, don't invent it",
];

function pickGenericClause(seed: string): string {
  let h = 0;
  const s = String(seed || 'generic');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return GENERIC_ANALOGIES[h % GENERIC_ANALOGIES.length];
}

/** Conclusion openers — restate the answer, never the teaching sentence. */
const CONCLUSION_OPENERS = /^(therefore|thus|hence|in conclusion|so)\b/i;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when the sentence names the answer as a standalone term. */
function sentenceMentions(sentence: string, answer: string): boolean {
  const a = (answer || '').trim().replace(/\s+/g, ' ');
  if (!a) return false;
  return new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(a)}(?:$|[^A-Za-z0-9])`, 'i').test(sentence);
}

/**
 * Drop a leading restatement of the answer ("Interpretation, i.e., ..." →
 * "i.e., ..."): the template already stated it. Keeps the original when too
 * little would remain.
 */
function stripLeadingAnswer(clause: string, answer: string): string {
  const a = (answer || '').trim().replace(/\s+/g, ' ');
  if (!a || !clause) return clause;
  const stripped = clause
    .replace(new RegExp(`^(?:(?:the|a|an)\\s+)?${escapeRegExp(a)}[\\s,;:.?!\\-—–]+`, 'i'), '')
    .trim();
  return stripped.length >= 20 ? stripped : clause;
}

/**
 * Derive the short {analogy} clause for tiers 1–3 from local data only.
 *  - bile-related → fridge clause (contains fridge + liver + cook)
 *  - otherwise → the workedSolution sentence that actually names the answer
 *    (a "NOT belong" question's first sentence often describes the wrong
 *    context), conclusions skipped; else the first substantial sentence.
 *    A leading restatement of the answer is stripped (the template stated
 *    it), and the start is lowercased so it flows mid-sentence after
 *    "—"/"because"/"so" instead of reading like pasted textbook.
 *    Acronym leads (MOV, DNA) keep their case. Templates that start a
 *    sentence with the clause use {Analogy} (capitalized) instead.
 *  - no workedSolution/hint → generic campus banter (never fridge/liver)
 * Always returns a clause without trailing period, ≤70 chars when rendered.
 */
function deriveAnalogyClause(workedSolution?: string, hint?: string, topicStamp?: string, correctAnswer = ''): string {
  const source = (workedSolution || hint || '').trim();
  const combined = `${source} ${topicStamp || ''}`;
  if (!source) return pickGenericClause(topicStamp || '');
  if (isBileRelated(combined)) {
    return 'the gallbladder is just the fridge, LIVER cooks';
  }
  const sentences = source
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  const body = sentences.filter((s) => !CONCLUSION_OPENERS.test(s));
  const pool = body.length > 0 ? body : sentences;
  const picked =
    pool.find((s) => sentenceMentions(s, correctAnswer)) ??
    pool.find((s) => s.length >= 25) ??
    pool[0] ??
    '';
  if (!picked) return pickGenericClause(topicStamp || '');
  const clause = stripLeadingAnswer(picked.replace(/[.!?]+$/, '').trim(), correctAnswer);
  let displayClause = clause;
  if (displayClause && !/^[A-Z]{2,}/.test(displayClause)) {
    displayClause = displayClause.charAt(0).toLowerCase() + displayClause.slice(1);
  }
  const lowerClause = displayClause.toLowerCase();
  // Safety: a non-bile clause must never leak fridge/liver (e.g. workedSolution
  // mentioning "delivered" — contains "liver" substring, or an incidental liver
  // mention on a CS topic). Replace with generic banter instead.
  if (lowerClause.includes('fridge') || lowerClause.includes('liver')) {
    return pickGenericClause(topicStamp || '');
  }
  return displayClause || pickGenericClause(topicStamp || '');
}

/** Hydrate cache from storage on demand (async, off critical path). */
export async function loadMeters(): Promise<Map<string, number>> {
  try {
    const raw = await storage.getRawData<Record<string, number>>(METER_KEY);
    meterCache.clear();
    if (raw) {
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          meterCache.set(k, Math.min(METER_MAX, Math.max(0, v)));
        }
      }
    }
  } catch {
    /* cache stays empty — teach tier fallback */
  }
  return meterCache;
}

/** Synchronous meter read (cache-first, defaults to 0). Safe to call in render. */
export function getMeterSync(topicId: string): number {
  return meterCache.get(topicId) ?? 0;
}

/** Async read that hydrates from storage if cache is cold. */
export async function getMeter(topicId: string): Promise<number> {
  if (meterCache.has(topicId)) return meterCache.get(topicId) ?? 0;
  await loadMeters();
  return meterCache.get(topicId) ?? 0;
}

/** Tier from a meter value (0..100). */
export function getTier(meter: number): FrustrationTier {
  if (meter >= 91) return 3;
  if (meter >= 61) return 2;
  if (meter >= 31) return 1;
  return 0;
}

/**
 * Served tier — the collapsed mattering. Every wrong answers at Roast energy
 * immediately (a first wrong on a fresh topic is already tier 2); only a
 * meter already in Savage territory (>=91) serves tier 3. The meter counter
 * itself still advances via recordWrong for logging/display.
 */
export const IMMEDIATE_TIER: FrustrationTier = 2;
export function servedTierForMeter(meter: number): FrustrationTier {
  return meter >= 91 ? 3 : IMMEDIATE_TIER;
}

/** Persist cache in background — never blocks instant feedback. */
function persistMetersInBackground(): void {
  try {
    const obj: Record<string, number> = {};
    for (const [k, v] of meterCache.entries()) obj[k] = v;
    // Fire-and-forget; errors are swallowed — next wrong/right will retry.
    void storage.saveRawData(METER_KEY, obj).catch(() => {});
  } catch {
    /* ignore */
  }
}

/** Record a wrong answer. Returns the NEW meter + tier synchronously (no await needed). */
export function recordWrong(topicId: string, step = METER_STEP_WRONG): { meter: number; tier: FrustrationTier } {
  const next = Math.min(METER_MAX, getMeterSync(topicId) + step);
  meterCache.set(topicId, next);
  persistMetersInBackground();
  return { meter: next, tier: getTier(next) };
}

/** Reset meter on a correct answer (sync return, async persist in background). */
export function recordRight(topicId: string): { meter: number; tier: FrustrationTier } {
  meterCache.set(topicId, 0);
  persistMetersInBackground();
  return { meter: 0, tier: 0 as FrustrationTier };
}

/** Test helper: inject a meter value directly. */
export function _setMeterForTest(topicId: string, meter: number): void {
  meterCache.set(topicId, Math.min(METER_MAX, Math.max(0, meter)));
}

/** Test helper: clear cache (tests only; also clear storage). */
export async function clearMetersForTest(): Promise<void> {
  meterCache.clear();
  try {
    await storage.saveRawData(METER_KEY, {});
  } catch {
    /* ignore */
  }
}

/**
 * Build a single-sentence analogy from local data only.
 *  - bile-related → one fridge sentence (fridge + liver + cook)
 *  - otherwise → "Think of it like this — {first sentence of workedSolution}"
 *    so the analogy is about the topic itself (assembly → assembly, etc.)
 *  - missing → '' (callers use generic banter via deriveAnalogyClause)
 * No network, no LLM — pure string template. Single sentence for TTS budget.
 */
export function buildAnalogy(workedSolution?: string, hint?: string, topicStamp?: string): string {
  const source = (workedSolution || hint || '').trim();
  if (!source) return '';
  const combined = `${source} ${topicStamp || ''}`;
  const firstSentence = source.split(/(?<=[.!?])\s+/)[0]?.trim() || source.slice(0, 240);
  if (isBileRelated(combined)) {
    return `Think kitchen vs fridge — LIVER cooks bile, the gallbladder is just the fridge.`;
  }
  return `Think of it like this — ${firstSentence}`;
}

export function isSafeLine(line: string): boolean {
  const lower = line.toLowerCase();
  return !BANNED_SUBSTRINGS.some((b) => lower.includes(b));
}

/** Fill a tier-0 (pure teach) template. No roast, no analogy. */
function renderTemplate(template: string, topic: string, correctAnswer: string): string {
  return template
    .replaceAll('{topic}', topic || 'this one')
    .replaceAll('{correct}', shortAnswer(correctAnswer));
}

/**
 * Pick a roast line LOCALLY (no network). Deterministic per (tier, topic, correctAnswer)
 * so the same miss doesn't show identical text twice in a row, but stable across re-renders.
 *
 * Tiers 1–3 vary their shape per template, but every served line states the
 * correct answer, names the wrong pick ("picked"), and lands one teaching
 * clause:
 *  - {wrong} is the user's actual pick when supplied (userAnswer), else "that".
 *  - {analogy} comes ONLY from workedSolution/hint (bile → fridge clause,
 *    other topics → their own explanation, missing → generic campus banter);
 *    {Analogy} is the same clause capitalized for sentence-start templates.
 *  - {topic} names the topic in a few templates (budgeted, never overflows).
 * Guarantees ≤2 sentences and ≤200 chars (TTS budget) via budget fitting.
 */
export function pickLine(
  tier: FrustrationTier,
  topicStamp: string,
  correctAnswer = '',
  workedSolution?: string,
  hint?: string,
  userAnswer?: string,
): string {
  const bank = FRUSTRATION_BANKS[tier] || FRUSTRATION_BANKS[0];
  let h = 0;
  const seed = `${topicStamp}::${correctAnswer}::${tier}`;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const template = bank[h % bank.length];

  if (tier === 0) return renderTemplate(template, topicStamp, correctAnswer);

  // Tiers 1–3: compose with topic-derived analogy (never hardcodes fridge/liver).
  const analogyFull = deriveAnalogyClause(workedSolution, hint, topicStamp, correctAnswer);
  const wrongRaw = (userAnswer || '').trim() ? (userAnswer as string) : 'that';

  // Budget fit: overhead + topic + correct + wrong + analogy must be ≤200.
  // Prioritise keeping the analogy (topic explanation) intact over long answers.
  const overhead = template.replace(/\{topic\}|\{correct\}|\{wrong\}|\{analogy\}|\{Analogy\}/g, '').length;
  // Only templates with a {topic} slot pay for it — otherwise long topics
  // would shrink other slots for text that never renders.
  const hasTopic = template.includes('{topic}');
  let topicShort = hasTopic ? shorten(topicStamp || 'this one', 28) : '';
  let wrongShort = shorten(wrongRaw, 40);
  let analogyShort = shorten(analogyFull, 70);
  let correctShort = shorten(correctAnswer, 60);
  let total = overhead + topicShort.length + correctShort.length + wrongShort.length + analogyShort.length;
  if (total > 200) {
    const excess = total - 200;
    // Shrink analogy first (keep at least 20 chars so topic point survives).
    const shrinkAnalogy = Math.min(excess, Math.max(0, analogyShort.length - 20));
    if (shrinkAnalogy > 0) {
      analogyShort = shorten(analogyFull, Math.max(20, analogyShort.length - shrinkAnalogy));
      total = overhead + topicShort.length + correctShort.length + wrongShort.length + analogyShort.length;
    }
    if (total > 200) {
      const excess2 = total - 200;
      const shrinkCorrect = Math.min(excess2, Math.max(0, correctShort.length - 20));
      if (shrinkCorrect > 0) {
        correctShort = shorten(correctAnswer, Math.max(20, correctShort.length - shrinkCorrect));
        total = overhead + topicShort.length + correctShort.length + wrongShort.length + analogyShort.length;
      }
    }
    if (total > 200) {
      const excess3 = total - 200;
      const shrinkWrong = Math.min(excess3, Math.max(0, wrongShort.length - 8));
      if (shrinkWrong > 0) {
        wrongShort = shorten(wrongRaw, Math.max(8, wrongShort.length - shrinkWrong));
        total = overhead + topicShort.length + correctShort.length + wrongShort.length + analogyShort.length;
      }
    }
    if (total > 200 && hasTopic) {
      const excess4 = total - 200;
      const shrinkTopic = Math.min(excess4, Math.max(0, topicShort.length - 8));
      if (shrinkTopic > 0) {
        topicShort = shorten(topicStamp || 'this one', Math.max(8, topicShort.length - shrinkTopic));
      }
    }
  }

  // {Analogy} re-capitalizes the (lowercase-first) clause for templates that
  // start a sentence with it. Same length as {analogy}, so the budget holds.
  // Latin abbreviations keep their shape ("i.e." never becomes "I.e.").
  const analogyCap = analogyShort && !/^(i\.e\.|e\.g\.)/i.test(analogyShort)
    ? analogyShort.charAt(0).toUpperCase() + analogyShort.slice(1)
    : analogyShort;
  let rendered = template
    .replaceAll('{topic}', topicShort)
    .replaceAll('{correct}', correctShort)
    .replaceAll('{wrong}', wrongShort)
    .replaceAll('{Analogy}', analogyCap)
    .replaceAll('{analogy}', analogyShort);
  // A truncated final clause plus the template's period reads "…." — the
  // ellipsis already terminates the line, so swallow the stray period.
  rendered = rendered.replace(/…\.+$/, '…');
  if (rendered.length <= 200) return rendered;
  return rendered.slice(0, 199).trimEnd() + '…';
}

export interface RoastLineParams {
  topicId: string;
  topicLabel?: string;
  correctAnswer: string;
  workedSolution?: string;
  hint?: string;
  userAnswer?: string;
}

/**
 * Build the served line for a tier WITHOUT touching the meter. Shared by
 * getRoastForWrong (submit path) and previewRoastForWrong (prefetch path)
 * so prefetched audio can never drift from the served line.
 * Safety net: never render a banned (or over-budget) line, and never fall
 * back to Teach — the fallback is Roast tier 2, same immediate energy.
 */
export function buildSafeRoastLine(tier: FrustrationTier, params: RoastLineParams): string {
  const stamp = params.topicLabel || params.topicId;
  const roastLine = pickLine(tier, stamp, params.correctAnswer, params.workedSolution, params.hint, params.userAnswer);
  if (isSafeLine(roastLine) && roastLine.length <= 200) return roastLine;
  return pickLine(IMMEDIATE_TIER, stamp, params.correctAnswer);
}

/**
 * Predict the next wrong-answer line WITHOUT advancing the meter: the meter
 * this submit WOULD produce (peek + wrong step, capped), its served tier,
 * and the exact line getRoastForWrong will serve. PracticeSession prefetches
 * TTS for these lines while the student reads the question, so the roast
 * voice plays instantly on a wrong submit instead of fetching after the tap.
 * If the meter hydrates from storage between prefetch and submit (cold
 * cache), the preview can miss — the submit path then falls back to an
 * on-demand fetch, so correctness never depends on the prediction.
 */
export function previewRoastForWrong(params: RoastLineParams): { tier: FrustrationTier; roastLine: string } {
  const meter = Math.min(METER_MAX, getMeterSync(params.topicId) + METER_STEP_WRONG);
  const tier = servedTierForMeter(meter);
  return { tier, roastLine: buildSafeRoastLine(tier, params) };
}

/**
 * Convenience: full instant wrong-answer payload (roast + correct answer).
 * No network. The meter still advances (logging), but the SERVED line is
 * always Roast energy immediately — servedTierForMeter, not the natural
 * getTier(meter). Returned tier is the served tier; meter is the raw counter.
 * Pass `userAnswer` (the actual wrong pick) so the roast can reference it:
 * "The answer is X. You picked Y — {analogy}."
 */
export function getRoastForWrong(params: RoastLineParams): { meter: number; tier: FrustrationTier; roastLine: string; correctAnswer: string } {
  const { meter } = recordWrong(params.topicId);
  const tier = servedTierForMeter(meter);
  return { meter, tier, roastLine: buildSafeRoastLine(tier, params), correctAnswer: params.correctAnswer };
}

export function _frustrationInternals() {
  return { meterCache, METER_KEY, BANNED_SUBSTRINGS, shorten };
}

/**
 * Tight SPOKEN version of a roast line (on-screen text keeps the full line).
 *
 * TTS prosody: the frustrated-peer delivery lives in the voice call, not in
 * this text module — speakRoast() passes ROAST_SPEAK_OPTIONS (pitch -5%,
 * volume 95%) to VoiceService.speakToUri, and the backend routes roast to
 * Azure SSML prosody (see voice.service.ts isRoastSpeak).
 * The only text-side delivery lever left is length: if the full line exceeds
 * the 200-char TTS budget, the trailing teaching sentence is shed and the
 * voice reads the punchy first sentence only. pickLine()/getRoastForWrong()
 * already cap at 200, so this is a defensive no-op in practice;
 * speakRoast() calls it so the voice never reads a mid-word chopped line.
 */
export function toSpokenRoastLine(line: string): string {
  const text = (line || '').trim();
  if (!text) return text;
  if (text.length <= 200) return text;
  // No lookbehind — Hermes (React Native) historically lacks it. Splitting
  // on the terminator+space consumes the mark, so re-add one period.
  const first = text.split(/[.!?]\s+/)[0]?.trim() || '';
  if (first) {
    const tight = `${first}.`;
    if (tight.length <= 200) return tight;
    return tight.slice(0, 200);
  }
  return text.slice(0, 200);
}

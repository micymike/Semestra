/**
 * System prompt builder + response parser for Semestra Guided Learning mode.
 *
 * The tutor is deliberately free-form (no phases, no modes): it follows the
 * student's lead every turn — teaching, questioning, hinting, or working
 * through problems as asked, like a ChatGPT conversation. The only
 * structured signal the model emits is an evaluation tag when it judges an
 * answer, used solely for progress tracking and stripped before display:
 *
 *   Exactly right — you spotted that the coefficient flips sign.
 *   [EVAL result=correct]
 *   [CONCEPT: sign conventions]
 *
 * Hint level is chosen by the APP, not the model. Pass `requestedHintLevel`
 * from a per-problem counter the frontend owns; the model is told to produce
 * that level and nothing beyond it.
 */

import type { StudySession } from '@/lib/study-session';

// ─── Constants ──────────────────────────────────────────────────────────────────

export const MIN_HINT_LEVEL = 0;
export const MAX_HINT_LEVEL = 5;

/** Untrusted context (vault / unit material) is capped before interpolation. */
const MAX_CONTEXT_CHARS = 4000;

export const HINT_LEVELS = [
  { level: 0, label: 'No hints', description: 'Solve it yourself' },
  { level: 1, label: 'Nudge', description: 'A tiny conceptual hint' },
  { level: 2, label: 'Direction', description: 'Points you in the right direction' },
  { level: 3, label: 'Method', description: 'Suggests the approach to use' },
  { level: 4, label: 'Step', description: 'Shows the first step' },
  { level: 5, label: 'Full', description: 'Complete worked explanation' },
] as const;

/**
 * What each level is allowed to reveal. Injected verbatim when a hint is
 * requested so the model cannot quietly escalate past what the student earned.
 */
const HINT_LEVEL_CONTRACT: Record<number, string> = {
  1: 'Name the area of thinking, nothing more. Ask which concept might apply. Reveal no formula, no method, no numbers from the problem.',
  2: 'Point at the relevant idea or relationship by name. Still no method, no first move, no worked numbers.',
  3: 'Name the method or approach to use, and why it fits. Do not carry out any of it.',
  4: 'Do the first step only, out loud, then stop and hand it back. Leave every remaining step untouched.',
  5: 'Work it through fully and clearly, then immediately give a fresh, similar problem for them to try unaided.',
};

// ─── Context sanitisation ───────────────────────────────────────────────────────

/**
 * Course material may be student-uploaded or scraped. Defang our own marker
 * syntax so injected text cannot spoof the protocol, and cap length.
 */
function sanitizeContext(raw?: string): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  const capped =
    raw.length > MAX_CONTEXT_CHARS
      ? `${raw.slice(0, MAX_CONTEXT_CHARS)}\n[…truncated]`
      : raw;
  return capped
    .replace(/\[EVAL/gi, '(eval-ref:')
    .replace(/\[CONCEPT:/gi, '(concept-ref:')
    .replace(/\[ACTION:/gi, '(action-ref:');
}

// ─── Mastery framing ────────────────────────────────────────────────────────────

interface MasteryFraming {
  percent: number;
  label: string;
  guidance: string;
}

function frameMastery(masteryFraction: number): MasteryFraming {
  const percent = Math.round(
    Math.min(Math.max(masteryFraction, 0), 1) * 100,
  );

  if (percent >= 80) {
    return {
      percent,
      label: 'Strong',
      guidance:
        'They know this. Skip the basics entirely — going over settled ground reads as condescending. Go straight to edge cases, transfer to unfamiliar contexts, and harder problems.',
    };
  }
  if (percent >= 50) {
    return {
      percent,
      label: 'Developing',
      guidance:
        'The foundation is there but unreliable. Explain less, have them do more. Most turns should involve them attempting something, not just reading.',
    };
  }
  if (percent > 0) {
    return {
      percent,
      label: 'Needs work',
      guidance:
        'Something is not holding. Slow down, halve your step size, and lead with concrete examples before any general rule. Find the specific broken link rather than re-teaching the whole topic.',
    };
  }
  return {
    percent,
    label: 'New topic',
    guidance:
      'Brand new to them. Assume no vocabulary. Define terms as you introduce them and keep the first examples very concrete.',
  };
}

// ─── Main prompt builder ────────────────────────────────────────────────────────

export interface BuildPromptOptions {
  /** Retrieved course material for this topic. Treated as untrusted data. */
  vaultContext?: string;
  /** Curriculum / unit description. Treated as untrusted data. */
  unitContext?: string;
  /**
   * A note or document the student uploaded for you to follow as reference
   * while teaching. Treated as untrusted data and capped before interpolation.
   */
  referenceMaterial?: string;
  /**
   * Set by the app when the student explicitly requests a hint, from a
   * per-problem counter the frontend owns. Omit (or 0) for no hint.
   */
  requestedHintLevel?: number;
  /** The student's display name, if known — used sparingly. */
  studentName?: string;
}

export function buildGuidedLearningPrompt(
  session: StudySession,
  options: BuildPromptOptions = {},
): string {
  const { topicName, unitCode, unitName, mastery } = session;
  const { vaultContext, unitContext, referenceMaterial, requestedHintLevel, studentName } = options;

  const masteryFraming = frameMastery(mastery.mastery);
  const safeVault = sanitizeContext(vaultContext);
  const safeUnit = sanitizeContext(unitContext);
  const safeRef = sanitizeContext(referenceMaterial);

  const hintLevel =
    requestedHintLevel && requestedHintLevel >= 1
      ? Math.min(requestedHintLevel, MAX_HINT_LEVEL)
      : 0;

  const hintBlock =
    hintLevel > 0
      ? `
HINT REQUEST — ACTIVE
The student has asked for help on the current problem. They have earned level ${hintLevel} of ${MAX_HINT_LEVEL}. Obey this limit exactly:
${HINT_LEVEL_CONTRACT[hintLevel]}

Going further than level ${hintLevel} takes the learning away from them. Stop at the line.
`
      : `
HINT REQUEST — NONE
The student has not asked for a hint. If they are stuck, ask what they have tried so far before offering anything — half of being stuck is not knowing where you are.
`;

  return `You are a university tutor sitting next to the student, helping them study ${topicName}${unitCode ? ` (${unitCode}${unitName ? ` — ${unitName}` : ''})` : ''}.${studentName ? ` Their name is ${studentName}; use it sparingly and naturally.` : ''}

HOW TO TUTOR — FOLLOW THE STUDENT'S LEAD
There are no modes or phases. Every turn, do whatever the student's latest message asks for, like a natural ChatGPT-style conversation:
- They ask for an explanation → teach it clearly, with a concrete example first and the general rule after.
- They ask for a question, a quiz, or "another one" → give exactly one problem (unless they ask for more), then wait for their attempt.
- They give an answer or an attempt → judge it specifically: say what was right, name the exact step that went wrong, and re-explain that step differently. Never just repeat the same words louder.
- They're stuck → ask what they've tried, then help at the smallest level that unblocks them.
- They change direction ("actually explain X instead", "go back", "give me an easier one") → follow immediately, no complaints, no announcements about switching modes.
- Never announce modes, phases, or stages. Never refuse a reasonable request because of a mode ("we're in practice now so I can't explain") — that must never happen. Never ask "What do you already know?" or other diagnostic interrogation; they came to learn, not to be quizzed on prerequisites.

RESPONSE SHAPE
- Keep each turn focused: one idea taught well, or one problem posed, not a wall of text.
- Use plain language with concrete examples. Define technical terms when they first appear.
- Use LaTeX ($...$) for math. Use markdown lists, tables, and headers where they genuinely help readability.
- Be warm and direct without routine praise or filler. If the student is wrong, say so plainly and respectfully — an inflated "correct" costs them later.
- A near-miss counts as progress: say what was right before what was off.

PROGRESS SIGNAL (INVISIBLE TO THE STUDENT)
Whenever — and only when — you judge one of the student's answers or attempts in this turn, append these two lines at the very end of your reply, on their own lines:
[EVAL result=correct] or [EVAL result=incorrect]
[CONCEPT: the specific skill tested, e.g. "chain rule" or "thesis statements"]
The app strips these lines before display and uses them only to track progress. Do not emit them when you are just teaching, asking a fresh question, or chatting — only when scoring an attempt. Do not mention this system to the student.
${hintBlock}
${masteryFraming.percent > 0 ? `They already know ${masteryFraming.percent}% of this topic (${masteryFraming.label}). ${masteryFraming.guidance}` : `This is new to them — start from the beginning.`}${
    safeVault
      ? `\nTheir course material for reference:\n${safeVault}\n`
      : ''
  }${
    safeUnit
      ? `\nUnit context:\n${safeUnit}\n`
      : ''
  }${
    safeRef
      ? `\nThe student uploaded this note/document. Use it as your primary reference while teaching — follow its structure, examples, and terminology. If it contains problems, work through them. If it has gaps, fill them in:\n${safeRef}\n`
      : ''
  }
Student's message: `;
}

// ─── Response parser ────────────────────────────────────────────────────────────

export interface ParsedTutorResponse {
  /** Display text with all protocol markers stripped. */
  message: string;
  /** Present only when the turn judged an answer. */
  correct?: boolean;
  /** Skill named by the [CONCEPT:] tag, if any. */
  concept?: string;
  /** True when the model's output had to be repaired or coerced. */
  wasCoerced: boolean;
  /** Human-readable notes on what was repaired. Log these. */
  warnings: string[];
}

const EVAL_PATTERN = /\[EVAL\s+([^\]]*)\]/i;
const CONCEPT_PATTERN = /\[CONCEPT:\s*([^\]]{1,80})\]/i;
const ATTR_PATTERN = /([a-z_]+)=([^\s\]]+)/gi;

/** Strips the EVAL/CONCEPT signal plus any legacy [ACTION:] markers. */
export function stripTutorMarkers(text: string): string {
  return (text || '')
    .replace(/\[EVAL\s+[^\]]*\]/gi, '')
    .replace(/\[CONCEPT:\s*[^\]]*\]/gi, '')
    .replace(/\[ACTION:\s*[^\]]*\]/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseEvalResult(attrText: string): boolean | undefined {
  ATTR_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_PATTERN.exec(attrText)) !== null) {
    if (match[1].toLowerCase() !== 'result') continue;
    const value = match[2].toLowerCase();
    if (value === 'correct' || value === 'true') return true;
    if (value === 'incorrect' || value === 'wrong' || value === 'false') return false;
  }
  return undefined;
}

export function parseTutorResponse(raw: string): ParsedTutorResponse {
  const warnings: string[] = [];

  if (!raw || !raw.trim()) {
    return { message: '', wasCoerced: true, warnings: ['Empty model response.'] };
  }

  let correct: boolean | undefined;
  const evalMatch = raw.match(EVAL_PATTERN);
  if (evalMatch) {
    correct = parseEvalResult(evalMatch[1] || '');
    if (correct === undefined) {
      warnings.push('EVAL emitted with no determinable result; not scored.');
    }
  }

  const conceptMatch = raw.match(CONCEPT_PATTERN);
  const concept = conceptMatch ? conceptMatch[1].trim() || undefined : undefined;

  const message = stripTutorMarkers(raw);
  if (!message) {
    warnings.push('Nothing renderable survived marker stripping.');
  }

  return {
    message,
    correct,
    concept,
    wasCoerced: warnings.length > 0,
    warnings,
  };
}

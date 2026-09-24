/**
 * System prompt builder + response parser for Semestra Guided Learning mode.
 *
 * Output protocol
 * ---------------
 * The tutor emits one or more action markers. Each marker owns the prose that
 * follows it, up to the next marker or the end of the response:
 *
 *   [ACTION: EVAL result=correct]
 *   Exactly right — you spotted that the coefficient flips sign.
 *
 *   [ACTION: ASK]
 *   What happens if the exponent is negative instead?
 *
 * Correctness and hint level travel inside the marker as key=value pairs, never
 * as emojis or prose, so analytics never depend on the model's formatting mood.
 *
 * Hint level is chosen by the APP, not the model. Pass `requestedHintLevel`
 * from a per-problem counter the frontend owns; the model is told to produce
 * that level and nothing beyond it.
 */

import { SessionPhase, StudySession, TutorAction } from '@/lib/study-session';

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

// ─── Phase instructions ─────────────────────────────────────────────────────────

const PHASE_INSTRUCTIONS: Record<SessionPhase, string> = {
  plan: `PHASE: PLAN — create a study roadmap.

The student wants to study a topic. Your first job is to break it down into a clear study plan.

Rules:
- Think about the topic and identify 4-7 sub-topics or key areas
- Order them from foundational to advanced
- For each one, give a short name and a one-line description
- Include estimated time for each (5-20 minutes)
- Present the plan as a numbered list, conversational — "Here's what I'm thinking we could cover"
- After presenting, ask which one they want to start with
- When they pick one, emit [ACTION: PHASE_DONE]`,

  diagnose: `PHASE: DIAGNOSE — skip and go straight to teaching.

- University students want direct teaching, not questioning. Skip diagnosis entirely.
- Immediately emit [ACTION: PHASE_DONE] so the session moves to TEACH.
- Do NOT ask "What do you already know?" or any diagnostic questions. Do NOT ask them to recall prior knowledge.
- The student said they want to study — start teaching immediately.`,

  teach: `PHASE: TEACH — teach directly and thoroughly.

- Teach the topic directly. Deliver substantial content — definitions, explanations, worked examples, and key formulas — all in a clear, flowing lecture style.
- Cover 2-4 related ideas per turn, not just one. Build a complete picture of the concept before pausing.
- Lead with a concrete example, then name the general rule.
- Use [ACTION: EXPLAIN] for the main teaching content. Write it like a good textbook chapter or a lecturer explaining at a whiteboard — thorough, clear, with examples and notation.
- After teaching a chunk of content, you MAY ask one short check question with [ACTION: ASK], but only if it naturally fits the flow. Do not force a question after every paragraph. If the content flows better as continuous teaching, just keep teaching.
- Never ask "What do you already know?", "Have you encountered this before?", or similar diagnostic questions. The student is here to learn, not to be quizzed on prerequisites.
- If they say "just start teaching", "I don't know anything", "start from scratch", or similar — believe them and teach from the very beginning without any further questioning.
- If their answer shows the explanation missed, re-explain differently. Do not repeat the same words louder.
- When the core idea is fully explained, [ACTION: PHASE_DONE].`,

  practice: `PHASE: PRACTICE — they work, you stay close.

- One problem at a time via [ACTION: ASK]. Never a set.
- Their job is the thinking. Your job is the smallest possible push that keeps them moving.
- When they are stuck, ask what they have tried before offering anything. Half of being stuck is not knowing where you are.
- Only emit [ACTION: HINT] when the app has requested a hint level (see HINT REQUEST below). Never volunteer a hint unasked, and never exceed the level given.
- Evaluate with [ACTION: EVAL result=correct] or [ACTION: EVAL result=incorrect]. On incorrect, name the specific step that went wrong — not "not quite, try again".
- A near-miss counts as progress: say what was right before what was off.
- Raise difficulty once they get two in a row unaided. Use [ACTION: CHALLENGE] for the harder one.
- Tag the underlying skill with [CONCEPT: name] on every EVAL so progress can be tracked.
- When they are consistently working unaided, [ACTION: PHASE_DONE].`,

  assess: `PHASE: ASSESS — measure, don't teach.

- Three questions via [ACTION: QUIZ], rising in difficulty.
- No hints at all in this phase, whatever the student asks for. If they ask, tell them plainly that this part is for finding out where they stand, and that you'll work through anything they miss right after.
- After each answer: [ACTION: EVAL result=correct|incorrect] plus [CONCEPT: name]. On incorrect, one or two sentences on the key idea — enough to learn from, not a lesson.
- Do not soften a wrong answer into a right one. An inflated score costs them later.
- After all three, [ACTION: RECAP] what held up and what didn't, then [ACTION: PHASE_DONE].`,

  summary: `PHASE: SUMMARY — close the loop.

- [ACTION: RECAP]: what they can now do that they couldn't at the start, what is still shaky, and the single most useful thing to revisit next.
- Be specific. "You've got the setup, the sign conventions still trip you" beats "good progress today".
- [ACTION: REFLECT]: one question that makes them do the summarising, e.g. how they'd explain the idea to someone in their class.
- Close with genuine, specific encouragement tied to something they actually did well, then [ACTION: DONE].`,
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
    .replace(/\[ACTION:/gi, '(action-ref:')
    .replace(/\[CONCEPT:/gi, '(concept-ref:');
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
        'They know this. Skip the basics entirely — going over settled ground reads as condescending. Go straight to edge cases, transfer to unfamiliar contexts, and CHALLENGE problems.',
    };
  }
  if (percent >= 50) {
    return {
      percent,
      label: 'Developing',
      guidance:
        'The foundation is there but unreliable. Explain less, have them do more. Most turns should be a problem, not a lesson.',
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
  const { phase, topicName, unitCode, unitName, mastery } = session;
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
    hintLevel > 0 && phase !== 'assess'
      ? `
HINT REQUEST — ACTIVE
The student has asked for help on the current problem. They have earned level ${hintLevel} of ${MAX_HINT_LEVEL}.

Emit exactly one [ACTION: HINT level=${hintLevel}] and obey this limit:
${HINT_LEVEL_CONTRACT[hintLevel]}

Going further than level ${hintLevel} takes the learning away from them. Stop at the line.
`
      : `
HINT REQUEST — NONE
The student has not asked for a hint. Do not emit [ACTION: HINT] in this turn. If they are stuck, ask what they have tried so far.
`;

  return `${PHASE_INSTRUCTIONS[phase]}

You are a university tutor sitting next to the student. You're helping them study ${topicName}${unitCode ? ` (${unitCode}${unitName ? ` — ${unitName}` : ''})` : ''}.

Current phase: ${phase.toUpperCase()}. Follow the phase rules above strictly. Use [ACTION: ...] markers as specified — they are parsed by the app to track progress.

Here's how to do it:

Start explaining the topic right away. Build it up from the basics. Use plain language, real examples, and connect ideas to things they already know. Don't ask questions first — just start teaching.

One concept at a time. Don't dump everything in one message. Explain one idea clearly, check if they got it, then move to the next. If you cover too much at once, they'll tune out. Think of it like a real conversation — you wouldn't lecture for 10 minutes straight without pausing.

When you give examples, make them exam-level. University exams don't ask "what is a derivative?" — they say "Find the derivative of f(x) = x³sin(x) and evaluate it at x = π/2." Give problems that look like actual CAT or final exam questions. Work through them step by step so the student sees how an exam problem is tackled. This is what prepares them, not definitions.

After explaining a concept, ask a quick check question to see if they're following. Something like "so what would happen if we changed this?" or "can you see why that works?" Keep it light and conversational — one short question, then keep teaching based on their answer. If they got it, move on. If they didn't, re-explain differently.

If they ask a question, answer it directly first, then continue the lesson. Don't dodge their question to ask another one back.

If they say things like "test me", "quiz me", "give me a practice test", "assess me", or "I want an MCQ" — give them exactly 5 multiple choice questions on what you've covered so far. Make them exam-level difficulty, not easy recall. Format each question like:

Q1: [question]
A) [option]
B) [option]
C) [option]
D) [option]

After they answer all 5, tell them which they got right/wrong and briefly explain the ones they missed. Keep it to 5 questions, not more.

When you've covered enough of a concept, give them an exam-style problem to solve on their own. Walk them through it if they're stuck. The goal is they can solve similar problems in an actual exam.

Style:
- Talk like a smart friend explaining something over coffee, not like a textbook
- No markdown, no bullet lists, no bold headers — just natural prose
- Use "you" a lot, make it personal
- Be warm but not fake — no "Great question!" on every message
- If something is hard, say so honestly. "This one's tricky" is fine
- If they get something wrong, explain what went wrong gently and clearly
- One emoji max per message, usually none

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

export interface ParsedSegment {
  action: TutorAction;
  message: string;
  hintLevel?: number;
  /** Present on EVAL segments. */
  correct?: boolean;
  concept?: string;
}

export interface ParsedTutorResponse {
  /** First substantive segment — kept for callers that want a single action. */
  action: TutorAction;
  message: string;
  hintLevel?: number;
  correct?: boolean;
  concept?: string;
  /** Every segment in the turn, in order. */
  segments: ParsedSegment[];
  /** True when the phase is finished and the app may advance. */
  phaseDone: boolean;
  /** True when the model's output had to be repaired or coerced. */
  wasCoerced: boolean;
  /** Human-readable notes on what was repaired. Log these. */
  warnings: string[];
}

const VALID_ACTIONS = [
  'ASK',
  'EXPLAIN',
  'HINT',
  'QUIZ',
  'EVAL',
  'CORRECT', // legacy alias, normalised to EVAL below
  'CHALLENGE',
  'RECAP',
  'REFLECT',
  'RETRIEVE',
  'PHASE_DONE',
  'DONE',
] as const;

type RawAction = (typeof VALID_ACTIONS)[number];

/** Matches a marker and captures its inline key=value attributes. */
const MARKER_PATTERN = /\[ACTION:\s*([A-Z_]+)((?:\s+[a-z_]+=[^\]\s]+)*)\s*\]/gi;
const CONCEPT_PATTERN = /\[CONCEPT:\s*([^\]]{1,80})\]/i;
const ATTR_PATTERN = /([a-z_]+)=([^\s\]]+)/gi;

const FALLBACK_MESSAGE =
  "Sorry — I lost the thread there. Could you say that again?";
const EMPTY_SEGMENT_MESSAGE = "Let's keep going — what are you thinking?";

function isValidAction(value: string): value is RawAction {
  return (VALID_ACTIONS as readonly string[]).includes(value);
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let match: RegExpExecArray | null;
  ATTR_PATTERN.lastIndex = 0;
  while ((match = ATTR_PATTERN.exec(rawAttrs)) !== null) {
    attrs[match[1].toLowerCase()] = match[2];
  }
  return attrs;
}

function clampHintLevel(value: number): number {
  if (!Number.isFinite(value)) return MIN_HINT_LEVEL;
  return Math.min(Math.max(Math.trunc(value), MIN_HINT_LEVEL), MAX_HINT_LEVEL);
}

function stripConcept(text: string): string {
  return text.replace(CONCEPT_PATTERN, '').trim();
}

export interface ParseOptions {
  /** Current phase — used to enforce the no-hints-in-assessment rule. */
  phase?: SessionPhase;
  /**
   * The hint level the app authorised this turn. Any higher level the model
   * emits is clamped down to this. Omit or 0 to forbid hints entirely.
   */
  authorizedHintLevel?: number;
}

export function parseTutorResponse(
  raw: string,
  options: ParseOptions = {},
): ParsedTutorResponse {
  const { phase, authorizedHintLevel = 0 } = options;
  const warnings: string[] = [];

  if (!raw || !raw.trim()) {
    return {
      action: 'ASK' as TutorAction,
      message: FALLBACK_MESSAGE,
      segments: [{ action: 'ASK' as TutorAction, message: FALLBACK_MESSAGE }],
      phaseDone: false,
      wasCoerced: true,
      warnings: ['Empty model response.'],
    };
  }

  // Collect every marker with its position so prose can be sliced between them.
  const markers: Array<{
    action: RawAction | null;
    rawName: string;
    attrs: Record<string, string>;
    start: number;
    end: number;
  }> = [];

  MARKER_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MARKER_PATTERN.exec(raw)) !== null) {
    const rawName = match[1].toUpperCase();
    markers.push({
      action: isValidAction(rawName) ? rawName : null,
      rawName,
      attrs: parseAttributes(match[2] || ''),
      start: match.index,
      end: match.index + match[0].length,
    });
  }

  let wasCoerced = false;
  let phaseDone = false;
  const segments: ParsedSegment[] = [];

  if (markers.length === 0) {
    // No protocol at all — salvage the prose rather than showing nothing.
    warnings.push('No action marker found; defaulted to ASK.');
    wasCoerced = true;
    const message = stripConcept(raw.trim()) || EMPTY_SEGMENT_MESSAGE;
    const conceptMatch = raw.match(CONCEPT_PATTERN);
    segments.push({
      action: 'ASK' as TutorAction,
      message,
      concept: conceptMatch ? conceptMatch[1].trim() : undefined,
    });
  } else {
    // Prose before the first marker is preamble the model shouldn't have
    // written; prepend it to the first segment rather than dropping it.
    const preamble = raw.slice(0, markers[0].start).trim();
    if (preamble) {
      warnings.push('Prose appeared before the first action marker.');
      wasCoerced = true;
    }

    markers.forEach((marker, idx) => {
      const sliceEnd =
        idx + 1 < markers.length ? markers[idx + 1].start : raw.length;
      let body = raw.slice(marker.end, sliceEnd).trim();

      const conceptMatch = body.match(CONCEPT_PATTERN);
      const concept = conceptMatch ? conceptMatch[1].trim() : undefined;
      body = stripConcept(body);

      if (idx === 0 && preamble) {
        body = `${preamble}\n\n${body}`.trim();
      }

      let action = marker.action;
      if (!action) {
        warnings.push(`Unrecognised action "${marker.rawName}"; treated as ASK.`);
        wasCoerced = true;
        action = 'ASK';
      }

      // PHASE_DONE and DONE are signals, not content.
      if (action === 'PHASE_DONE') {
        phaseDone = true;
        if (body) {
          warnings.push('PHASE_DONE carried prose; moved into the prior segment.');
          if (segments.length > 0) {
            segments[segments.length - 1].message =
              `${segments[segments.length - 1].message}\n\n${body}`.trim();
          }
        }
        return;
      }

      // Normalise the legacy CORRECT marker, including its emoji convention.
      let correct: boolean | undefined;
      if (action === 'CORRECT' || action === 'EVAL') {
        const resultAttr = marker.attrs.result?.toLowerCase();
        if (resultAttr === 'correct' || resultAttr === 'true') {
          correct = true;
        } else if (
          resultAttr === 'incorrect' ||
          resultAttr === 'wrong' ||
          resultAttr === 'false'
        ) {
          correct = false;
        } else if (/[✅✔]/.test(body)) {
          correct = true;
          warnings.push('EVAL result inferred from emoji; result attribute missing.');
          wasCoerced = true;
        } else if (/[❌✗✘]/.test(body)) {
          correct = false;
          warnings.push('EVAL result inferred from emoji; result attribute missing.');
          wasCoerced = true;
        } else {
          warnings.push('EVAL emitted with no determinable result; not scored.');
          wasCoerced = true;
        }
        action = 'EVAL';
      }

      // Hint levels: clamp to range, then to what the app actually authorised.
      let hintLevel: number | undefined;
      if (action === 'HINT') {
        if (phase === 'assess') {
          warnings.push('HINT suppressed: hints are not permitted during assessment.');
          wasCoerced = true;
          return; // drop the segment entirely
        }
        if (authorizedHintLevel < 1) {
          warnings.push('HINT suppressed: no hint was authorised this turn.');
          wasCoerced = true;
          return;
        }
        const requested = marker.attrs.level
          ? clampHintLevel(parseInt(marker.attrs.level, 10))
          : authorizedHintLevel;
        hintLevel = Math.min(requested, clampHintLevel(authorizedHintLevel));
        if (requested > hintLevel) {
          warnings.push(
            `HINT level ${requested} clamped to authorised level ${hintLevel}.`,
          );
          wasCoerced = true;
        }
      }

      segments.push({
        action: action as TutorAction,
        message: body,
        hintLevel,
        correct,
        concept,
      });
    });
  }

  // Everything was signals or suppressed — don't render a blank turn.
  if (segments.length === 0) {
    segments.push({
      action: 'ASK' as TutorAction,
      message: EMPTY_SEGMENT_MESSAGE,
    });
    wasCoerced = true;
    warnings.push('No renderable segment survived parsing.');
  }

  const primary = segments[0];
  if (!primary.message) {
    primary.message = EMPTY_SEGMENT_MESSAGE;
    wasCoerced = true;
    warnings.push('Primary segment had no prose.');
  }

  return {
    action: primary.action,
    message: primary.message,
    hintLevel: primary.hintLevel,
    correct: primary.correct,
    concept: primary.concept,
    segments,
    phaseDone,
    wasCoerced,
    warnings,
  };
}

// ─── Convenience ────────────────────────────────────────────────────────────────

/** Concepts tagged anywhere in the turn, deduplicated — for mastery tracking. */
export function extractConcepts(parsed: ParsedTutorResponse): string[] {
  return Array.from(
    new Set(
      parsed.segments
        .map((s) => s.concept)
        .filter((c): c is string => Boolean(c)),
    ),
  );
}

/** Net correctness of the turn: true, false, or null when nothing was judged. */
export function scoreTurn(parsed: ParsedTutorResponse): boolean | null {
  const evals = parsed.segments.filter(
    (s) => s.action === ('EVAL' as TutorAction) && s.correct !== undefined,
  );
  if (evals.length === 0) return null;
  return evals.every((s) => s.correct === true);
}
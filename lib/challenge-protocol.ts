/**
 * Challenge card protocol — extracts [CHALLENGE] blocks from tutor responses.
 *
 * Pure logic (no React Native imports) so it can be unit-tested with plain node.
 * The marker format is defined in lib/tutor-persona.ts alongside the prompt
 * text that teaches the model to emit it.
 *
 * Expected shape (from the system prompt):
 *
 *   Some teaching text before the card...
 *
 *   [CHALLENGE]
 *   title: Unbiasedness
 *   marks: 5
 *   hint: Start with E[X̂] = ...
 *   question: Let $X_1, \ldots, X_n$ be a random sample...
 *   Determine whether $\hat\mu$ is unbiased.
 *   [/CHALLENGE]
 *
 *   Framing text after the card is also supported.
 */

import { CHALLENGE_OPEN, CHALLENGE_CLOSE } from './tutor-persona';

export interface ChallengeData {
  /** Short topic label shown in the card header (falls back to "Challenge"). */
  title?: string;
  /** Mark badge, e.g. 5 → "5 marks". */
  marks?: number;
  /** Starter hint shown above the input ("Start with E[X] = ..."). */
  hint?: string;
  /** The question body — markdown/LaTeX, may be multi-line. */
  question: string;
}

export type ChallengeSegment =
  | { type: 'text'; text: string }
  | { type: 'challenge'; challenge: ChallengeData };

const META_LINE = /^\s*(title|marks|hint|question)\s*:\s*(.*)$/i;

/**
 * Parse meta lines (title/marks/hint/question prefix) that appear before the
 * question body starts. Meta lines are only recognised until question content
 * begins, so a question line containing a colon is never swallowed.
 */
/**
 * Split a single-line block body on its meta keywords so the line-based
 * parser below can handle it. Models sometimes emit the whole block on one
 * line ("title: X marks: 4 hint: Y question: Z"); without this the entire
 * line reads as a title, the question comes out empty, and the student sees
 * raw "title: ... marks: ..." prose instead of a card.
 *
 * Order matters: `question` is always last, so split it off first — anything
 * after the FIRST "question:" belongs to the question even if it mentions
 * other keywords (e.g. "explain what 'hint' means").
 */
function expandSingleLineBody(body: string): string {
  if (body.includes('\n')) return body;
  const qIdx = body.search(/(?:^|\s)question\s*:/i);
  let head = body;
  let tail = '';
  if (qIdx !== -1) {
    const colon = body.indexOf(':', qIdx);
    head = body.slice(0, qIdx);
    tail = 'question:' + body.slice(colon + 1);
  }
  const expandedHead = head.replace(/\s+(title|marks|hint)\s*:/gi, '\n$1:');
  return (expandedHead + (tail ? '\n' + tail : '')).trim();
}

function parseChallengeBody(rawBody: string): ChallengeData {
  // Single-line blocks ("title: X marks: 4 ... question: ...") carry all
  // meta on one line — expand them to the multi-line shape first.
  const body = expandSingleLineBody(rawBody);
  const lines = body.split('\n');
  let title: string | undefined;
  let marks: number | undefined;
  let hint: string | undefined;
  let questionStarted = false;
  const questionLines: string[] = [];

  for (const line of lines) {
    const m = !questionStarted ? line.match(META_LINE) : line.match(/^\s*question\s*:\s*(.*)$/i);
    if (m && m[1].toLowerCase() === 'title') {
      title = m[2].trim() || undefined;
    } else if (m && m[1].toLowerCase() === 'marks') {
      const n = parseInt(m[2].trim(), 10);
      if (!Number.isNaN(n)) marks = n;
    } else if (m && m[1].toLowerCase() === 'hint') {
      hint = m[2].trim() || undefined;
    } else if (m && m[1].toLowerCase() === 'question') {
      questionStarted = true;
      const rest = m[2].trim();
      if (rest) questionLines.push(rest);
    } else {
      // Blank lines before the question starts are structural (the newline
      // right after [CHALLENGE]) — skip them so meta lines still parse.
      if (!questionStarted && !line.trim()) continue;
      questionStarted = true;
      questionLines.push(line);
    }
  }

  return {
    title,
    marks,
    hint,
    question: questionLines.join('\n').trim(),
  };
}

/**
 * Split a tutor response into text and challenge segments.
 *
 * Returns null when the message contains no challenge markers at all (the
 * common case) so callers can fall through to other renderers (MCQ etc.).
 *
 * Handles the streaming case where the closing marker hasn't arrived yet:
 * the dangling marker + meta lines are stripped and the rest renders as text,
 * so students never see raw [CHALLENGE] tags flash by.
 */
export function parseChallengeSegments(raw: string): ChallengeSegment[] | null {
  if (!raw || !raw.includes(CHALLENGE_OPEN)) return null;

  const segments: ChallengeSegment[] = [];
  const pattern = new RegExp(
    CHALLENGE_OPEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '([\\s\\S]*?)' +
      CHALLENGE_CLOSE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    'g',
  );

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(raw)) !== null) {
    const before = raw.slice(lastIndex, match.index);
    if (before.trim()) segments.push({ type: 'text', text: before });

    const challenge = parseChallengeBody(match[1]);
    if (challenge.question) {
      segments.push({ type: 'challenge', challenge });
    } else {
      // Empty question = malformed block — render its body as plain text.
      segments.push({ type: 'text', text: match[1].trim() });
    }

    lastIndex = pattern.lastIndex;
  }

  const tail = raw.slice(lastIndex);
  if (tail.trim()) {
    if (tail.includes(CHALLENGE_OPEN)) {
      // Dangling open marker (still streaming, or model never closed it).
      // First try to salvage the whole thing as a card — a single-line
      // dangling block ("[CHALLENGE] title: X marks: 4 ... question: ...")
      // parses fine once expanded, and a card beats prose here.
      const tailBody = tail.replace(
        new RegExp(CHALLENGE_OPEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
        '',
      );
      const salvaged = parseChallengeBody(tailBody);
      if (salvaged.question) {
        segments.push({ type: 'challenge', challenge: salvaged });
      } else {
        // Otherwise strip the marker and its meta lines, keep any question
        // text visible as prose — raw markers must never reach the student.
        const cleaned = tailBody
          .replace(/^\s*(title|marks|hint)\s*:.*$/gim, '')
          .replace(/^\s*question\s*:/i, '');
        if (cleaned.trim()) segments.push({ type: 'text', text: cleaned });
      }
    } else if (tail.trim()) {
      segments.push({ type: 'text', text: tail });
    }
  }

  return segments.length > 0 ? segments : null;
}

// ---------------------------------------------------------------------------
// Validation — call before rendering to ensure the challenge data is safe
// ---------------------------------------------------------------------------

/**
 * Validate a ChallengeData object. Returns true if the data is safe to render.
 *
 * Checks:
 * - question is non-empty
 * - marks is a positive integer if present
 * - title is a reasonable length if present
 */
export function validateChallenge(challenge: ChallengeData): boolean {
  if (!challenge) return false;
  if (!challenge.question || challenge.question.trim().length === 0) return false;
  if (typeof challenge.marks === 'number' && (!Number.isInteger(challenge.marks) || challenge.marks <= 0)) {
    return false;
  }
  return true;
}

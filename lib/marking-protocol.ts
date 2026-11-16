/**
 * Marking protocol — extracts [MARKING] rubric blocks from tutor responses.
 *
 * Pure logic (no React Native imports) so it can be unit-tested with plain node.
 * The marker format is defined in lib/tutor-persona.ts alongside the prompt
 * text that teaches the model to emit it.
 *
 * Expected shape:
 *
 *   Some encouragement text before the rubric...
 *
 *   [MARKING]
 *   score: 3
 *   max: 5
 *   verdict: Good start
 *   encouragement: MKKUUU 🍑🔥 you're getting the setup right, bro!
 *   criterion: 1 | Applying expectation | 1/1 | correct | You correctly started.
 *   criterion: 2 | Correct algebra | 0/1 | incorrect | The algebra doesn't follow.
 *   [/MARKING]
 *
 *   Let's fix your working...
 */

import { MARKING_OPEN, MARKING_CLOSE } from './tutor-persona';

export interface RubricCriterion {
  number: number;
  name: string;
  score: number;
  max: number;
  correct: boolean;
  feedback: string;
}

export interface MarkingData {
  score: number;
  max: number;
  verdict: string;
  encouragement: string;
  criteria: RubricCriterion[];
}

export type MarkingSegment =
  | { type: 'text'; text: string }
  | { type: 'marking'; marking: MarkingData };

function parseCriterion(line: string): RubricCriterion | null {
  // Format: criterion: 1 | Name | 1/1 | correct | Feedback text
  const m = line.match(/^\s*criterion\s*:\s*(.+)$/i);
  if (!m) return null;

  const parts = m[1].split('|');
  if (parts.length < 5) return null;

  const number = parseInt(parts[0].trim(), 10) || 0;
  const name = parts[1].trim();
  const scoreMatch = parts[2].trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  const score = scoreMatch ? parseInt(scoreMatch[1], 10) : 0;
  const max = scoreMatch ? parseInt(scoreMatch[2], 10) : 1;
  const correct = parts[3].trim().toLowerCase().startsWith('correct');
  const feedback = parts.slice(4).join('|').trim();

  return { number, name, score, max, correct, feedback };
}

/**
 * Split a single-line marking body on its keywords so the line-based parser
 * below can handle it. Models sometimes emit the whole rubric on one line
 * ("score: 4 max: 5 verdict: Good ... criterion: 1 | ..."); without this the
 * first keyword wins and the verdict, encouragement and criteria are lost —
 * and a failed validation can leave raw "[MARKING]" text in front of a
 * student. Splits only when the body has no newlines at all.
 */
function expandSingleLineMarking(body: string): string {
  if (body.includes('\n')) return body;
  return body
    .replace(/\s+(score|max|verdict|encouragement|criterion)\s*:/gi, '\n$1:')
    .trim();
}

function parseMarkingBody(rawBody: string): MarkingData | null {
  // Single-line rubrics ("score: 4 max: 5 verdict: Good ...") lose every
  // field after the first without this — expand them first.
  const body = expandSingleLineMarking(rawBody);
  const lines = body.split('\n');
  let score = 0;
  let max = 5;
  let verdict = '';
  let encouragement = '';
  const criteria: RubricCriterion[] = [];
  let foundAny = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const scoreMatch = trimmed.match(/^score\s*:\s*(\d+)/i);
    const maxMatch = trimmed.match(/^max\s*:\s*(\d+)/i);
    const verdictMatch = trimmed.match(/^verdict\s*:\s*(.+)$/i);
    const encouragementMatch = trimmed.match(/^encouragement\s*:\s*(.+)$/i);

    if (scoreMatch) {
      score = parseInt(scoreMatch[1], 10);
      foundAny = true;
    } else if (maxMatch) {
      max = parseInt(maxMatch[1], 10);
      foundAny = true;
    } else if (verdictMatch) {
      verdict = verdictMatch[1].trim();
      foundAny = true;
    } else if (encouragementMatch) {
      encouragement = encouragementMatch[1].trim();
      foundAny = true;
    } else {
      const criterion = parseCriterion(trimmed);
      if (criterion) {
        criteria.push(criterion);
        foundAny = true;
      }
    }
  }

  if (!foundAny) return null;
  return { score, max, verdict, encouragement, criteria };
}

/**
 * Split a tutor response into text and marking segments.
 *
 * Returns null when the message contains no marking markers at all (the
 * common case) so callers can fall through to other renderers.
 *
 * Handles the streaming case where the closing marker hasn't arrived yet:
 * the dangling marker is stripped and the rest renders as text.
 */
export function parseMarkingSegments(raw: string): MarkingSegment[] | null {
  if (!raw || !raw.includes(MARKING_OPEN)) return null;

  const segments: MarkingSegment[] = [];
  const pattern = new RegExp(
    MARKING_OPEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '([\\s\\S]*?)' +
      MARKING_CLOSE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    'g',
  );

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(raw)) !== null) {
    const before = raw.slice(lastIndex, match.index);
    if (before.trim()) segments.push({ type: 'text', text: before });

    const marking = parseMarkingBody(match[1]);
    if (marking) {
      segments.push({ type: 'marking', marking });
    } else {
      segments.push({ type: 'text', text: match[1].trim() });
    }

    lastIndex = pattern.lastIndex;
  }

  const tail = raw.slice(lastIndex);
  if (tail.trim()) {
    if (tail.includes(MARKING_OPEN)) {
      const cleaned = tail
        .replace(new RegExp(MARKING_OPEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')
        .replace(/^\s*(score|max|verdict|encouragement)\s*:.*$/gim, '')
        .replace(/^\s*criterion\s*:.*$/gim, '');
      if (cleaned.trim()) segments.push({ type: 'text', text: cleaned });
    } else if (tail.trim()) {
      segments.push({ type: 'text', text: tail });
    }
  }

  return segments.length > 0 ? segments : null;
}

// ---------------------------------------------------------------------------
// Validation — call before rendering to ensure the marking data is safe
// ---------------------------------------------------------------------------

/**
 * Validate a MarkingData object. Returns true if the data is safe to render.
 *
 * Checks:
 * - score and max are non-negative integers
 * - score does not exceed max
 * - max is greater than 0
 * - each criterion has valid scores (score <= max, both >= 0)
 * - the rubric is internally consistent: criterion max values sum to the total
 *   max, and awarded criterion scores sum to the total score
 */
export function validateMarking(marking: MarkingData): boolean {
  if (!marking) return false;
  if (!Number.isInteger(marking.score) || !Number.isInteger(marking.max)) return false;
  if (marking.score < 0 || marking.max <= 0) return false;
  if (marking.score > marking.max) return false;

  if (marking.criteria.length > 0) {
    let criteriaMaxSum = 0;
    let criteriaScoreSum = 0;
    for (const c of marking.criteria) {
      if (!Number.isInteger(c.score) || !Number.isInteger(c.max)) return false;
      if (c.score < 0 || c.max < 0) return false;
      if (c.score > c.max) return false;
      criteriaMaxSum += c.max;
      criteriaScoreSum += c.score;
    }
    if (criteriaMaxSum !== marking.max) return false;
    // Without this the card can show "3/5" above a breakdown of five green
    // ticks — the header and the rubric must never disagree.
    if (criteriaScoreSum !== marking.score) return false;
  }

  return true;
}

/**
 * Sanitize a MarkingData object — clamp invalid values rather than rejecting.
 * Use this as a fallback when validateMarking fails but you still want to
 * show something useful to the student.
 *
 * The criteria are the source of truth: both totals are derived from them, so
 * the result always satisfies validateMarking and the header can never
 * contradict the breakdown.
 */
export function sanitizeMarking(marking: MarkingData): MarkingData {
  const criteria = marking.criteria.map((c) => {
    const max = Math.max(0, c.max || 0);
    const score = Math.max(0, Math.min(c.score || 0, max));
    // Zero and full marks are unambiguous. In the partial range the model's own
    // correct/incorrect flag wins, so weighted criteria (2/3) keep their credit
    // instead of being flattened to "incorrect".
    const correct = score <= 0 ? false : score >= max ? true : c.correct;
    return { ...c, max, score, correct };
  });

  const criteriaMaxSum = criteria.reduce((sum, c) => sum + c.max, 0);
  const max = criteria.length > 0 ? Math.max(1, criteriaMaxSum) : Math.max(1, marking.max || 1);
  const awarded = criteria.length > 0
    ? criteria.reduce((sum, c) => sum + c.score, 0)
    : (marking.score || 0);
  const score = Math.max(0, Math.min(awarded, max));

  return {
    score,
    max,
    verdict: marking.verdict || 'Needs work',
    encouragement: marking.encouragement || '',
    criteria,
  };
}
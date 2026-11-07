/**
 * In-memory handoff of an exam source to the /exam-simulator page.
 *
 * sourceContent can be tens/hundreds of KB (whole notes/docs), so we must NOT
 * pass it through router params — on web that becomes a query string and blows
 * URL limits. This singleton lives in the JS runtime; the page reads it on
 * mount and clears it on unmount.
 */
export type ExamSourceMode = 'notes' | 'topic';

export interface ExamSource {
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
  /** 'topic' = the student typed what they want; the setter uses its own knowledge. */
  mode?: ExamSourceMode;
}

let stashed: ExamSource | null = null;

export function stashExamSource(source: ExamSource): void {
  stashed = source;
}

export function getStashedExamSource(): ExamSource | null {
  return stashed;
}

export function clearStashedExamSource(): void {
  stashed = null;
}

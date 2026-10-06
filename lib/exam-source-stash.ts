/**
 * In-memory handoff of an exam source to the /exam-simulator page.
 *
 * sourceContent can be tens/hundreds of KB (whole notes/docs), so we must NOT
 * pass it through router params — on web that becomes a query string and blows
 * URL limits. This singleton lives in the JS runtime; the page reads it on
 * mount and clears it on unmount.
 */
export interface ExamSource {
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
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

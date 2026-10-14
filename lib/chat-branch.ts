/**
 * chat-branch.ts
 *
 * Pure helpers for ChatGPT-style message branching (retry / edit-prompt).
 * Editing or retrying replaces everything from the branch point onward —
 * the caller resends WITHOUT appending a duplicate user bubble.
 */

export interface BranchableMessage {
  role: string;
  content: string;
  timestamp: Date;
  [key: string]: unknown;
}

/**
 * Replace the message at `idx` with edited content and drop every message
 * after it (the old branch). Returns `prev` untouched for bad indexes.
 */
export function replaceMessageAt<T extends BranchableMessage>(
  prev: T[],
  idx: number,
  content: string,
): T[] {
  if (idx < 0 || idx >= prev.length) return prev;
  return [...prev.slice(0, idx), { ...prev[idx], content, timestamp: new Date() }];
}

/** Keep everything before `idx` (used by retry: drops the stale AI reply). */
export function sliceBefore<T>(prev: T[], idx: number): T[] {
  return prev.slice(0, Math.max(0, idx));
}

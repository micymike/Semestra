/**
 * Highlight-to-ask ("Ask Semestra") helpers: pure functions shared by the
 * web selection flow and the native long-press flow.
 */

export const MAX_QUOTE_CHARS = 500;
export const MIN_SELECTION_CHARS = 3;

export interface QuoteQuickAction {
  label: string;
  question: string;
}

export const QUOTE_QUICK_ACTIONS: QuoteQuickAction[] = [
  { label: 'Explain more', question: 'Can you explain this part in more detail?' },
  { label: 'Simplify', question: 'Can you simplify this part for me?' },
  { label: 'Give an example', question: 'Can you give me an example of this part?' },
];

/** Collapse whitespace and cap length so quotes stay readable in the thread. */
export function truncateQuote(raw: string, maxChars: number = MAX_QUOTE_CHARS): string {
  const collapsed = (raw || '').replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxChars) return collapsed;
  return collapsed.slice(0, maxChars).trimEnd() + '…';
}

/**
 * Compose the follow-up message: the quote rides as a markdown blockquote so
 * the model sees exactly which part the question is about, and the thread
 * renders it as a natural quote-reply.
 */
export function buildQuoteFollowUp(quote: string, question: string): string {
  return `> ${truncateQuote(quote)}\n\n${(question || '').trim()}`;
}

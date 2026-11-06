import {
  buildQuoteFollowUp,
  truncateQuote,
  QUOTE_QUICK_ACTIONS,
  MAX_QUOTE_CHARS,
} from '@/lib/ask-quote';

describe('ask-quote helpers', () => {
  it('passes short quotes through with collapsed whitespace', () => {
    expect(truncateQuote('  Newton–Raphson\n converges   fast  ')).toBe('Newton–Raphson converges fast');
    expect(truncateQuote('')).toBe('');
  });

  it('caps long quotes with an ellipsis', () => {
    const long = 'x'.repeat(MAX_QUOTE_CHARS + 50);
    const out = truncateQuote(long);
    expect(out.length).toBeLessThanOrEqual(MAX_QUOTE_CHARS + 1);
    expect(out.endsWith('…')).toBe(true);
  });

  it('builds a quote-reply the model can scope to', () => {
    expect(buildQuoteFollowUp('x1 = 0.73', 'Why this value?')).toBe('> x1 = 0.73\n\nWhy this value?');
  });

  it('offers one-tap quick actions', () => {
    expect(QUOTE_QUICK_ACTIONS.length).toBeGreaterThanOrEqual(3);
    for (const a of QUOTE_QUICK_ACTIONS) {
      expect(a.label.length).toBeGreaterThan(0);
      expect(a.question.length).toBeGreaterThan(0);
    }
  });
});

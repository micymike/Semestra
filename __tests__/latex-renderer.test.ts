import { looksLikeMath, renderLatex } from '@/lib/latex-renderer';

describe('math expression detection', () => {
  it('recognizes basic inline expressions without LaTeX commands', () => {
    expect(looksLikeMath('x + y')).toBe(true);
    expect(renderLatex('The answer is $x + y$.')).toBe('The answer is x + y.');
  });

  it('does not mistake currency and prose for math', () => {
    expect(looksLikeMath('5 and ')).toBe(false);
    expect(looksLikeMath('42.50')).toBe(true);
    expect(renderLatex('The result is $42.50$.')).toBe('The result is 42.50.');
    expect(renderLatex('It costs $5 and $10 depending on size.')).toBe('It costs $5 and $10 depending on size.');
  });
});

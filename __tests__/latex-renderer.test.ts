import { looksLikeMath, renderLatex } from '@/lib/latex-renderer';
import { mathNormalise } from '@/lib/math-normalize';

describe('renderLatex preserveDelimited (web/KaTeX mode)', () => {
  it('keeps delimited math verbatim for the KaTeX pipeline', () => {
    const inline = 'The area is \\( \\pi r^2 \\) square units.';
    expect(renderLatex(inline, { preserveDelimited: true })).toBe(inline);

    const display = '\\[ x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a} \\]';
    expect(renderLatex(display, { preserveDelimited: true })).toBe(display);
  });

  it('keeps $$ blocks and environments verbatim', () => {
    const dollars = 'Loss: $$\\mathcal{L} = -\\frac{1}{N}\\sum_i y_i$$ done.';
    expect(renderLatex(dollars, { preserveDelimited: true })).toBe(dollars);

    const env = '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}';
    expect(renderLatex(env, { preserveDelimited: true })).toBe(env);
  });

  it('still converts stray LaTeX in prose — the raw-text safety net', () => {
    expect(
      renderLatex('solve \\frac{d}{dx} of x directly', { preserveDelimited: true }),
    ).toBe('solve d/(dx) of x directly');
    expect(renderLatex('so \\alpha outside math', { preserveDelimited: true })).toBe(
      'so α outside math',
    );
  });

  it('default mode still converts everything (native behaviour unchanged)', () => {
    expect(renderLatex('Solve \\[ x = \\frac{-b}{2a} \\] now.')).toContain(
      '(-b)/(2a)',
    );
  });
});

describe('math expression detection', () => {
  it('recognizes basic inline expressions without LaTeX commands', () => {
    expect(looksLikeMath('x + y')).toBe(true);
    expect(renderLatex('The answer is $x + y$.')).toBe('The answer is x + y.');
  });

  it('recognizes formulas with whitespace inside dollar delimiters', () => {
    expect(looksLikeMath(' A^2 ')).toBe(true);
    expect(renderLatex('The answer is $ A^2 $.')).toBe('The answer is A².');
  });

  it('repairs raw script notation before native Unicode math rendering', () => {
    const response = mathNormalise('Minor M_ij; cofactor C_ij = (-1)^{i+j} M_ij.');
    expect(renderLatex(response)).toBe('Minor Mᵢⱼ; cofactor Cᵢⱼ = (-1)ⁱ⁺ʲ Mᵢⱼ.');
  });

  it('does not mistake currency and prose for math', () => {
    expect(looksLikeMath('5 and ')).toBe(false);
    expect(looksLikeMath('42.50')).toBe(true);
    expect(renderLatex('The result is $42.50$.')).toBe('The result is 42.50.');
    expect(renderLatex('It costs $5 and $10 depending on size.')).toBe('It costs $5 and $10 depending on size.');
  });
});

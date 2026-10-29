import { extractDisplayMath } from '@/components/math-markdown.web';
import { looksLikeMath } from '@/lib/latex-renderer';
import { mathNormalise } from '@/lib/math-normalize';

describe('looksLikeMath', () => {
  it('accepts function application but not currency prose', () => {
    expect(looksLikeMath('h(B)')).toBe(true);
    expect(looksLikeMath('f(x)')).toBe(true);
    expect(looksLikeMath('5 and 10')).toBe(false);
    expect(looksLikeMath('USD (dollars)')).toBe(false);
  });
});

describe('extractDisplayMath', () => {
  it('lifts a canonical matrix and leaves no orphaned dollar signs around it', () => {
    const normalised = mathNormalise(
      String.raw`Show that B = \(\begin{pmatrix}1 & 2\\[4pt]0 & 1\end{pmatrix}\) is a root of \(h(B)\).`,
    );

    const { text, blocks } = extractDisplayMath(normalised);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toContain('\\begin{pmatrix}');
    // The placeholder must not be flanked by leftover `$` delimiters — that is
    // exactly the "Show that B = $" + matrix + "$ is a root of" bug.
    expect(text).not.toMatch(/\$\s*\[MATH_BLOCK/);
    expect(text).not.toMatch(/\]\s*\$/);
  });

  it('keeps an inline math span intact instead of lifting its environment', () => {
    const line = String.raw`Let $A=\begin{pmatrix}1 & 2\\[4pt]0 & 1\end{pmatrix}$ be given.`;

    const { text, blocks } = extractDisplayMath(line);

    expect(blocks).toHaveLength(0);
    expect(text).toBe(line);
  });

  it('still lifts a bare environment that has no delimiters of its own', () => {
    const { text, blocks } = extractDisplayMath(
      String.raw`Given \begin{pmatrix}1 & 2\\0 & 1\end{pmatrix} compute the trace.`,
    );

    expect(blocks).toHaveLength(1);
    expect(text).toContain('[MATH_BLOCK:0]');
  });
});

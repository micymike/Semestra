import { mathNormalise } from '@/lib/math-normalize';
import katex from 'katex';

describe('mathNormalise — delimiter canonicalisation', () => {
  it('converts \\( \\) inline delimiters to $', () => {
    expect(mathNormalise('The area is \\( \\pi r^2 \\) square units.')).toBe(
      'The area is $ \\pi r^2 $ square units.',
    );
  });

  it('converts \\[ \\] display delimiters to $$', () => {
    expect(mathNormalise('Solve \\[ x = \\frac{-b}{2a} \\] now.')).toBe(
      'Solve $$ x = \\frac{-b}{2a} $$ now.',
    );
  });

  it('converts double-backslash variants (LLMs copy them from JSON prompts)', () => {
    expect(mathNormalise('Given \\\\( x + y \\\\) then')).toBe('Given $ x + y $ then');
    expect(mathNormalise('Show \\\\[ E = mc^2 \\\\] here')).toBe(
      'Show $$ E = mc^2 $$ here',
    );
  });

  it('tolerates mixed backslash counts between open and close', () => {
    expect(mathNormalise('value \\\\( a b \\) end')).toBe('value $ a b $ end');
  });

  it('leaves text already using $ / $$ untouched', () => {
    const text = 'Inline $x^2$ and display $$\\int_0^1 f\\,dx$$ stay.';
    expect(mathNormalise(text)).toBe(text);
  });

  it('never converts unpaired delimiters', () => {
    expect(mathNormalise('missing closer \\( x stays')).toBe(
      'missing closer \\( x stays',
    );
  });

  it('does not touch LaTeX rowbreaks (\\\\)', () => {
    expect(
      mathNormalise('$$\\begin{pmatrix} a \\\\ c \\end{pmatrix}$$'),
    ).toBe('$$\\begin{pmatrix} a \\\\ c \\end{pmatrix}$$');
  });

  it('repairs stray dollars in and around a matrix and leaves valid math for KaTeX', () => {
    const malformed = 'For A = $\\begin{pmatrix}7 & 10$\\\\15 & 22\\end{pmatrix}$, compute $A^2$.';
    const normalized = mathNormalise(malformed);

    expect(normalized).toBe('For A = $$\\begin{pmatrix}7 & 10\\\\15 & 22\\end{pmatrix}$$, compute $A^2$.');
    const matrix = normalized.match(/\\begin\{pmatrix\}[\s\S]*?\\end\{pmatrix\}/)?.[0];
    expect(matrix).toBeDefined();
    expect(katex.renderToString(matrix!, { displayMode: true, throwOnError: true })).toContain('katex');
  });

  it('preserves TeX row spacing like \\\\[4pt] while normalizing surrounding math delimiters', () => {
    const inline = String.raw`A = \(\begin{pmatrix}1 & 2\\[4pt]3 & 4\end{pmatrix}\)`;
    const display = String.raw`\[A^2 = \begin{pmatrix}7 & 10\\[4pt]15 & 22\end{pmatrix}\]`;

    const normalizedInline = mathNormalise(inline);
    const normalizedDisplay = mathNormalise(display);

    // A matrix is display content, so `\(...\)` is canonicalised all the way
    // to `$$...$$` (a single-dollar wrapper is what leaked `$` into the chat).
    expect(normalizedInline).toBe(String.raw`A = $$\begin{pmatrix}1 & 2\\[4pt]3 & 4\end{pmatrix}$$`);
    expect(normalizedDisplay).toBe(String.raw`$$A^2 = \begin{pmatrix}7 & 10\\[4pt]15 & 22\end{pmatrix}$$`);

    const tex = normalizedDisplay.replace(/^\$\$|\$\$$/g, '');
    expect(katex.renderToString(tex, { displayMode: true, throwOnError: true })).toContain('katex');
  });

  it('canonicalises a matrix that arrived inside \\(...\\) to a display block', () => {
    // Screenshot regression: `\(matrix\)` became `$matrix$`, the web extractor
    // then lifted the environment and left the `$` as literal text:
    // "Show that B = $ [matrix] $ is a root of ...".
    const line = String.raw`Show that B = \(\begin{pmatrix}1 & 2\\[4pt]0 & 1\end{pmatrix}\) is a root of \(h(t)=t^2-2t+1\) by computing \(h(B)\).`;

    expect(mathNormalise(line)).toBe(
      String.raw`Show that B = $$\begin{pmatrix}1 & 2\\[4pt]0 & 1\end{pmatrix}$$ is a root of $h(t)=t^2-2t+1$ by computing $h(B)$.`,
    );
  });

  it('repairs a single-dollar matrix that carries a math prefix inside the span', () => {
    const line = String.raw`Now subtract \(2I=\begin{pmatrix}2 & 0\\[4pt]0 & 2\end{pmatrix}\) to get the zero matrix.`;

    expect(mathNormalise(line)).toBe(
      String.raw`Now subtract $$2I=\begin{pmatrix}2 & 0\\[4pt]0 & 2\end{pmatrix}$$ to get the zero matrix.`,
    );
  });

  it('never merges two separate inline spans into one display block', () => {
    const line = String.raw`Given $x$ and \begin{pmatrix}1 & 2\\0 & 1\end{pmatrix} plus $y$`;
    expect(mathNormalise(line)).toBe(line);
  });

  it('does not repair matrix-like text inside code spans', () => {
    const code = '`$\\begin{pmatrix}7 & 10$\\\\15 & 22\\end{pmatrix}$`';
    expect(mathNormalise(code)).toBe(code);
  });

  it('skips fenced code blocks', () => {
    const text = '```\n\\( x \\)\n```';
    expect(mathNormalise(text)).toBe(text);
  });

  it('skips inline code spans', () => {
    const text = 'write `\\( x \\)` in docs';
    expect(mathNormalise(text)).toBe(text);
  });

  it('is idempotent', () => {
    const once = mathNormalise('mix \\( a \\) and \\\\[ b \\\\] plus $ c $');
    expect(mathNormalise(once)).toBe(once);
  });

  it('leaves backslash dollars: escaped \\$ currency and markdown escapes', () => {
    expect(mathNormalise('cost \\$5 today')).toBe('cost \\$5 today');
  });

  it('typesets bare subscripts and superscripts from prose as inline math', () => {
    const response = 'The minor M_ij of entry a_ij and cofactor C_ij = (-1)^{i+j} M_ij.';

    expect(mathNormalise(response)).toBe(
      'The minor $M_{ij}$ of entry $a_{ij}$ and cofactor $C_{ij}$ = $(-1)^{i+j}$ $M_{ij}$.',
    );
  });

  it('braces multi-character subscripts in already-delimited math without nesting delimiters', () => {
    expect(mathNormalise('The cofactor is $C_ij=(-1)^{i+j}M_ij$.')).toBe(
      'The cofactor is $C_{ij}=(-1)^{i+j}M_{ij}$.',
    );
  });

  it('does not turn scripted-looking code into math', () => {
    expect(mathNormalise('Use `M_ij` in the code sample.')).toBe('Use `M_ij` in the code sample.');
  });
});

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

describe('physics prose regression (Oct 2026 screenshots)', () => {
  const pipe = (s: string) => renderLatex(mathNormalise(s));

  it('converts EVERY bare subscript, not just the first', () => {
    expect(pipe('Cartesian form: F = F_x i + F_y j + F_z k.')).toBe(
      'Cartesian form: F = Fₓ i + F_(y) j + F_(z) k.',
    );
  });

  it('handles markdown-escaped subscripts from the model', () => {
    expect(pipe('Cartesian form: F = F\\_x i + F\\_y j.')).toBe(
      'Cartesian form: F = Fₓ i + F_(y) j.',
    );
  });

  it('keeps chained scripts as separate subscripts', () => {
    expect(pipe('Dot product: A_xB_y done.')).toBe('Dot product: AₓB_(y) done.');
  });

  it('does not garble sqrt args wrapped by the normalizer', () => {
    const out = pipe('Magnitude: F = \\sqrt{F_x^2 + F_y^2}.');
    expect(out).not.toContain('√()');
    expect(out).not.toContain('}');
    expect(out).toBe('Magnitude: F = √(Fₓ² + F_(y)²).');
  });

  it('never emits a bare _subscript markdown can eat as emphasis', () => {
    // y/z have no Unicode subscript glyphs: fallback must parenthesize.
    expect(pipe('Force F_y and F_z here.')).toBe('Force F_(y) and F_(z) here.');
    expect(pipe('Force F_y and F_z here.')).not.toMatch(/(^|[^_(])_[a-z]/);
  });
});

describe('modulus / absolute-value regression', () => {
  const pipe = (s: string) => renderLatex(mathNormalise(s));

  it('renders \\lvert \\rvert in bare prose instead of leaking raw commands', () => {
    expect(pipe('Magnitude \\lvert F_x \\rvert = 5N.')).toBe('Magnitude | Fₓ | = 5N.');
  });

  it('renders \\lvert \\rvert inside math instead of literal words', () => {
    expect(pipe('Magnitude $\\lvert F_x \\rvert = 5N$.')).toBe('Magnitude | Fₓ | = 5N.');
  });

  it('keeps plain bars with subscripts intact', () => {
    expect(pipe('Value $|F_x| = 3$.')).toBe('Value |Fₓ| = 3.');
    expect(pipe('Result $\\left|F_x\\right| = 3$.')).toBe('Result |Fₓ| = 3.');
  });

  it('renders norms and set-builder bars', () => {
    expect(pipe('Norm $\\Vert A \\Vert = 5$.')).toBe('Norm ‖ A ‖ = 5.');
    expect(pipe('Set \\{x \\mid x > 0\\}.')).toBe('Set {x ∣ x > 0}.');
  });
});

describe('congruence / modular arithmetic regression', () => {
  const pipe = (s: string) => renderLatex(mathNormalise(s));

  it('renders \\equiv as the three-bar sign in math and prose', () => {
    expect(pipe('We have $a \\equiv b \\pmod{7}$.')).toBe('We have a ≡ b (mod 7).');
    expect(pipe('Since 17 \\equiv 5 \\pmod{6}, done.')).toBe('Since 17 ≡ 5 (mod 6), done.');
  });

  it('combines subscripts with congruence and pmod', () => {
    expect(pipe('Note $x_1 \\equiv x_2 \\pmod{n}$.')).toBe('Note x₁ ≡ x₂ (mod n).');
  });

  it('renders \\bmod as "mod", never the literal name', () => {
    expect(pipe('Compute 17 \\bmod 5.')).toBe('Compute 17 mod 5.');
    expect(pipe('Compute 17 \\bmod 5.')).not.toContain('bmod');
  });

  it('never leaves a double space before (mod ...)', () => {
    expect(pipe('Since 17 \\equiv 5 \\pmod{6}, done.')).not.toContain('  ');
  });
});

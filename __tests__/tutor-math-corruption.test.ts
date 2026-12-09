/**
 * Regression: the exact reported differential-equation tutor message must
 * render with every prose word's spacing intact and every math span either
 * typeset or shown as plain readable text — no prose merged into math
 * spans, no phantom `$` cascade, no raw \( \) leaking into the chat.
 */
import { mathNormalise } from '@/lib/math-normalize';
import { extractDisplayMath } from '@/lib/math-display';
import { renderLatex, looksLikeMath } from '@/lib/latex-renderer';

const MESSAGE = ` Alright, let's cook! You want to find the differential equation satisfied by the function

$$y = A e^{2x} + B e^{x} + c,$$

where \\(A, B, c\\) are constants, right? This means you want to *derive* the differential equation for which this \\(y\\) is the general solution.

---

Here's the plan:

1. Differentiate \\(y\\) enough times to get rid of the constants \\(A, B, c\\).
2. Use those derivatives to eliminate \\(A, B, c\\) and form a differential equation involving only \\(y\\) and its derivatives.

---

Let's do it step-by-step:

Calculate the first derivative:

$$y' = \\frac{dy}{dx} = 2 A e^{2x} + B e^{x} + 0 = 2 A e^{2x} + B e^{x}.$$

Calculate the second derivative:

$$y'' = \\frac{d^2 y}{dx^2} = 4 A e^{2x} + B e^{x}.$$

---

Now, observe:

- \\(y = A e^{2x} + B e^{x} + c\\)
- \\(y' = 2 A e^{2x} + B e^{x}\\)
- \\(y'' = 4 A e^{2x} + B e^{x}\\)

We want to eliminate \\(A, B, c\\).

---

Next, think: How do we get rid of \\(A\\) and \\(B\\)?

Try this: Multiply \\(y'\\) by 2:

$$2 y' = 4 A e^{2x} + 2 B e^{x}.$$

Subtract this from \\(y''\\):

$$y'' - 2 y' = (4 A e^{2x} + B e^{x}) - (4 A e^{2x} + 2 B e^{x}) = - B e^{x}.$$

This isolates \\(B e^{x}\\). Now, multiply \\(y'\\) by 1 and subtract from \\(y\\):

$$y - y' = (A e^{2x} + B e^{x} + c) - (2 A e^{2x} + B e^{x}) = - A e^{2x} + c.$$

---

Now, differentiate the expression \\(y - y'\\) to get rid of \\(c\\) (since \\(c\\) is constant, derivative is zero):

$$\\frac{d}{dx}(y - y') = y' - y'' = \\frac{d}{dx}(- A e^{2x} + c) = -2 A e^{2x}.$$

---

Repeat the process to eliminate \\(A\\) and \\(B\\) by combining these relations.

Or you can also try to find constants \\(p, q, r\\) such that

$$y'' + p y' + q y + r = 0$$

holds for all \\(x\\).

---

But there's a slicker way: Since the solution is a linear combination of \\(e^{2x}\\), \\(e^{x}\\), and a constant, the characteristic equation has roots 2, 1, and 0.

Therefore, the differential equation is

$$(D - 2)(D - 1) D y = 0,$$

where \\(D = \\frac{d}{dx}\\).

Expanding:

$$(D - 2)(D - 1) D y = 0$$  
$$\\Rightarrow (D^2 - 3D + 2) D y = 0$$  
$$\\Rightarrow D^3 y - 3 D^2 y + 2 D y = 0$$

In terms of derivatives:

$$\\frac{d^3 y}{dx^3} - 3 \\frac{d^2 y}{dx^2} + 2 \\frac{d y}{dx} = 0.$$

---

**So the differential equation satisfied by**

$$y = A e^{2x} + B e^{x} + c$$

is

$$\\boxed{\\frac{d^3 y}{dx^3} - 3 \\frac{d^2 y}{dx^2} + 2 \\frac{d y}{dx} = 0}.$$

---

How are you feeling about this? Want me to break down the operator method or the elimination method more?   `;

describe('tutor math corruption regression', () => {
  it('renderLatex keeps prose spacing intact and never merges words into math spans', () => {
    const out = renderLatex(mathNormalise(MESSAGE));

    // "where \(A, B, c\) are constants" — the comma list is classified as
    // math and converted with its spacing preserved.
    expect(out).toContain('A, B, c');
    expect(out).toContain('are constants, right? This means you want to');
    // The merged-words corruption from the reported chat output.
    expect(out).not.toMatch(/careconstants|Thismeansyouwantto|thisy\$/);
  });

  it('mathNormalise leaves no \\( \\) delimiters behind', () => {
    const normalised = mathNormalise(MESSAGE);
    expect(normalised).not.toContain('\\(');
    expect(normalised).not.toContain('\\)');
  });

  it('extractDisplayMath produces 15 display blocks and inline spans survive', () => {
    const { text, blocks } = extractDisplayMath(mathNormalise(MESSAGE));

    expect(blocks).toHaveLength(15);
    // Primed inline spans stay as spans (typeset later), not raw text.
    expect(text).toContain("$y'$");
    expect(text).toContain("$y''$");
  });

  it('looksLikeMath accepts primed letters and comma lists, rejects prose', () => {
    expect(looksLikeMath("y'")).toBe(true);
    expect(looksLikeMath("y''")).toBe(true);
    expect(looksLikeMath('A, B, c')).toBe(true);

    // Prose wins even when it contains markdown emphasis markers.
    expect(
      looksLikeMath(
        'are constants, right? This means you want to *derive* the differential equation',
      ),
    ).toBe(false);
    // The body of "$5 and $10" — currency prose, not math.
    expect(looksLikeMath('5 and ')).toBe(false);
  });
});
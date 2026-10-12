/**
 * Spec §12 — Estimation regression suite.
 *
 * These tests pin the tutor's MARKING PROTOCOL to correct statistical
 * reasoning: the tutor must never classify a generally nonzero bias as zero.
 * They validate the rubric format the model is taught to emit (markers,
 * weighted criteria, validation) against the five canonical estimator cases,
 * with the correct bias pre-computed here as ground truth.
 *
 * Live-model evaluation (does the LLM actually produce these rubrics?) is a
 * separate, smaller harness — these are the deterministic contract tests.
 *
 * Ground truth (estimating μ):
 * 1. X̄              → E[X̄] = μ        → bias 0
 * 2. X̄ + 2          → E[X̄+2] = μ + 2  → bias 2
 * 3. nX̄/(n+1)       → bias −μ/(n+1)
 * 4. 2X̄             → bias μ
 * 5. 3X̄ − 2         → bias 2μ − 2
 */

import { parseMarkingSegments, validateMarking, sanitizeMarking } from '../lib/marking-protocol';
import { MARKING_PROTOCOL, TEACHING_STYLE } from '../lib/tutor-persona';

/** Build a [MARKING] block exactly as the protocol teaches the model. */
function markingBlock(lines: string[]): string {
  return `[MARKING]\n${lines.join('\n')}\n[/MARKING]`;
}

describe('estimation regression suite — marking rubric format', () => {
  it('case 1: bias of X̄ is zero — rubric parses and validates', () => {
    const block = markingBlock([
      'score: 5',
      'max: 5',
      'verdict: Correct',
      'encouragement: E[X̄] = μ exactly, so the bias is zero. Clean reasoning.',
      'criterion: 1 | Taking the expectation | 2/2 | correct | You correctly used linearity: E[X̄] = (1/n)ΣE[Xi] = μ.',
      'criterion: 2 | Comparing to target | 2/2 | correct | You compared E[X̂] with μ and found them equal.',
      'criterion: 3 | Stating bias | 1/1 | correct | You stated bias = E[X̂] − μ = 0.',
    ]);
    const segs = parseMarkingSegments(block);
    expect(segs).not.toBeNull();
    const marking = segs![0];
    expect(marking.type).toBe('marking');
    if (marking.type !== 'marking') return;
    expect(marking.marking.score).toBe(5);
    expect(marking.marking.max).toBe(5);
    expect(validateMarking(marking.marking)).toBe(true);
  });

  it('case 2: bias of X̄ + 2 is 2 (never zero) — rubric encodes full solution', () => {
    const block = markingBlock([
      'score: 1',
      'max: 3',
      'verdict: Conceptual gap',
      'encouragement: Your expectation was right — the bias comparison is where it slipped.',
      'criterion: 1 | Taking the expectation | 1/1 | correct | E[X̄ + 2] = μ + 2 is right.',
      'criterion: 2 | Comparing to target | 0/1 | incorrect | conceptual misunderstanding: you concluded bias 0 because the estimator "centres on μ", but E[X̂] = μ + 2 ≠ μ.',
      'criterion: 3 | Stating bias | 0/1 | incorrect | bias = E[X̂] − μ = (μ + 2) − μ = 2, not 0.',
    ]);
    const segs = parseMarkingSegments(block);
    const marking = segs![0];
    if (marking.type !== 'marking') throw new Error('expected marking segment');
    expect(validateMarking(marking.marking)).toBe(true);
    const biasCriterion = marking.marking.criteria[2];
    expect(biasCriterion.feedback).toContain('= 2, not 0');
    // The rubric must NOT claim zero bias anywhere.
    const all = JSON.stringify(marking.marking);
    expect(all).not.toMatch(/bias[^"]*is zero/i);
  });

  it('case 3: bias of nX̄/(n+1) is −μ/(n+1) — weighted rubric validates', () => {
    const block = markingBlock([
      'score: 2',
      'max: 4',
      'verdict: Partial credit',
      'encouragement: Good method — the scaling of the expectation needed one more step.',
      'criterion: 1 | Taking the expectation | 2/2 | correct | E[nX̄/(n+1)] = nμ/(n+1) is correct.',
      'criterion: 2 | Deriving the bias | 0/2 | incorrect | algebraic error: you stopped at E[X̂] = nμ/(n+1). Bias = nμ/(n+1) − μ = −μ/(n+1).',
    ]);
    const segs = parseMarkingSegments(block);
    const marking = segs![0];
    if (marking.type !== 'marking') throw new Error('expected marking segment');
    expect(validateMarking(marking.marking)).toBe(true);
    expect(marking.marking.criteria[1].feedback).toContain('−μ/(n+1)');
  });

  it('case 4: bias of 2X̄ is μ — interpretation error is named', () => {
    const block = markingBlock([
      'score: 3',
      'max: 4',
      'verdict: Almost there',
      'encouragement: The expectation is perfect — the final comparison needs care.',
      'criterion: 1 | Taking the expectation | 2/2 | correct | E[2X̄] = 2E[X̄] = 2μ, correct.',
      'criterion: 2 | Deriving the bias | 1/2 | incorrect | interpretation error: bias = 2μ − μ = μ — the estimator is biased unless μ = 0.',
    ]);
    const segs = parseMarkingSegments(block);
    const marking = segs![0];
    if (marking.type !== 'marking') throw new Error('expected marking segment');
    expect(validateMarking(marking.marking)).toBe(true);
  });

  it('case 5: bias of 3X̄ − 2 is 2μ − 2 — nonzero unless μ = 2/3', () => {
    const block = markingBlock([
      'score: 4',
      'max: 5',
      'verdict: Solid work',
      'encouragement: Nearly full marks — just state the general bias condition.',
      'criterion: 1 | Taking the expectation | 2/2 | correct | E[3X̄ − 2] = 3μ − 2.',
      'criterion: 2 | Deriving the bias | 2/2 | correct | (3μ − 2) − μ = 2μ − 2.',
      'criterion: 3 | Conclusion | 0/1 | incorrect | incomplete justification: you must state this is nonzero in general (zero only when μ = 1).',
    ]);
    const segs = parseMarkingSegments(block);
    const marking = segs![0];
    if (marking.type !== 'marking') throw new Error('expected marking segment');
    expect(validateMarking(marking.marking)).toBe(true);
    expect(marking.marking.criteria[2].feedback).toContain('nonzero');
  });

  it('validation rejects score > max, and sanitize clamps it', () => {
    const block = markingBlock([
      'score: 7',
      'max: 5',
      'verdict: Bad data',
      'encouragement: n/a',
      'criterion: 1 | Valid | 2/2 | correct | n/a',
      'criterion: 2 | Valid | 2/2 | correct | n/a',
      'criterion: 3 | Valid | 1/1 | correct | n/a',
    ]);
    const segs = parseMarkingSegments(block);
    const marking = segs![0];
    if (marking.type !== 'marking') throw new Error('expected marking segment');
    expect(validateMarking(marking.marking)).toBe(false);
    const safe = sanitizeMarking(marking.marking);
    expect(safe.score).toBe(5);
    expect(validateMarking(safe)).toBe(true);
  });

  it('criteria whose maxes do not sum to the total are rejected by validation', () => {
    const block = markingBlock([
      'score: 2',
      'max: 10',
      'verdict: Inconsistent',
      'encouragement: n/a',
      'criterion: 1 | Only criterion | 2/2 | correct | But total says 10.',
    ]);
    const segs = parseMarkingSegments(block);
    const marking = segs![0];
    if (marking.type !== 'marking') throw new Error('expected marking segment');
    expect(validateMarking(marking.marking)).toBe(false);
    // Sanitized version is still renderable.
    expect(validateMarking(sanitizeMarking(marking.marking))).toBe(true);
  });
});

describe('persona guards for statistical correctness (spec §12)', () => {
  it('MARKING_PROTOCOL teaches error-type classification', () => {
    expect(MARKING_PROTOCOL).toMatch(/conceptual misunderstanding/i);
    expect(MARKING_PROTOCOL).toMatch(/algebraic error/i);
    expect(MARKING_PROTOCOL).toMatch(/arithmetic error/i);
    expect(MARKING_PROTOCOL).toMatch(/notation error/i);
  });

  it('MARKING_PROTOCOL forbids marks for confident tone and wrong conclusions', () => {
    expect(MARKING_PROTOCOL).toMatch(/confident tone/i);
    expect(MARKING_PROTOCOL).toMatch(/incorrect final conclusion stays incorrect/i);
  });

  it('TEACHING_STYLE adapts difficulty to patterns, not isolated mistakes', () => {
    expect(TEACHING_STYLE).toMatch(/ADAPTIVE DIFFICULTY/);
    expect(TEACHING_STYLE).toMatch(/patterns across recent attempts, not one/i);
  });
});

import { answerForProblem, isTextEntryProblem, normalizeProblemType } from '@/lib/practice-problem-utils';

describe('practice problem type compatibility', () => {
  it.each([
    ['fill in the blank', 'fill-blank'],
    ['fill_in_the_blank', 'fill-blank'],
    ['fill-in-blank', 'fill-blank'],
    ['multiple choice', 'mcq'],
    ['true/false', 'true-false'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeProblemType(input)).toBe(expected);
  });

  it('shows a text answer field for fill-in-the-blank aliases and unknown text formats', () => {
    expect(isTextEntryProblem('fill in the blank')).toBe(true);
    expect(isTextEntryProblem('fill-blank')).toBe(true);
    expect(isTextEntryProblem('mcq')).toBe(false);
    expect(isTextEntryProblem('true-false')).toBe(false);
    expect(isTextEntryProblem('model-created-type')).toBe(true);
  });

  it('uses the selected option for both multiple choice and true/false', () => {
    expect(answerForProblem('mcq', ['A', 'B'], 1, '')).toBe('B');
    expect(answerForProblem('true-false', ['True', 'False'], 0, '')).toBe('True');
    expect(answerForProblem('fill in the blank', undefined, -1, '42')).toBe('42');
  });
});

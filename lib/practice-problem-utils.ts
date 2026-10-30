export type ProblemType = 'mcq' | 'fill-blank' | 'short-answer' | 'proof' | 'true-false';

const ALIASES: Record<string, ProblemType> = {
  mcq: 'mcq',
  'multiple-choice': 'mcq',
  'multiple-choice-question': 'mcq',
  'fill-blank': 'fill-blank',
  'fill-in-blank': 'fill-blank',
  'fill-in-the-blank': 'fill-blank',
  'short-answer': 'short-answer',
  proof: 'proof',
  'true-false': 'true-false',
  'true/false': 'true-false',
};

export function normalizeProblemType(value: unknown): ProblemType | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return ALIASES[key] ?? null;
}

export function isTextEntryProblem(type: unknown): boolean {
  return normalizeProblemType(type) !== 'mcq' && normalizeProblemType(type) !== 'true-false';
}

export function answerForProblem(
  type: unknown,
  options: string[] | undefined,
  selectedOption: number,
  userAnswer: string,
): string {
  const normalizedType = normalizeProblemType(type);
  if (normalizedType === 'mcq' || normalizedType === 'true-false') {
    return options?.[selectedOption] ?? '';
  }
  return userAnswer;
}

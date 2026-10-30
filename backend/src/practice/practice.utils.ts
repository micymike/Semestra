export type ProblemType = 'mcq' | 'fill-blank' | 'short-answer' | 'proof' | 'true-false';

export interface PracticeBatch {
  type: ProblemType;
  count: number;
}

const PROBLEM_TYPES = new Set<ProblemType>([
  'mcq',
  'fill-blank',
  'short-answer',
  'proof',
  'true-false',
]);

/** Normalize common model spellings to the UI's stable problem-type contract. */
export function normalizeProblemType(value: unknown): ProblemType | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase().replace(/[\s_]+/g, '-');
  const aliases: Record<string, ProblemType> = {
    'multiple-choice': 'mcq',
    'multiple-choice-question': 'mcq',
    'fill-in-the-blank': 'fill-blank',
    'fill-in-blank': 'fill-blank',
    'fill-blank': 'fill-blank',
    'short-answer': 'short-answer',
    'true/false': 'true-false',
    'true-false': 'true-false',
    'proof': 'proof',
    'mcq': 'mcq',
  };
  return aliases[normalized] ?? (PROBLEM_TYPES.has(normalized as ProblemType) ? normalized as ProblemType : null);
}

/**
 * Split generation into small, single-type batches. This keeps JSON outputs
 * below provider token ceilings and guarantees selected types are represented
 * instead of relying on the model to balance a long mixed list.
 */
export function buildPracticeBatchPlan(count: number, selectedTypes: ProblemType[]): PracticeBatch[] {
  const types = [...new Set(selectedTypes)];
  if (types.length === 0 || count <= 0) return [];

  const base = Math.floor(count / types.length);
  let remainder = count % types.length;
  const plan: PracticeBatch[] = [];

  for (const type of types) {
    let typeCount = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    while (typeCount > 0) {
      const batchCount = Math.min(typeCount, 5);
      plan.push({ type, count: batchCount });
      typeCount -= batchCount;
    }
  }

  return plan;
}

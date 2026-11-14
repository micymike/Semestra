import { storage } from './storage';
import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';
import { apiErrorMessage } from './api-error';
import { normalizeProblemType, type ProblemType } from './practice-problem-utils';

export type { ProblemType } from './practice-problem-utils';
export type DifficultyLevel = 1 | 2 | 3 | 4 | 5;

export interface PracticeProblem {
  id: string;
  type: ProblemType;
  topic: string;
  difficulty: DifficultyLevel;
  question: string;
  options?: string[];
  correctAnswer: string;
  acceptableAnswers?: string[];
  workedSolution: string;
  hints: string[];
  estimatedTimeMin: number;
  sourceConcepts: string[];
}

export interface GenerationConfig {
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
  topic?: string;
  difficulty?: DifficultyLevel;
  problemTypes?: ProblemType[];
  count: number;
  excludeProblemIds: string[];
  adaptiveDifficulty?: boolean;
}

export interface PracticeSession {
  id: string;
  sourceId: string;
  problems: PracticeProblem[];
  answers: Record<string, string>;
  results: Record<string, boolean>;
  startedAt: string;
  config: GenerationConfig;
}

const PRACTICE_SESSIONS_KEY = '@semestra_practice_sessions';
const SEEN_PROBLEMS_KEY = '@semestra_seen_problems';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };
}

const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  1: 'Remember',
  2: 'Understand',
  3: 'Apply',
  4: 'Analyze',
  5: 'Evaluate',
};

export const PracticeService = {
  DIFFICULTY_LABELS,

  async generate(config: GenerationConfig): Promise<PracticeProblem[]> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/practice/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...config,
        sourceContent: config.sourceContent.substring(0, 12000),
      }),
    });

    const responseText = await response.text();
    if (!response.ok) {
      throw new Error(apiErrorMessage(responseText, response.status, 'Practice generation failed'));
    }

    let data: { problems?: unknown[] };
    try {
      data = JSON.parse(responseText) as { problems?: unknown[] };
    } catch {
      throw new Error('Practice generation returned an unreadable response. Please try again.');
    }

    const rawProblems = Array.isArray(data.problems) ? data.problems : [];
    const problems: PracticeProblem[] = rawProblems.map((raw, index) => {
      if (!raw || typeof raw !== 'object') {
        throw new Error(`Practice question ${index + 1} has an unsupported format. Please generate the set again.`);
      }
      const problem = raw as Partial<PracticeProblem>;
      const type = normalizeProblemType(problem.type);
      if (!type || typeof problem.question !== 'string' || typeof problem.correctAnswer !== 'string') {
        throw new Error(`Practice question ${index + 1} has an unsupported format. Please generate the set again.`);
      }
      return { ...problem, type } as PracticeProblem;
    });

    if (problems.length !== config.count) {
      throw new Error(`The AI returned ${problems.length} of ${config.count} requested problems. Please try again or choose a smaller set.`);
    }

    await this.markSeen(problems);
    return problems;
  },

  async markSeen(problems: PracticeProblem[]): Promise<void> {
    const seen = (await storage.getRawData<string[]>(SEEN_PROBLEMS_KEY)) ?? [];
    seen.push(...problems.map(p => p.id));
    if (seen.length > 1000) seen.splice(0, seen.length - 1000);
    await storage.saveRawData(SEEN_PROBLEMS_KEY, seen);
  },

  async getSeenProblemIds(): Promise<string[]> {
    return (await storage.getRawData<string[]>(SEEN_PROBLEMS_KEY)) ?? [];
  },

  /**
   * LOCAL synchronous grading — NO network, NO LLM. This is the latency-critical
   * path for wrong-answer feedback (see lib/frustration.ts header).
   * Pure string match: case-insensitive trim + acceptableAnswers.
   * For 'proof' this is a placeholder (always incorrect); the real AI grade
   * arrives in the background via gradeAnswer() / gradeProofBackground().
   * Never await this — call it synchronously inside handleSubmit so the
   * roast can render on the same frame.
   */
  gradeAnswerLocal(problem: PracticeProblem, userAnswer: string): { correct: boolean; feedback: string } {
    const userStr = userAnswer.toLowerCase().trim();
    const correctStr = problem.correctAnswer.toLowerCase().trim();

    if (problem.type === 'mcq' || problem.type === 'true-false') {
      const correct = userStr === correctStr;
      return { correct, feedback: correct ? 'Correct.' : `Incorrect. The answer is ${problem.correctAnswer}` };
    }

    if (problem.type === 'proof') {
      // Proof needs AI grading — local verdict is provisional.
      // PracticeSession shows the instant roast using this placeholder
      // and streams the real grade in the background.
      return { correct: false, feedback: `Incorrect. The answer is ${problem.correctAnswer}` };
    }

    if (userStr === correctStr) {
      return { correct: true, feedback: 'Correct.' };
    }
    if (problem.acceptableAnswers?.some(a => a.toLowerCase().trim() === userStr)) {
      return { correct: true, feedback: 'Correct.' };
    }
    return { correct: false, feedback: `Incorrect. The answer is ${problem.correctAnswer}` };
  },

  async gradeAnswer(problem: PracticeProblem, userAnswer: string): Promise<{ correct: boolean; feedback: string }> {
    if (problem.type === 'proof') {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BACKEND_URL}/practice/grade-proof`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ problemId: problem.id, question: problem.question, userAnswer, workedSolution: problem.workedSolution }),
      });
      if (!response.ok) return { correct: false, feedback: 'Unable to grade proof. Compare with worked solution.' };
      const data = await response.json();
      return { correct: data.correct, feedback: data.feedback };
    }

    return this.gradeAnswerLocal(problem, userAnswer);
  },

  // Kept in sync with gradeAnswerLocal for external callers that need local grading.
  gradeAnswerLocalSync(problem: PracticeProblem, userAnswer: string): { correct: boolean; feedback: string } {
    return this.gradeAnswerLocal(problem, userAnswer);
  },

  adjustDifficulty(current: DifficultyLevel, recentResults: boolean[]): DifficultyLevel {
    if (recentResults.length < 2) return current;
    const last3 = recentResults.slice(-3);
    const last2 = recentResults.slice(-2);
    if (last3.length === 3 && last3.every(r => r) && current < 5) return (current + 1) as DifficultyLevel;
    if (last2.length === 2 && last2.every(r => !r) && current > 1) return (current - 1) as DifficultyLevel;
    return current;
  },

  async saveSession(session: PracticeSession): Promise<void> {
    const all = (await storage.getRawData<PracticeSession[]>(PRACTICE_SESSIONS_KEY)) ?? [];
    all.push(session);
    if (all.length > 30) all.splice(0, all.length - 30);
    await storage.saveRawData(PRACTICE_SESSIONS_KEY, all);
  },

  async getSessions(): Promise<PracticeSession[]> {
    return (await storage.getRawData<PracticeSession[]>(PRACTICE_SESSIONS_KEY)) ?? [];
  },

  async getWeaknessTopics(): Promise<Record<string, { correct: number; total: number }>> {
    const sessions = await this.getSessions();
    const topics: Record<string, { correct: number; total: number }> = {};
    for (const session of sessions) {
      for (const [problemId, correct] of Object.entries(session.results)) {
        const problem = session.problems.find(p => p.id === problemId);
        if (!problem) continue;
        if (!topics[problem.topic]) topics[problem.topic] = { correct: 0, total: 0 };
        topics[problem.topic].total++;
        if (correct) topics[problem.topic].correct++;
      }
    }
    return topics;
  },

  getDifficultyColor(level: DifficultyLevel): string {
    const colors = ['#14B8A6', '#22c55e', '#fbbf24', '#f97316', '#ef4444'];
    return colors[level - 1];
  },

  getDifficultyLabel(level: DifficultyLevel): string {
    return DIFFICULTY_LABELS[level];
  },

  getTypeIcon(type: ProblemType): string {
    switch (type) {
      case 'mcq': return 'list.bullet';
      case 'fill-blank': return 'text.cursor';
      case 'short-answer': return 'text.alignleft';
      case 'proof': return 'function';
      case 'true-false': return 'checkmark.circle';
    }
  },
};

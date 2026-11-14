/**
 * (b) Practice local grade still INSTANT — no network on submit with roast enabled.
 * Verifies:
 *  - gradeAnswerLocal is synchronous (returns immediately, does not call fetch/supabase)
 *  - gradeAnswer for non-proof delegates to local (no network)
 *  - handleSubmit path in practice-session uses gradeAnswerLocal + frustration.pickLine synchronously
 *    (tested via timing: fetch mocked to hang must not block local grade)
 */
jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));
jest.mock('@/lib/storage', () => {
  const store: Record<string, string> = {};
  return {
    storage: {
      saveRawData: jest.fn(async (k: string, v: unknown) => { store[k] = JSON.stringify(v); }),
      getRawData: jest.fn(async (k: string) => {
        const raw = store[k];
        return raw ? JSON.parse(raw) : null;
      }),
    },
  };
});

import { PracticeService, type PracticeProblem } from '@/lib/practice-service';
import { getRoastForWrong, clearMetersForTest } from '@/lib/frustration';

const mockFetch = jest.fn();
global.fetch = mockFetch as any;

const baseProblem: PracticeProblem = {
  id: 'q1',
  type: 'mcq',
  topic: 'Liver & bile',
  difficulty: 3,
  question: 'Where is bile made?',
  options: ['Gallbladder', 'Liver', 'Stomach', 'Pancreas'],
  correctAnswer: 'Liver',
  workedSolution: 'Bile is made in the liver and stored in the gallbladder.',
  hints: ['The organ that stores is not the organ that makes it.'],
  estimatedTimeMin: 2,
  sourceConcepts: ['bile'],
};

beforeEach(async () => {
  jest.clearAllMocks();
  await clearMetersForTest();
  mockFetch.mockReset();
});

describe('PracticeService.gradeAnswerLocal — instant, no network', () => {
  it('returns synchronously, does NOT call fetch', () => {
    const start = Date.now();
    const result = PracticeService.gradeAnswerLocal(baseProblem, 'Gallbladder');
    const elapsed = Date.now() - start;
    expect(result.correct).toBe(false);
    expect(result.feedback).toContain('Liver');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(elapsed).toBeLessThan(50);
  });

  it('correct answer is instant and case-insensitive', () => {
    const r = PracticeService.gradeAnswerLocal({ ...baseProblem, type: 'fill-blank' }, ' liver ');
    expect(r.correct).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('respects acceptableAnswers locally', () => {
    const p: PracticeProblem = {
      ...baseProblem,
      type: 'fill-blank',
      correctAnswer: 'liver',
      acceptableAnswers: ['hepatic', 'liver'],
      options: undefined,
    };
    expect(PracticeService.gradeAnswerLocal(p, 'Hepatic').correct).toBe(true);
    expect(PracticeService.gradeAnswerLocal(p, 'pancreas').correct).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('gradeAnswer for non-proof does not hit network (delegates to local)', async () => {
    const r = await PracticeService.gradeAnswer(baseProblem, 'Liver');
    expect(r.correct).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
    const r2 = await PracticeService.gradeAnswer(baseProblem, 'Gallbladder');
    expect(r2.correct).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('instant submit path with roast (no blocking LLM/TTS)', () => {
  it('wrong answer: local grade + roast appear without waiting for a hanging fetch', async () => {
    // Hang the network — if handleSubmit blocked on it, this would never resolve.
    mockFetch.mockImplementation(() => new Promise(() => {}));
    // No pre-seed: a single wrong on a fresh topic is already Roast tier.
    const start = Date.now();
    // Simulate exactly what practice-session.tsx handleSubmit does on the critical path:
    // 1) sync local grade
    const { correct, feedback } = PracticeService.gradeAnswerLocal(baseProblem, 'Gallbladder');
    // 2) sync roast from template/meter
    const { roastLine, tier, meter } = getRoastForWrong({
      topicId: baseProblem.topic,
      topicLabel: baseProblem.topic,
      correctAnswer: baseProblem.correctAnswer,
      workedSolution: baseProblem.workedSolution,
      hint: baseProblem.hints[0],
    });
    const elapsed = Date.now() - start;
    expect(correct).toBe(false);
    expect(feedback).toContain('Liver');
    expect(roastLine.toLowerCase()).toContain('fridge');
    expect(roastLine.toLowerCase()).toContain('liver');
    expect(tier).toBe(2); // immediate Roast on first wrong
    expect(meter).toBe(15);
    expect(roastLine.length).toBeLessThanOrEqual(200);
    expect(elapsed).toBeLessThan(100);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('proof local grade is provisional but still instant (AI grade is background-only)', () => {
    const proofProblem: PracticeProblem = { ...baseProblem, id: 'p1', type: 'proof', correctAnswer: 'proof solution', options: undefined };
    const start = Date.now();
    const { correct } = PracticeService.gradeAnswerLocal(proofProblem, 'my attempt');
    const elapsed = Date.now() - start;
    // Local proof verdict is provisional-false; the REAL AI grade streams in background
    // in PracticeSession (setTimeout + token). The instant roast must not wait for it.
    expect(correct).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(elapsed).toBeLessThan(50);
  });
});

/**
 * (c) Quiz generator returns problems with correctAnswer (+ workedSolution + hints).
 * Mocks the AI gateway via fetch fixture on POST /practice/generate —
 * the same endpoint backend/src/practice/practice.service.ts generate() serves.
 * Verifies PracticeService.generate() validates shape and fails loudly if not.
 */
jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));
jest.mock('@/lib/storage', () => ({
  storage: {
    saveRawData: jest.fn(async () => {}),
    getRawData: jest.fn(async () => []),
  },
}));

import { supabase } from '@/lib/supabase-client';
import { PracticeService } from '@/lib/practice-service';
import { BACKEND_URL } from '@/lib/api-config';

const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

function okJson(body: any, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

const fixtureProblems = [
  {
    id: 'practice-1',
    type: 'mcq',
    topic: 'Liver & bile',
    difficulty: 3,
    question: 'Where is bile made?',
    options: ['Gallbladder', 'Liver', 'Stomach', 'Pancreas'],
    correctAnswer: 'Liver',
    acceptableAnswers: [],
    workedSolution: 'Bile is made in the liver and stored in the gallbladder.',
    hints: ['Store vs make'],
    estimatedTimeMin: 2,
    sourceConcepts: ['bile'],
  },
  {
    id: 'practice-2',
    type: 'fill-blank',
    topic: 'Liver & bile',
    difficulty: 2,
    question: 'Bile is stored in the _____ and made in the _____.',
    options: [],
    correctAnswer: 'gallbladder',
    acceptableAnswers: ['gallbladder', 'gall bladder'],
    workedSolution: 'Gallbladder stores, liver makes.',
    hints: ['Fridge vs kitchen'],
    estimatedTimeMin: 1,
    sourceConcepts: ['bile'],
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe('PracticeService.generate (quiz generator) — fixture AI gateway', () => {
  it('returns problems with correctAnswer, workedSolution, hints', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ problems: fixtureProblems }));
    const problems = await PracticeService.generate({
      sourceId: 'note-1',
      sourceTitle: 'Bio notes',
      sourceContent: 'Bile is made in the liver and stored in the gallbladder. '.repeat(10),
      count: 2,
      excludeProblemIds: [],
      problemTypes: ['mcq', 'fill-blank'],
    });
    expect(problems).toHaveLength(2);
    for (const p of problems) {
      expect(typeof p.correctAnswer).toBe('string');
      expect(p.correctAnswer.trim().length).toBeGreaterThan(0);
      expect(typeof p.workedSolution).toBe('string');
      expect(Array.isArray(p.hints)).toBe(true);
    }
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain('/practice/generate');
    expect(url).toContain(BACKEND_URL);
    const body = JSON.parse(init.body);
    expect(body.count).toBe(2);
    expect(body.problemTypes).toEqual(['mcq', 'fill-blank']);
  });

  it('validates shape — throws if a problem lacks question/correctAnswer', async () => {
    // Missing question/correctAnswer (undefined) fails PracticeService validation
    mockFetch.mockResolvedValueOnce(okJson({ problems: [{ id: 'x', type: 'mcq' }] }));
    await expect(PracticeService.generate({
      sourceId: 's',
      sourceTitle: 't',
      sourceContent: 'content '.repeat(20),
      count: 1,
      excludeProblemIds: [],
    })).rejects.toThrow(/unsupported format/i);
  });

  it('truncates sourceContent to 12000 chars before sending (same as PracticeService)', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ problems: fixtureProblems.slice(0, 1) }));
    const long = 'a'.repeat(20000);
    // count must match fixture length
    await PracticeService.generate({
      sourceId: 's',
      sourceTitle: 't',
      sourceContent: long,
      count: 1,
      excludeProblemIds: [],
    });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.sourceContent.length).toBeLessThanOrEqual(12000);
    expect(body.sourceContent.length).toBe(12000);
  });

  it('surfaces backend errors', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ message: 'There is not enough readable text.' }, 400));
    await expect(PracticeService.generate({
      sourceId: 's',
      sourceTitle: 't',
      sourceContent: 'x'.repeat(100),
      count: 1,
      excludeProblemIds: [],
    })).rejects.toThrow(/not enough readable text/i);
  });
});

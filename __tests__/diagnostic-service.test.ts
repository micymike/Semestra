jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));

import { supabase } from '@/lib/supabase-client';
import { DiagnosticService, scoreByTopic, weakestTopic } from '@/lib/diagnostic-service';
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

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe('DiagnosticService.suggestTopics', () => {
  it('posts the unit and returns topics', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ topics: ['Limits', 'Derivatives'] }));
    const topics = await DiagnosticService.suggestTopics('Calculus', 6);
    expect(topics).toEqual(['Limits', 'Derivatives']);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/diagnostic/suggest-topics`);
    expect(JSON.parse(init.body)).toEqual({ unitName: 'Calculus', count: 6 });
  });

  it('surfaces backend failures and requires a session', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ message: 'Too many requests.' }, 429));
    await expect(DiagnosticService.suggestTopics('X')).rejects.toThrow(/Too many/);

    mockedGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(DiagnosticService.suggestTopics('X')).rejects.toThrow('Not authenticated');
  });
});

describe('diagnostic scoring', () => {
  const questions = [
    { id: 'q1', topic: 'Limits', marks: 10 },
    { id: 'q2', topic: 'Limits', marks: 10 },
    { id: 'q3', topic: 'Series', marks: 5 },
  ];
  const grades = [
    { questionId: 'q1', correct: true, earnedMarks: 8, feedback: 'Good' },
    { questionId: 'q2', correct: false, earnedMarks: 2, feedback: 'Retry' },
    { questionId: 'q3', correct: true, earnedMarks: 5, feedback: 'Perfect' },
  ];

  it('aggregates earned marks per topic', () => {
    expect(scoreByTopic(questions, grades)).toEqual([
      { topic: 'Limits', asked: 2, earned: 10, max: 20, pct: 50 },
      { topic: 'Series', asked: 1, earned: 5, max: 5, pct: 100 },
    ]);
  });

  it('treats missing grades as zero', () => {
    expect(scoreByTopic(questions, [])).toEqual([
      { topic: 'Limits', asked: 2, earned: 0, max: 20, pct: 0 },
      { topic: 'Series', asked: 1, earned: 0, max: 5, pct: 0 },
    ]);
  });

  it('picks the weakest topic (ties break by most asked)', () => {
    expect(weakestTopic(scoreByTopic(questions, grades))?.topic).toBe('Limits');
    expect(weakestTopic([])).toBeNull();
    const tied = [
      { topic: 'A', asked: 1, earned: 0, max: 10, pct: 0 },
      { topic: 'B', asked: 3, earned: 0, max: 30, pct: 0 },
    ];
    expect(weakestTopic(tied)?.topic).toBe('B');
  });
});

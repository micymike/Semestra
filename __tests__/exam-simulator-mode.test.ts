jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));

jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import { supabase } from '@/lib/supabase-client';
import { ExamSimulatorService } from '@/lib/exam-simulator-service';

const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ questions: [{ id: 'q1' }], durationMinutes: 60 }),
  });
});

describe('ExamSimulatorService.generateExam mode', () => {
  it('sends mode=topic with a short typed brief', async () => {
    const state = await ExamSimulatorService.generateExam(
      'topic-1', 'Newton-Raphson', 'Newton-Raphson method with examples',
      2, ['long-answer'], 60, 'topic',
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(String(url)).toContain('/exam-simulator/generate');
    const body = JSON.parse(init.body);
    expect(body.mode).toBe('topic');
    expect(body.sourceContent).toBe('Newton-Raphson method with examples');
    expect(state.questions).toHaveLength(1);
  });

  it('defaults to notes mode for note sources', async () => {
    await ExamSimulatorService.generateExam('n1', 'Notes', 'x'.repeat(500), 2, ['long-answer'], 60);

    const [, init] = mockFetch.mock.calls[0];
    expect(JSON.parse(init.body).mode).toBe('notes');
  });
});

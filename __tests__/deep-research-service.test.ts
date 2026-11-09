jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));

import { supabase } from '@/lib/supabase-client';
import { DeepResearchService } from '@/lib/deep-research-service';
import { BACKEND_URL } from '@/lib/api-config';

const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

const REPORT = {
  id: 'rep-1',
  topic: 'Photosynthesis',
  depth: 'standard',
  report: '## Report\nPlants do things [R1].',
  sources: [
    { id: 'R1', title: 'Light', url: 'https://a.edu/1', domain: 'a.edu', snippet: 'S', quality: 'academic' },
  ],
  subQuestions: ['light reactions'],
  created_at: '2026-11-09T00:00:00Z',
};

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

describe('DeepResearchService', () => {
  it('runs research with topic + depth', async () => {
    mockFetch.mockResolvedValueOnce(okJson(REPORT));
    const res = await DeepResearchService.run('Photosynthesis', 'deep');
    expect(res.report).toContain('[R1]');
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/deep-research/run`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ topic: 'Photosynthesis', depth: 'deep' });
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('lists history and fetches one report', async () => {
    mockFetch.mockResolvedValueOnce(okJson([{ id: 'rep-1', topic: 'Photosynthesis', depth: 'deep', created_at: 'x' }]));
    const list = await DeepResearchService.list();
    expect(list).toHaveLength(1);

    mockFetch.mockResolvedValueOnce(okJson(REPORT));
    const one = await DeepResearchService.get('rep-1');
    expect(one.sources[0].quality).toBe('academic');
    expect(mockFetch).toHaveBeenCalledWith(`${BACKEND_URL}/deep-research/rep-1`, {
      headers: { Authorization: 'Bearer tok' },
    });
  });

  it('surfaces backend failures and requires a session', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ message: 'You have run enough research reports for now.' }, 429));
    await expect(DeepResearchService.run('x', 'quick')).rejects.toThrow(/enough research/);

    mockedGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(DeepResearchService.list()).rejects.toThrow('Not authenticated');
  });
});

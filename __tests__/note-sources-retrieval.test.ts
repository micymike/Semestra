jest.mock('@/lib/supabase-client', () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      in: jest.fn().mockResolvedValue({
        data: [{ id: 'pinned-1', title: 'STA 2205 CAT II.pdf', extracted_text: 'exam content '.repeat(30) }],
      }),
    })),
    auth: { getSession: jest.fn() },
  },
}));
jest.mock('@/lib/api-config', () => ({ BACKEND_URL: 'https://api.test' }));

import { supabase } from '@/lib/supabase-client';
import { fetchNoteSourcesForQuery } from '@/lib/note-sources';

describe('fetchNoteSourcesForQuery', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns only explicit @-mentioned sources without running automatic retrieval', async () => {
    const sources = await fetchNoteSourcesForQuery({
      userId: 'student-1',
      query: '@STA 2205 CAT II.pdf can you read this document',
      pinnedFileIds: ['pinned-1'],
      limit: 5,
    });

    expect(sources.map(({ id, title, pinned }) => ({ id, title, pinned }))).toEqual([
      { id: 'pinned-1', title: 'STA 2205 CAT II.pdf', pinned: true },
    ]);
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
  });

  it('does not retrieve sources for a generic document-reading request', async () => {
    const sources = await fetchNoteSourcesForQuery({
      userId: 'student-1',
      query: 'can you read this document',
    });

    expect(sources).toEqual([]);
    expect(supabase.from).not.toHaveBeenCalled();
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
  });
});

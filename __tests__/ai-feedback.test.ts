const mockStore = new Map<string, string>();

jest.mock('@/lib/storage', () => ({
  storage: {
    getData: jest.fn(async (key: string) =>
      mockStore.has(key) ? JSON.parse(mockStore.get(key) as string) : null,
    ),
    saveData: jest.fn(async (key: string, value: unknown) => {
      mockStore.set(key, JSON.stringify(value));
    }),
  },
}));

import {
  getConversationFeedback,
  getMessageFeedback,
  setMessageFeedback,
} from '@/lib/ai-feedback';

beforeEach(() => {
  mockStore.clear();
});

describe('message feedback', () => {
  it('stores, reads, and clears feedback per message', async () => {
    expect(await getMessageFeedback('c1', 'm1')).toBeNull();
    await setMessageFeedback('c1', 'm1', 'u1', 'up', 'm1');
    expect(await getMessageFeedback('c1', 'm1')).toBe('up');
    await setMessageFeedback('c1', 'm1', 'u1', null, 'm1');
    expect(await getMessageFeedback('c1', 'm1')).toBeNull();
  });

  it('keeps conversations independent', async () => {
    await setMessageFeedback('c1', 'm1', 'u1', 'down', 'm1');
    await setMessageFeedback('c2', 'm1', 'u1', 'up', 'm1');
    expect(await getConversationFeedback('c1')).toEqual({ m1: 'down' });
    expect(await getConversationFeedback('c2')).toEqual({ m1: 'up' });
  });

  it('survives cloud sync failure (fail-open)', async () => {
    // The dynamic supabase import rejects in this environment; local write wins.
    await expect(setMessageFeedback('c1', 'm1', 'u1', 'up')).resolves.toBeUndefined();
    expect(await getMessageFeedback('c1', 'm1')).toBe('up');
  });
});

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
  checkAndIncrementUsage,
  DAILY_ESSAY_PAGE_CAP,
  DAILY_IMAGE_CAP,
  DAILY_MESSAGE_CAP,
  getDailyUsage,
} from '@/lib/ai-usage-guard';

beforeEach(() => {
  mockStore.clear();
});

describe('checkAndIncrementUsage', () => {
  it('allows sends under the message cap with remaining counts', async () => {
    const first = await checkAndIncrementUsage('u1', 'message');
    expect(first).toEqual({ allowed: true, remaining: DAILY_MESSAGE_CAP - 1 });
    const usage = await getDailyUsage('u1');
    expect(usage.messages).toBe(1);
  });

  it('blocks past the message cap with a plan-free reason', async () => {
    for (let i = 0; i < DAILY_MESSAGE_CAP; i++) {
      await checkAndIncrementUsage('u1', 'message');
    }
    const blocked = await checkAndIncrementUsage('u1', 'message');
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.reason).toContain(`${DAILY_MESSAGE_CAP}`);
    expect(blocked.reason).not.toMatch(/pay|premium|pro |upgrade/i);
  });

  it('tracks images and essay pages independently', async () => {
    for (let i = 0; i < DAILY_IMAGE_CAP; i++) {
      await checkAndIncrementUsage('u1', 'image');
    }
    await expect(checkAndIncrementUsage('u1', 'image')).resolves.toMatchObject({ allowed: false });
    // Messages still allowed — caps are per kind.
    await expect(checkAndIncrementUsage('u1', 'message')).resolves.toMatchObject({ allowed: true });

    await expect(checkAndIncrementUsage('u2', 'essay', DAILY_ESSAY_PAGE_CAP)).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
    await expect(checkAndIncrementUsage('u2', 'essay', 1)).resolves.toMatchObject({ allowed: false });
  });

  it('isolates users from each other', async () => {
    await checkAndIncrementUsage('u1', 'message');
    expect((await getDailyUsage('u2')).messages).toBe(0);
  });
});

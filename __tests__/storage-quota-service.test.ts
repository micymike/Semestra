jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));

import { supabase } from '@/lib/supabase-client';
import { StorageQuotaService, formatBytes } from '@/lib/storage-quota-service';
import { BACKEND_URL } from '@/lib/api-config';

const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe('formatBytes', () => {
  it('formats across units with sensible precision', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(12 * 1024)).toBe('12 KB');
    expect(formatBytes(5.5 * 1024 * 1024)).toBe('5.5 MB');
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe('2.0 GB');
  });
});

describe('StorageQuotaService', () => {
  it('fetches the quota with the bearer token', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ usedBytes: 100, limitBytes: 200, percent: 50 }),
    });
    const q = await StorageQuotaService.getQuota();
    expect(q.percent).toBe(50);
    expect(mockFetch).toHaveBeenCalledWith(`${BACKEND_URL}/storage/quota`, {
      headers: { Authorization: 'Bearer tok' },
    });
  });

  it('requires a session and surfaces failures', async () => {
    mockedGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(StorageQuotaService.getQuota()).rejects.toThrow('Not authenticated');

    mockFetch.mockResolvedValueOnce({ ok: false, status: 500 });
    await expect(StorageQuotaService.getQuota()).rejects.toThrow(/storage usage/);
  });
});

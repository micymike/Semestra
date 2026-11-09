jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));

import { supabase } from '@/lib/supabase-client';
import { ImageService } from '@/lib/image-service';
import { BACKEND_URL } from '@/lib/api-config';

const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

const IMG = {
  id: 'img-1',
  prompt: 'Labeled plant cell diagram',
  imageUrl: 'https://r2/visual.png',
  size: '1024x1024',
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

describe('ImageService', () => {
  it('generates with prompt + size', async () => {
    mockFetch.mockResolvedValueOnce(okJson(IMG));
    const res = await ImageService.generate('Labeled plant cell diagram', '1024x1024');
    expect(res.imageUrl).toBe('https://r2/visual.png');
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/image/generate`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ prompt: 'Labeled plant cell diagram', size: '1024x1024' });
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('lists the gallery', async () => {
    mockFetch.mockResolvedValueOnce(okJson([IMG]));
    const list = await ImageService.list();
    expect(list).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledWith(`${BACKEND_URL}/image`, {
      headers: { Authorization: 'Bearer tok' },
    });
  });

  it('surfaces backend failures and requires a session', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ message: 'That prompt was rejected.' }, 400));
    await expect(ImageService.generate('x', '1024x1024')).rejects.toThrow(/rejected/);

    mockedGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(ImageService.list()).rejects.toThrow('Not authenticated');
  });
});

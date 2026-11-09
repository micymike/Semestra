jest.mock('@/lib/supabase-client', () => ({
  supabase: { storage: { from: jest.fn() } },
}));

jest.mock('@/lib/tutor-image', () => ({
  compressImageToDataUrl: jest.fn(),
}));

import { supabase } from '@/lib/supabase-client';
import { compressImageToDataUrl } from '@/lib/tutor-image';
import { uploadTutorImage } from '@/lib/tutor-image-upload';

const mockedFrom = supabase.storage.from as unknown as jest.Mock;
const mockedCompress = compressImageToDataUrl as unknown as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn().mockResolvedValue({
    blob: async () => new Blob(['fake-bytes']),
  }) as any;
});

describe('uploadTutorImage', () => {
  it('compresses, uploads to chat-images, and returns the public URL', async () => {
    mockedCompress.mockResolvedValue('data:image/jpeg;base64,AAA');
    const upload = jest.fn().mockResolvedValue({ error: null });
    const getPublicUrl = jest.fn().mockReturnValue({ data: { publicUrl: 'https://cdn/x.jpg' } });
    mockedFrom.mockReturnValue({ upload, getPublicUrl });

    const url = await uploadTutorImage('u1', 'c1', 'file:///cache/a.jpg');

    expect(mockedCompress).toHaveBeenCalledWith('file:///cache/a.jpg');
    expect(mockedFrom).toHaveBeenCalledWith('files');
    const [path, blob, opts] = upload.mock.calls[0];
    expect(path).toMatch(/^chat-images\/u1\/c1\/\d+\.jpg$/);
    expect(blob).toBeInstanceOf(Blob);
    expect(opts).toMatchObject({ contentType: 'image/jpeg', upsert: false });
    expect(getPublicUrl).toHaveBeenCalledWith(path);
    expect(url).toBe('https://cdn/x.jpg');
  });

  
  it('throws when storage rejects (caller falls back to the local URI)', async () => {
    mockedCompress.mockResolvedValue('data:image/jpeg;base64,AAA');
    mockedFrom.mockReturnValue({
      upload: jest.fn().mockResolvedValue({ error: new Error('denied') }),
      getPublicUrl: jest.fn(),
    });

    await expect(uploadTutorImage('u1', 'c1', 'file:///x.jpg')).rejects.toThrow('denied');
  });
});

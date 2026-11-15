jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });
jest.mock('expo-file-system/legacy', () => ({
  uploadAsync: jest.fn(),
}));

jest.mock('@/lib/supabase-client', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      refreshSession: jest.fn(),
    },
  },
  SupabaseHelper: { getCurrentUser: jest.fn() },
}));

import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '@/lib/supabase-client';
import { r2FileUploadService } from '@/lib/r2-file-upload';

const mockedUpload = FileSystem.uploadAsync as jest.Mock;
const mockedGetSession = supabase.auth.getSession as jest.Mock;
const mockedRefresh = supabase.auth.refreshSession as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'android';
  mockedGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe('r2 native upload path', () => {
  it('sends native URIs via expo-file-system multipart and returns the parsed result', async () => {
    mockedUpload.mockResolvedValue({
      status: 200,
      body: JSON.stringify({ fileId: 'f1', fileUrl: 'https://r2/x', publicUrl: 'https://r2/x' }),
    });
    const res = await r2FileUploadService.uploadFile('file:///cache/a.pdf', {
      unitId: 'u1',
      fileName: 'a.pdf',
      contentType: 'application/pdf',
      category: 'NOTES',
    });

    expect(mockedUpload).toHaveBeenCalledTimes(1);
    const [url, uri, options] = mockedUpload.mock.calls[0];
    expect(String(url)).toContain('/storage/upload');
    expect(uri).toBe('file:///cache/a.pdf');
    expect(options.fieldName).toBe('file');
    expect(options.uploadType).toBe(1);
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' });
    expect(options.parameters).toMatchObject({
      unitId: 'u1',
      fileName: 'a.pdf',
      contentType: 'application/pdf',
      category: 'NOTES',
    });
    expect(res.fileId).toBe('f1');
  });

  it('refreshes the session once on 401 and retries', async () => {
    mockedUpload
      .mockResolvedValueOnce({ status: 401, body: JSON.stringify({ message: 'expired' }) })
      .mockResolvedValueOnce({ status: 200, body: JSON.stringify({ fileId: 'f1' }) });
    mockedRefresh.mockResolvedValue({ data: { session: { access_token: 'tok2' } } });

    const res = await r2FileUploadService.uploadFile('file:///cache/a.pdf', {
      unitId: 'u1',
      fileName: 'a.pdf',
      contentType: 'application/pdf',
    });

    expect(mockedUpload).toHaveBeenCalledTimes(2);
    expect(mockedUpload.mock.calls[1][2].headers).toEqual({ Authorization: 'Bearer tok2' });
    expect(res.fileId).toBe('f1');
  });

  it('throws the server message instead of a generic failure', async () => {
    mockedUpload.mockResolvedValue({
      status: 400,
      body: JSON.stringify({ message: 'User not enrolled in this unit' }),
    });
    await expect(
      r2FileUploadService.uploadFile('file:///cache/a.pdf', {
        unitId: 'u1',
        fileName: 'a.pdf',
        contentType: 'application/pdf',
      }),
    ).rejects.toThrow('User not enrolled in this unit');
  });
});

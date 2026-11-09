jest.mock('expo-file-system/legacy', () => ({
  downloadAsync: jest.fn(),
  deleteAsync: jest.fn(),
  cacheDirectory: 'file:///cache/',
}));

jest.mock('@/lib/storage', () => ({
  storage: { getRawData: jest.fn(), saveRawData: jest.fn() },
}));

jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn(), signInWithOAuth: jest.fn() } },
}));

jest.mock('@/lib/r2-file-upload', () => ({
  r2FileUploadService: { uploadFile: jest.fn() },
}));

import { Linking, Platform } from 'react-native';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { GoogleDriveService, toDriveFile } from '@/lib/google-drive-service';

const mockedDownload = FileSystemLegacy.downloadAsync as unknown as jest.Mock;
const mockedDelete = FileSystemLegacy.deleteAsync as unknown as jest.Mock;
const mockedGetRaw = storage.getRawData as unknown as jest.Mock;
const mockedSaveRaw = storage.saveRawData as unknown as jest.Mock;
const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockedOAuth = supabase.auth.signInWithOAuth as unknown as jest.Mock;
const mockedUpload = r2FileUploadService.uploadFile as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

const SESSION_WITH_TOKEN = {
  data: { session: { provider_token: 'ya29.drive', user: { email: 'mkuu@campus.ac.ke' } } },
};
const SESSION_BARE = { data: { session: { user: { email: 'mkuu@campus.ac.ke' } } } };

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
  mockFetch.mockResolvedValue(okJson({}));
  mockedGetRaw.mockResolvedValue(null);
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as any);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('toDriveFile', () => {
  it('maps binaries, exports, skips the rest, and flags huge files', () => {
    const pdf = toDriveFile({ id: '1', name: 'notes.pdf', mimeType: 'application/pdf', size: 5000, modifiedTime: 'x' });
    expect(pdf).toMatchObject({ kind: 'binary', importName: 'notes.pdf', importMime: 'application/pdf', tooLarge: false });

    const gdoc = toDriveFile({ id: '2', name: 'Essay', mimeType: 'application/vnd.google-apps.document' });
    expect(gdoc).toMatchObject({ kind: 'gdoc', importName: 'Essay.docx' });

    expect(toDriveFile({ id: '4', name: 's.png', mimeType: 'image/png' })).toBeNull();
    expect(toDriveFile({ id: '5', name: 's', mimeType: 'application/vnd.google-apps.spreadsheet' })).toBeNull();

    const huge = toDriveFile({ id: '6', name: 'big.pdf', mimeType: 'application/pdf', size: 200 * 1024 * 1024 });
    expect(huge?.tooLarge).toBe(true);
  });

  it('builds media vs export download URLs', () => {
    const pdf = toDriveFile({ id: '1', name: 'n.pdf', mimeType: 'application/pdf' })!;
    expect(GoogleDriveService.downloadUrl(pdf)).toBe('https://www.googleapis.com/drive/v3/files/1?alt=media');
    const gdoc = toDriveFile({ id: '2', name: 'E', mimeType: 'application/vnd.google-apps.document' })!;
    expect(GoogleDriveService.downloadUrl(gdoc)).toContain('/files/2/export?mimeType=');
  });
});

describe('GoogleDriveService auth (via Supabase Google login)', () => {
  it('connects on native: Supabase OAuth with drive scope, then polls for the provider token', async () => {
    (Platform as any).OS = 'ios';
    mockedOAuth.mockResolvedValueOnce({ data: { url: 'https://supabase.co/auth/v1/authorize?x' }, error: null });
    mockedGetSession
      .mockResolvedValueOnce(SESSION_BARE)
      .mockResolvedValueOnce(SESSION_WITH_TOKEN);

    const result = await GoogleDriveService.connect({ pollMs: 5, maxPolls: 5 });
    expect(result).toEqual({ email: 'mkuu@campus.ac.ke' });

    expect(mockedOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: expect.objectContaining({
        redirectTo: 'semestra://auth/callback',
        skipBrowserRedirect: true,
        scopes: 'https://www.googleapis.com/auth/drive.readonly',
      }),
    });
    expect(Linking.openURL).toHaveBeenCalledWith('https://supabase.co/auth/v1/authorize?x');
    expect(mockedSaveRaw).toHaveBeenCalledWith('@semestra_google_drive_token_at', expect.any(Number));
  });

  it('connect on web triggers the full-page Supabase redirect', async () => {
    (Platform as any).OS = 'web';
    (globalThis as any).location = { origin: 'https://app.semestra.co.ke' };
    mockedOAuth.mockResolvedValueOnce({ data: {}, error: null });

    const result = await GoogleDriveService.connect();
    expect(result).toEqual({ redirecting: true });
    expect(mockedOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: expect.objectContaining({
        redirectTo: 'https://app.semestra.co.ke/auth/callback',
        skipBrowserRedirect: false,
      }),
    });
    expect(Linking.openURL).not.toHaveBeenCalled();
    delete (globalThis as any).location;
  });

  it('maps duplicate-identity errors to the Google-login requirement', async () => {
    (Platform as any).OS = 'ios';
    mockedOAuth.mockResolvedValueOnce({ data: {}, error: { message: 'identity already exists' } });
    await expect(GoogleDriveService.connect({ pollMs: 5, maxPolls: 1 })).rejects.toThrow(/Google-based/);
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('times out when the browser round-trip never lands', async () => {
    (Platform as any).OS = 'ios';
    mockedOAuth.mockResolvedValueOnce({ data: { url: 'https://supabase.co/auth/x' }, error: null });
    mockedGetSession.mockResolvedValue(SESSION_BARE);
    await expect(GoogleDriveService.connect({ pollMs: 5, maxPolls: 2 })).rejects.toThrow(/Timed out/);
  });

  it('status reflects token presence plus the hourly freshness window', async () => {
    mockedGetSession.mockResolvedValue(SESSION_WITH_TOKEN);
    mockedGetRaw.mockResolvedValueOnce(Date.now());
    await expect(GoogleDriveService.status()).resolves.toEqual({ email: 'mkuu@campus.ac.ke' });

    mockedGetRaw.mockResolvedValueOnce(Date.now() - 60 * 60 * 1000);
    await expect(GoogleDriveService.status()).resolves.toBeNull();

    mockedGetSession.mockResolvedValueOnce(SESSION_BARE);
    await expect(GoogleDriveService.status()).resolves.toBeNull();
  });

  it('expired tokens ask for reconnect; disconnect revokes and clears', async () => {
    mockedGetSession.mockResolvedValue(SESSION_WITH_TOKEN);
    mockedGetRaw.mockResolvedValueOnce(Date.now() - 60 * 60 * 1000);
    await expect(GoogleDriveService.accessToken()).rejects.toThrow(/Reconnect/);

    await GoogleDriveService.disconnect();
    expect(mockedSaveRaw).toHaveBeenCalledWith('@semestra_google_drive_token_at', null);
    const [revokeUrl, init] = mockFetch.mock.calls[0];
    expect(revokeUrl).toContain('/revoke');
    expect(new URLSearchParams(init.body).get('token')).toBe('ya29.drive');
  });
});

describe('GoogleDriveService files', () => {
  beforeEach(() => {
    mockedGetSession.mockResolvedValue(SESSION_WITH_TOKEN);
    mockedGetRaw.mockResolvedValue(Date.now());
  });

  it('lists and filters to importable files', async () => {
    mockFetch.mockResolvedValueOnce(
      okJson({
        files: [
          { id: '1', name: 'notes.pdf', mimeType: 'application/pdf', size: 100 },
          { id: '2', name: 'pic.png', mimeType: 'image/png', size: 100 },
          { id: '3', name: 'Essay', mimeType: 'application/vnd.google-apps.document' },
        ],
      }),
    );
    const files = await GoogleDriveService.listFiles();
    expect(files.map((f) => f.id)).toEqual(['1', '3']);
    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers.Authorization).toBe('Bearer ya29.drive');
  });

  it('imports on web via blob upload', async () => {
    (Platform as any).OS = 'web';
    const blob = new Blob(['pdf-bytes']);
    mockFetch.mockResolvedValueOnce({ ok: true, blob: async () => blob });
    mockedUpload.mockResolvedValueOnce({ ok: true });

    const file = toDriveFile({ id: '1', name: 'notes.pdf', mimeType: 'application/pdf', size: 9 })!;
    await GoogleDriveService.importFile('unit-9', file);

    const [dlUrl] = mockFetch.mock.calls[0];
    expect(dlUrl).toContain('/files/1?alt=media');
    expect(mockedUpload).toHaveBeenCalledWith(blob, {
      unitId: 'unit-9',
      fileName: 'notes.pdf',
      contentType: 'application/pdf',
      category: 'NOTES',
      description: 'Imported from Google Drive',
    });
  });

  it('imports on native via native-thread download + cache cleanup', async () => {
    (Platform as any).OS = 'android';
    mockedDownload.mockResolvedValueOnce({ uri: 'file:///cache/drive_2_x' });
    mockedDelete.mockResolvedValueOnce(undefined);
    mockedUpload.mockResolvedValueOnce({ ok: true });

    const file = toDriveFile({ id: '2', name: 'Essay', mimeType: 'application/vnd.google-apps.document' })!;
    await GoogleDriveService.importFile('unit-9', file);

    const [dlUrl, dest, opts] = mockedDownload.mock.calls[0];
    expect(dlUrl).toContain('/files/2/export?mimeType=');
    expect(String(dest)).toContain('file:///cache/drive_2_');
    expect(opts.headers.Authorization).toBe('Bearer ya29.drive');
    expect(mockedUpload).toHaveBeenCalledWith(
      'file:///cache/drive_2_x',
      expect.objectContaining({ unitId: 'unit-9', fileName: 'Essay.docx' }),
    );
    expect(mockedDelete).toHaveBeenCalled();
  });

  it('refuses oversized files before downloading', async () => {
    const file = toDriveFile({ id: '6', name: 'big.pdf', mimeType: 'application/pdf', size: 200 * 1024 * 1024 })!;
    await expect(GoogleDriveService.importFile('unit-9', file)).rejects.toThrow(/100MB/);
    expect(mockedDownload).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

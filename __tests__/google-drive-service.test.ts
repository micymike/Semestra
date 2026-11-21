jest.mock('expo-file-system/legacy', () => ({
  downloadAsync: jest.fn(),
  deleteAsync: jest.fn(),
  cacheDirectory: 'file:///cache/',
}));

import {
  GOOGLE_DRIVE_ENABLED,
  GoogleDriveService,
  toDriveFile,
} from '@/lib/google-drive-service';

describe('GoogleDriveService while integration is kill-switched', () => {
  it('keeps the Drive integration disabled by default', async () => {
    expect(GOOGLE_DRIVE_ENABLED).toBe(false);
    await expect(GoogleDriveService.status()).resolves.toBeNull();
  });

  it('blocks network/file entry points with the verification message', async () => {
    const file = toDriveFile({
      id: 'drive-file-1',
      name: 'notes.pdf',
      mimeType: 'application/pdf',
      size: 1024,
    })!;

    await expect(GoogleDriveService.connect()).rejects.toThrow(/temporarily unavailable/);
    await expect(GoogleDriveService.listFiles()).rejects.toThrow(/temporarily unavailable/);
    await expect(GoogleDriveService.fetchBytes(file)).rejects.toThrow(/temporarily unavailable/);
    await expect(GoogleDriveService.importFile('unit-1', file)).rejects.toThrow(/temporarily unavailable/);
  });

  it('maps importable Drive files and ignores unsupported types', () => {
    expect(toDriveFile({ id: 'pdf', name: 'notes.pdf', mimeType: 'application/pdf', size: 5000 })).toMatchObject({
      kind: 'binary',
      importName: 'notes.pdf',
      importMime: 'application/pdf',
      tooLarge: false,
    });
    expect(
      toDriveFile({ id: 'doc', name: 'Essay', mimeType: 'application/vnd.google-apps.document' }),
    ).toMatchObject({ kind: 'gdoc', importName: 'Essay.docx' });
    expect(toDriveFile({ id: 'image', name: 's.png', mimeType: 'image/png' })).toBeNull();
    expect(
      toDriveFile({ id: 'sheet', name: 's', mimeType: 'application/vnd.google-apps.spreadsheet' }),
    ).toBeNull();
  });

  it('flags oversized files and constructs provider download URLs', () => {
    const huge = toDriveFile({
      id: 'large',
      name: 'big.pdf',
      mimeType: 'application/pdf',
      size: 200 * 1024 * 1024,
    });
    expect(huge?.tooLarge).toBe(true);
    expect(GoogleDriveService.downloadUrl(huge!)).toBe(
      'https://www.googleapis.com/drive/v3/files/large?alt=media',
    );
    const doc = toDriveFile({ id: 'doc', name: 'Essay', mimeType: 'application/vnd.google-apps.document' })!;
    expect(GoogleDriveService.downloadUrl(doc)).toContain('/files/doc/export?mimeType=');
  });
});

jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn() }));
jest.mock('@/lib/file-delivery', () => ({ deliverFile: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({ StorageAccessFramework: { requestDirectoryPermissionsAsync: jest.fn(), createFileAsync: jest.fn() }, writeAsStringAsync: jest.fn(), EncodingType: { Base64: 'base64' } }));
import * as Sharing from 'expo-sharing';
import { deliverFile } from '@/lib/file-delivery';
import { deliverWrapFile, downloadWrapFile } from '@/lib/wrap-file-delivery';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

const file = { kind: 'bytes' as const, bytes: new Uint8Array([1]), fileName: 'wrap.png', mimeType: 'image/png', dialogTitle: 'Your Wrap' };
beforeEach(() => jest.clearAllMocks());
it('uses normal native file delivery when sharing is supported', async () => {
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
  (deliverFile as jest.Mock).mockResolvedValue('file:///wrap.png');
  expect(await deliverWrapFile(file)).toBe('file:///wrap.png');
  expect(deliverFile).toHaveBeenCalledWith(file);
});
it('does not silently claim success for an unsupported share sheet', async () => {
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(false);
  await expect(deliverWrapFile(file)).rejects.toThrow('File sharing is unavailable');
  expect(deliverFile).not.toHaveBeenCalled();
});
it('saves Android downloads to the user-selected folder without broad storage access', async () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  (FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true, directoryUri: 'content://folder' });
  (FileSystem.StorageAccessFramework.createFileAsync as jest.Mock).mockResolvedValue('content://folder/wrap.png');
  try {
    expect(await downloadWrapFile(file)).toBe('content://folder/wrap.png');
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith('content://folder/wrap.png', 'AQ==', { encoding: 'base64' });
    expect(deliverFile).not.toHaveBeenCalled();
  } finally { Object.defineProperty(Platform, 'OS', { value: original, configurable: true }); }
});
it('treats cancellation of the Android folder picker as cancellation, not failure', async () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  (FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync as jest.Mock).mockResolvedValue({ granted: false });
  try { expect(await downloadWrapFile(file)).toBeNull(); expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled(); }
  finally { Object.defineProperty(Platform, 'OS', { value: original, configurable: true }); }
});

jest.mock('react-native', () => ({ Platform: { OS: 'native' } }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  EncodingType: { Base64: 'base64' },
  writeAsStringAsync: jest.fn(),
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('@/lib/boot-diagnostics', () => ({ markPickerLaunch: jest.fn() }));
jest.mock('@/lib/tutor-image', () => ({ compressImageToDataUrl: jest.fn() }));
jest.mock('@/lib/logger', () => ({ log: jest.fn(), error: jest.fn() }));

import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { markPickerLaunch } from '@/lib/boot-diagnostics';
import { compressImageToDataUrl } from '@/lib/tutor-image';
import { pickLibraryPhotos, preparePhotoForUpload, type PhotoNoteAsset } from '@/lib/study-photo-picker';

const asset = (overrides: Partial<PhotoNoteAsset> = {}): PhotoNoteAsset => ({
  uri: 'file:///cache/photo1.jpg',
  mimeType: 'image/jpeg',
  fileName: 'photo1.jpg',
  size: 1024,
  source: 'library',
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'native';
});

describe('pickLibraryPhotos', () => {
  it('returns null on cancel and keeps the caller selection', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({ canceled: true, assets: [] });
    await expect(pickLibraryPhotos(5)).resolves.toBeNull();
    expect(markPickerLaunch).toHaveBeenCalledTimes(1);
  });

  it('returns null when the picker launch fails', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockRejectedValue(new Error('boom'));
    await expect(pickLibraryPhotos(5)).resolves.toBeNull();
  });

  it('trims results to the selection limit and tags them as library photos', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [1, 2, 3, 4].map((i) => ({
        uri: `file:///cache/photo${i}.jpg`,
        mimeType: 'image/jpeg',
        fileName: `photo${i}.jpg`,
        fileSize: 100 * i,
      })),
    });
    const picked = await pickLibraryPhotos(3);
    expect(picked).toHaveLength(3);
    expect(picked!.every((p) => p.source === 'library')).toBe(true);
    expect(picked!.map((p) => p.fileName)).toEqual(['photo1.jpg', 'photo2.jpg', 'photo3.jpg']);
  });
});

describe('preparePhotoForUpload', () => {
  it('writes a cached jpg file on native and returns a file uri payload', async () => {
    (compressImageToDataUrl as jest.Mock).mockResolvedValue('data:image/jpeg;base64,' + 'a'.repeat(4096));
    const payload = await preparePhotoForUpload(asset());
    expect(typeof payload.uriOrBlob).toBe('string');
    expect(String(payload.uriOrBlob)).toContain('flashcard_photo_');
    expect(payload.mimeType).toBe('image/jpeg');
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledTimes(1);
  });

  it('returns the compressed data url on web', async () => {
    Platform.OS = 'web';
    (compressImageToDataUrl as jest.Mock).mockResolvedValue('data:image/jpeg;base64,' + 'a'.repeat(4096));
    const payload = await preparePhotoForUpload(asset());
    expect(String(payload.uriOrBlob)).toBe('data:image/jpeg;base64,' + 'a'.repeat(4096));
    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled();
  });

  it('propagates IMAGE_TOO_LARGE unmodified', async () => {
    (compressImageToDataUrl as jest.Mock).mockRejectedValue(new Error('IMAGE_TOO_LARGE'));
    await expect(preparePhotoForUpload(asset())).rejects.toThrow('IMAGE_TOO_LARGE');
  });
});
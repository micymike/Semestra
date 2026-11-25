/**
 * Study photo picker — the single place the flashcard Photos tab touches
 * image plumbing. Reuses the tutor's compression (`compressImageToDataUrl`)
 * and the boot-diagnostics picker marker; no dependency on the AI Tutor screen.
 */

import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { markPickerLaunch } from './boot-diagnostics';
import { compressImageToDataUrl } from './tutor-image';
import { error as logError, log } from './logger';

export type PhotoNoteAsset = {
  uri: string;
  mimeType: string;
  fileName: string;
  size: number;
  source: 'camera' | 'library';
};

export type PhotoUploadPayload = {
  uriOrBlob: string | Blob;
  fileName: string;
  mimeType: string;
};

function pickLibraryPhotosOnWeb(selectionLimit: number): Promise<PhotoNoteAsset[] | null> {
  return new Promise((resolve) => {
    try {
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/*';
      fileInput.multiple = true;
      fileInput.style.display = 'none';
      const handleFiles = () => {
        const files = Array.from(fileInput.files || []).slice(0, selectionLimit);
        fileInput.remove();
        if (files.length === 0) {
          resolve(null);
          return;
        }
        Promise.all(
          files.map(
            (file) =>
              new Promise<PhotoNoteAsset>((resolveAsset) => {
                const reader = new FileReader();
                reader.onloadend = () => {
                  if (typeof reader.result === 'string') {
                    resolveAsset({
                      uri: reader.result,
                      mimeType: file.type || 'image/jpeg',
                      fileName: file.name || `photo_${Date.now()}.jpg`,
                      size: file.size || 0,
                      source: 'library',
                    });
                  } else {
                    resolveAsset(null as any);
                  }
                };
                reader.onerror = () => resolveAsset(null as any);
                reader.readAsDataURL(file);
              }),
          ),
        ).then((assets) => {
          const valid = assets.filter(Boolean) as PhotoNoteAsset[];
          resolve(valid.length > 0 ? valid : null);
        });
      };
      fileInput.addEventListener('change', handleFiles);
      fileInput.addEventListener('cancel', handleFiles);
      document.body.appendChild(fileInput);
      fileInput.click();
    } catch (e) {
      logError('[FlashcardPhotos] web library picker failed:', e);
      resolve(null);
    }
  });
}

/**
 * Pick up to `selectionLimit` images from the gallery. Returns null on
 * cancel or launch failure — callers keep their prior selection.
 */
export async function pickLibraryPhotos(selectionLimit: number): Promise<PhotoNoteAsset[] | null> {
  await markPickerLaunch();

  if (Platform.OS === 'web') {
    return pickLibraryPhotosOnWeb(selectionLimit);
  }

  let result: Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>> | null = null;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, selectionLimit),
      quality: 0.8,
    });
  } catch (e) {
    logError('[FlashcardPhotos] launchImageLibraryAsync failed:', e);
    return null;
  }

  if (!result || typeof result !== 'object' || result.canceled || !result.assets?.length) {
    return null;
  }

  const assets = result.assets.slice(0, Math.max(1, selectionLimit)).map((a: any, i: number) => {
    const uri = typeof a?.uri === 'string' ? a.uri : '';
    return {
      uri,
      mimeType: a?.mimeType || 'image/jpeg',
      fileName: a?.fileName || `photo_${Date.now()}_${i}.jpg`,
      size: (a?.fileSize as number | undefined) || 0,
      source: 'library' as const,
    };
  }).filter((a) => a.uri.length > 0);

  return assets.length > 0 ? assets : null;
}

async function dataUrlToNativeFileUri(dataUrl: string): Promise<string> {
  const match = /^data:image\/[a-zA-Z+.-]+;base64,(.+)$/.exec(dataUrl);
  if (!match) throw new Error('IMAGE_TOO_LARGE');
  const filePath = `${FileSystem.cacheDirectory}flashcard_photo_${Date.now()}.jpg`;
  await FileSystem.writeAsStringAsync(filePath, match[1], { encoding: FileSystem.EncodingType.Base64 });
  return filePath;
}

/**
 * Compress a picked photo and convert it to a FormData-appendable payload:
 * a cached jpg file uri on native, the compressed data URL on web (the web
 * `appendFileToFormData` fetches it into a real File). Propagates
 * `IMAGE_TOO_LARGE` unmodified so callers can show the friendly message.
 */
export async function preparePhotoForUpload(photo: PhotoNoteAsset): Promise<PhotoUploadPayload> {
  const dataUrl = await compressImageToDataUrl(photo.uri);
  if (Platform.OS === 'web') {
    return { uriOrBlob: dataUrl, fileName: photo.fileName || 'photo.jpg', mimeType: 'image/jpeg' };
  }
  const fileUri = await dataUrlToNativeFileUri(dataUrl);
  log('[FlashcardPhotos] prepared photo for upload:', fileUri);
  return { uriOrBlob: fileUri, fileName: photo.fileName || 'photo.jpg', mimeType: 'image/jpeg' };
}
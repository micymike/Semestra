import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { Deliverable } from './file-delivery.types';

/** Convert Uint8Array to base64 without btoa (which may not exist in RN). */
function uint8ToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    result += chars[(b0 >> 2) & 0x3f];
    result += chars[((b0 & 3) << 4) | ((b1 >> 4) & 0xf)];
    result += i + 1 < bytes.length ? chars[((b1 & 0xf) << 2) | ((b2 >> 6) & 0x3)] : '=';
    result += i + 2 < bytes.length ? chars[b2 & 0x3f] : '=';
  }
  return result;
}

/**
 * Write the file to the native cache directory and hand it to the OS share
 * sheet. Returns the local file URI.
 */
export async function deliverFile(deliverable: Deliverable): Promise<string> {
  const destUri = `${FileSystem.cacheDirectory}${deliverable.fileName}`;

  if (deliverable.kind === 'bytes') {
    await FileSystem.writeAsStringAsync(destUri, uint8ToBase64(deliverable.bytes), {
      encoding: FileSystem.EncodingType.Base64,
    });
  } else {
    await FileSystem.writeAsStringAsync(destUri, deliverable.text, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(destUri, {
      mimeType: deliverable.mimeType,
      dialogTitle: deliverable.dialogTitle,
      UTI: deliverable.uti,
    });
  }

  return destUri;
}

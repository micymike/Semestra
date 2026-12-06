import * as Sharing from 'expo-sharing';
import { deliverFile } from './file-delivery';
import type { Deliverable } from './file-delivery.types';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

/** Do not report a cache-only write as a successful native share. */
export async function deliverWrapFile(file: Deliverable): Promise<string> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is unavailable on this device.');
  return deliverFile(file);
}

export async function downloadWrapFile(file: Deliverable): Promise<string | null> {
  // iOS exposes Save Image / Save to Files through its system save/share sheet.
  if (Platform.OS !== 'android') return deliverWrapFile(file);
  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permission.granted) return null;
  const uri = await FileSystem.StorageAccessFramework.createFileAsync(permission.directoryUri, file.fileName.replace(/[.][^.]+$/, ''), file.mimeType);
  if (file.kind === 'text') await FileSystem.writeAsStringAsync(uri, file.text);
  else {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let encoded = '';
    for (let i = 0; i < file.bytes.length; i += 3) {
      const a = file.bytes[i], b = file.bytes[i + 1] ?? 0, c = file.bytes[i + 2] ?? 0;
      encoded += chars[a >> 2] + chars[((a & 3) << 4) | (b >> 4)] + (i + 1 < file.bytes.length ? chars[((b & 15) << 2) | (c >> 6)] : '=') + (i + 2 < file.bytes.length ? chars[c & 63] : '=');
    }
    await FileSystem.writeAsStringAsync(uri, encoded, { encoding: FileSystem.EncodingType.Base64 });
  }
  return uri;
}

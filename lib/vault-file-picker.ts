/**
 * Single shared file picker for the whole app — AI tutor attachments and
 * the vault (My Notes) upload use this exact module, so a fix here fixes
 * both surfaces at once.
 *
 * Always DocumentPicker (system file browser). No camera path: launching
 * the external camera app backgrounds us hard and gets the process killed
 * on return (white flash → Study Hub, pick lost). The camera stays out
 * until the native-side hardening ships in a new AAB.
 */
import * as DocumentPicker from 'expo-document-picker';

export interface VaultPickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  /** Web File/Blob (expo-document-picker exposes it as asset.file on web). */
  file?: File | Blob | null;
}

export const VAULT_IMAGE_TYPES = ['image/*'];
export const VAULT_DOC_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
export const VAULT_ALL_TYPES = [...VAULT_DOC_TYPES, 'image/*'];

/**
 * Open the system picker. Returns the normalized asset, or null when the
 * user cancels. Throws on genuine failure (callers show the alert).
 */
export async function pickVaultFile(types: string[]): Promise<VaultPickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: types,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0] as {
    uri?: string;
    name?: string | null;
    size?: number | null;
    mimeType?: string | null;
    file?: File | Blob | null;
  };
  if (!asset.uri) return null;
  return {
    uri: asset.uri,
    name: asset.name || `file_${Date.now()}`,
    size: asset.size || 0,
    mimeType: asset.mimeType || 'application/octet-stream',
    file: (asset as any).file ?? null,
  };
}

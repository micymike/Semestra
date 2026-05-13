import * as DocumentPicker from 'expo-document-picker';
import { isWindows } from '@/lib/platform-utils';

/**
 * Windows-specific file picker with platform adaptations
 * Falls back to expo-document-picker for mobile platforms
 */
export const pickDocument = async () => {
  try {
    if (isWindows) {
      // Windows-specific file picking
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        copyToCacheDirectory: true,
        multiple: true,
      });

      if (result.canceled) {
        return null;
      }

      return result.assets;
    }

    // Mobile platforms use standard expo-document-picker
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      copyToCacheDirectory: true,
      multiple: true,
    });

    if (result.canceled) {
      return null;
    }

    return result.assets;
  } catch (error) {
    console.error('[WindowsFilePicker] Error picking document:', error);
    throw error;
  }
};

/**
 * Platform-specific file URI handling
 */
export const getFileUri = (file: any) => {
  if (isWindows) {
    // Windows file paths need special handling
    return file.uri.replace('file://', '');
  }

  return file.uri;
};

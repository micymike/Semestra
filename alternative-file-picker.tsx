// Alternative file picker using expo-file-system and native sharing
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

// This approach doesn't require READ_MEDIA_* permissions
export const pickDocumentWithoutMediaPermissions = async () => {
  try {
    // Use system file picker via sharing intent
    // This requires only temporary access, not persistent permissions
    const result = await Sharing.shareAsync('file://path', {
      mimeType: 'application/*',
      dialogTitle: 'Select document',
    });
    
    return result;
  } catch (error) {
    console.error('File picker error:', error);
    return null;
  }
};

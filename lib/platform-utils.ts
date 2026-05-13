import { Platform } from 'react-native';

/**
 * Platform detection utilities for Windows desktop support
 */
export const isWindows = Platform.OS === 'windows';
export const isWeb = Platform.OS === 'web';
export const isMobile = Platform.OS === 'ios' || Platform.OS === 'android';

/**
 * Get platform-specific file picker configuration
 */
export const getFilePickerOptions = () => {
  if (isWindows) {
    return {
      // Windows-specific file picker options
      allowMultipleSelection: true,
      types: [
        {
          description: 'Documents',
          accept: {
            'application/pdf': ['.pdf'],
            'application/msword': ['.doc'],
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
            'application/vnd.ms-powerpoint': ['.ppt'],
            'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
            'text/plain': ['.txt'],
            'image/*': ['.png', '.jpg', '.jpeg'],
          },
        },
      ],
    };
  }

  // Mobile defaults
  return {
    type: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    copyToCacheDirectory: true,
  };
};

/**
 * Platform-specific storage paths
 */
export const getStoragePaths = () => {
  if (isWindows) {
    return {
      cache: 'C:\\Users\\Public\\Documents\\Semestra\\Cache',
      documents: 'C:\\Users\\Public\\Documents\\Semestra',
    };
  }

  // Mobile/Web defaults
  return {
    cache: undefined,
    documents: undefined,
  };
};

/**
 * Platform-specific notification configuration
 */
export const getNotificationConfig = () => {
  if (isWindows) {
    return {
      // Windows uses native notification APIs
      useNativeNotifications: true,
    };
  }

  // Mobile uses expo-notifications
  return {
    useNativeNotifications: false,
  };
};

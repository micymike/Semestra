// This file ensures Firebase is properly initialized for push notifications
// It uses the native Firebase configuration from google-services.json

declare global {
  interface Window {
    firebase?: any;
  }
}

export function ensureFirebaseInitialized() {
  try {
    // Check if Firebase is already initialized
    if (typeof window !== 'undefined' && window.firebase) {
      const firebase = window.firebase;
      if (firebase.apps && firebase.apps.length > 0) {
        console.log('[Firebase] Already initialized');
        return;
      }
    }

    // Try to initialize Firebase if available
    if (typeof require !== 'undefined') {
      try {
        // Try to require Firebase to trigger initialization
        const firebase = require('@react-native-firebase/app');
        if (firebase && firebase.apps && firebase.apps.length === 0) {
          // Initialize with default config from google-services.json
          firebase.initializeApp();
          console.log('[Firebase] Manually initialized with native config');
        }
      } catch (e) {
        // Firebase not available via require, which is normal for Expo development builds
        console.log('[Firebase] Using native initialization only');
      }
    }

    // For Expo development builds, Firebase should be auto-initialized by the Google Services plugin
    console.log('[Firebase] Native initialization should handle this');
  } catch (error) {
    console.log('[Firebase] Initialization skipped:', error);
  }
}

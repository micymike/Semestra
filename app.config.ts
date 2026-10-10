import 'dotenv/config'
import { existsSync } from 'fs';

declare const process: { env: Record<string, string | undefined> };

// Fail fast if a production build is about to bake a LAN/loopback backend URL
// (e.g. http://192.168.1.5:3001 from a local .env override) into the app bundle.
const privateHostPattern = /^(localhost$|127\.|0\.0\.0\.0$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
if (process.env.EAS_BUILD_PROFILE === 'production' && process.env.EXPO_PUBLIC_BACKEND_URL) {
  let host = '';
  try {
    host = new URL(process.env.EXPO_PUBLIC_BACKEND_URL).hostname;
  } catch {
    throw new Error(
      `Invalid EXPO_PUBLIC_BACKEND_URL for production: ${process.env.EXPO_PUBLIC_BACKEND_URL}`,
    );
  }
  if (privateHostPattern.test(host)) {
    throw new Error(
      `Refusing to build production: EXPO_PUBLIC_BACKEND_URL is a private address (${process.env.EXPO_PUBLIC_BACKEND_URL}). Set it to https://api.semestra.co.ke.`,
    );
  }
}

export default {
  expo: {
    name: 'semestra',
    slug: 'semestra', 
    version: '1.0.6',
    scheme: 'semestra',
    icon: './assets/images/new_icon.png',
    splash: {
      image: './assets/images/new_splash_icon.png',
      resizeMode: 'contain',
      backgroundColor: '#000000'
    },
    plugins: [
      'expo-asset',
      [
        'expo-notifications',
        {
          icon: './assets/images/new_icon.png',
          color: '#10b981',
          sounds: [],
        },
      ],
      // Camera + photo-library usage descriptions (iOS) — needed for the
      // AI Tutor's "Take Photo" button and profile photo picking.
      [
        'expo-image-picker',
        {
          photosPermission: 'Allow $(PRODUCT_NAME) to access your photos so you can add them to notes and chats.',
          cameraPermission: 'Allow $(PRODUCT_NAME) to use the camera so you can take a photo for the AI Tutor.',
        },
      ],
    ],
    android: {
      package: 'com.semestra.app',
      ...(existsSync('./google-services.json')
        ? { googleServicesFile: './google-services.json' }
        : {}),
      permissions: ['INTERNET'],
      blockedPermissions: [
    'android.permission.READ_EXTERNAL_STORAGE',
    'android.permission.WRITE_EXTERNAL_STORAGE',
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO'
  ],
      adaptiveIcon: {
        foregroundImage: './assets/images/new_icon.png',
        backgroundColor: '#000000'
      },
      statusBar: {
        backgroundColor: '#000000',
        translucent: false,
        barStyle: 'light-content'
      },
      navigationBar: {
        backgroundColor: '#000000',
        barStyle: 'light-content'
      },
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            {
              scheme: 'semestra',
            },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
    ios: {
      bundleIdentifier: 'com.micymike.semestra',
      buildNumber: '1.0.4'
    },
    web: {
      bundler: 'metro',
      // SPA: the app reads window/localStorage at runtime and calls Dimensions.get()
      // at module scope, so prerendering would break. Client-side routing only.
      output: 'single',
      favicon: './assets/images/new_icon.png',
      name: 'Semestra',
      shortName: 'Semestra',
      description: 'Smart academic management for students and class reps.',
      lang: 'en',
      themeColor: '#000000',
      backgroundColor: '#000000',
      display: 'standalone',
      orientation: 'any',
      scope: '/',
      startUrl: '/'
    },
    androidStatusBar: {
      backgroundColor: '#000000',
      barStyle: 'light-content',
      translucent: false
    },
    updates: {
      url: 'https://u.expo.dev/6bf7392a-75b1-45ea-a5bc-11c11b59038b',
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 5,
    },
    runtimeVersion: {
      policy: 'appVersion'
    },
    extra: {
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      R2_ACCOUNT_ID: process.env.EXPO_PUBLIC_R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID: process.env.EXPO_PUBLIC_R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY: process.env.EXPO_PUBLIC_R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME: process.env.EXPO_PUBLIC_R2_BUCKET_NAME,
      R2_PUBLIC_URL: process.env.EXPO_PUBLIC_R2_PUBLIC_URL,
      eas: {
        projectId: '6bf7392a-75b1-45ea-a5bc-11c11b59038b'
      }
    },
  },
}
import 'dotenv/config'
import { existsSync } from 'fs';
import prepareDocumentReaderAssets from './plugins/prepareDocumentReaderAssets.cjs';

prepareDocumentReaderAssets();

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
    version: '1.0.13',
    orientation: 'default',
    scheme: 'semestra',
    icon: './assets/images/new_icon.png',
    splash: {
      image: './assets/images/new_splash_icon.png',
      resizeMode: 'contain',
      // Light to match the JS splash (components/splash-screen white gradient).
      // Black here + white JS splash read as a flicker on every cold start.
      // NOTE: the PNG itself still bakes the old dark tagline — full fix is a
      // new splash asset; this removes the black->white cut meanwhile.
      backgroundColor: '#FFFFFF'
    },
    plugins: [
      // R8 code + resource shrinking for release builds (Play DEX obfuscation).
      // Without this, `expo prebuild` emits minifyEnabled=false / shrinkResources=false
      // and Play reports ~1% obfuscation (needs ≥25%). expo-build-properties is the
      // SDK 54 way to do this in managed projects — eas.json has NO minify fields,
      // the plugin rewrites android/app/build.gradle + gradle.properties at prebuild.
      // enableShrinkResources REQUIRES enableMinify (plugin throws otherwise).
      [
        'expo-build-properties',
        {
          android: {
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            // Appended to the prebuild-generated android/app/proguard-rules.pro.
            // Library rules (expo-modules-core, React Native, notifications…)
            // are shipped by those packages and merged by AGP automatically —
            // only app-level entry points need explicit keeps here.
            extraProguardRules: [
              '# Play DEX obfuscation (R8) — keep app entry point',
              '-keepclasseswithmembers class com.semestra.app.MainApplication { *; }',
              '',
              '# React Native JS-engine bridges (JNI entry points must survive)',
              '-keepclasseswithmembers class * { native <methods>; }',
              '-keep,includedescriptorclasses class com.facebook.react.bridge.** { *; }',
              '-keep,includedescriptorclasses class com.facebook.react.turbomodule.core.** { *; }',
              '-keep,includedescriptorclasses class com.facebook.react.internal.turbomodule.core.** { *; }',
              '-keep class com.facebook.react.bridge.JavaScriptModule { *; }',
              '-keep class com.facebook.react.bridge.NativeModule { *; }',
              '',
              '# Hermes engine',
              '-keep class com.facebook.jni.** { *; }',
              '',
              '# expo-image-picker / expo-camera ActivityResult options (R8 must not rename Serializable contract options)',
              '-keep class expo.modules.imagepicker.** { *; }',
              '-keep class expo.modules.camera.** { *; }',
              // expo-document-picker result contract (DocumentPickerResults /
              // DocumentPickerModule cross the same ActivityResult boundary —
              // gallery images AND documents both return through it).
              '-keep class expo.modules.documentpicker.** { *; }',
            ].join('\n'),
          },
        },
      ],
      'expo-asset',
      '@config-plugins/react-native-blob-util',
      '@config-plugins/react-native-pdf',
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
      // expo-camera (native support for the AAB rebuild) adds the Android
      // CAMERA permission at prebuild; expo-image-picker keeps the photo
      // library strings below.
      [
        'expo-camera',
        {
          cameraPermission: 'Allow Semestra to use the camera so you can take a photo for the AI Tutor.',
        },
      ],
      [
        'expo-image-picker',
        {
          photosPermission: 'Allow $(PRODUCT_NAME) to access your photos so you can add them to notes and chats.',
          cameraPermission: 'Allow $(PRODUCT_NAME) to use the camera so you can take a photo for the AI Tutor.',
        },
      ],
      './plugins/withOptionalScreenFeatures.cjs',
    ],
    android: {
      package: 'com.semestra.app',
      // Window resizes (not pans) when the keyboard opens, so the chat
      // input bar rides above the keyboard instead of being covered.
      // NATIVE-BUILD ONLY — needs a new AAB to take effect, OTA can't apply it.
      softwareKeyboardLayoutMode: 'resize',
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
      buildNumber: '1.0.13'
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
      // ANR fix: native ON_LOAD check held the app at the splash while it
      // fetched the manifest — on slow mobile data that alone exceeded the
      // 5s Play ANR budget. Switch to error-recovery-only at the native
      // layer and let the JS poll (app/_layout.tsx, deferred 2.5s after
      // first paint) do the check fire-and-forget. Updates still deliver;
      // they just never block cold start. Fallback tightened 5s → 2s.
      checkAutomatically: 'ON_ERROR_RECOVERY',
      fallbackToCacheTimeout: 2,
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

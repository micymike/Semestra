import 'dotenv/config'

declare const process: { env: Record<string, string | undefined> };

export default {
  expo: {
    name: 'semestra',
    slug: 'semestra', 
    version: '1.0.1',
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
    ],
    android: {
      package: 'com.semestra.app',
      googleServicesFile: './google-services.json',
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
      buildNumber: '1.0.0'
    },
    windows: {
      package: 'com.semestra.app',
      backgroundColor: '#000000',
      buildNumber: '1.0.0',
      runtimeVersion: {
        policy: 'appVersion'
      },
      identityName: 'SemestraInc.Semestra',
      publisherDisplayName: 'Semestra',
      publisher: 'CN=SemestraInc'
    },
    androidStatusBar: {
      backgroundColor: '#000000',
      barStyle: 'light-content',
      translucent: false
    },
    updates: {
      url: 'https://u.expo.dev/6bf7392a-75b1-45ea-a5bc-11c11b59038b'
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
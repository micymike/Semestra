// Backend base URL. EXPO_PUBLIC_BACKEND_URL (Expo inlines EXPO_PUBLIC_* at
// bundle time) overrides it for local development, e.g. in .env:
//   EXPO_PUBLIC_BACKEND_URL=http://192.168.0.101:3001
// Restart `expo start` after changing .env — values are baked at startup.
// Production builds refuse private addresses (see the app.config.ts guard).
const LOCAL_BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL?.trim();
export const BACKEND_URL = LOCAL_BACKEND_URL || 'https://api.semestra.co.ke';
export const FILE_EXTRACTION_URL = BACKEND_URL;
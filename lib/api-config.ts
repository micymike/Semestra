import { Platform } from 'react-native';
//backend url
// EXPO_PUBLIC_BACKEND_URL lets local dev point at a localhost backend.
// app.config.ts refuses to production-build with a private address here,
// so EAS/unset builds keep the default.
export const BACKEND_URL =
  process.env.EXPO_PUBLIC_BACKEND_URL || 'https://api.semestra.co.ke' || 'http://localhost:3001';
export const FILE_EXTRACTION_URL =
  process.env.EXPO_PUBLIC_FILE_EXTRACTION_URL || BACKEND_URL;

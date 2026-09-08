// Runtime API configuration.
// Defaults to production; override per-machine with EXPO_PUBLIC_BACKEND_URL in
// a gitignored .env.local (e.g. EXPO_PUBLIC_BACKEND_URL=http://192.168.100.9:3001
// to test against the local backend without deploying). Then restart `expo start`.
export const BACKEND_URL =
  process.env.EXPO_PUBLIC_BACKEND_URL ?? 'https://api.semestra.co.ke';
export const FILE_EXTRACTION_URL = BACKEND_URL;

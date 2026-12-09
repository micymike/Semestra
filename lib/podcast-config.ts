import { BACKEND_URL } from './api-config';

/** Local web development must not bypass quotas on the production API. */
export function resolvePodcastEnvironment(hostname: string, backendUrl: string) {
  const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
  return {
    isLocal,
    baseUrl: isLocal ? 'http://localhost:3001' : backendUrl,
    label: isLocal
      ? 'BETA • 1 AT A TIME • ~10 MIN MAX'
      : 'BETA • 2/DAY • 1 AT A TIME • ~10 MIN MAX',
  };
}

export const PODCAST_ENVIRONMENT = resolvePodcastEnvironment(
  typeof window !== 'undefined' ? window.location?.hostname ?? '' : '',
  BACKEND_URL,
);

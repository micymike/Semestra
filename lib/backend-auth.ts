/**
 * Shared authentication for backend calls.
 *
 * `supabase.auth.getSession()` happily returns a session whose access token has
 * already expired — Supabase refreshes on a timer, and mobile OSes suspend those
 * timers while the app is backgrounded. Sending that token produces an
 * intermittent `401 Invalid authentication token` from the backend, which is
 * exactly the failure that silently broke embedding generation.
 *
 * These helpers avoid it by refreshing before the token goes stale and by
 * retrying once on a 401.
 */

import { supabase } from './supabase-client';

/** Refresh this many seconds before actual expiry to absorb clock skew. */
const EXPIRY_SKEW_SECONDS = 60;

/** Returns a usable access token, refreshing it when missing or near expiry. */
export async function getFreshAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return null;

  const expiresAt = session.expires_at ?? 0;
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (expiresAt && expiresAt - nowSeconds > EXPIRY_SKEW_SECONDS) {
    return session.access_token;
  }

  const { data: refreshed, error } = await supabase.auth.refreshSession();
  if (error) {
    // Fall back to the existing token and let the 401 retry path handle it.
    return session.access_token;
  }
  return refreshed.session?.access_token ?? session.access_token;
}

/**
 * `fetch` with a fresh Bearer token, retrying exactly once after refreshing on a
 * 401. Sets a JSON Content-Type only when the body is a string, so FormData
 * uploads keep their own boundary header.
 */
export async function authorizedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const attempt = async (token: string | null): Promise<Response> => {
    const headers = new Headers(init.headers ?? undefined);
    if (!headers.has('Content-Type') && typeof init.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...init, headers });
  };

  const token = await getFreshAccessToken();
  let response = await attempt(token);

  if (response.status === 401) {
    const { data } = await supabase.auth.refreshSession();
    const retryToken = data.session?.access_token ?? null;
    if (retryToken && retryToken !== token) {
      response = await attempt(retryToken);
    }
  }

  return response;
}

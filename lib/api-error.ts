/**
 * Safe error messages for failed backend calls.
 *
 * Two layers protect students from raw internals:
 *   1. The backend's global exception filter sanitizes every JSON message
 *      it sends (stacks, SQL, Azure/nginx bodies never leave the server).
 *   2. This helper handles what the filter can't see: non-JSON bodies —
 *      nginx HTML error pages, proxy faults, empty responses. Those must
 *      never end up in an Alert dialog, so we only surface either a short
 *      JSON `message` from our own API or a friendly status-based sentence
 *      written here.
 */

const MAX_SERVER_MESSAGE = 300;

function parseServerMessage(bodyText: string): string | null {
  // Our JSON error envelopes are small; HTML/proxy pages are not.
  if (!bodyText || bodyText.length > 2000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;

  let candidate: string | null = null;
  const message = obj.message;
  if (typeof message === 'string') candidate = message;
  else if (Array.isArray(message) && message.every((m) => typeof m === 'string'))
    candidate = message.join(', ');
  else if (typeof obj.error === 'string') candidate = obj.error;

  if (!candidate) return null;
  const text = candidate.trim();
  if (!text || text.length > MAX_SERVER_MESSAGE) return null;
  // Author-written messages have no newlines or embedded URLs (stack traces
  // and upstream bodies do).
  if (text.includes('\n') || /https?:\/\/\S+/i.test(text)) return null;
  return text;
}

/**
 * Turn a failed response into a message that is safe to show a user.
 *
 * @param bodyText raw `await response.text()` of the failed response
 * @param status   HTTP status code
 * @param fallback short context, e.g. "Exam generation failed"
 */
export function apiErrorMessage(bodyText: string, status: number, fallback: string): string {
  // Context overflow is a client-fixable state, not a server outage — say so.
  // Azure/Groq report it as 400/413 with markers like context_length_exceeded,
  // max_tokens, or "too large".
  if (/context_length|maximum context|too many tokens|token limit|payload too large|message.*too (long|large)/i.test(bodyText || '')) {
    return 'This chat got very long — starting fresh context. Your saved notes and summary are kept.';
  }
  const fromServer = parseServerMessage(bodyText);
  if (fromServer) return `${fallback}: ${fromServer}`;

  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have access to this. Please contact support.';
  if (status === 404) return `${fallback}: we could not find what you requested.`;
  if (status === 408 || status === 429)
    return `${fallback}: please wait a moment and try again.`;
  if (status === 502 || status === 503 || status === 504)
    return `${fallback}: the server took too long to respond. Please try again.`;
  if (status >= 500)
    return `${fallback}: something went wrong on the server. Please try again.`;
  return fallback;
}

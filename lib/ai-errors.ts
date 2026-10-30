/**
 * AI error taxonomy — one place that turns transport/model failures into
 * user-facing messages. Every AI send path should classify errors here so
 * students get actionable guidance ("wait and retry", "sign in again")
 * instead of a generic failure notice.
 */

export type AIErrorKind =
  | 'aborted'
  | 'rate_limit'
  | 'auth'
  | 'network'
  | 'timeout'
  | 'provider'
  | 'unknown';

export interface CodedError extends Error {
  code?: string;
  status?: number;
  isBackendError?: boolean;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message || '';
  if (typeof error === 'string') return error;
  return '';
}

/**
 * Classify an AI-call failure. Never throws; unknown shapes → 'unknown'.
 */
export function classifyAIError(error: unknown): AIErrorKind {
  const err = error as CodedError | null;
  const name = err?.name || '';
  const code = String(err?.code || '').toUpperCase();
  const status = typeof err?.status === 'number' ? err.status : 0;
  const msg = messageOf(error).toLowerCase();

  if (
    name === 'AbortError' ||
    code === 'ABORTED' ||
    code === 'ERR_CANCELED' ||
    msg.includes('aborted by user')
  ) {
    return 'aborted';
  }
  if (
    status === 429 ||
    code === 'RATE_LIMIT' ||
    code === 'RATE_LIMIT_EXCEEDED' ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('sending requests too quickly') ||
    msg.includes('429')
  ) {
    return 'rate_limit';
  }
  if (
    status === 401 ||
    status === 403 ||
    code === 'AUTH' ||
    code === 'UNAUTHORIZED' ||
    msg.includes('not authenticated') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid token') ||
    msg.includes('expired token') ||
    msg.includes('session expired') ||
    msg.includes('jwt')
  ) {
    return 'auth';
  }
  if (
    code === 'TIMEOUT' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNABORTED' ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  ) {
    return 'timeout';
  }
  if (
    code === 'NETWORK' ||
    code === 'ERR_NETWORK' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNREFUSED' ||
    msg.includes('network error') ||
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('connection interrupted')
  ) {
    return 'network';
  }
  if (err?.isBackendError || status >= 500 || msg.includes('empty response') || msg.includes('ai request failed')) {
    return 'provider';
  }
  return 'unknown';
}

/**
 * Friendly, actionable message for a classified AI error. Aborted sends
 * return null — stopping generation is intentional, not an error to report.
 */
export function friendlyAIErrorMessage(kind: AIErrorKind): string | null {
  switch (kind) {
    case 'aborted':
      return null;
    case 'rate_limit':
      return "I'm getting a lot of questions right now — wait a few seconds and tap Retry.";
    case 'auth':
      return 'Your session expired. Please sign in again, then retry your question.';
    case 'network':
      return "I couldn't reach the server. Check your connection and try again.";
    case 'timeout':
      return 'That took too long and timed out. Try again — shorter questions answer faster.';
    case 'provider':
      return "The AI service hiccuped on that one. Please try again in a moment.";
    case 'unknown':
    default:
      return "Something went wrong on my end. Please try again.";
  }
}

/** Attach a machine-readable code + status to an Error (chainable). */
export function tagError(error: Error, code: string, status?: number): CodedError {
  const coded = error as CodedError;
  coded.code = code;
  if (typeof status === 'number') coded.status = status;
  return coded;
}

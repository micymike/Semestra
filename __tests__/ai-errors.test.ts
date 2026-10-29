import {
  classifyAIError,
  friendlyAIErrorMessage,
  tagError,
} from '@/lib/ai-errors';

describe('classifyAIError', () => {
  it('detects user aborts', () => {
    const err = new Error('Aborted by user');
    err.name = 'AbortError';
    expect(classifyAIError(err)).toBe('aborted');
    expect(classifyAIError(tagError(new Error('x'), 'ABORTED'))).toBe('aborted');
  });

  it('detects rate limits by status, code, and message', () => {
    expect(classifyAIError(tagError(new Error('x'), 'RATE_LIMIT', 429))).toBe('rate_limit');
    expect(classifyAIError(tagError(new Error('Too many requests'), 'BACKEND', 429))).toBe('rate_limit');
    expect(classifyAIError(new Error('You are sending requests too quickly'))).toBe('rate_limit');
  });

  it('detects auth failures', () => {
    expect(classifyAIError(tagError(new Error('x'), 'AUTH', 401))).toBe('auth');
    expect(classifyAIError(new Error('Not authenticated'))).toBe('auth');
    expect(classifyAIError(new Error('jwt expired'))).toBe('auth');
  });

  it('detects timeouts and network errors', () => {
    expect(classifyAIError(tagError(new Error('Chat stream timed out'), 'TIMEOUT'))).toBe('timeout');
    expect(classifyAIError(tagError(new Error('Network request failed'), 'NETWORK'))).toBe('network');
    expect(classifyAIError(new Error('failed to fetch'))).toBe('network');
  });

  it('detects provider failures and unknowns', () => {
    const backend = tagError(new Error('AI request failed'), 'PROVIDER', 500);
    (backend as { isBackendError?: boolean }).isBackendError = true;
    expect(classifyAIError(backend)).toBe('provider');
    expect(classifyAIError(new Error('something odd'))).toBe('unknown');
    expect(classifyAIError(null)).toBe('unknown');
    expect(classifyAIError(undefined)).toBe('unknown');
  });
});

describe('friendlyAIErrorMessage', () => {
  it('returns null for aborts (intentional, not an error)', () => {
    expect(friendlyAIErrorMessage('aborted')).toBeNull();
  });

  it('gives actionable guidance per kind', () => {
    expect(friendlyAIErrorMessage('rate_limit')).toMatch(/wait.*retry/i);
    expect(friendlyAIErrorMessage('auth')).toMatch(/sign in/i);
    expect(friendlyAIErrorMessage('network')).toMatch(/connection/i);
    expect(friendlyAIErrorMessage('timeout')).toMatch(/timed out/i);
    expect(friendlyAIErrorMessage('provider')).toMatch(/try again/i);
    expect(friendlyAIErrorMessage('unknown')).toMatch(/try again/i);
  });
});

describe('tagError', () => {
  it('attaches code and status to an error', () => {
    const err = tagError(new Error('boom'), 'RATE_LIMIT', 429);
    expect(err.code).toBe('RATE_LIMIT');
    expect(err.status).toBe(429);
    expect(err.message).toBe('boom');
  });
});

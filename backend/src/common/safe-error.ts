import { HttpException } from '@nestjs/common';

/**
 * Safe public error messages.
 *
 * Rule: students only ever see messages an engineer deliberately authored
 * ("Unsupported file type: video/mp4"). Anything that originated from
 * machinery — Postgres, Azure OpenAI, axios/fetch, stack traces, nginx —
 * must stay in the logs. `looksInternal` is the belt that drops raw
 * internals even if a future throw site forgets this rule.
 */

const INTERNAL_RE = new RegExp(
  [
    String.raw`\bat\s+\S+:\d+:\d+`, // stack frames ("at foo (/app/dist/...:12:5)")
    String.raw`/app/|node_modules`,
    'azure|openai|sasapay',
    'postgres|psql|pg_|relation\\s|column\\s|schema\\s|vector\\(',
    'api[-_]?key|authorization|bearer\\s',
    'econn|etimedout|enotfound|socket|fetch failed|network error',
    'supabase|postgrest',
    'unexpected token|json',
    'stack|statusCode',
    'nginx|upstream|proxy',
  ].join('|'),
  'i',
);

const MAX_PUBLIC_LEN = 300;

/**
 * Returns `text` if it is safe to show a user, otherwise `undefined`.
 */
export function sanitizePublic(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > MAX_PUBLIC_LEN) return undefined;
  if (INTERNAL_RE.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Public message for a caught error: keeps HttpException messages that are
 * clearly ours, everything else falls back to a friendly generic. Always
 * logs the full error so nothing is lost server-side.
 */
export function safePublicMessage(error: unknown, fallback: string, logContext?: string): string {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    const raw =
      typeof response === 'string'
        ? response
        : Array.isArray((response as any)?.message)
          ? ((response as any).message as unknown[]).join(', ')
          : typeof (response as any)?.message === 'string'
            ? ((response as any).message as string)
            : '';
    const safe = sanitizePublic(raw);
    if (safe) return safe;
  }
  // Not an HttpException (or its message looked internal): keep full detail
  // in the logs only.
  const detail = error instanceof Error ? error.message : JSON.stringify(error);
  // eslint-disable-next-line no-console
  console.error(
    `[safePublicMessage]${logContext ? ` ${logContext}` : ''} suppressed: ${detail}`,
  );
  return fallback;
}

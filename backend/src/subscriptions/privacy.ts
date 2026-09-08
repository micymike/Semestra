import { createHash } from 'crypto';

const PII_KEYS = new Set([
  'email',
  'email_address',
  'phone',
  'phone_number',
  'first_name',
  'last_name',
  'name',
  'address',
  'line_1',
  'line_2',
  'city',
  'state',
  'postal_code',
  'zip_code',
]);

export function hashValue(value?: string | null): string | null {
  if (!value) return null;
  return createHash('sha256').update(value).digest('hex');
}

export function sanitizeCallbackJson(input: unknown): unknown {
  if (Array.isArray(input)) return input.map((item) => sanitizeCallbackJson(item));
  if (!input || typeof input !== 'object') return input;

  return Object.entries(input as Record<string, unknown>).reduce<Record<string, unknown>>((safe, [key, value]) => {
    const normalizedKey = key.toLowerCase();
    if (PII_KEYS.has(normalizedKey)) {
      safe[key] = '[redacted]';
      return safe;
    }
    safe[key] = sanitizeCallbackJson(value);
    return safe;
  }, {});
}

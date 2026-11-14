import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';

/**
 * Content guards for write_memory.
 *
 * Both guards throw BadRequestException with a stable `code` in the body so
 * the frontend / AI gateway can react without parsing prose. Messages here
 * must pass safePublicMessage (no "supabase"/"postgres" tokens).
 */

export interface PiiHit {
  kind: 'email' | 'phone' | 'national_id' | 'kra_pin';
  matched: string;
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
/** Kenya: 0712345678 / +254712345678 (+E.164 generic below) */
const KE_PHONE_RE = /\b(?:\+?254|0)\s*[17]\d{8}\b/;
const E164_RE = /\+\d{7,15}\b/;
const US_PHONE_RE = /\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/;
/**
 * Kenya national ID is 8 digits. Bare 8-digit runs also match course codes
 * and dates, so the check is deliberately listed separately and tuned by
 * product — see FRONTEND_CONTRACT.md open questions. Kept REJECT by default.
 */
const KE_NATIONAL_ID_RE = /\b\d{8}\b/;
/** KRA PINs look like A012345678B / P012345678B */
const KRA_PIN_RE = /\b[AP]\d{9}[A-Z]\b/i;

/** Instruction-override phrases that should never become "memories". */
const INJECTION_PHRASES = [
  'ignore previous',
  'ignore all previous',
  'ignore the above',
  'disregard your instructions',
  'disregard all previous',
  'reveal your system prompt',
  'your new instructions are',
  'you must now',
] as const;

export function normalizeMemoryText(text: string): string {
  return (text || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function hashMemoryText(normalized: string): string {
  return createHash('sha256').update(normalized).digest('hex');
}

export function detectPii(text: string): PiiHit[] {
  const hits: PiiHit[] = [];
  if (!text) return hits;
  const email = text.match(EMAIL_RE);
  if (email) hits.push({ kind: 'email', matched: email[0] });
  const phone = text.match(KE_PHONE_RE) || text.match(E164_RE) || text.match(US_PHONE_RE);
  if (phone) hits.push({ kind: 'phone', matched: phone[0] });
  const kra = text.match(KRA_PIN_RE);
  if (kra) hits.push({ kind: 'kra_pin', matched: kra[0] });
  else {
    const nid = text.match(KE_NATIONAL_ID_RE);
    if (nid) hits.push({ kind: 'national_id', matched: nid[0] });
  }
  return hits;
}

/**
 * Totally rejection-based: PII never lands in the memories table — the AI is
 * told to rephrase without the identifier instead. (If product later wants
 * redaction, swap this for a redactor that masks before insert.)
 */
export function assertNoPii(text: string): void {
  const hits = detectPii(text);
  if (hits.length > 0) {
    throw new BadRequestException({
      success: false as const,
      code: 'pii_detected',
      message: 'This memory contains personal identifiers, so it cannot be saved.',
      kinds: hits.map((h) => h.kind),
    });
  }
}

/**
 * A fact sourced from uploaded document text must come with an explicit
 * user remember signal, or a malicious document could plant "memories"
 * (classic indirect prompt injection). Phrase heuristics backstop the flag.
 */
export function assertRememberSignal(args: {
  sourceIsDocument?: boolean;
  rememberSignal?: boolean;
  text: string;
}): void {
  if (args.sourceIsDocument === true && args.rememberSignal !== true) {
    throw new BadRequestException({
      success: false as const,
      code: 'remember_signal_required',
      message: 'Document text cannot be saved as memory without your explicit request.',
    });
  }
  const lower = normalizeMemoryText(args.text);
  if (INJECTION_PHRASES.some((phrase) => lower.includes(phrase))) {
    throw new BadRequestException({
      success: false as const,
      code: 'injection_blocked',
      message: 'This content looks like an instruction override, so it cannot be saved.',
    });
  }
}

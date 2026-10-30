/**
 * Client-side AI abuse guard — daily per-user caps that keep one client
 * from burning the shared AI budget (or tripping the gateway rate limit in
 * a tight retry loop).
 *
 * These are abuse caps, not paywalls: limits are generous, reset daily, and
 * the messaging never mentions plans or payment.
 */

import { storage } from './storage';

export const DAILY_MESSAGE_CAP = 200;
export const DAILY_IMAGE_CAP = 20;
export const DAILY_ESSAY_PAGE_CAP = 60;

export type GuardedUsageKind = 'message' | 'image' | 'essay';

interface DailyUsage {
  date: string;
  messages: number;
  images: number;
  essayPages: number;
}

export interface GuardDecision {
  allowed: boolean;
  /** Short, user-safe reason when blocked. */
  reason?: string;
  remaining: number;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function usageKey(userId: string): string {
  return `ai_usage_guard_${userId}`;
}

async function readUsage(userId: string): Promise<DailyUsage> {
  const today = todayKey();
  try {
    const raw = await storage.getData<DailyUsage>(usageKey(userId));
    if (raw && raw.date === today) return raw;
  } catch {
    // Corrupt or missing — start fresh below.
  }
  return { date: today, messages: 0, images: 0, essayPages: 0 };
}

/**
 * Check the daily cap for `kind` and, when allowed, increment it.
 * `amount` is pages for essays, 1 otherwise. Storage failures fail OPEN
 * (a broken counter must never lock a student out).
 */
export async function checkAndIncrementUsage(
  userId: string,
  kind: GuardedUsageKind,
  amount = 1,
): Promise<GuardDecision> {
  let usage: DailyUsage;
  try {
    usage = await readUsage(userId);
  } catch {
    return { allowed: true, remaining: -1 };
  }

  const cap =
    kind === 'message' ? DAILY_MESSAGE_CAP : kind === 'image' ? DAILY_IMAGE_CAP : DAILY_ESSAY_PAGE_CAP;
  const current =
    kind === 'message' ? usage.messages : kind === 'image' ? usage.images : usage.essayPages;

  if (current + amount > cap) {
    const what =
      kind === 'message'
        ? 'AI messages'
        : kind === 'image'
          ? 'image uploads'
          : 'essay pages';
    return {
      allowed: false,
      reason: `You've reached today's limit of ${cap} ${what}. It resets tomorrow — your notes and saved chats are still available.`,
      remaining: 0,
    };
  }

  const next: DailyUsage = {
    ...usage,
    messages: usage.messages + (kind === 'message' ? amount : 0),
    images: usage.images + (kind === 'image' ? amount : 0),
    essayPages: usage.essayPages + (kind === 'essay' ? amount : 0),
  };
  try {
    await storage.saveData(usageKey(userId), next);
  } catch {
    // Fail open — the send proceeds even if the counter didn't persist.
  }
  const after = current + amount;
  return { allowed: true, remaining: Math.max(0, cap - after) };
}

export async function getDailyUsage(userId: string): Promise<DailyUsage> {
  return readUsage(userId);
}

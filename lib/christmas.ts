/**
 * Seasonal Christmas touches — deliberately subtle and self-expiring.
 *
 * Everything gated behind isChristmasSeason() renders only Dec 1–26, so
 * festive UI disappears on its own after the holidays with no cleanup.
 */

/** True from Dec 1 through Dec 26 (local time). */
export function isChristmasSeason(now: Date = new Date()): boolean {
  return now.getMonth() === 11 && now.getDate() >= 1 && now.getDate() <= 26;
}

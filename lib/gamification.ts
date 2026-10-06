import { storage } from './storage';
import type { ReviewRating } from './flashcard-service';

/**
 * Flashcard gamification — XP, combos, levels.
 *
 * Design goals (keep it simple and honest):
 * - Every grade earns something: even "Forgot" gives a couple points
 *   (you studied — punishment would discourage honesty).
 * - Combos reward streaks of confident cards: 3+ in a row = ×2, 5+ = ×3.
 * - Levels are just a progress bar over total XP (200 XP each) — a reason
 *   to come back, not a job.
 */

export const XP_BY_RATING: Record<ReviewRating, number> = { 0: 2, 1: 5, 2: 8, 3: 10 };
export const XP_PER_LEVEL = 200;

const GAMIFICATION_KEY = '@semestra_gamification';
const HINT_SEEN_KEY = '@semestra_flashcards_grade_hint_seen';

export interface GamificationState {
  totalXp: number;
  bestCombo: number; // best in-session combo ever
  sessionsPlayed: number;
}

export interface GradeResult {
  xp: number;
  multiplier: number; // 1, 2 (combo 3+), or 3 (combo 5+)
  newCombo: number; // 0 when the grade resets the combo
}

export interface SessionAward {
  xpEarned: number;
  totalXp: number;
  level: number;
  xpIntoLevel: number;
  xpToNextLevel: number;
  progress: number; // 0..1 within current level
  leveledUp: boolean;
  newBestCombo: boolean;
  bestCombo: number; // all-time best after this session
}

export function gradeCard(rating: ReviewRating, currentCombo: number): GradeResult {
  const comboAfter = rating < 2 ? 0 : currentCombo + 1;
  const multiplier = comboAfter >= 5 ? 3 : comboAfter >= 3 ? 2 : 1;
  return { xp: XP_BY_RATING[rating] * multiplier, multiplier, newCombo: comboAfter };
}

export function levelProgress(totalXp: number) {
  const level = Math.floor(totalXp / XP_PER_LEVEL) + 1;
  const xpIntoLevel = totalXp % XP_PER_LEVEL;
  return {
    level,
    xpIntoLevel,
    xpToNextLevel: XP_PER_LEVEL - xpIntoLevel,
    progress: xpIntoLevel / XP_PER_LEVEL,
  };
}

export const GamificationService = {
  async load(): Promise<GamificationState> {
    const state = await storage.getRawData<GamificationState>(GAMIFICATION_KEY);
    return state ?? { totalXp: 0, bestCombo: 0, sessionsPlayed: 0 };
  },

  /** Add a finished session's XP to the lifetime total and return the award. */
  async awardSession(xpEarned: number, sessionBestCombo: number): Promise<SessionAward> {
    const state = await this.load();
    const before = levelProgress(state.totalXp);
    const totalXp = state.totalXp + xpEarned;
    const after = levelProgress(totalXp);
    const bestCombo = Math.max(state.bestCombo, sessionBestCombo);

    await storage.saveRawData<GamificationState>(GAMIFICATION_KEY, {
      totalXp,
      bestCombo,
      sessionsPlayed: state.sessionsPlayed + 1,
    });

    return {
      xpEarned,
      totalXp,
      ...after,
      leveledUp: after.level > before.level,
      newBestCombo: sessionBestCombo > state.bestCombo,
      bestCombo,
    };
  },

  /** First-time explainer for the grade buttons ("what do these mean?"). */
  async wasHintSeen(): Promise<boolean> {
    return (await storage.getRawData<boolean>(HINT_SEEN_KEY)) === true;
  },

  async markHintSeen(): Promise<void> {
    await storage.saveRawData<boolean>(HINT_SEEN_KEY, true);
  },
};

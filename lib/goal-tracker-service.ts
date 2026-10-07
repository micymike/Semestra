import { storage } from './storage';
import { ReviewRating } from './flashcard-service';

export interface DailyGoalConfig {
  cardsPerDay: number;
  minutesPerDay: number;
  enabled: boolean;
  reminderTime: string;
}

export interface DailyStudyRecord {
  date: string;
  cardsStudied: number;
  minutesStudied: number;
  goalMet: boolean;
  decksStudied: string[];
  timestamp: string;
}

export interface StreakState {
  currentStreak: number;
  longestStreak: number;
  lastStudyDate: string | null;
  streakFreezesUsed: number;
  streakFreezesRemaining: number;
  totalDaysStudied: number;
  history: DailyStudyRecord[];
}

export interface Badge {
  id: string;
  label: string;
  icon: string;
  color: string;
  threshold: number;
  earned: boolean;
  earnedDate?: string;
}

const GOAL_CONFIG_KEY = '@semestra_goal_config';
const STREAK_KEY = '@semestra_streak_state';
const DAILY_RECORDS_KEY = '@semestra_daily_records';
const BADGES_KEY = '@semestra_badges';

type StudyActivityListener = () => void;
const listeners = new Set<StudyActivityListener>();

const DEFAULT_CONFIG: DailyGoalConfig = {
  cardsPerDay: 20,
  minutesPerDay: 30,
  enabled: true,
  reminderTime: '16:00',
};

const BADGE_DEFINITIONS: Omit<Badge, 'earned' | 'earnedDate'>[] = [
  { id: 'week', label: '7-Day Streak', icon: 'flame.fill', color: '#f97316', threshold: 7 },
  { id: 'fortnight', label: '14-Day Streak', icon: 'flame.fill', color: '#f59e0b', threshold: 14 },
  { id: 'month', label: '30-Day Streak', icon: 'star.fill', color: '#fbbf24', threshold: 30 },
  { id: 'biMonth', label: '60-Day Streak', icon: 'star.fill', color: '#10b981', threshold: 60 },
  { id: 'century', label: '100-Day Streak', icon: 'crown.fill', color: '#3b82f6', threshold: 100 },
  { id: 'year', label: '365-Day Streak', icon: 'crown.fill', color: '#8b5cf6', threshold: 365 },
];

function getLocalDateString(offsetDays: number = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
}

function daysBetween(date1: string, date2: string): number {
  const d1 = new Date(date1);
  const d2 = new Date(date2);
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

export const GoalTrackerService = {
  addListener(listener: StudyActivityListener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },

  notifyListeners() {
    listeners.forEach((l) => { try { l(); } catch {} });
  },

  async getConfig(): Promise<DailyGoalConfig> {
    return (await storage.getRawData<DailyGoalConfig>(GOAL_CONFIG_KEY)) ?? DEFAULT_CONFIG;
  },

  async saveConfig(config: DailyGoalConfig): Promise<void> {
    await storage.saveRawData(GOAL_CONFIG_KEY, config);
    this.notifyListeners();
  },

  async getStreakState(): Promise<StreakState> {
    return (await storage.getRawData<StreakState>(STREAK_KEY)) ?? {
      currentStreak: 0,
      longestStreak: 0,
      lastStudyDate: null,
      streakFreezesUsed: 0,
      streakFreezesRemaining: 2,
      totalDaysStudied: 0,
      history: [],
    };
  },

  async getTodayRecord(): Promise<DailyStudyRecord> {
    const today = getLocalDateString();
    const records = (await storage.getRawData<Record<string, DailyStudyRecord>>(DAILY_RECORDS_KEY)) ?? {};
    return records[today] ?? {
      date: today,
      cardsStudied: 0,
      minutesStudied: 0,
      goalMet: false,
      decksStudied: [],
      timestamp: new Date().toISOString(),
    };
  },

  async onCardStudied(deckId: string, _rating: ReviewRating): Promise<{ goalJustMet: boolean; record: DailyStudyRecord }> {
    const config = await this.getConfig();
    if (!config.enabled) return { goalJustMet: false, record: await this.getTodayRecord() };

    const today = getLocalDateString();
    const records = (await storage.getRawData<Record<string, DailyStudyRecord>>(DAILY_RECORDS_KEY)) ?? {};
    const record: DailyStudyRecord = records[today] ?? {
      date: today,
      cardsStudied: 0,
      minutesStudied: 0,
      goalMet: false,
      decksStudied: [],
      timestamp: new Date().toISOString(),
    };

    const wasGoalMet = record.goalMet;
    record.cardsStudied += 1;
    record.minutesStudied += 1;
    if (!record.decksStudied.includes(deckId)) record.decksStudied.push(deckId);
    record.goalMet = record.cardsStudied >= config.cardsPerDay || record.minutesStudied >= config.minutesPerDay;
    record.timestamp = new Date().toISOString();

    records[today] = record;
    await storage.saveRawData(DAILY_RECORDS_KEY, records);

    await this.updateStreak(record);

    const goalJustMet = record.goalMet && !wasGoalMet;
    this.notifyListeners();
    return { goalJustMet, record };
  },

  async onMinutesStudied(minutes: number, deckId?: string): Promise<{ goalJustMet: boolean; record: DailyStudyRecord }> {
    const config = await this.getConfig();
    if (!config.enabled) return { goalJustMet: false, record: await this.getTodayRecord() };

    const today = getLocalDateString();
    const records = (await storage.getRawData<Record<string, DailyStudyRecord>>(DAILY_RECORDS_KEY)) ?? {};
    const record: DailyStudyRecord = records[today] ?? {
      date: today,
      cardsStudied: 0,
      minutesStudied: 0,
      goalMet: false,
      decksStudied: [],
      timestamp: new Date().toISOString(),
    };

    const wasGoalMet = record.goalMet;
    record.minutesStudied += minutes;
    if (deckId && !record.decksStudied.includes(deckId)) record.decksStudied.push(deckId);
    record.goalMet = record.cardsStudied >= config.cardsPerDay || record.minutesStudied >= config.minutesPerDay;
    record.timestamp = new Date().toISOString();

    records[today] = record;
    await storage.saveRawData(DAILY_RECORDS_KEY, records);

    await this.updateStreak(record);

    const goalJustMet = record.goalMet && !wasGoalMet;
    this.notifyListeners();
    return { goalJustMet, record };
  },

  async updateStreak(todayRecord: DailyStudyRecord): Promise<StreakState> {
    const state = await this.getStreakState();
    const today = getLocalDateString();
    const yesterday = getLocalDateString(-1);

    if (state.lastStudyDate === today) {
      return state;
    }

    if (state.lastStudyDate === yesterday) {
      state.currentStreak += 1;
    } else if (state.lastStudyDate === null) {
      state.currentStreak = 1;
    } else {
      const lastDate = state.lastStudyDate;
      if (lastDate < today) {
        const gapDays = daysBetween(lastDate, today) - 1;
        if (gapDays > 0 && gapDays <= state.streakFreezesRemaining) {
          state.streakFreezesUsed += gapDays;
          state.streakFreezesRemaining -= gapDays;
          state.currentStreak += 1;
        } else if (gapDays === 0) {
          state.currentStreak += 1;
        } else {
          state.currentStreak = 1;
        }
      } else {
        state.currentStreak = 1;
      }
    }

    if (state.currentStreak > 0 && state.currentStreak % 5 === 0 && state.streakFreezesRemaining < 5) {
      state.streakFreezesRemaining += 1;
    }

    state.lastStudyDate = today;
    state.longestStreak = Math.max(state.longestStreak, state.currentStreak);
    state.totalDaysStudied += 1;

    state.history.push(todayRecord);
    if (state.history.length > 365) state.history.splice(0, state.history.length - 365);

    await storage.saveRawData(STREAK_KEY, state);
    await this.checkBadges(state.currentStreak);
    this.notifyListeners();

    return state;
  },

  async checkBadges(currentStreak: number): Promise<Badge[]> {
    const earned = (await storage.getRawData<Record<string, string>>(BADGES_KEY)) ?? {};
    let changed = false;
    for (const def of BADGE_DEFINITIONS) {
      if (currentStreak >= def.threshold && !earned[def.id]) {
        earned[def.id] = new Date().toISOString();
        changed = true;
      }
    }
    if (changed) await storage.saveRawData(BADGES_KEY, earned);
    return this.getBadges();
  },

  async getBadges(): Promise<Badge[]> {
    const earned = (await storage.getRawData<Record<string, string>>(BADGES_KEY)) ?? {};
    return BADGE_DEFINITIONS.map(def => ({
      ...def,
      earned: !!earned[def.id],
      earnedDate: earned[def.id],
    }));
  },

  getStreakEmoji(streak: number): string {
    if (streak >= 30) return '🔥🔥🔥🔥';
    if (streak >= 14) return '🔥🔥🔥';
    if (streak >= 7) return '🔥🔥';
    if (streak >= 1) return '🔥';
    return '💧';
  },

  getStreakColor(streak: number): string {
    if (streak >= 30) return '#fbbf24';
    if (streak >= 14) return '#f97316';
    if (streak >= 7) return '#ef4444';
    if (streak >= 1) return '#f97316';
    return '#6b7280';
  },

  async getWeeklyRecap(): Promise<{ totalCards: number; totalMinutes: number; daysStudied: number; streak: number }> {
    const records = (await storage.getRawData<Record<string, DailyStudyRecord>>(DAILY_RECORDS_KEY)) ?? {};
    let totalCards = 0, totalMinutes = 0, daysStudied = 0;
    for (let i = 0; i < 7; i++) {
      const date = getLocalDateString(-i);
      const rec = records[date];
      if (rec) {
        totalCards += rec.cardsStudied;
        totalMinutes += rec.minutesStudied;
        if (rec.goalMet) daysStudied++;
      }
    }
    const state = await this.getStreakState();
    return { totalCards, totalMinutes, daysStudied, streak: state.currentStreak };
  },

  async getTotalStudyTime(): Promise<{ totalMinutes: number; totalCards: number }> {
    const records = (await storage.getRawData<Record<string, DailyStudyRecord>>(DAILY_RECORDS_KEY)) ?? {};
    let totalMinutes = 0, totalCards = 0;
    for (const date of Object.keys(records)) {
      totalMinutes += records[date].minutesStudied || 0;
      totalCards += records[date].cardsStudied || 0;
    }
    return { totalMinutes, totalCards };
  },
};
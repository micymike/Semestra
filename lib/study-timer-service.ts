import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { storage } from '@/lib/storage';

export type FocusTimerMode = 'work' | 'break' | 'longBreak';

export interface PersistedTimer {
  endsAt: number;
  durationSec: number;
  mode: FocusTimerMode;
  round: number;
  unitId: string | null;
  unitName: string;
  notifId?: string;
  stickyId?: string;
}

const TIMER_KEY = '@semestra_focus_timer';
const CHANNEL_ID = 'study-timer';
// Progress channel: silent, no vibration — the sticky countdown re-posts
// here so it never buzzes. LOUD alarms stay on CHANNEL_ID.
const PROGRESS_CHANNEL_ID = 'study-timer-progress';
// Stable id for the running-timer notification. Android uses it as the
// notification tag and Web as the Notification tag, so re-posting with the
// same id updates the single sticky notification in place instead of
// stacking a fresh one on every update.
const STICKY_ID = 'semestra-timer-sticky';
// Sticky progress reposts: 5s buzzed the shade on every tick. 15s keeps the
// text bar visibly moving without the distraction. (Web title still ticks.)
const UPDATE_THROTTLE_MS = 15_000;
const WEB_THROTTLE_MS = 5_000;
let lastStickyUpdate = 0;

/**
 * Schedule the two OS notifications for a deadline: the completion alarm
 * and the sticky "until HH:MM" note. Extracted from start() so a restored
 * timer can re-arm the exact same alarms (a reopened app must not lose the
 * background alarm).
 */
async function scheduleNotifications(state: PersistedTimer): Promise<{
  notifId?: string;
  stickyId?: string;
}> {
  let notifId: string | undefined;
  let stickyId: string | undefined;
  try {
    if (Platform.OS === 'web') {
      if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        Notification.requestPermission().catch(() => {});
      }
      webShowSticky(state.durationSec, state.durationSec, state.mode, state.unitName);
    } else if (await bestEffortPermission()) {
      await ensureChannel();
      await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});

      const done =
        state.mode === 'work'
          ? { title: 'Focus complete', body: `${state.unitName} — banked. Take a breather.` }
          : state.mode === 'break'
            ? { title: 'Break over', body: `Round ${state.round} up next. Back to it.` }
            : { title: 'Long break over', body: 'Fresh brain loading… round up.' };

      notifId = await Notifications.scheduleNotificationAsync({
        content: {
          title: done.title,
          body: done.body,
          // Swap to 'beep.wav' once assets/sounds ships with a dev build.
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: { type: 'timer-complete', mode: state.mode },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(state.endsAt), channelId: CHANNEL_ID },
      });

      // Sticky/ongoing timer notification is Android-only. On iOS there is
      // no sticky concept — posting with trigger:null would just flash an
      // instant banner at session start.
      if (Platform.OS === 'android') {
        stickyId = await Notifications.scheduleNotificationAsync({
          identifier: STICKY_ID,
          content: {
            title: modeTitle(state.mode),
            body: stickyBody(state.durationSec, state.durationSec, state.mode, state.unitName),
            sticky: true,
            priority: Notifications.AndroidNotificationPriority.LOW,
            data: { type: 'timer-running' },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: PROGRESS_CHANNEL_ID },
        }).catch(() => undefined);
      }
      lastStickyUpdate = Date.now();
    }
  } catch {
    // Foreground countdown still works; alarms just won't fire. Never block.
  }
  return { notifId, stickyId };
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Study Timer',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400, 200, 800],
    description: 'Focus session alarms',
  });
  await Notifications.setNotificationChannelAsync(PROGRESS_CHANNEL_ID, {
    name: 'Study Timer Progress',
    importance: Notifications.AndroidImportance.LOW,
    description: 'Silent countdown bar while you focus',
  }).catch(() => {});
}

async function bestEffortPermission(): Promise<boolean> {
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    return status === 'granted';
  } catch {
    return false;
  }
}

function fmtCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function modeTitle(mode: FocusTimerMode): string {
  return mode === 'work' ? 'Focusing' : mode === 'break' ? 'On break' : 'Long break';
}

// ─── Live sticky content: countdown + text progress bar ─────────────────────
// expo-notifications exposes no native progress-bar / chronometer API, so the
// bar is rendered with block characters — zero native code, works everywhere
// the sticky shows (Android shade, web notification). Reposted on the
// UPDATE_THROTTLE_MS cadence, so the count visibly ticks down.
const BAR_BLOCKS = 10;

function progressBar(remainingSec: number, totalSec: number): string {
  if (!totalSec || totalSec <= 0) return '';
  const elapsed = Math.min(Math.max(totalSec - remainingSec, 0), totalSec);
  const pct = Math.round((elapsed / totalSec) * 100);
  const filled = Math.round((elapsed / totalSec) * BAR_BLOCKS);
  return `${'█'.repeat(filled)}${'░'.repeat(BAR_BLOCKS - filled)} ${pct}%`;
}

function stickyBody(remainingSec: number, totalSec: number, mode: FocusTimerMode, unitName: string): string {
  const count = `${modeTitle(mode)} ${fmtCountdown(remainingSec)} left`;
  const bar = progressBar(remainingSec, totalSec);
  return bar ? `${count} ${bar} — ${unitName}` : `${count} — ${unitName}`;
}

// ─── Web sticky notification + document title ─────────────────────────────────
let webStickyNotif: Notification | null = null;
let origDocTitle: string | null = null;

function webUpdateTitle(remainingSec: number, mode: FocusTimerMode): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (origDocTitle === null) origDocTitle = document.title;
  document.title = `${fmtCountdown(remainingSec)} ${modeTitle(mode)} — Semestra`;
}

function webShowSticky(remainingSec: number, totalSec: number, mode: FocusTimerMode, unitName: string): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const title = modeTitle(mode);
  const bar = progressBar(remainingSec, totalSec);
  const body = bar
    ? `${fmtCountdown(remainingSec)} remaining ${bar} — ${unitName}`
    : `${fmtCountdown(remainingSec)} remaining — ${unitName}`;

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      // Same tag replaces the previous notification — closing first races
      // with creation and stacks duplicates.
      webStickyNotif = new Notification(title, {
        body,
        tag: STICKY_ID,
        silent: true,
      });
    } catch {
      // ignore
    }
  }

  webUpdateTitle(remainingSec, mode);
}

function webClearSticky(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (webStickyNotif) {
    webStickyNotif.close();
    webStickyNotif = null;
  }
  if (origDocTitle !== null) {
    document.title = origDocTitle;
    origDocTitle = null;
  }
}

export const StudyTimerService = {
  async start(input: {
    durationSec: number;
    mode: FocusTimerMode;
    round: number;
    unitId: string | null;
    unitName: string;
  }): Promise<PersistedTimer> {
    const endsAt = Date.now() + input.durationSec * 1000;
    const state: PersistedTimer = { ...input, endsAt };
    const ids = await scheduleNotifications(state);
    state.notifId = ids.notifId;
    state.stickyId = ids.stickyId;

    await storage.saveRawData(TIMER_KEY, state).catch(() => {});
    return state;
  },

  /**
   * Re-arm a restored running timer: same deadline, same alarms, re-persist.
   * Called when the app reopens and finds a timer still in flight — WITHOUT
   * this, reopening the app used to cancel the background alarm (the
   * "timer rings only if you never leave the screen" bug).
   */
  async rearm(state: PersistedTimer): Promise<PersistedTimer> {
    const ids = await scheduleNotifications(state);
    const restored: PersistedTimer = { ...state, notifId: ids.notifId, stickyId: ids.stickyId };
    await storage.saveRawData(TIMER_KEY, restored).catch(() => {});
    return restored;
  },

  async updateSticky(remainingSec: number, totalSec: number, mode: FocusTimerMode, unitName: string): Promise<void> {
    if (Platform.OS === 'web') {
      // Tab title repaints every tick; the web notification keeps its own cadence.
      webUpdateTitle(remainingSec, mode);
      if (Date.now() - lastStickyUpdate < WEB_THROTTLE_MS) return;
      lastStickyUpdate = Date.now();
      webShowSticky(remainingSec, totalSec, mode, unitName);
      return;
    }

    const now = Date.now();
    if (now - lastStickyUpdate < UPDATE_THROTTLE_MS) return;
    lastStickyUpdate = now;

    // iOS has no sticky/ongoing notifications — re-posting here would spam
    // a banner every 10s. The completion alarm scheduled in start() is enough.
    if (Platform.OS !== 'android') return;

    try {
      // Same identifier => Android replaces the notification in place.
      // No cancel needed: cancelScheduledNotificationAsync cannot remove an
      // already-presented notification, which is what stacked duplicates.
      await Notifications.scheduleNotificationAsync({
        identifier: STICKY_ID,
        content: {
          title: modeTitle(mode),
          body: stickyBody(remainingSec, totalSec, mode, unitName),
          sticky: true,
          priority: Notifications.AndroidNotificationPriority.LOW,
          data: { type: 'timer-running' },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: PROGRESS_CHANNEL_ID },
      });
    } catch {
      // ignore
    }
  },

  async cancel(): Promise<void> {
    webClearSticky();
    try {
      await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
      await Notifications.dismissAllNotificationsAsync().catch(() => {});
    } catch {
      // ignore
    }
    await storage.saveRawData(TIMER_KEY, null).catch(() => {});
  },

  async pause(endsAt: number): Promise<number> {
    const remaining = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    webClearSticky();
    try {
      await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
      await Notifications.dismissAllNotificationsAsync().catch(() => {});
    } catch {
      // ignore
    }
    await storage.saveRawData(TIMER_KEY, null).catch(() => {});
    return remaining;
  },

  async read(): Promise<PersistedTimer | null> {
    try {
      return (await storage.getRawData<PersistedTimer>(TIMER_KEY)) ?? null;
    } catch {
      return null;
    }
  },

  remainingSec(endsAt: number): number {
    return Math.max(0, Math.round((endsAt - Date.now()) / 1000));
  },
};

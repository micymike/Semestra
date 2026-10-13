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

async function ensureChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Study Timer',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400, 200, 800],
      description: 'Focus session alarms',
    });
  }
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

function fmtClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function fmtCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function modeTitle(mode: FocusTimerMode): string {
  return mode === 'work' ? 'Focusing' : mode === 'break' ? 'On break' : 'Long break';
}

// ─── Web sticky notification + document title ─────────────────────────────────
let webStickyNotif: Notification | null = null;
let origDocTitle: string | null = null;

function webShowSticky(remainingSec: number, mode: FocusTimerMode, unitName: string): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const title = modeTitle(mode);
  const body = `${fmtCountdown(remainingSec)} remaining — ${unitName}`;

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      if (webStickyNotif) webStickyNotif.close();
      webStickyNotif = new Notification(title, {
        body,
        tag: 'semestra-timer-sticky',
        silent: true,
      });
    } catch {
      // ignore
    }
  }

  if (origDocTitle === null) origDocTitle = document.title;
  document.title = `${fmtCountdown(remainingSec)} ${title} — Semestra`;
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

// ─── Native throttle for sticky re-schedule ───────────────────────────────────
let lastNativeUpdate = 0;
const NATIVE_UPDATE_INTERVAL_MS = 10_000;

export const StudyTimerService = {
  async start(input: {
    durationSec: number;
    mode: FocusTimerMode;
    round: number;
    unitId: string | null;
    unitName: string;
  }): Promise<PersistedTimer> {
    const endsAt = Date.now() + input.durationSec * 1000;
    let notifId: string | undefined;
    let stickyId: string | undefined;

    try {
      if (Platform.OS === 'web') {
        if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
          Notification.requestPermission().catch(() => {});
        }
        webShowSticky(input.durationSec, input.mode, input.unitName);
      } else if (await bestEffortPermission()) {
        await ensureChannel();
        await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});

        const done =
          input.mode === 'work'
            ? { title: 'Focus complete', body: `${input.unitName} — banked. Take a breather.` }
            : input.mode === 'break'
              ? { title: 'Break over', body: `Round ${input.round} up next. Back to it.` }
              : { title: 'Long break over', body: 'Fresh brain loading… round up.' };

        notifId = await Notifications.scheduleNotificationAsync({
          content: {
            title: done.title,
            body: done.body,
            sound: 'default',
            priority: Notifications.AndroidNotificationPriority.MAX,
            data: { type: 'timer-complete', mode: input.mode },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(endsAt) },
        });

        stickyId = await Notifications.scheduleNotificationAsync({
          content: {
            title: modeTitle(input.mode),
            body: `${fmtCountdown(input.durationSec)} remaining — ${input.unitName}`,
            sticky: true,
            priority: Notifications.AndroidNotificationPriority.LOW,
            data: { type: 'timer-running' },
          },
          trigger: null,
        }).catch(() => undefined);
      }
    } catch {
      // Foreground countdown still works; alarms just won't fire. Never block.
    }

    const state: PersistedTimer = { ...input, endsAt, notifId, stickyId };
    await storage.saveRawData(TIMER_KEY, state).catch(() => {});
    return state;
  },

  async updateSticky(remainingSec: number, mode: FocusTimerMode, unitName: string): Promise<void> {
    if (Platform.OS === 'web') {
      webShowSticky(remainingSec, mode, unitName);
      return;
    }

    // Native: throttle to every 10s — re-scheduling every second is janky.
    const now = Date.now();
    if (now - lastNativeUpdate < NATIVE_UPDATE_INTERVAL_MS) return;
    lastNativeUpdate = now;

    try {
      const stored = await this.read();
      if (!stored?.stickyId) return;
      await Notifications.cancelScheduledNotificationAsync(stored.stickyId).catch(() => {});
      const newId = await Notifications.scheduleNotificationAsync({
        content: {
          title: modeTitle(mode),
          body: `${fmtCountdown(remainingSec)} remaining — ${unitName}`,
          sticky: true,
          priority: Notifications.AndroidNotificationPriority.LOW,
          data: { type: 'timer-running' },
        },
        trigger: null,
      }).catch(() => undefined);
      if (newId) {
        stored.stickyId = newId;
        await storage.saveRawData(TIMER_KEY, stored).catch(() => {});
      }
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

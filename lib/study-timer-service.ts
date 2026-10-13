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
    if (Platform.OS !== 'web' && (await bestEffortPermission())) {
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
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(state.endsAt) },
      });

      stickyId = await Notifications.scheduleNotificationAsync({
        content: {
          title: state.mode === 'work' ? 'Focusing' : 'On break',
          body: `Until ${fmtClock(state.endsAt)} — phone down, we'll ring you.`,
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
  return { notifId, stickyId };
}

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

/**
 * Timestamp-based focus timer (Oct 10).
 *
 * Why this survives the background: nothing counts down in JS. The deadline
 * (endsAt) is persisted and the OS owns two notifications — a sticky "until
 * HH:MM" note plus the completion alarm. Screens recompute remaining from
 * Date.now(), so backgrounding, locking, even killing the app can't drift it.
 * Custom beep file comes later (needs a dev build); until then the channel
 * uses max importance + alarm vibration + default sound.
 */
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

  async cancel(): Promise<void> {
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

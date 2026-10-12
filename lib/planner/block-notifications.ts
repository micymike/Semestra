/**
 * Local notification scheduling for planner study blocks.
 *
 * When a plan is approved, each block gets a local notification
 * fired at its start time. Done/skipped blocks cancel their notification.
 * Rebuilding cancels everything and reschedules on approve.
 *
 * Works offline once scheduled. No-op on web.
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { storage } from '../storage';
import type { PlanBlock, WeeklyPlan } from './types';

const CHANNEL_ID = 'planner-blocks';
const NOTIFICATION_IDS_KEY = '@semestra_planner_block_notif_ids';

export const PLANNER_CATEGORY_ID = 'planner_block';
export const PLANNER_ACTION_DONE = 'PLANNER_DONE';
export const PLANNER_ACTION_SNOOZE = 'PLANNER_SNOOZE';
export const PLANNER_ACTION_START = 'PLANNER_START';
export const PLANNER_SNOOZE_MINUTES = 10;

let plannerCategoriesReady = false;

export async function ensurePlannerNotificationSetup(): Promise<void> {
  if (Platform.OS === 'web') return;

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    if (req.status !== 'granted') return;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Study Blocks',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      description: 'Reminders for scheduled study blocks',
    });
  }

  await Notifications.setNotificationCategoryAsync(PLANNER_CATEGORY_ID, [
    {
      buttonTitle: 'Done',
      identifier: PLANNER_ACTION_DONE,
      options: { opensAppToForeground: false },
    },
    {
      buttonTitle: `Snooze ${PLANNER_SNOOZE_MINUTES}m`,
      identifier: PLANNER_ACTION_SNOOZE,
      options: { opensAppToForeground: false },
    },
    {
      buttonTitle: 'Start',
      identifier: PLANNER_ACTION_START,
      options: { opensAppToForeground: true },
    },
  ]);

  plannerCategoriesReady = true;
}

export function isPlannerCategoriesReady(): boolean {
  return plannerCategoriesReady;
}

function blockToDate(block: PlanBlock): Date | null {
  const [year, month, day] = block.day.split('-').map(Number);
  const [hour, minute] = block.start.split(':').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, hour || 0, minute || 0, 0, 0);
}

function blockBody(block: PlanBlock): string {
  const parts = [`${block.start}–${block.end} · ${block.durationMin}m`];
  if (block.unitCode) parts.push(block.unitCode);
  return parts.join(' · ');
}

export async function scheduleBlockNotification(
  block: PlanBlock,
): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    await ensurePlannerNotificationSetup();
    const fire = blockToDate(block);
    if (!fire || fire.getTime() <= Date.now()) return null;

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `📚 ${block.title}`,
        body: blockBody(block),
        sound: 'default',
        categoryIdentifier: PLANNER_CATEGORY_ID,
        data: {
          type: 'planner_block',
          blockId: block.id,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fire,
      } as Notifications.NotificationTriggerInput,
    });
    return id;
  } catch (err) {
    console.warn('[planner] schedule block notification failed', err);
    return null;
  }
}

async function loadNotifMap(): Promise<Record<string, string>> {
  try {
    return (await storage.getRawData<Record<string, string>>(NOTIFICATION_IDS_KEY)) || {};
  } catch {
    return {};
  }
}

async function saveNotifMap(map: Record<string, string>): Promise<void> {
  await storage.saveRawData(NOTIFICATION_IDS_KEY, map);
}

export async function schedulePlanNotifications(plan: WeeklyPlan): Promise<void> {
  if (Platform.OS === 'web') return;
  await cancelAllPlanNotifications();

  const map: Record<string, string> = {};
  for (const block of plan.blocks) {
    if (block.status === 'done' || block.status === 'skipped') continue;
    const id = await scheduleBlockNotification(block);
    if (id) map[block.id] = id;
  }
  await saveNotifMap(map);
}

export async function cancelBlockNotification(blockId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const map = await loadNotifMap();
  const notifId = map[blockId];
  if (notifId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(notifId);
    } catch {
      // already gone
    }
    delete map[blockId];
    await saveNotifMap(map);
  }
}

export async function cancelAllPlanNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  const map = await loadNotifMap();
  for (const notifId of Object.values(map)) {
    try {
      await Notifications.cancelScheduledNotificationAsync(notifId);
    } catch {
      // already gone
    }
  }
  await saveNotifMap({});
}

export async function snoozeBlockNotification(blockId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const map = await loadNotifMap();
  const oldNotifId = map[blockId];
  if (oldNotifId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(oldNotifId);
    } catch {
      // already gone
    }
  }
  const fire = new Date(Date.now() + PLANNER_SNOOZE_MINUTES * 60 * 1000);
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: '📚 Snoozed study block',
      body: `Snoozed ${PLANNER_SNOOZE_MINUTES}m — time to study`,
      sound: 'default',
      categoryIdentifier: PLANNER_CATEGORY_ID,
      data: { type: 'planner_block', blockId },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: fire,
    } as Notifications.NotificationTriggerInput,
  });
  map[blockId] = id;
  await saveNotifMap(map);
}
/**
 * Local notification scheduling for agent reminders.
 *
 * Works offline once scheduled. Categories:
 *   Done / Snooze / Reply (free text → processed when app handles response)
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { ReminderCommand } from './types';

export const AGENT_CATEGORY_ID = 'agent_reminder';
export const ACTION_DONE = 'AGENT_DONE';
export const ACTION_SNOOZE = 'AGENT_SNOOZE';
export const ACTION_REPLY = 'AGENT_REPLY';
export const SNOOZE_MINUTES = 60;

const CHANNEL_ID = 'agent-reminders';

let categoriesReady = false;

export async function ensureAgentNotificationSetup(): Promise<void> {
  if (Platform.OS === 'web') return;

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    if (req.status !== 'granted') return;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'AI Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      description: 'Reminders you asked Semestra AI to schedule',
    });
  }

  await Notifications.setNotificationCategoryAsync(AGENT_CATEGORY_ID, [
    {
      buttonTitle: 'Done',
      identifier: ACTION_DONE,
      options: { opensAppToForeground: false },
    },
    {
      buttonTitle: `Snooze ${SNOOZE_MINUTES}m`,
      identifier: ACTION_SNOOZE,
      options: { opensAppToForeground: false },
    },
    {
      buttonTitle: 'Reply',
      identifier: ACTION_REPLY,
      options: {
        opensAppToForeground: true,
        isDestructive: false,
      },
      textInput: {
        submitButtonTitle: 'Send',
        placeholder: 'Reply to AI…',
      },
    },
  ]);

  categoriesReady = true;
}

function toTrigger(fireAt: Date): Notifications.NotificationTriggerInput {
  // Date trigger — works for absolute local times on SDK 52+
  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date: fireAt,
  } as Notifications.NotificationTriggerInput;
}

export async function scheduleReminderNotification(
  reminder: ReminderCommand,
): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    await ensureAgentNotificationSetup();
    const fire = new Date(reminder.fireAt);
    if (Number.isNaN(fire.getTime())) return null;
    if (fire.getTime() <= Date.now()) return null; // past — don't schedule

    // Cancel previous id if rescheduling
    if (reminder.notificationId) {
      try {
        await Notifications.cancelScheduledNotificationAsync(reminder.notificationId);
      } catch {
        // already gone
      }
    }

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: '⏰ Reminder',
        body: reminder.text,
        sound: 'default',
        categoryIdentifier: AGENT_CATEGORY_ID,
        data: {
          type: 'agent_reminder',
          commandId: reminder.id,
          text: reminder.text,
        },
      },
      trigger: toTrigger(fire),
    });
    return id;
  } catch (err) {
    console.warn('[agent] schedule notification failed', err);
    return null;
  }
}

export async function cancelReminderNotification(
  notificationId?: string,
): Promise<void> {
  if (!notificationId || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // ignore
  }
}

export function isAgentCategoriesReady(): boolean {
  return categoriesReady;
}

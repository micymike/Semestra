import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { handleAgentNotificationResponse } from '@/lib/agent/notification-actions';
import {
  PLANNER_ACTION_DONE,
  PLANNER_ACTION_SNOOZE,
  PLANNER_ACTION_START,
  cancelBlockNotification,
  snoozeBlockNotification,
} from '@/lib/planner';
import { completeBlock, loadActivePlan, saveActivePlan } from '@/lib/planner';

export function useNotificationHandler(user?: { id: string; email?: string } | null) {
  const router = useRouter();
  const notificationListener = useRef<Notifications.Subscription | undefined>(undefined);
  const responseListener = useRef<Notifications.Subscription | undefined>(undefined);

  useEffect(() => {
    // expo-notifications has no listener support on web — registering would only
    // log its "not yet fully supported" warning on every load.
    if (Platform.OS === 'web') return;

    // Handle notification received while app is in foreground
    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      console.log('📬 Notification received:', notification);
    });

    // Handle user tapping on notification / action buttons (Done, Snooze, Reply)
    responseListener.current = Notifications.addNotificationResponseReceivedListener(async response => {
      const data = response.notification.request.content.data;
      const actionId = response.actionIdentifier;
      // Free-text reply from the Reply action (iOS/Android text input)
      const userText =
        (response as { userText?: string }).userText ||
        (typeof (data as Record<string, unknown>)?.userText === 'string'
          ? String((data as Record<string, unknown>).userText)
          : undefined);
      console.log('👆 Notification tapped:', { actionId, data });

      // Agent reminders: Done / Snooze / Reply run locally (offline-safe)
      if (data?.type === 'agent_reminder') {
        try {
          const outcome = await handleAgentNotificationResponse({
            actionId,
            data: data as Record<string, unknown>,
            userText,
          });
          if (outcome.handled && (outcome.action === 'open' || actionId === Notifications.DEFAULT_ACTION_IDENTIFIER)) {
            router.push('/planner' as any);
          }
          if (outcome.enqueueChat) {
            router.push('/planner' as any);
          }
        } catch (err) {
          console.warn('[agent] notification action failed', err);
        }
        return;
      }

      // Planner block actions: Done / Snooze / Start
      if (data?.type === 'planner_block') {
        const blockId = String(data?.blockId || '');
        try {
          if (actionId === PLANNER_ACTION_DONE && blockId) {
            const plan = await loadActivePlan();
            if (plan) {
              await saveActivePlan(completeBlock(plan, blockId));
              await cancelBlockNotification(blockId);
            }
          } else if (actionId === PLANNER_ACTION_SNOOZE && blockId) {
            await snoozeBlockNotification(blockId);
          } else if (actionId === PLANNER_ACTION_START) {
            router.push('/study-timer' as any);
          } else if (actionId === Notifications.DEFAULT_ACTION_IDENTIFIER) {
            router.push('/planner' as any);
          }
        } catch (err) {
          console.warn('[planner] notification action failed', err);
        }
        return;
      }

      // Navigate based on notification type (only on tap / default action)
      if (actionId === Notifications.DEFAULT_ACTION_IDENTIFIER) {
        switch (data.type) {
          case 'announcement':
            if (data.unitId) {
              router.push(`/(tabs)/unit-dashboard?unitId=${data.unitId}&tab=bulletin` as any);
            } else {
              router.push('/(tabs)/unit-dashboard' as any);
            }
            break;
          case 'document_upload':
            if (data.unitId) {
              router.push(`/(tabs)/unit-dashboard?unitId=${data.unitId}&tab=vault` as any);
            } else {
              router.push('/(tabs)/unit-dashboard' as any);
            }
            break;
          case 'deadline':
            router.push('/(tabs)/unit-dashboard' as any);
            break;
          case 'member_joined':
            router.push('/(tabs)/settings' as any);
            break;
          default:
            router.push('/(tabs)' as any);
        }
      }
    });

    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [router, user?.id]);
}

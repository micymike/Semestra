import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { InteractionManager, Platform } from 'react-native';
import { useRouter } from 'expo-router';

interface NotificationHandlerOptions {
  /** Defaults to true. When false, no listeners are registered (used to
   *  defer native listener registration until after the splash hides). */
  enabled?: boolean;
}

export function useNotificationHandler(
  user?: { id: string; email?: string } | null,
  opts?: NotificationHandlerOptions,
) {
  const router = useRouter();
  const notificationListener = useRef<Notifications.Subscription | undefined>(undefined);
  const responseListener = useRef<Notifications.Subscription | undefined>(undefined);
  const launchResponseConsumed = useRef(false);
  const handledResponseIds = useRef<Set<string>>(new Set());
  const enabled = opts?.enabled !== false;

  useEffect(() => {
    // expo-notifications has no listener support on web — registering would only
    // log its "not yet fully supported" warning on every load.
    if (Platform.OS === 'web') return;
    // Deferred until after splash / first paint: native listener registration
    // pulls the expo-notifications bridge and the planner/agent modules into
    // memory. Doing it before first frame was an ANR contributor.
    if (!enabled) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const dispatchResponse = async (response: Notifications.NotificationResponse) => {
      if (cancelled) return;
      const notifId = response.notification.request.identifier;
      if (notifId && handledResponseIds.current.has(notifId)) return;
      if (notifId) handledResponseIds.current.add(notifId);

      // Dynamic imports live INSIDE dispatch so the response listener can be
      // registered synchronously without waiting for the planner/agent modules.
      // A rejected import must not become an unhandled promise rejection via
      // `void register()` — RN surfaces that through reportException as a crash.
      let handleAgentNotificationResponse: Awaited<
        typeof import('@/lib/agent/notification-actions')
      >['handleAgentNotificationResponse'];
      let plannerMod: Awaited<typeof import('@/lib/planner')>;
      const tryImport = async () => {
        const [agentMod, pm] = await Promise.all([
          import('@/lib/agent/notification-actions'),
          import('@/lib/planner'),
        ]);
        return { agentMod, pm };
      };
      try {
        const { agentMod, pm } = await tryImport();
        handleAgentNotificationResponse = agentMod.handleAgentNotificationResponse;
        plannerMod = pm;
      } catch (err) {
        if (__DEV__) console.warn('[Notifications] dispatch import failed, retrying:', err);
        // Import-failure retry — do not give up permanently on a transient
        // OTA / bridge hiccup. One retry after a short backoff.
        await new Promise((r) => setTimeout(r, 1000));
        try {
          const { agentMod, pm } = await tryImport();
          handleAgentNotificationResponse = agentMod.handleAgentNotificationResponse;
          plannerMod = pm;
        } catch (err2) {
          if (__DEV__) console.warn('[Notifications] dispatch import retry failed:', err2);
          // Drop this tap but allow future taps — clear the dedup flag so
          // getLastNotificationResponseAsync's recovery (if not yet consumed)
          // or a later tap with the same id can try again.
          if (notifId) handledResponseIds.current.delete(notifId);
          return;
        }
      }
      if (cancelled) return;
      const {
        PLANNER_ACTION_DONE,
        PLANNER_ACTION_SNOOZE,
        PLANNER_ACTION_START,
        cancelBlockNotification,
        snoozeBlockNotification,
        completeBlock,
        loadActivePlan,
        saveActivePlan,
      } = plannerMod;

      // content.data can be null/undefined on some OEM pushes; `switch
      // (data.type)` below would throw a TypeError that RN reports as a
      // crash. Default to an empty record so taps fall through safely.
      const data = (response.notification.request.content.data ?? {}) as any;
      const actionId = response.actionIdentifier;
      // Free-text reply from the Reply action (iOS/Android text input)
      const userText =
        (response as { userText?: string }).userText ||
        (typeof (data as Record<string, unknown>)?.userText === 'string'
          ? String((data as Record<string, unknown>).userText)
          : undefined);
      if (__DEV__) console.log('👆 Notification tapped:', { actionId, data });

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
          if (__DEV__) console.warn('[agent] notification action failed', err);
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
          if (__DEV__) console.warn('[planner] notification action failed', err);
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
    };

    const consumeLaunchResponse = async () => {
      if (launchResponseConsumed.current) return;
      launchResponseConsumed.current = true;
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        if (last && !cancelled) {
          await dispatchResponse(last);
        }
      } catch (err) {
        if (__DEV__) console.warn('[Notifications] getLastNotificationResponse failed:', err);
      }
    };

    // RESPONSE listener: registered synchronously — it must survive a cold
    // start launched by a tap. No setTimeout / InteractionManager delay here.
    // Imports are inside dispatchResponse so registration never awaits them.
    try {
      responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
        void dispatchResponse(response);
      });
    } catch (err) {
      if (__DEV__) console.warn('[Notifications] response listener registration failed:', err);
      // Retry once on next tick if the native bridge was not ready yet.
      timer = setTimeout(() => {
        if (cancelled) return;
        try {
          if (!responseListener.current) {
            responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
              void dispatchResponse(response);
            });
          }
        } catch (retryErr) {
          if (__DEV__) console.warn('[Notifications] response listener retry failed:', retryErr);
        }
      }, 500);
    }

    // Recover the tap that launched the app from a killed state. Called
    // immediately after sync registration so the killed-state tap is not
    // lost waiting for the received-listener delay. The ref guards it to
    // exactly one dispatch.
    void consumeLaunchResponse();

    // RECEIVED listener: deferred until after splash / first navigation.
    // This one is safe to delay — it only logs foreground arrivals.
    const registerReceived = () => {
      if (cancelled) return;
      try {
        notificationListener.current = Notifications.addNotificationReceivedListener((notification) => {
          if (__DEV__) console.log('📬 Notification received:', notification);
        });
      } catch (err) {
        if (__DEV__) console.warn('[Notifications] received listener registration failed:', err);
      }
      // Spec: consume the launch response at the end of register() as well —
      // the ref makes the second call a no-op if the sync call already ran.
      void consumeLaunchResponse();
    };

    // Wait for the splash to hide + first navigation to settle before
    // touching the notifications bridge for the received listener.
    const deferredTimer = setTimeout(() => {
      InteractionManager.runAfterInteractions(() => {
        registerReceived();
      });
    }, 800);
    // Preserve the timer handle for cleanup (merge with retry timer above).
    const prevTimer = timer;
    timer = deferredTimer;
    void prevTimer;

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (prevTimer) clearTimeout(prevTimer);
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [router, user?.id, enabled]);
}

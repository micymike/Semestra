import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase-client';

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

    // Handle user tapping on notification
    responseListener.current = Notifications.addNotificationResponseReceivedListener(async response => {
      const data = response.notification.request.content.data;
      const actionId = response.actionIdentifier;
      console.log('👆 Notification tapped:', { actionId, data });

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

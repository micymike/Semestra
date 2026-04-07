import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';

/**
 * Hook to handle push notifications in the app
 * Add this to your root layout or main app component
 */
export function useNotificationHandler() {
  const router = useRouter();
  const notificationListener = useRef<Notifications.Subscription | undefined>(undefined);
  const responseListener = useRef<Notifications.Subscription | undefined>(undefined);

  useEffect(() => {
    // Handle notification received while app is in foreground
    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      console.log('📬 Notification received:', notification);
      // You can show a custom in-app notification here
    });

    // Handle user tapping on notification
    responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data;
      console.log('👆 Notification tapped:', data);

      // Navigate based on notification type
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
        case 'file':
          router.push('/(tabs)/explore' as any);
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
    });

    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [router]);
}

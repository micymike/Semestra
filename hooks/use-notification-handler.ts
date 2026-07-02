import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase-client';
import { StudyPartnerChatService } from '@/lib/study-partner-chat-service';

export function useNotificationHandler(user?: { id: string; email?: string } | null) {
  const router = useRouter();
  const notificationListener = useRef<Notifications.Subscription | undefined>(undefined);
  const responseListener = useRef<Notifications.Subscription | undefined>(undefined);

  useEffect(() => {
    // Register notification categories for inline actions
    Notifications.setNotificationCategoryAsync('chat_message', [
      {
        identifier: 'reply',
        buttonTitle: 'Reply',
        options: { opensAppToForeground: false },
        textInput: { placeholder: 'Reply...', submitButtonTitle: 'Send' },
      },
      {
        identifier: 'mark_read',
        buttonTitle: 'Mark as Read',
        options: { opensAppToForeground: false },
      },
    ]);

    // Handle notification received while app is in foreground
    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      console.log('📬 Notification received:', notification);
    });

    // Handle user tapping on notification
    responseListener.current = Notifications.addNotificationResponseReceivedListener(async response => {
      const data = response.notification.request.content.data;
      const actionId = response.actionIdentifier;
      const userText = 'userText' in response ? (response as any).userText : undefined;
      const senderId = (data.senderId || data.senderUserId) as string | undefined;
      console.log('👆 Notification tapped:', { actionId, userText, data });

      // Handle inline reply from notification — fire-and-forget to dismiss system UI immediately
      if (actionId === 'reply' && userText && senderId && user?.id) {
        StudyPartnerChatService.sendMessage(senderId, userText, user.id)
          .then(() => console.log('[Notification] Inline reply sent to', senderId))
          .catch((e) => console.error('[Notification] Failed to send inline reply:', e));
        return;
      }

      // Handle mark as read
      if (actionId === 'mark_read') {
        console.log('[Notification] Mark as read — no-op for now');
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
          case 'partner_request':
          case 'file':
            router.push('/(tabs)/explore' as any);
            break;
          case 'chat_message':
            if (senderId) {
              const name = encodeURIComponent(String(data.senderName || 'Partner'));
              router.push(`/(tabs)/explore?partnerId=${senderId}&partnerName=${name}` as any);
            } else {
              router.push('/(tabs)/explore' as any);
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

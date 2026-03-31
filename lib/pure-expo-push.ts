import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase-client';

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (!Device.isDevice) {
    console.log('[Semestra-Push] 📱 Push notifications require a physical device.');
    return null;
  }

  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    
    if (finalStatus !== 'granted') {
      console.log('[Semestra-Push] ❌ Permission denied.');
      return null;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Semestra Announcements',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#10b981',
      });
    }

    console.log('[Semestra-Push] Trying alternative token methods...');

    let token: string | null = null;

    // Try getDevicePushTokenAsync - this might give us a raw device token
    try {
      const deviceToken = await Notifications.getDevicePushTokenAsync();
      console.log('[Semestra-Push] Device token type:', deviceToken.type);
      if (deviceToken.data) {
        token = deviceToken.data as string;
        console.log('[Semestra-Push] ✅ Got device push token');
      }
    } catch (e) {
      console.log('[Semestra-Push] getDevicePushTokenAsync failed:', (e as Error).message);
    }

    // Fallback: try getExpoPushTokenAsync with different approaches
    if (!token) {
      const approaches = [
        () => Notifications.getExpoPushTokenAsync({ projectId: 'dev' }),
        () => Notifications.getExpoPushTokenAsync({ experienceId: '@micymike/semestra' }),
        () => Notifications.getExpoPushTokenAsync(),
      ];

      for (let i = 0; i < approaches.length; i++) {
        try {
          const result = await approaches[i]();
          token = result.data;
          console.log(`[Semestra-Push] ✅ Approach ${i + 1} worked`);
          break;
        } catch (e) {
          console.log(`[Semestra-Push] Approach ${i + 1} failed:`, (e as Error).message);
        }
      }
    }

    if (!token) {
      console.log('[Semestra-Push] ⚠️ All token methods failed.');
      console.log('[Semestra-Push] This app will use LOCAL notifications only.');
      console.log('[Semestra-Push] For push notifications, upload FCM to Expo Dashboard.');
      return null;
    }

    console.log('[Semestra-Push] ✅ Token:', token.substring(0, 30) + '...');

    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await saveExpoPushToken(user.id, token);
    }
    
    return token;

  } catch (error: any) {
    console.error('[Semestra-Push] ❌ Error:', error.message);
    return null;
  }
}

export async function saveExpoPushToken(userId: string, token: string) {
  const { error } = await supabase
    .from('users')
    .update({ fcm_token: token })
    .eq('id', userId);

  if (error) throw error;
  console.log('[Semestra-Push] 💾 Token saved to Supabase.');
}

export async function registerAndSavePureExpoToken(): Promise<string | null> {
  return await registerForPushNotificationsAsync();
}
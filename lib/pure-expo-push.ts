import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase-client';

function canUsePushNotifications(): boolean {
  // Remote push isn't available in a browser (it needs a Web Push/VAPID
  // service worker setup, not Expo/FCM tokens). Everything below no-ops there.
  if (Platform.OS === 'web') return false;
  if (Device.isDevice) return true;
  if (Platform.OS === 'windows') return true;
  return false;
}

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (!canUsePushNotifications()) {
    console.log('[Semestra-Push] 📱 Push notifications require a physical device.');
    return null;
  }

  try {
    const existingPerms = await Notifications.getPermissionsAsync() as any;
    let finalStatus = existingPerms.status || existingPerms.granted;
    
    if (finalStatus !== 'granted') {
      const reqPerms = await Notifications.requestPermissionsAsync() as any;
      finalStatus = reqPerms.status || reqPerms.granted;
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
        lightColor: '#14B8A6',
      });
    }

    const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? 
                      Constants?.easConfig?.projectId;

    if (!projectId) {
      console.error('[Semestra-Push] ❌ EAS Project ID not found in app.config.ts');
      return null;
    }

    console.log('[Semestra-Push] 🎯 Using EAS Project ID:', projectId);

    const tokenResponse = await Notifications.getExpoPushTokenAsync({
      projectId: projectId,
    });

    const token = tokenResponse.data;
    
    if (!token) {
      console.error('[Semestra-Push] ❌ Failed to get Expo push token');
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
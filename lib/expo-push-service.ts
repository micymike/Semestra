// Fallback push service using Expo's push service directly
// This bypasses Firebase initialization issues in development builds

import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { supabase } from './supabase-client';

export async function registerForPushNotificationsExpo(): Promise<string | null> {
  if (!Device.isDevice && Platform.OS !== 'windows') {
    console.log('[ExpoPush] Push notifications only work on physical devices');
    return null;
  }

  let finalStatus = 'undetermined';
  
  try {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      finalStatus = status;
    } catch (e) {
      console.warn('[ExpoPush] Could not check permissions:', e);
    }

    if (finalStatus !== 'granted') {
      try {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      } catch (e) {
        console.warn('[ExpoPush] Could not request permissions:', e);
      }
    }

    if (finalStatus !== 'granted') {
      console.log('[ExpoPush] Permission not granted for push notifications');
      return null;
    }

    if (Platform.OS === 'android') {
      try {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#14B8A6',
        });
      } catch (channelError) {
        console.warn('[ExpoPush] Could not set notification channel:', channelError);
      }
    }

    // Try to get Expo push token (this should work even without Firebase)
    try {
      const token = await Notifications.getExpoPushTokenAsync({
        projectId: undefined // Let Expo handle this automatically
      });
      
      console.log('[ExpoPush] Expo push token registered:', token.data);
      return token.data;
    } catch (firebaseError) {
      console.log('[ExpoPush] Firebase method failed, trying direct Expo method...');
      
      // Fallback: Try without any project configuration
      try {
        const token = await Notifications.getExpoPushTokenAsync();
        console.log('[ExpoPush] Fallback token registered:', token.data);
        return token.data;
      } catch (fallbackError) {
        console.log('[ExpoPush] All methods failed:', fallbackError);
        return null;
      }
    }
  } catch (error: any) {
    console.log('[ExpoPush] Push token error:', error.message);
    return null;
  }
}

export async function saveExpoPushToken(userId: string, token: string) {
  const { error } = await supabase
    .from('users')
    .update({ fcm_token: token }) // Still use fcm_token column for compatibility
    .eq('id', userId);

  if (error) {
    console.error('[ExpoPush] Error saving push token:', error);
    throw error;
  }
  
  console.log('[ExpoPush] Token saved for user:', userId);
}

export async function registerAndSaveExpoPushToken(): Promise<string | null> {
  try {
    const token = await registerForPushNotificationsExpo();
    
    if (token) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          await saveExpoPushToken(user.id, token);
          console.log('[ExpoPush] Successfully registered and saved token for user:', user.id);
        }
      } catch (saveError: any) {
        console.warn('[ExpoPush] Failed to save token to DB (non-blocking):', saveError?.message || saveError);
      }
    }

    return token;
  } catch (error: any) {
    console.warn('[ExpoPush] Push token registration failed, continuing without it:', error?.message || error);
    return null;
  }
}

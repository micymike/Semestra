import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase-client';
import { PushNotificationService } from './push-notification-service';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotifications(): Promise<string | null> {
  if (!Device.isDevice) {
    console.log('[Push] Push notifications only work on physical devices');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    console.log('[Push] Permission not granted for push notifications');
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#10b981',
    });
  }

  try {
    const token = await Notifications.getExpoPushTokenAsync({
      projectId: '6bf7392a-75b1-45ea-a5bc-11c11b59038b',
    });
    
    console.log('[Push] Expo push token registered:', token.data);
    return token.data;
  } catch (error) {
    console.error('[Push] Failed to get Expo push token:', error);
    return null;
  }
}

export async function savePushToken(userId: string, token: string) {
  const { error } = await supabase
    .from('users')
    .update({ fcm_token: token })
    .eq('id', userId);

  if (error) {
    console.error('[Push] Error saving push token:', error);
    throw error;
  }
  
  console.log('[Push] Token saved for user:', userId);
}

export async function registerAndSavePushToken(): Promise<string | null> {
  try {
    const token = await registerForPushNotifications();
    
    if (token) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await savePushToken(user.id, token);
        console.log('[Push] Successfully registered and saved token for user:', user.id);
      }
    }

    return token;
  } catch (error) {
    console.warn('[Push] Push token registration failed, continuing without it:', error);
    return null;
  }
}

export async function sendDocumentUploadNotification(
  unitId: string,
  courseId: string | null,
  fileName: string,
  uploaderName: string
) {
  try {
    console.log('[NotificationService] Sending document upload notification...');
    
    const { data: unitData, error: unitError } = await supabase
      .from('units')
      .select('course_id, period_id, name')
      .eq('id', unitId)
      .single();
    
    if (unitError) {
      console.error('[NotificationService] Error fetching unit details:', unitError);
      return;
    }
    
    const { data: enrollments, error: enrollmentsError } = await supabase
      .from('enrollments')
      .select('user_id')
      .eq('course_id', unitData.course_id);
    
    if (enrollmentsError) {
      console.error('[NotificationService] Error fetching enrollments:', enrollmentsError);
      return;
    }
    
    const allUserIds = enrollments?.map(e => e.user_id) || [];
    
    console.log('[NotificationService] Found', allUserIds.length, 'users to notify');
    
    if (allUserIds.length > 0) {
      const notificationTitle = 'New Document Uploaded';
      const notificationBody = `${uploaderName} uploaded "${fileName}" to ${unitData.name}`;
      
      const { data: usersWithTokens, error: tokenError } = await supabase
        .from('users')
        .select('id, fcm_token')
        .in('id', allUserIds)
        .not('fcm_token', 'is', null);
      
      if (tokenError) {
        console.error('[NotificationService] Error checking push tokens:', tokenError);
      }
      
      console.log('[NotificationService] Users with push tokens:', usersWithTokens?.length || 0);
      
      if (usersWithTokens && usersWithTokens.length > 0) {
        try {
          await PushNotificationService.sendToUsers(
            allUserIds,
            notificationTitle,
            notificationBody,
            {
              type: 'document_upload',
              unitId,
              courseId: unitData.course_id,
              fileName,
              uploaderName,
              unitName: unitData.name
            }
          );
          console.log('[NotificationService] Push notifications sent');
        } catch (pushError) {
          console.error('[NotificationService] Push notification error:', pushError);
        }
      }
      
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Upload Complete',
          body: `"${fileName}" uploaded to ${unitData.name}`,
          data: { type: 'upload_complete', unitId, fileName, unitName: unitData.name },
          sound: 'default',
        },
        trigger: null,
      });
    }
    
  } catch (error) {
    console.error('[NotificationService] Error:', error);
  }
}

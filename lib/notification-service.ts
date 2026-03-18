import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { PushNotificationService } from './push-notification-service';
import { supabase } from './supabase-client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotifications() {
  if (!Device.isDevice) {
    console.log('Push notifications only work on physical devices');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    console.log('Permission not granted for push notifications');
    return null;
  }

  // Get FCM token from Firebase
  let fcmToken: string | null = null;
  
  if (Platform.OS === 'android') {
    try {
      // For Android, we'll get the token from Firebase Messaging
      // This requires react-native-firebase to be installed
      const messaging = require('@react-native-firebase/messaging').default;
      fcmToken = await messaging().getToken();
    } catch (error) {
      console.log('Firebase Messaging not available, falling back to Expo token');
      // Fallback to Expo token if Firebase not available
      fcmToken = (await Notifications.getExpoPushTokenAsync({
        projectId: '6bf7392a-75b1-45ea-a5bc-11c11b59038b'
      })).data;
    }
  } else if (Platform.OS === 'ios') {
    try {
      const messaging = require('@react-native-firebase/messaging').default;
      fcmToken = await messaging().getToken();
    } catch (error) {
      console.log('Firebase Messaging not available, falling back to Expo token');
      fcmToken = (await Notifications.getExpoPushTokenAsync({
        projectId: '6bf7392a-75b1-45ea-a5bc-11c11b59038b'
      })).data;
    }
  }

  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF6B00',
    });
  }

  return fcmToken;
}

export async function savePushToken(userId: string, token: string) {
  const { error } = await supabase
    .from('users')
    .update({ fcm_token: token })
    .eq('id', userId);

  if (error) {
    console.error('Error saving FCM token:', error);
    throw error;
  }
}

// Send document upload notification to users in unit and course
export async function sendDocumentUploadNotification(
  unitId: string,
  courseId: string | null,
  fileName: string,
  uploaderName: string
) {
  try {
    console.log('[NotificationService] 📡 Sending document upload notification...');
    
    // Get the unit details to find the course and period
    const { data: unitData, error: unitError } = await supabase
      .from('units')
      .select('course_id, period_id, name')
      .eq('id', unitId)
      .single();
    
    if (unitError) {
      console.error('[NotificationService] ❌ Error fetching unit details:', unitError);
      return;
    }
    
    console.log('[NotificationService] 📋 Unit data:', { unitData, periodId: unitData.period_id });
    
    // Get the academic period details to find the joining_year
    const { data: periodData, error: periodError } = await supabase
      .from('academic_periods')
      .select('joining_year')
      .eq('id', unitData.period_id)
      .single();
    
    if (periodError) {
      console.error('[NotificationService] ❌ Error fetching period details:', periodError);
      return;
    }
    
    console.log('[NotificationService] 📅 Period data:', { periodData, joiningYear: periodData.joining_year, typeof: typeof periodData.joining_year });
    
    // Get all users enrolled in the course (simpler approach - just by course)
    const { data: enrollments, error: enrollmentsError } = await supabase
      .from('enrollments')
      .select('user_id')
      .eq('course_id', unitData.course_id);
    
    if (enrollmentsError) {
      console.error('[NotificationService] ❌ Error fetching enrollments:', enrollmentsError);
      return;
    }
    
    const allUserIds = enrollments?.map(e => e.user_id) || [];
    
    console.log('[NotificationService] 👥 Found', allUserIds.length, 'users to notify');
    
    if (allUserIds.length > 0) {
      const notificationTitle = '📄 New Document Uploaded';
      const notificationBody = `${uploaderName} uploaded "${fileName}" to ${unitData.name}`;
      
      // Check if users have FCM tokens first
      const { data: usersWithTokens, error: tokenError } = await supabase
        .from('users')
        .select('id, fcm_token')
        .in('id', allUserIds)
        .not('fcm_token', 'is', null);
      
      console.log('[NotificationService] 📱 Users with FCM tokens:', usersWithTokens?.length || 0);
      
      if (tokenError) {
        console.error('[NotificationService] ❌ Error checking FCM tokens:', tokenError);
      }
      
      // Only try push notifications if users have tokens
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
          
          console.log('[NotificationService] ✅ Push notifications sent successfully');
        } catch (pushError) {
          console.error('[NotificationService] ❌ Error sending push notifications:', pushError);
          console.log('[NotificationService] 📬 Notification details:', {
            title: notificationTitle,
            body: notificationBody,
            recipients: allUserIds.length,
            unitId,
            courseId: unitData.course_id,
            unitName: unitData.name
          });
        }
      } else {
        console.log('[NotificationService] ⚠️ No FCM tokens found, skipping push notifications');
      }
      
      // Also send a local notification to the current user as confirmation
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: '✅ Upload Complete',
            body: `"${fileName}" has been uploaded to ${unitData.name}`,
            data: { type: 'upload_complete', unitId, fileName, unitName: unitData.name },
            sound: 'default',
          },
          trigger: null, // Show immediately
        });
      } catch (localError) {
        console.error('[NotificationService] ❌ Error sending local notification:', localError);
      }
    }
    
    console.log('[NotificationService] ✅ Document upload notification processed');
    
  } catch (error) {
    console.error('[NotificationService] ❌ Error sending document upload notification:', error);
  }
}

export async function registerAndSavePushToken() {
  const token = await registerForPushNotifications();
  
  if (token) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await savePushToken(user.id, token);
    }
  }

  return token;
}

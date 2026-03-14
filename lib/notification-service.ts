import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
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
    
    // Get all users enrolled in the unit
    const { data: unitEnrollments, error: unitError } = await supabase
      .from('unit_enrollments')
      .select('user_id')
      .eq('unit_id', unitId);
    
    if (unitError) {
      console.error('[NotificationService] ❌ Error fetching unit enrollments:', unitError);
      return;
    }
    
    // Get all users enrolled in the course (if courseId exists)
    let courseEnrollments = [];
    if (courseId) {
      const { data: courseData, error: courseError } = await supabase
        .from('course_enrollments')
        .select('user_id')
        .eq('course_id', courseId);
      
      if (!courseError && courseData) {
        courseEnrollments = courseData;
      }
    }
    
    // Combine all unique user IDs
    const allUserIds = [...new Set([
      ...unitEnrollments.map(e => e.user_id),
      ...courseEnrollments.map(e => e.user_id)
    ])];
    
    console.log('[NotificationService] 👥 Found', allUserIds.length, 'users to notify');
    
    // Get push tokens for all users
    if (allUserIds.length > 0) {
      const { data: tokens, error: tokensError } = await supabase
        .from('push_tokens')
        .select('token')
        .in('user_id', allUserIds);
      
      if (!tokensError && tokens && tokens.length > 0) {
        console.log('[NotificationService] 📱 Found', tokens.length, 'push tokens');
        
        // Send notifications via FCM
        const notificationTitle = '📄 New Document Uploaded';
        const notificationBody = `${uploaderName} uploaded "${fileName}"`;
        
        // Here you would integrate with your FCM service
        // For now, we'll just log the notification
        console.log('[NotificationService] 📬 Notification details:', {
          title: notificationTitle,
          body: notificationBody,
          recipients: tokens.length,
          unitId,
          courseId
        });
        
        // TODO: Integrate with FCM service
        // await sendFCMNotifications(tokens.map(t => t.token), notificationTitle, notificationBody);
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

import * as Notifications from 'expo-notifications';
import { registerAndSavePureExpoToken } from './pure-expo-push';
import { supabase } from './supabase-client';
import * as Linking from 'expo-linking';

// Configure how the app behaves when a notification is received while the app is open
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * High-level wrapper to register and save the Expo token.
 * Points directly to our new pure-expo implementation.
 */
export async function registerAndSavePushToken(): Promise<string | null> {
  return await registerAndSavePureExpoToken();
}

/**
 * Triggers notifications to notify students about a new document.
 */
export async function sendDocumentUploadNotification(
  unitId: string,
  fileName: string,
  uploaderName: string
) {
  try {
    console.log('[Semestra-Notify] Initiating document upload notification flow...');

    // 1. Get Unit and Course context
    const { data: unitData, error: unitError } = await supabase
      .from('units')
      .select('course_id, name')
      .eq('id', unitId)
      .single();

    if (unitError || !unitData) {
      console.error('[Semestra-Notify] Unit fetch failed:', unitError);
      return;
    }

    // 2. Get all students enrolled in the course
    const { data: studentsInCourse, error: studentError } = await supabase
      .from('student_academic_info')
      .select('user_id')
      .eq('course_id', unitData.course_id);

    if (studentError) {
      console.error('[Semestra-Notify] Error fetching students in course:', studentError);
      return;
    }

    if (!studentsInCourse || studentsInCourse.length === 0) {
      console.log('[Semestra-Notify] No students found in course');
      return;
    }

    const userIds = studentsInCourse.map((s: any) => s.user_id);

    // 3. Get FCM tokens for these users
    const { data: usersWithTokens, error: tokenError } = await supabase
      .from('users')
      .select('id, fcm_token')
      .in('id', userIds)
      .not('fcm_token', 'is', null);

    if (tokenError) {
      console.error('[Semestra-Notify] Error fetching FCM tokens:', tokenError);
      return;
    }

    if (!usersWithTokens || usersWithTokens.length === 0) {
      console.log('[Semestra-Notify] No users with FCM tokens');
      return;
    }

    const fcmTokens = usersWithTokens.map((u: any) => u.fcm_token);

    // 4. Send push notifications via Expo with deep link
    const title = '📚 New Document Uploaded';
    const body = `${uploaderName} uploaded "${fileName}" to ${unitData.name}`;
    
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: fcmTokens,
          sound: 'default',
          title: title,
          body: body,
          data: {
            type: 'document_upload',
            unitId,
            courseId: unitData.course_id,
            unitName: unitData.name,
          },
          _displayInForeground: true,
        }),
      });

      if (!response.ok) {
        console.error('[Semestra-Notify] Expo push failed:', response.status);
        return;
      }

      console.log('[Semestra-Notify] Document notification sent to', fcmTokens.length, 'users');
    } catch (pushError) {
      console.error('[Semestra-Notify] Error sending push notifications:', pushError);
    }

    // 5. Local Feedback for the uploader
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '✅ Upload Complete',
        body: `"${fileName}" is now available to your classmates.`,
        sound: 'default',
      },
      trigger: null,
    });

  } catch (error) {
    console.error('[Semestra-Notify] Unexpected error:', error);
  }
}

/**
 * Sends notifications to students about a new announcement.
 * Includes deep link to navigate to the unit when tapped.
 */
export async function sendAnnouncementNotification(
  courseId: string,
  unitId: string | undefined,
  announcementTitle: string,
  authorName: string,
  periodId?: string | null
) {
  try {
    console.log('[Semestra-Notify] Initiating announcement notification flow...');

    // Get unit name if unitId is provided
    let unitName = '';
    if (unitId) {
      const { data: unitData, error: unitError } = await supabase
        .from('units')
        .select('name')
        .eq('id', unitId)
        .single();

      if (!unitError && unitData) {
        unitName = unitData.name;
      }
    }

    // Get all students enrolled in the course
    const { data: studentsInCourse, error: studentError } = await supabase
      .from('student_academic_info')
      .select('user_id')
      .eq('course_id', courseId);

    if (studentError) {
      console.error('[Semestra-Notify] Error fetching students in course:', studentError);
      return;
    }

    if (!studentsInCourse || studentsInCourse.length === 0) {
      console.log('[Semestra-Notify] No students found in course');
      return;
    }

    const userIds = studentsInCourse.map((s: any) => s.user_id);
    console.log('[Semestra-Notify] Found', userIds.length, 'students in course');

    // Get FCM tokens for these users
    const { data: usersWithTokens, error: tokenError } = await supabase
      .from('users')
      .select('id, fcm_token')
      .in('id', userIds)
      .not('fcm_token', 'is', null);

    if (tokenError) {
      console.error('[Semestra-Notify] Error fetching FCM tokens:', tokenError);
      return;
    }

    if (!usersWithTokens || usersWithTokens.length === 0) {
      console.log('[Semestra-Notify] No users with FCM tokens in course');
      return;
    }

    const fcmTokens = usersWithTokens.map((u: any) => u.fcm_token);
    console.log('[Semestra-Notify] Sending to', fcmTokens.length, 'users with FCM tokens');

    // Send push notifications via Expo with deep link
    const title = '📢 New Announcement';
    const body = `${authorName} posted: "${announcementTitle}"${unitName ? ` in ${unitName}` : ''}`;

    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: fcmTokens,
          sound: 'default',
          title: title,
          body: body,
          data: {
            type: 'announcement',
            courseId,
            unitId,
            unitName,
            announcementTitle,
            authorName,
            periodId,
          },
          _displayInForeground: true,
        }),
      });

      if (!response.ok) {
        console.error('[Semestra-Notify] Expo push failed:', response.status);
        return;
      }

      console.log('[Semestra-Notify] Announcement notification sent to', fcmTokens.length, 'users');
    } catch (pushError) {
      console.error('[Semestra-Notify] Error sending push notifications:', pushError);
    }

  } catch (error) {
    console.error('[Semestra-Notify] Unexpected error:', error);
  }
}

/**
 * Handle notification response (when user taps notification)
 */
export async function handleNotificationResponse(response: Notifications.NotificationResponse) {
  const data = response.notification.request.content.data;
  
  try {
    if (data.type === 'announcement' && data.unitId) {
      // Navigate to the unit bulletin tab
      const deepLink = `semestra://unit/${data.unitId}/bulletin`;
      await Linking.openURL(deepLink);
    } else if (data.type === 'document_upload' && data.unitId) {
      // Navigate to the unit vault tab
      const deepLink = `semestra://unit/${data.unitId}/vault`;
      await Linking.openURL(deepLink);
    }
  } catch (error) {
    console.error('[Semestra-Notify] Error handling notification response:', error);
  }
}

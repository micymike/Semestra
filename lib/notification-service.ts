import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { registerAndSavePureExpoToken } from './pure-expo-push';
import { supabase } from './supabase-client';

// Handler is set lazily (see initNotificationHandler) so importing this
// module during cold start does not touch the notifications bridge before
// the splash hides. Calling setNotificationHandler at module scope was one
// of the native-module inits that pushed first frame past the 5s ANR budget
// on low-end Android.
let handlerInstalled = false;

export function initNotificationHandler(): void {
  if (handlerInstalled) return;
  if (Platform.OS === 'web') return;
  try {
    // expo-notifications has no handler support on web
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    handlerInstalled = true;
  } catch (error) {
    // Missing native module / bridge mismatch on older binaries must not
    // mark the handler installed — a tap during startup would otherwise
    // fall through with no bridge. Retry on next call stays possible and
    // the throw is logged, not silently swallowed as installed.
    console.error('[Semestra-Notify] setNotificationHandler failed:', error);
  }
}

/**
 * High-level wrapper to register and save the Expo token.
 * Points directly to our new pure-expo implementation.
 */
export async function registerAndSavePushToken(): Promise<string | null> {
  return await registerAndSavePureExpoToken();
}

/**
 * Triggers notifications to notify students about a new document.
 * Uses class_id for perfect isolation.
 */
export async function sendDocumentUploadNotification(
  classId: string,           // Required class_id for perfect isolation
  unitId: string,
  fileName: string,
  uploaderName: string
) {
  try {
    console.log('[Semestra-Notify] Initiating document upload notification flow...');
    console.log('[Semestra-Notify] Target class_id:', classId);

    // 1. Get Unit context (optional)
    let unitName = '';
    const { data: unitData, error: unitError } = await supabase
      .from('units')
      .select('name, course_id, class_id, code')
      .eq('id', unitId)
      .single();

    if (!unitError && unitData) {
      unitName = unitData.name;
      console.log('[Semestra-Notify] Document upload unit context:', {
        unitName,
        classId: unitData.class_id,
        unitId
      });
    }

    // 2. Get users enrolled in this specific class (perfect isolation)
    console.log('[Semestra-Notify] Getting users from class_id:', classId);
    
    const { data: classEnrollments, error: classEnrollError } = await supabase
      .from('class_enrollments')
      .select('user_id, role')
      .eq('class_id', classId)
      .eq('is_active', true);

    if (classEnrollError) {
      console.error('[Semestra-Notify] Class enrollments query error:', classEnrollError);
      return;
    }

    if (!classEnrollments || classEnrollments.length === 0) {
      console.log('[Semestra-Notify] No users found enrolled in class:', classId);
      return;
    }

    console.log('[Semestra-Notify] Found', classEnrollments.length, 'users enrolled in class for document');

    // Remove duplicates and get user IDs
    const uniqueUsers = classEnrollments.filter((user, index, self) => 
      index === self.findIndex((u) => u.user_id === user.user_id)
    );
    const userIds = uniqueUsers.map((u: any) => u.user_id);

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
    const title = 'New Document Uploaded';
    const body = `${uploaderName} uploaded "${fileName}" to ${unitName}`;
    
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
            classId,
            unitId,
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
 * Targets users enrolled in the specific class only.
 */
export async function sendAnnouncementNotification(
  classId: string,           // Required class_id for perfect isolation
  unitId: string | undefined,
  announcementTitle: string,
  authorName: string,
  periodId?: string | null
) {
  try {
    console.log('[Semestra-Notify] Initiating announcement notification flow...');
    console.log('[Semestra-Notify] Target class_id:', classId);

    // Get unit details for context (optional)
    let unitName = '';
    let unitData: any = null;

    if (unitId) {
      const { data: unitDataResult, error: unitError } = await supabase
        .from('units')
        .select('name, course_id, class_id, code')
        .eq('id', unitId)
        .single();

      if (!unitError && unitDataResult) {
        unitData = unitDataResult;
        unitName = unitData.name;
        
        console.log('[Semestra-Notify] Unit context:', {
          unitName,
          classId: unitData.class_id,
          unitId
        });
      }
    }

    // Get users enrolled in this specific class (perfect isolation)
    console.log('[Semestra-Notify] Getting users from class_id:', classId);
    
    const { data: classEnrollments, error: classEnrollError } = await supabase
      .from('class_enrollments')
      .select('user_id, role')
      .eq('class_id', classId)
      .eq('is_active', true);

    if (classEnrollError) {
      console.error('[Semestra-Notify] Class enrollments query error:', classEnrollError);
      return;
    }

    if (!classEnrollments || classEnrollments.length === 0) {
      console.log('[Semestra-Notify] No users found enrolled in class:', classId);
      return;
    }

    console.log('[Semestra-Notify] Found', classEnrollments.length, 'users enrolled in class for announcement');

    // Remove duplicates and get user IDs
    const uniqueUsers = classEnrollments.filter((user, index, self) => 
      index === self.findIndex((u) => u.user_id === user.user_id)
    );
    const userIds = uniqueUsers.map((u: any) => u.user_id);
    console.log('[Semestra-Notify] Found', userIds.length, 'students in class');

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
            classId,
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

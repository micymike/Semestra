import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { registerAndSavePureExpoToken } from './pure-expo-push';
import { supabase } from './supabase-client';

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
 * Uses the same improved targeting as announcements.
 */
export async function sendDocumentUploadNotification(
  unitId: string,
  fileName: string,
  uploaderName: string
) {
  try {
    console.log('[Semestra-Notify] Initiating document upload notification flow...');

    // 1. Get Unit and Course context (same as announcement notifications)
    const { data: unitData, error: unitError } = await supabase
      .from('units')
      .select('name, course_id, class_id, code')
      .eq('id', unitId)
      .single();

    if (unitError || !unitData) {
      console.error('[Semestra-Notify] Unit fetch failed:', unitError);
      return;
    }

    const unitName = unitData.name;
    const actualCourseId = unitData.course_id || unitData.class_id;
    const classCode = unitData.code;

    console.log('[Semestra-Notify] Document upload unit context:', {
      unitName,
      actualCourseId,
      classCode,
      unitId
    });

    // 2. Get all relevant users - same logic as announcement notifications
    let relevantUsers: any[] = [];

    // Get users enrolled in this specific unit (most reliable)
    const { data: unitEnrollments, error: unitEnrollError } = await supabase
      .from('enrollments')
      .select('user_id, role')
      .eq('unit_id', unitId);

    if (!unitEnrollError && unitEnrollments) {
      relevantUsers.push(...unitEnrollments);
      console.log('[Semestra-Notify] Found', unitEnrollments.length, 'users enrolled in unit for document');
    }

    // Get students enrolled in the course (fallback)
    if (actualCourseId && relevantUsers.length === 0) {
      const { data: studentsInCourse, error: studentError } = await supabase
        .from('student_academic_info')
        .select('user_id, course_code')
        .eq('course_id', actualCourseId);

      if (!studentError && studentsInCourse) {
        // Filter by class code if available
        const filteredStudents = classCode 
          ? studentsInCourse.filter((s: any) => s.course_code === classCode)
          : studentsInCourse;
          
        relevantUsers.push(...filteredStudents);
        console.log('[Semestra-Notify] Found', filteredStudents.length, 'students in course/class for document');
      }
    }

    // Get class reps for this course/class (if no students found yet)
    if (actualCourseId && relevantUsers.length === 0) {
      const { data: classReps, error: repError } = await supabase
        .from('enrollments')
        .select('user_id')
        .eq('course_id', actualCourseId)
        .eq('role', 'class_rep');

      if (!repError && classReps) {
        relevantUsers.push(...classReps);
        console.log('[Semestra-Notify] Added', classReps.length, 'class reps for document');
      }
    }

    // If still no users, try to get all users with FCM tokens (fallback for testing)
    if (relevantUsers.length === 0) {
      console.log('[Semestra-Notify] No specific users found for document, getting all users with tokens for testing');
      const { data: allUsersWithTokens, error: allUsersError } = await supabase
        .from('users')
        .select('id')
        .not('fcm_token', 'is', null)
        .limit(10); // Limit to avoid spamming everyone

      if (!allUsersError && allUsersWithTokens) {
        relevantUsers = allUsersWithTokens.map((u: any) => ({ user_id: u.id }));
        console.log('[Semestra-Notify] Using fallback for document - found', relevantUsers.length, 'users with tokens');
      }
    }

    if (relevantUsers.length === 0) {
      console.log('[Semestra-Notify] No relevant users found for document upload');
      return;
    }

    // Remove duplicates and get user IDs
    const uniqueUsers = relevantUsers.filter((user, index, self) => 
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
 * Targets relevant users based on course, unit, and class code.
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

    // Get unit details and course context
    let unitName = '';
    let actualCourseId = courseId;
    let classCode = '';

    if (unitId) {
      const { data: unitData, error: unitError } = await supabase
        .from('units')
        .select('name, course_id, class_id, code')
        .eq('id', unitId)
        .single();

      if (!unitError && unitData) {
        unitName = unitData.name;
        actualCourseId = unitData.course_id || unitData.class_id; // Use class_id if course_id is null
        classCode = unitData.code;
        
        console.log('[Semestra-Notify] Unit context:', {
          unitName,
          actualCourseId,
          classCode,
          unitId
        });
      }
    }

    // Get all relevant users - students in course/unit and class reps
    let relevantUsers: any[] = [];

    // 1. Get users enrolled in this specific unit (most reliable)
    if (unitId) {
      const { data: unitEnrollments, error: unitError } = await supabase
        .from('enrollments')
        .select('user_id, role')
        .eq('unit_id', unitId);

      if (!unitError && unitEnrollments) {
        relevantUsers.push(...unitEnrollments);
        console.log('[Semestra-Notify] Found', unitEnrollments.length, 'users enrolled in unit');
      }
    }

    // 2. Get students enrolled in the course (fallback)
    if (actualCourseId && actualCourseId !== 'unknown' && relevantUsers.length === 0) {
      const { data: studentsInCourse, error: studentError } = await supabase
        .from('student_academic_info')
        .select('user_id, course_code')
        .eq('course_id', actualCourseId);

      if (!studentError && studentsInCourse) {
        // Filter by class code if available
        const filteredStudents = classCode 
          ? studentsInCourse.filter((s: any) => s.course_code === classCode)
          : studentsInCourse;
          
        relevantUsers.push(...filteredStudents);
        console.log('[Semestra-Notify] Found', filteredStudents.length, 'students in course/class');
      }
    }

    // 3. Get class reps for this course/class (if no students found yet)
    if (actualCourseId && actualCourseId !== 'unknown' && relevantUsers.length === 0) {
      const { data: classReps, error: repError } = await supabase
        .from('enrollments')
        .select('user_id')
        .eq('course_id', actualCourseId)
        .eq('role', 'class_rep');

      if (!repError && classReps) {
        relevantUsers.push(...classReps);
        console.log('[Semestra-Notify] Added', classReps.length, 'class reps');
      }
    }

    // 4. If still no users, try to get all users with FCM tokens (fallback for testing)
    if (relevantUsers.length === 0) {
      console.log('[Semestra-Notify] No specific users found, getting all users with tokens for testing');
      const { data: allUsersWithTokens, error: allUsersError } = await supabase
        .from('users')
        .select('id')
        .not('fcm_token', 'is', null)
        .limit(10); // Limit to avoid spamming everyone

      if (!allUsersError && allUsersWithTokens) {
        relevantUsers = allUsersWithTokens.map((u: any) => ({ user_id: u.id }));
        console.log('[Semestra-Notify] Using fallback - found', relevantUsers.length, 'users with tokens');
      }
    }

    if (relevantUsers.length === 0) {
      console.log('[Semestra-Notify] No relevant users found for announcement');
      return;
    }

    // Remove duplicates and get user IDs
    const uniqueUsers = relevantUsers.filter((user, index, self) => 
      index === self.findIndex((u) => u.user_id === user.user_id)
    );
    const userIds = uniqueUsers.map((u: any) => u.user_id);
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

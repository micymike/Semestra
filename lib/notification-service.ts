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
 * Triggers the Supabase Edge Function to notify students about a new document.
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

    // 2. Trigger our Edge Function
    // We don't fetch tokens here anymore - we let the Edge Function do it 
    // to keep the mobile app lean and fast.
    const { data: functionData, error: functionError } = await supabase.functions.invoke('push-notifications', {
      body: {
        courseId: unitData.course_id,
        title: '📚 New Document Uploaded',
        body: `${uploaderName} uploaded "${fileName}" to ${unitData.name}`,
        data: {
          type: 'document_upload',
          unitId,
          courseId: unitData.course_id,
          unitName: unitData.name,
        }
      },
    });

    if (functionError) {
      console.error('[Semestra-Notify] Edge Function invocation failed:', functionError);
    } else {
      console.log('[Semestra-Notify] Edge Function triggered:', functionData);
    }

    // 3. Local Feedback for the uploader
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
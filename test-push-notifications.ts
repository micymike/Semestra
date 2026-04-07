// Test script to verify push notification setup
import { registerAndSavePushToken } from './lib/notification-service';
import { PushNotificationService } from './lib/push-notification-service';
import { supabase } from './lib/supabase-client';

async function testPushNotifications() {
  console.log('🧪 Testing Push Notification Setup...\n');

  try {
    // Test 1: Register push token
    console.log('1️⃣ Testing push token registration...');
    const token = await registerAndSavePushToken();
    if (token) {
      console.log('✅ Push token registered successfully:', token.substring(0, 20) + '...');
    } else {
      console.log('❌ Push token registration failed');
    }

    // Test 2: Get current user
    console.log('\n2️⃣ Getting current user...');
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      console.log('✅ Current user:', user.id);
      
      // Test 3: Send test notification to current user
      console.log('\n3️⃣ Sending test notification...');
      try {
        await PushNotificationService.sendToUsers(
          [user.id],
          '🧪 Test Notification',
          'This is a test notification from Semestra',
          { type: 'test', timestamp: new Date().toISOString() }
        );
        console.log('✅ Test notification sent successfully');
      } catch (error: any) {
        console.log('❌ Test notification failed:', error?.message || error);
      }
    } else {
      console.log('❌ No current user found');
    }

    // Test 4: Check Supabase function logs
    console.log('\n4️⃣ Checking Supabase function status...');
    console.log('To check function logs, run:');
    console.log('npx supabase functions logs send-push-notification');

  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

// Run the test
if (require.main === module) {
  testPushNotifications();
}

export { testPushNotifications };


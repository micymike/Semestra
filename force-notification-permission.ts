// Force notification permission and token registration
// This can be called from a debug screen or developer menu

import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { Alert } from 'react-native';
import { registerAndSavePureExpoToken } from './pure-expo-push';

export async function forceNotificationPermission(): Promise<void> {
  console.log('🔔 Forcing notification permission check...');
  
  if (!Device.isDevice && Platform.OS !== 'windows') {
    Alert.alert('❌ Device Check', 'Push notifications only work on physical devices, not simulators.');
    return;
  }

  try {
    // First, check current permission status
    const { status: currentStatus } = await Notifications.getPermissionsAsync();
    console.log('📋 Current permission status:', currentStatus);
    
    if (currentStatus === 'granted') {
      console.log('✅ Permission already granted!');
      await registerAndSavePureExpoToken();
      return;
    }
    
    // Show user-friendly permission request
    Alert.alert(
      '🔔 Enable Notifications',
      'Semestra needs permission to send you push notifications for important updates like new documents, announcements, and reminders.',
      [
        {
          text: 'Enable Notifications',
          onPress: async () => {
            console.log('📱 User requested permission...');
            
            try {
              // Request permission
              const { status } = await Notifications.requestPermissionsAsync();
              console.log('📋 Permission request result:', status);
              
              if (status === 'granted') {
                Alert.alert('✅ Success!', 'Notifications enabled. You will receive important updates.');
                
                // Set up Android channel
                if (Platform.OS === 'android') {
                  await Notifications.setNotificationChannelAsync('default', {
                    name: 'Semestra Notifications',
                    importance: Notifications.AndroidImportance.MAX,
                    vibrationPattern: [0, 250, 250, 250],
                    lightColor: '#10b981',
                    sound: 'default',
                  });
                }
                
                // Register for push tokens
                const token = await registerAndSavePureExpoToken();
                
                if (token) {
                  Alert.alert(
                    '🎉 All Set!', 
                    `Push notifications are now enabled!\n\nToken: ${token.substring(0, 20)}...`,
                    [{ text: 'OK' }]
                  );
                } else {
                  Alert.alert(
                    '⚠️ Almost There!', 
                    'Permission granted but token registration failed. Try restarting the app.',
                    [{ text: 'OK' }]
                  );
                }
                
              } else if (status === 'denied') {
                Alert.alert(
                  '❌ Permission Denied', 
                  'You denied notification permission. You can enable it in Settings > Notifications > Semestra.',
                  [{ text: 'Go to Settings', onPress: () => {
                    // Open app settings (you might need a library for this)
                    console.log('📱 Opening app settings...');
                  }}]
                );
                
              } else {
                Alert.alert(
                  '⚠️ Unknown Status', 
                  `Permission status: ${status}. Try restarting the app.`,
                  [{ text: 'OK' }]
                );
              }
              
            } catch (error: any) {
              console.error('❌ Permission request error:', error);
              Alert.alert(
                '❌ Error', 
                `Failed to request permission: ${error.message}`,
                [{ text: 'OK' }]
              );
            }
          },
        },
        {
          text: 'Maybe Later',
          onPress: () => {
            console.log('📱 User chose to enable later');
            Alert.alert(
              '⏰ Reminder', 
              'You can enable notifications anytime in Settings > Notifications > Semestra.',
              [{ text: 'OK' }]
            );
          },
          style: 'cancel'
        },
      ],
      { cancelable: true }
    );
    
  } catch (error: any) {
    console.error('❌ Force permission error:', error);
    Alert.alert(
      '❌ Error', 
      `Failed to check permissions: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

// Test local notification
export async function testLocalNotification(): Promise<void> {
  console.log('🔔 Testing local notification...');
  
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '🧪 Test Notification',
        body: 'This is a test local notification from Semestra!',
        data: { type: 'test', source: 'local' },
        sound: 'default',
      },
      trigger: null, // Show immediately
    });
    
    Alert.alert('✅ Test Sent', 'Check your notification center for the test notification.');
    
  } catch (error: any) {
    console.error('❌ Test notification error:', error);
    Alert.alert(
      '❌ Error', 
      `Failed to send test notification: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

// Debug function to show current status
export async function showNotificationStatus(): Promise<void> {
  console.log('📊 Checking notification status...');
  
  try {
    const { status } = await Notifications.getPermissionsAsync();
    const token = await Notifications.getExpoPushTokenAsync().catch(() => null);
    
    const statusInfo = `
📋 Notification Status:
• Permission: ${status}
• Device: ${Device.isDevice ? '✅ Physical Device' : '❌ Simulator'}
• Platform: ${Platform.OS}
• Token: ${token ? `✅ ${token.substring(0, 30)}...` : '❌ None'}
• Channel: ${Platform.OS === 'android' ? '✅ Configured' : 'N/A'}
    `.trim();
    
    console.log(statusInfo);
    
    Alert.alert(
      '📊 Notification Status',
      statusInfo,
      [{ text: 'OK' }]
    );
    
  } catch (error: any) {
    console.error('❌ Status check error:', error);
    Alert.alert(
      '❌ Error', 
      `Failed to check status: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

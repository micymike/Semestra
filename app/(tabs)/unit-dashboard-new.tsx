import { AIChartsInterface } from '@/components/ai/ai-charts-interface';
import { AITutorFab } from '@/components/ai/ai-tutor-fab';
import { AITutorModal } from '@/components/ai/ai-tutor-modal';
import { BulletinTab } from '@/components/tabs/bulletin-tab';
import { CommonsTab } from '@/components/tabs/commons-tab';
import { VaultTab } from '@/components/tabs/vault-tab';
import { ScreenWrapper, SectionHeader, colors, spacing, typography } from '@/components/ui';
import { UNITS } from '@/lib/units';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import * as Notifications from 'expo-notifications';
import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
///do not use this file its corrupted very corrupted 
const Tab = createMaterialTopTabNavigator();

function VaultScreen() {
  return <VaultTab unitId="default" />;
}

// Get current active units
const getCurrentUnits = () => {
  return UNITS.filter(unit => unit.isActive);
};

const styles = StyleSheet.create({
  header: {
    paddingTop: spacing.huge,
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  title: {
    ...typography.title,
    marginBottom: spacing.sm,
  },
  subtitle: {
    ...typography.caption,
  },
  tabsContainer: {
    flex: 1,
  },
  testButtonContainer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
  },
  testButton: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: 8,
    alignItems: 'center',
  },
  testButtonText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 14,
  },
});

export default function UnitDashboard() {
  const [showAITutor, setShowAITutor] = useState(false);

  // Test push notification function
  const testPushNotification = async () => {
    try {
      // Request permissions
      const perms = await Notifications.requestPermissionsAsync();
      const status = (perms as any).status || (perms as any).granted;
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Failed to get push notification permissions');
        return;
      }

      // Send a test notification
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Test Notification',
          body: 'This is a test push notification from Semestra!',
          data: { type: 'test', timestamp: Date.now() },
          sound: 'default',
        },
        trigger: null, // Show immediately
      });

      Alert.alert('Success', 'Test notification sent!');
    } catch (error) {
      console.error('Push notification test error:', error);
      Alert.alert('Error', 'Failed to send test notification');
    }
  };

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <SectionHeader title="UNITS" symbol="◈" />
        <Text style={styles.title}>Unit Dashboard</Text>
        <Text style={styles.subtitle}>Your current academic units</Text>
      </View>

      {/* Push Notification Test Button */}
      <View style={styles.testButtonContainer}>
        <TouchableOpacity style={styles.testButton} onPress={testPushNotification}>
          <Text style={styles.testButtonText}>🔔 Test Push Notification</Text>
        </TouchableOpacity>
      </View>

      <Tab.Navigator
        id="main-tabs"
        screenOptions={{
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textDisabled,
          tabBarIndicatorStyle: {
            backgroundColor: colors.primary,
            height: 3,
          },
          tabBarStyle: {
            backgroundColor: colors.backgroundSecondary,
            borderBottomWidth: 1,
            borderBottomColor: colors.borderDefault,
          },
          tabBarLabelStyle: {
            ...typography.micro,
            fontWeight: '600',
          },
        }}
      >
        <Tab.Screen
          name="Bulletin"
          component={BulletinTab}
          options={{
            tabBarLabel: 'Bulletin',
          }}
        />
        <Tab.Screen
          name="Vault"
          component={VaultScreen}
          options={{
            tabBarLabel: 'Vault',
          }}
        />
        <Tab.Screen
          name="Commons"
          component={CommonsTab}
          options={{
            tabBarLabel: 'Commons',
          }}
        />
        <Tab.Screen
          name="AICharts"
          component={AIChartsInterface}
          options={{
            tabBarLabel: 'AI Analytics',
          }}
        />
      </Tab.Navigator>

      {/* AI Tutor Components */}
      <AITutorFab
        isVisible={true}
        onPress={() => setShowAITutor(true)}
      />
      <AITutorModal
        isVisible={showAITutor}
        onClose={() => setShowAITutor(false)}
        unitName="Current Unit"
      />
    </ScreenWrapper>
  );
}

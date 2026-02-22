import { AIChartsInterface } from '@/components/ai/ai-charts-interface';
import { AITutorFab } from '@/components/ai/ai-tutor-fab';
import { AITutorModal } from '@/components/ai/ai-tutor-modal';
import { BulletinTab } from '@/components/tabs/bulletin-tab';
import { CommonsTab } from '@/components/tabs/commons-tab';
import { VaultTab } from '@/components/tabs/vault-tab';
import { ScreenWrapper, SectionHeader, colors, spacing, typography } from '@/components/ui';
import { UNITS } from '@/lib/units';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

const Tab = createMaterialTopTabNavigator();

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
});

export default function UnitDashboard() {
  const [showAITutor, setShowAITutor] = useState(false);

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <SectionHeader title="UNITS" symbol="◈" />
        <Text style={styles.title}>Unit Dashboard</Text>
        <Text style={styles.subtitle}>Your current academic units</Text>
      </View>

      <Tab.Navigator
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
          component={VaultTab}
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

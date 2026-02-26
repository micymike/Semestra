import React, { useState } from 'react';
import { View, Text, TouchableOpacity, SafeAreaView, StyleSheet, StatusBar } from 'react-native';
import BulletinManagement from './src/screens/BulletinManagement';
import RepDashboard from './src/screens/RepDashboard';
import InviteSystem from './src/screens/InviteSystem';
import AnnouncementAnalytics from './src/screens/AnnouncementAnalytics';
import { colors, typography, spacing, borderRadius, shadows } from './src/utils/styles';

export default function App() {
  const [activeScreen, setActiveScreen] = useState('bulletin');

  const screens = {
    bulletin: BulletinManagement,
    vault: RepDashboard,
    invite: InviteSystem,
    analytics: AnnouncementAnalytics,
  };

  const tabs = [
    { key: 'bulletin', icon: '📢', label: 'Bulletin' },
    { key: 'vault', icon: '📁', label: 'Vault' },
    { key: 'invite', icon: '👥', label: 'Access' },
    { key: 'analytics', icon: '📊', label: 'Analytics' },
  ];

  const ActiveComponent = screens[activeScreen];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.background} />
      <View style={styles.content}>
        <ActiveComponent />
        
        <View style={styles.tabBar}>
          {tabs.map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tab, activeScreen === tab.key && styles.activeTab]}
              onPress={() => setActiveScreen(tab.key)}
              activeOpacity={0.7}
            >
              <Text style={styles.tabIcon}>{tab.icon}</Text>
              <Text style={[
                styles.tabText,
                activeScreen === tab.key && styles.activeTabText
              ]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
  tabBar: {
    backgroundColor: colors.surface,
    flexDirection: 'row',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceLight,
    ...shadows.lg,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: borderRadius.sm,
    marginHorizontal: spacing.xs,
  },
  activeTab: {
    backgroundColor: colors.primary,
  },
  tabIcon: {
    fontSize: 20,
    marginBottom: spacing.xs,
  },
  tabText: {
    ...typography.caption,
    color: colors.grayLight,
    textAlign: 'center',
  },
  activeTabText: {
    color: colors.white,
    fontWeight: '600',
  },
});

import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';

import { CourseSelectionScreen } from '@/components/onboarding/course-selection-screen';
import { Button, Card, colors, ScreenWrapper, SectionHeader, spacing, typography } from '@/components/ui';
import { Course, storage } from '@/lib/storage';

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
  },
  header: {
    paddingTop: spacing.huge,
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  title: {
    ...typography.title,
    marginBottom: spacing.sm,
  },
  section: {
    marginBottom: spacing.xxxl,
    paddingHorizontal: spacing.xl,
  },
  profileCard: {
    ...typography.caption,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  profileInfo: {
    flex: 1,
  },
  profileLabel: {
    ...typography.micro,
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  profileValue: {
    ...typography.subtitle,
    marginBottom: 2,
  },
  profileSubtext: {
    ...typography.caption,
  },
  changeButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 8,
  },
  changeButtonText: {
    ...typography.button,
    color: colors.background,
  },
  settingItem: {
    ...typography.caption,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  settingInfo: {
    flex: 1,
  },
  settingLabel: {
    ...typography.label,
    marginBottom: 2,
  },
  settingSubtext: {
    ...typography.small,
  },
  actionItem: {
    ...typography.caption,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  actionInfo: {
    flex: 1,
  },
  actionLabel: {
    ...typography.label,
    marginBottom: 2,
  },
  actionSubtext: {
    ...typography.small,
  },
  actionArrow: {
    ...typography.title,
    color: colors.textDisabled,
  },
  aboutItem: {
    ...typography.caption,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  aboutLabel: {
    ...typography.label,
  },
  aboutValue: {
    ...typography.caption,
    color: colors.textDisabled,
  },
});

export default function SettingsScreen() {
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [showCourseSelection, setShowCourseSelection] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [darkMode, setDarkMode] = useState(true);

  React.useEffect(() => {
    loadUserData();
  }, []);

  const loadUserData = async () => {
    try {
      const course = await storage.getSelectedCourse();
      setSelectedCourse(course);
    } catch (error) {
      console.error('Error loading user data:', error);
    }
  };

  const handleCourseChange = () => {
    setShowCourseSelection(true);
  };

  const handleCourseSelectionComplete = () => {
    setShowCourseSelection(false);
    loadUserData();
  };

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            await storage.clearAll();
            Alert.alert('Logged Out', 'You have been logged out successfully.');
          },
        },
      ]
    );
  };

  const handleResetOnboarding = async () => {
    Alert.alert(
      'Reset Onboarding',
      'This will show course selection screen again. Do you want to continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'default',
          onPress: async () => {
            await storage.setOnboardingCompleted(false);
            await storage.setDontShowOnboarding(false);
            Alert.alert('Reset Complete', 'Onboarding will show on next app launch.');
          },
        },
      ]
    );
  };

  return (
    <ScreenWrapper>
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <SectionHeader title="SETTINGS" symbol="◈" />
          <Text style={styles.title}>Settings</Text>
        </View>

        {/* Profile Section */}
        <View style={styles.section}>
          <SectionHeader title="PROFILE" symbol="◉" showLine={false} />
          
          <Card>
            <View style={styles.profileCard}>
              <View style={styles.profileInfo}>
                <Text style={styles.profileLabel}>◇ COURSE</Text>
                <Text style={styles.profileValue}>
                  {selectedCourse ? selectedCourse.name : 'Not selected'}
                </Text>
                {selectedCourse && (
                  <Text style={styles.profileSubtext}>{selectedCourse.faculty}</Text>
                )}
              </View>
              <TouchableOpacity
                style={styles.changeButton}
                onPress={handleCourseChange}
              >
                <Text style={styles.changeButtonText}>Change</Text>
              </TouchableOpacity>
            </View>
          </Card>
        </View>

        {/* Preferences Section */}
        <View style={styles.section}>
          <SectionHeader title="PREFERENCES" symbol="◇" showLine={false} />
          
          <Card>
            <View style={styles.settingItem}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>◉ Push Notifications</Text>
                <Text style={styles.settingSubtext}>Receive announcements and updates</Text>
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={setNotificationsEnabled}
                trackColor={{ false: colors.borderDefault, true: `${colors.primary}20` }}
                thumbColor={notificationsEnabled ? colors.primary : colors.textDisabled}
              />
            </View>

            <View style={styles.settingItem}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>◈ Dark Mode</Text>
                <Text style={styles.settingSubtext}>Use dark theme</Text>
              </View>
              <Switch
                value={darkMode}
                onValueChange={setDarkMode}
                trackColor={{ false: colors.borderDefault, true: `${colors.primary}20` }}
                thumbColor={darkMode ? colors.primary : colors.textDisabled}
              />
            </View>
          </Card>
        </View>

        {/* App Management Section */}
        <View style={styles.section}>
          <SectionHeader title="APP MANAGEMENT" symbol="◈" showLine={false} />
          
          <Card>
            <TouchableOpacity style={styles.actionItem} onPress={handleResetOnboarding}>
              <View style={styles.actionInfo}>
                <Text style={styles.actionLabel}>◇ Reset Onboarding</Text>
                <Text style={styles.actionSubtext}>Show course selection screen again</Text>
              </View>
              <Text style={styles.actionArrow}>›</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionItem}>
              <View style={styles.actionInfo}>
                <Text style={styles.actionLabel}>◉ Clear Cache</Text>
                <Text style={styles.actionSubtext}>Free up storage space</Text>
              </View>
              <Text style={styles.actionArrow}>›</Text>
            </TouchableOpacity>
          </Card>
        </View>

        {/* About Section */}
        <View style={styles.section}>
          <SectionHeader title="ABOUT" symbol="◈" showLine={false} />
          
          <Card>
            <View style={styles.aboutItem}>
              <Text style={styles.aboutLabel}>◇ Version</Text>
              <Text style={styles.aboutValue}>1.0.0</Text>
            </View>
            
            <TouchableOpacity style={styles.aboutItem}>
              <Text style={styles.aboutLabel}>◉ Privacy Policy</Text>
              <Text style={styles.actionArrow}>›</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.aboutItem}>
              <Text style={styles.aboutLabel}>◈ Terms of Service</Text>
              <Text style={styles.actionArrow}>›</Text>
            </TouchableOpacity>
          </Card>
        </View>

        {/* Logout Button */}
        <View style={styles.section}>
          <Button 
            title="Logout" 
            onPress={handleLogout}
            variant="secondary"
          />
        </View>

        <View style={{ height: spacing.xxxl }} />
      </ScrollView>

      <CourseSelectionScreen
        visible={showCourseSelection}
        onComplete={handleCourseSelectionComplete}
        isInitialSetup={false}
      />
    </ScreenWrapper>
  );
}

import { CourseSelectionScreen } from '@/components/onboarding/course-selection-screen';
import { useAuth } from '@/contexts/auth-context';
import { useOnboarding } from '@/contexts/onboarding-context';
import { storage } from '@/lib/storage';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
    Alert,
    Animated,
    Dimensions,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');

// Load user data function
const loadUserData = () => {
  console.log('Loading user data...');
  // This will be implemented with proper data loading
};

// ─── Reusable row components ───────────────────────────────────────────────────

function SectionLabel({ text }: { text: string }) {
  return (
    <View style={s.sectionLabelRow}>
      <Text style={s.sectionLabel}>{text}</Text>
      <View style={s.sectionLabelLine} />
    </View>
  );
}

function SettingRow({
  glyph,
  label,
  sub,
  right,
  onPress,
  danger,
  last,
}: {
  glyph: string;
  label: string;
  sub?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
}) {
  const Wrapper: any = onPress ? TouchableOpacity : View;
  return (
    <Wrapper
      style={[s.row, !last && s.rowBorder]}
      onPress={onPress}
      activeOpacity={0.65}
    >
      <View style={[s.rowGlyph, danger && s.rowGlyphDanger]}>
        <Text style={[s.rowGlyphText, danger && s.rowGlyphTextDanger]}>{glyph}</Text>
      </View>
      <View style={s.rowContent}>
        <Text style={[s.rowLabel, danger && s.rowLabelDanger]}>{label}</Text>
        {sub && <Text style={s.rowSub}>{sub}</Text>}
      </View>
      {right && <View style={s.rowRight}>{right}</View>}
    </Wrapper>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <View style={s.card}>{children}</View>;
}

function FadeIn({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const opacity = React.useRef(new Animated.Value(0)).current;
  const ty = React.useRef(new Animated.Value(14)).current;
  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(ty, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return (
    <Animated.View style={{ opacity, transform: [{ translateY: ty }] }}>
      {children}
    </Animated.View>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function SettingsScreen() {
  const { selectedCourse, academicInfo, switchCourse, completeOnboarding } = useOnboarding();
  const { signOut } = useAuth();
  const [showCourseSelection, setShowCourseSelection] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [darkMode, setDarkMode] = useState(true);

  React.useEffect(() => {
    // Data is already loaded from onboarding context
  }, []);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          Alert.alert('Logged Out', 'You have been logged out successfully.');
        },
      },
    ]);
  };

  const handleResetOnboarding = () => {
    Alert.alert('Reset Onboarding', 'This will show course selection on next launch.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        onPress: async () => {
          await storage.setOnboardingCompleted(false);
          await storage.setDontShowOnboarding(false);
          Alert.alert('Done', 'Onboarding will show on next app launch.');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={s.container}>
      {/* Background grid */}
      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={s.glowOrb} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
        >
          {/* Header */}
          <FadeIn delay={0}>
            <View style={s.header}>
              <View style={s.badge}>
                <Text style={s.badgeText}>◧ CONFIG</Text>
              </View>
              <Text style={s.title}>Settings.</Text>
              <View style={s.titleLine} />
              <Text style={s.subtitle}>Manage your academic profile</Text>
            </View>
          </FadeIn>

          {/* Profile */}
          <FadeIn delay={100}>
            <View style={s.section}>
              <SectionLabel text="◉ PROFILE" />
              <Card>
                <View style={[s.row, s.rowBorder]}>
                  <View style={s.rowGlyph}>
                    <Text style={s.rowGlyphText}>◈</Text>
                  </View>
                  <View style={s.rowContent}>
                    <Text style={s.courseCode}>ENROLLED COURSE</Text>
                    <Text style={s.courseName}>
                      {selectedCourse ? selectedCourse.name : 'Not selected'}
                    </Text>
                    {selectedCourse && (
                      <Text style={s.rowSub}>{selectedCourse.faculty}</Text>
                    )}
                  </View>
                </View>
              </Card>
              <Card>
                <SettingRow
                  glyph="◫"
                  label="Change Course"
                  sub="Switch your enrolled programme"
                  onPress={() => setShowCourseSelection(true)}
                  right={<Text style={s.arrow}>›</Text>}
                  last
                />
              </Card>
              {academicInfo && (
                <Card>
                  <SettingRow
                    glyph="◉"
                    label="Current Year"
                    sub={`Year ${academicInfo.currentYear} of ${academicInfo.course.duration}`}
                    right={<Text style={s.metaValue}>{academicInfo.currentYear}</Text>}
                  />
                </Card>
              )}
              {academicInfo && (
                <Card>
                  <SettingRow
                    glyph="◈"
                    label="Current Period"
                    sub={`${academicInfo.currentPeriod} - Current`}
                    right={<Text style={s.metaValue}>{academicInfo.currentPeriod}</Text>}
                  />
                </Card>
              )}
              {academicInfo && academicInfo.selectedGroup && (
                <Card>
                  <SettingRow
                    glyph="◊"
                    label="Group"
                    sub={academicInfo.selectedGroup}
                    right={<Text style={s.metaValue}>{academicInfo.selectedGroup}</Text>}
                  />
                </Card>
              )}
            </View>
          </FadeIn>

          {/* Preferences */}
          <FadeIn delay={180}>
            <View style={s.section}>
              <SectionLabel text="◇ PREFERENCES" />
              <Card>
                <SettingRow
                  glyph="◉"
                  label="Push Notifications"
                  sub="Announcements and deadline alerts"
                  right={
                    <Switch
                      value={notificationsEnabled}
                      onValueChange={setNotificationsEnabled}
                      trackColor={{ false: '#1a1a1a', true: 'rgba(16,185,129,0.3)' }}
                      thumbColor={notificationsEnabled ? '#10b981' : '#3a3a3a'}
                      ios_backgroundColor="#1a1a1a"
                    />
                  }
                />
                <SettingRow
                  glyph="◈"
                  label="Dark Mode"
                  sub="Always on — it's non-negotiable"
                  last
                  right={
                    <Switch
                      value={darkMode}
                      onValueChange={setDarkMode}
                      trackColor={{ false: '#1a1a1a', true: 'rgba(16,185,129,0.3)' }}
                      thumbColor={darkMode ? '#10b981' : '#3a3a3a'}
                      ios_backgroundColor="#1a1a1a"
                    />
                  }
                />
              </Card>
            </View>
          </FadeIn>

          {/* App Management */}
          <FadeIn delay={260}>
            <View style={s.section}>
              <SectionLabel text="◈ APP MANAGEMENT" />
              <Card>
                <SettingRow
                  glyph="◇"
                  label="Reset Onboarding"
                  sub="Show course selection on next launch"
                  onPress={handleResetOnboarding}
                  right={<Text style={s.arrow}>›</Text>}
                />
                <SettingRow
                  glyph="◉"
                  label="Clear Cache"
                  sub="Free up local storage space"
                  onPress={() => {}}
                  right={<Text style={s.arrow}>›</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          {/* About */}
          <FadeIn delay={320}>
            <View style={s.section}>
              <SectionLabel text="◉ ABOUT" />
              <Card>
                <SettingRow
                  glyph="◇"
                  label="Version"
                  right={<Text style={s.metaValue}>1.0.0</Text>}
                />
                <SettingRow
                  glyph="◉"
                  label="Privacy Policy"
                  onPress={() => {}}
                  right={<Text style={s.arrow}>›</Text>}
                />
                <SettingRow
                  glyph="◈"
                  label="Terms of Service"
                  onPress={() => {}}
                  right={<Text style={s.arrow}>›</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          {/* Logout */}
          <FadeIn delay={380}>
            <View style={s.section}>
              <TouchableOpacity style={s.logoutBtn} onPress={handleLogout} activeOpacity={0.7}>
                <View style={s.logoutGlyph}>
                  <Text style={s.logoutGlyphText}>◧</Text>
                </View>
                <Text style={s.logoutLabel}>LOGOUT</Text>
                <Text style={s.logoutArrow}>›</Text>
              </TouchableOpacity>
            </View>
          </FadeIn>

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>

      <CourseSelectionScreen
        visible={showCourseSelection}
        onComplete={() => { setShowCourseSelection(false); loadUserData(); }}
        isInitialSetup={false}
      />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────


const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: { flex: 1 },
  grid: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0,
  },
  gridLine: {
    position: 'absolute', top: 0, bottom: 0, width: 1,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  topLine: {
    height: 1,
    marginHorizontal: 24,
    marginBottom: 12,
    backgroundColor: 'rgba(16,185,129,0.18)',
    boxShadow: '0 0 8px rgba(16,185,129,0.8)',
  },
  glowOrb: {
    position: 'absolute', bottom: -80, left: -60,
    width: 260, height: 260, borderRadius: 130,
    backgroundColor: 'rgba(16,185,129,0.05)', zIndex: 0,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },

  // Header
  header: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 2, marginBottom: 20,
  },
  badgeText: {
    fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5,
  },
  title: {
    fontSize: 52, fontWeight: '900', color: '#ffffff',
    letterSpacing: -1.5, marginBottom: 14,
  },
  titleLine: {
    width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12,
  },
  subtitle: {
    fontSize: 12, color: '#4a4a4a',
    letterSpacing: 1, textTransform: 'uppercase',
  },

  // Section
  section: {
    marginBottom: 28,
  },
  sectionLabelRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5,
  },
  sectionLabelLine: {
    flex: 1, height: 1, backgroundColor: 'rgba(16,185,129,0.1)',
  },

  // Card
  card: {
    backgroundColor: '#080808',
    borderRadius: 2, borderWidth: 1, borderColor: '#141414',
    overflow: 'hidden',
  },

  // Row
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 14, paddingHorizontal: 16, gap: 14,
  },
  rowBorder: {
    borderBottomWidth: 1, borderBottomColor: '#111111',
  },
  rowGlyph: {
    width: 34, height: 34, borderRadius: 2,
    backgroundColor: '#0f0f0f',
    borderWidth: 1, borderColor: '#1a1a1a',
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  rowGlyphDanger: {
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderColor: 'rgba(239,68,68,0.2)',
  },
  rowGlyphText: {
    fontSize: 16, color: '#10b981',
  },
  rowGlyphTextDanger: {
    color: '#ef4444',
  },
  rowContent: { flex: 1 },
  rowLabel: {
    fontSize: 14, fontWeight: '600', color: '#d0d0d0',
    marginBottom: 2,
  },
  rowLabelDanger: { color: '#ef4444' },
  rowSub: {
    fontSize: 11, color: '#3a3a3a',
    textTransform: 'uppercase', letterSpacing: 0.4,
  },
  rowRight: { flexShrink: 0 },
  arrow: {
    fontSize: 22, color: '#2a2a2a', fontWeight: '300',
  },
  metaValue: {
    fontSize: 12, color: '#3a3a3a',
    fontWeight: '600', letterSpacing: 0.5,
  },

  // Course card special
  courseCode: {
    fontSize: 9, color: '#10b981', fontWeight: '700',
    letterSpacing: 2, marginBottom: 4,
  },
  courseName: {
    fontSize: 15, fontWeight: '800', color: '#ffffff',
    marginBottom: 2, letterSpacing: -0.2,
  },

  // Logout
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#080808',
    borderRadius: 2, borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
    paddingVertical: 14, paddingHorizontal: 16, gap: 14,
  },
  logoutGlyph: {
    width: 34, height: 34, borderRadius: 2,
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  logoutGlyphText: {
    fontSize: 16, color: '#ef4444',
  },
  logoutLabel: {
    flex: 1, fontSize: 11, fontWeight: '800',
    color: '#ef4444', letterSpacing: 2,
  },
  logoutArrow: {
    fontSize: 22, color: 'rgba(239,68,68,0.4)', fontWeight: '300',
  },
});
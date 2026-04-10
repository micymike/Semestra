import { ClassRepCourseChangeModal } from '@/components/course-change/ClassRepCourseChangeModal';
import { StudentCourseChangeModal } from '@/components/course-change/StudentCourseChangeModal';
import { CourseSelectionScreen } from '@/components/onboarding/course-selection-screen';
import { AdminPanel } from '@/components/admin/AdminPanel';
import { ClassRepInviteModal } from '@/components/admin/ClassRepInviteModal';
import { useAuth } from '@/contexts/auth-context';
import { useOnboarding } from '@/contexts/onboarding-context';
import { AcademicConfigService } from '@/lib/academic-config-service';
import { storage } from '@/lib/storage';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View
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
  const { selectedCourse, academicInfo, switchCourse, completeOnboarding, userRole, refreshCourse, viewingPeriodId, setViewingPeriodId, needsAcademicSetup } = useOnboarding();
  const { signOut, user } = useAuth();
  const [showCourseSelection, setShowCourseSelection] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [darkMode, setDarkMode] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [periods, setPeriods] = useState<any[]>([]);
  const [promptVisible, setPromptVisible] = useState(false);
  const [promptTitle, setPromptTitle] = useState('');
  const [promptValue, setPromptValue] = useState('');
  const [promptCallback, setPromptCallback] = useState<(val: string) => void>(() => {});

  // Course-change modal state
  const [pendingCourseId, setPendingCourseId] = useState<string | null>(null);
  const [pendingCourseName, setPendingCourseName] = useState('');
  const [pendingJoiningYear, setPendingJoiningYear] = useState(new Date().getFullYear());
  const [showStudentChangeModal, setShowStudentChangeModal] = useState(false);
  const [showClassRepChangeModal, setShowClassRepChangeModal] = useState(false);

  // Admin panel state
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [showClassRepInvite, setShowClassRepInvite] = useState(false);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [selectedUnitName, setSelectedUnitName] = useState<string>('');

  // Selection Modal
  const [selectionVisible, setSelectionVisible] = useState(false);
  const [selectionTitle, setSelectionTitle] = useState('');
  const [selectionOptions, setSelectionOptions] = useState<{label: string, value: string}[]>([]);
  const [selectionCallback, setSelectionCallback] = useState<(val: string) => void>(() => {});

  React.useEffect(() => {
    if (academicInfo) {
      fetchPeriods();
    }
  }, [academicInfo]);

  const fetchPeriods = async () => {
    if (!academicInfo) return;
    const all = await AcademicConfigService.getAllAcademicPeriods(
      academicInfo.course.id,
      academicInfo.joiningYear
    );
    setPeriods(all || []);
  };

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

  // Called when the course-selection screen picks a course
  // We intercept here and show the appropriate role-aware warning modal
  const handleCourseSelected = (courseId: string, courseName: string, joiningYear: number) => {
    setShowCourseSelection(false);
    setPendingCourseId(courseId);
    setPendingCourseName(courseName);
    setPendingJoiningYear(joiningYear);
    if (userRole === 'class_rep') {
      setShowClassRepChangeModal(true);
    } else {
      setShowStudentChangeModal(true);
    }
  };

  // Final confirmation — runs the actual course change
  const handleCourseChangeConfirm = async () => {
    if (!pendingCourseId) return;
    setIsProcessing(true);
    const result = await switchCourse(pendingCourseId, pendingJoiningYear);
    setIsProcessing(false);
    setShowStudentChangeModal(false);
    setShowClassRepChangeModal(false);
    setPendingCourseId(null);
    if (result.success) {
      Alert.alert('Course Changed', 'Your course has been updated. Please complete academic setup for your new course.');
    } else {
      Alert.alert('Error', result.error || 'Course change failed. Please try again.');
    }
  };

  const handleCourseChangeCancel = () => {
    setShowStudentChangeModal(false);
    setShowClassRepChangeModal(false);
    setPendingCourseId(null);
  };

  const handleUpdateCohortYear = () => {
    if (!academicInfo || !user) return;
    const nextYear = academicInfo.currentYear + 1;
    
    Alert.alert(
      'Promote Cohort',
      `This will move ALL students in the ${academicInfo.joiningYear} cohort to Year ${nextYear}. Are you sure?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Proceed', 
          onPress: async () => {
            setIsProcessing(true);
            try {
              const success = await AcademicConfigService.updateCohortCurrentYear(
                academicInfo.course.id, 
                academicInfo.joiningYear, 
                nextYear
              );
              setIsProcessing(false);
              if (success) {
                Alert.alert('Success', `Cohort promoted to Year ${nextYear}`);
                refreshCourse();
              } else {
                Alert.alert('Error', 'Failed to update cohort. Check your permissions.');
              }
            } catch (err) {
              setIsProcessing(false);
              Alert.alert('Error', 'An unexpected error occurred.');
            }
          }
        }
      ]
    );
  };

  const showPrompt = (title: string, callback: (val: string) => void) => {
    setPromptTitle(title);
    setPromptValue('');
    setPromptCallback(() => callback);
    setPromptVisible(true);
  };

  const showSelection = (title: string, options: {label: string, value: string}[], callback: (val: string) => void) => {
    setSelectionTitle(title);
    setSelectionOptions(options);
    setSelectionCallback(() => callback);
    setSelectionVisible(true);
  };

  const handleCreatePeriod = () => {
    if (!academicInfo || !user) return;
    
    const options = [
      { label: 'Semester 1', value: 'Semester 1' },
      { label: 'Semester 2', value: 'Semester 2' }
    ];

    Alert.alert(
      'Careful!',
      'Moving to a new period has major repercussions:\n\n1. All students in this cohort will be migrated instantly.\n2. The current active period will be archived.\n3. Existing unit channels may become secondary or read-only.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'I Understand', 
          onPress: () => {
            showSelection('New Academic Period', options, async (name) => {
              if (!name) return;
              setIsProcessing(true);
              try {
                const slug = name.toLowerCase().replace(/\s+/g, '-');
                const sequence = name.includes('2') ? 2 : 1;
                
                const period = await AcademicConfigService.createAcademicPeriod(
                  academicInfo.course.id,
                  academicInfo.joiningYear,
                  name,
                  slug,
                  sequence,
                  user.id
                );
                
                if (period) {
                  // Migration & Archiving logic
                  await AcademicConfigService.archiveOtherActivePeriods(
                    academicInfo.course.id,
                    academicInfo.joiningYear,
                    period.id
                  );
                  await AcademicConfigService.updateCohortCurrentPeriod(
                    academicInfo.course.id,
                    academicInfo.joiningYear,
                    period.id
                  );
                  
                  setIsProcessing(false);
                  Alert.alert('Success', `Cohort migrated to ${name}. Old periods archived.`);
                  refreshCourse();
                } else {
                  setIsProcessing(false);
                  Alert.alert('Error', 'Failed to create period.');
                }
              } catch (err) {
                setIsProcessing(false);
                Alert.alert('Error', 'Failed to migrate cohort.');
              }
            });
          }
        }
      ]
    );
  };

  const handleCreateGroup = () => {
    if (!academicInfo) return;
    
    showPrompt('Create New Group', async (name) => {
      if (!name) return;
      setIsProcessing(true);
      try {
        const success = await AcademicConfigService.updateCohortGroupName(
          academicInfo.course.id,
          academicInfo.joiningYear,
          academicInfo.selectedGroup,
          name
        );
        setIsProcessing(false);
        if (success) {
          Alert.alert('Success', `New group "${name}" created and cohort reassigned.`);
          refreshCourse();
        }
      } catch (err) {
        setIsProcessing(false);
        Alert.alert('Error', 'Failed to create group.');
      }
    });
  };

  const handleOpenAdminPanel = () => {
    // For demo purposes, using a mock unit ID and name
    // In real implementation, this would come from selected unit context
    setSelectedUnitId('mock-unit-id');
    setSelectedUnitName('Current Unit');
    setShowAdminPanel(true);
  };

  const handleOpenClassRepInvite = () => {
    // For demo purposes, using a mock unit ID and name
    // In real implementation, this would come from selected unit context
    setSelectedUnitId('mock-unit-id');
    setSelectedUnitName('Current Unit');
    setShowClassRepInvite(true);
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
                    onPress={userRole === 'class_rep' || userRole === 'admin' ? handleUpdateCohortYear : undefined}
                    right={userRole === 'class_rep' || userRole === 'admin' ? <Text style={s.arrow}>›</Text> : <Text style={s.metaValue}>{academicInfo.currentYear}</Text>}
                  />
                  <SettingRow
                    glyph="◈"
                    label="Current Period"
                    sub={`${academicInfo.currentPeriod} - Current`}
                    onPress={userRole === 'class_rep' || userRole === 'admin' ? handleCreatePeriod : undefined}
                    right={userRole === 'class_rep' || userRole === 'admin' ? <Text style={s.arrow}>›</Text> : <Text style={s.metaValue}>{academicInfo.currentPeriod}</Text>}
                  />
                  {academicInfo.selectedGroup && (
                    <SettingRow
                      glyph="◊"
                      label="Group"
                      sub={academicInfo.selectedGroup}
                      onPress={userRole === 'admin' || userRole === 'class_rep' ? handleCreateGroup : undefined}
                      right={userRole === 'admin' || userRole === 'class_rep' ? <Text style={s.arrow}>›</Text> : <Text style={s.metaValue}>{academicInfo.selectedGroup}</Text>}
                      last
                    />
                  )}
                </Card>
              )}
            </View>
          </FadeIn>
          {/* Archives */}
          <FadeIn delay={140}>
            <View style={s.section}>
              <SectionLabel text="◈ HISTORICAL ARCHIVES" />
              <Card>
                <SettingRow
                  glyph="◈"
                  label="Currently Viewing"
                  sub={viewingPeriodId ? periods.find(p => p.id === viewingPeriodId)?.name || 'Archive' : 'Current Semester'}
                  right={viewingPeriodId && (
                    <TouchableOpacity 
                      style={s.exitArchivePill} 
                      onPress={() => setViewingPeriodId(null)}
                    >
                      <Text style={s.exitArchiveText}>RESET TO CURRENT</Text>
                    </TouchableOpacity>
                  )}
                />
              </Card>
              <Text style={s.archiveHint}>Select a previous period to view historical units and resources</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizontalPeriods}>
                {periods.map((p) => (
                  <TouchableOpacity 
                    key={p.id}
                    style={[
                      s.periodCard,
                      viewingPeriodId === p.id && s.periodCardActive,
                      !viewingPeriodId && p.is_active && s.periodCardActive
                    ]}
                    onPress={() => setViewingPeriodId(p.is_active ? null : p.id)}
                  >
                    <Text style={s.periodYear}>JOINING {academicInfo?.joiningYear}</Text>
                    <Text style={[
                      s.periodName,
                      (viewingPeriodId === p.id || (!viewingPeriodId && p.is_active)) && s.periodNameActive
                    ]}>
                      {p.name}
                    </Text>
                    {p.is_active && <View style={s.activeIndicator} />}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </FadeIn>

          {/* Role Based Management */}
          {(userRole === 'class_rep' || userRole === 'admin') && (
            <FadeIn delay={220}>
              <View style={s.section}>
                <SectionLabel text={userRole === 'class_rep' ? '◈ CLASS REP CONTROLS' : '◧ ADMIN CONTROLS'} />
                <Card>
                  {userRole === 'class_rep' && (
                    <>
                      <SettingRow
                        glyph="👥"
                        label="Invite Class Members"
                        sub="Generate invite codes for classmates"
                        onPress={handleOpenClassRepInvite}
                        right={<Text style={s.arrow}>›</Text>}
                      />
                      <SettingRow
                        glyph="⚙️"
                        label="Manage Unit Members"
                        sub="Assign roles and manage access"
                        onPress={handleOpenAdminPanel}
                        right={<Text style={s.arrow}>›</Text>}
                      />
                      <SettingRow
                        glyph="⇑"
                        label="Promote Cohort"
                        sub="Advance entire class to next Year"
                        onPress={handleUpdateCohortYear}
                        right={<Text style={s.arrow}>›</Text>}
                      />
                      <SettingRow
                        glyph="+"
                        label="New Period"
                        sub="Create next semester/term"
                        onPress={handleCreatePeriod}
                        right={<Text style={s.arrow}>›</Text>}
                      />
                      <SettingRow
                        glyph="▼"
                        label="Archive Current"
                        sub="Mark current period as completed"
                        onPress={() => {}}
                        right={<Text style={s.arrow}>›</Text>}
                        last={userRole === 'class_rep'}
                      />
                    </>
                  )}
                  {userRole === 'admin' && (
                    <>
                      <SettingRow
                        glyph="⚙️"
                        label="Admin Panel"
                        sub="Full administrative controls"
                        onPress={handleOpenAdminPanel}
                        right={<Text style={s.arrow}>›</Text>}
                      />
                      <SettingRow
                        glyph="◫"
                        label="Manage Groups"
                        sub="Create subsets (Group A, B...)"
                        onPress={handleCreateGroup}
                        right={<Text style={s.arrow}>›</Text>}
                        last
                      />
                    </>
                  )}
                </Card>
              </View>
            </FadeIn>
          )}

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
        onComplete={() => setShowCourseSelection(false)}
        onCourseSelected={(courseId, courseName, joiningYear) => {
          handleCourseSelected(courseId, courseName, joiningYear);
        }}
        isInitialSetup={false}
      />

      {/* Course change warning modals */}
      <StudentCourseChangeModal
        visible={showStudentChangeModal}
        currentCourseName={selectedCourse?.name || ''}
        newCourseName={pendingCourseName}
        isLoading={isProcessing}
        onConfirm={handleCourseChangeConfirm}
        onCancel={handleCourseChangeCancel}
      />

      <ClassRepCourseChangeModal
        visible={showClassRepChangeModal}
        currentCourseName={selectedCourse?.name || ''}
        newCourseName={pendingCourseName}
        isLoading={isProcessing}
        onConfirm={handleCourseChangeConfirm}
        onCancel={handleCourseChangeCancel}
      />

      <Modal
        visible={promptVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPromptVisible(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.promptCard}>
            <Text style={s.promptTitle}>{promptTitle}</Text>
            <TextInput
              style={s.promptInput}
              value={promptValue}
              onChangeText={setPromptValue}
              placeholder="Enter name..."
              placeholderTextColor="#333"
              autoFocus
            />
            <View style={s.promptActions}>
              <TouchableOpacity 
                style={s.promptBtn} 
                onPress={() => setPromptVisible(false)}
              >
                <Text style={s.promptBtnText}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[s.promptBtn, s.promptBtnAction]} 
                onPress={() => {
                  setPromptVisible(false);
                  promptCallback(promptValue);
                }}
              >
                <Text style={s.promptBtnTextAction}>CREATE</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Selection Modal (Dropdown Alternative) */}
      <Modal
        visible={selectionVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectionVisible(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.promptCard}>
            <Text style={s.promptTitle}>{selectionTitle}</Text>
            <View style={{ gap: 12, marginBottom: 20 }}>
              {selectionOptions.map((opt) => (
                <TouchableOpacity 
                  key={opt.value}
                  style={s.selectOption}
                  onPress={() => {
                    setSelectionVisible(false);
                    selectionCallback(opt.value);
                  }}
                >
                  <Text style={s.selectOptionText}>{opt.label}</Text>
                  <Text style={s.selectOptionArrow}>›</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity 
              style={[s.promptBtn, { alignSelf: 'center' }]} 
              onPress={() => setSelectionVisible(false)}
            >
              <Text style={s.promptBtnText}>CANCEL</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Admin Panel */}
      <AdminPanel
        visible={showAdminPanel}
        onClose={() => setShowAdminPanel(false)}
        unitId={selectedUnitId}
        unitName={selectedUnitName}
      />

      {/* Class Rep Invite Modal */}
      <ClassRepInviteModal
        visible={showClassRepInvite}
        onClose={() => setShowClassRepInvite(false)}
        unitId={selectedUnitId}
        unitName={selectedUnitName}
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

  // Archives
  exitArchivePill: {
    paddingHorizontal: 10, paddingVertical: 4,
    backgroundColor: '#000', borderWidth: 1, borderColor: '#10b981',
    borderRadius: 2,
  },
  exitArchiveText: { fontSize: 8, color: '#10b981', fontWeight: '800' },
  archiveHint: { fontSize: 10, color: '#333', marginTop: 10, marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 },
  horizontalPeriods: { flexDirection: 'row', paddingBottom: 10 },
  periodCard: {
    width: 140, padding: 16, backgroundColor: '#080808',
    borderWidth: 1, borderColor: '#141414', borderRadius: 2,
    marginRight: 10,
  },
  periodCardActive: { borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.04)' },
  periodYear: { fontSize: 8, color: '#333', fontWeight: '800', marginBottom: 4 },
  periodName: { fontSize: 13, fontWeight: '700', color: '#444' },
  periodNameActive: { color: '#ffffff' },
  activeIndicator: { 
    position: 'absolute', top: 12, right: 12,
    width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981'
  },

  // Modal / Prompt
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.85)',
    alignItems: 'center', justifyContent: 'center',
    padding: 24,
  },
  promptCard: {
    width: '100%', maxWidth: 400,
    backgroundColor: '#080808',
    borderWidth: 1, borderColor: '#1a1a1a',
    borderRadius: 2, padding: 24,
  },
  promptTitle: {
    fontSize: 16, fontWeight: '800', color: '#ffffff',
    letterSpacing: 1, marginBottom: 20, textTransform: 'uppercase',
  },
  promptInput: {
    backgroundColor: '#000',
    borderWidth: 1, borderColor: '#111',
    borderRadius: 2, padding: 14,
    color: '#ffffff', fontSize: 14,
    marginBottom: 24,
  },
  promptActions: {
    flexDirection: 'row', justifyContent: 'flex-end', gap: 16,
  },
  promptBtn: {
    paddingVertical: 10, paddingHorizontal: 16,
  },
  promptBtnAction: {
    backgroundColor: '#10b981',
    borderRadius: 2,
  },
  promptBtnText: {
    fontSize: 11, fontWeight: '700', color: '#4a4a4a', letterSpacing: 1,
  },
  promptBtnTextAction: {
    fontSize: 11, fontWeight: '800', color: '#000', letterSpacing: 1,
  },

  // Selection
  selectOption: {
    backgroundColor: '#000',
    borderWidth: 1, borderColor: '#111',
    borderRadius: 2, padding: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  selectOptionText: {
    fontSize: 14, fontWeight: '600', color: '#ffffff',
  },
  selectOptionArrow: {
    fontSize: 18, color: '#10b981',
  },
});

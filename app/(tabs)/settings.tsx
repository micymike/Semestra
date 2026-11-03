import { AdminPanel } from '@/components/admin/AdminPanel';
import { ClassRepInviteModal } from '@/components/admin/ClassRepInviteModal';
import { ClassRepManagement } from '@/components/admin/ClassRepManagement';
import { ManageSemestersModal } from '@/components/settings/manage-semesters-modal';
import { ClassMembersModal } from '@/components/class-members-modal';
import { StudentJoinModal } from '@/components/admin/StudentJoinModal';
import { useAuth } from '@/contexts/auth-context';
import { ArchiveModeService } from '@/lib/archive-mode-service';
import HomeDataService from '@/lib/home-data-service';
import { InviteCodeService } from '@/lib/invite-code-service';
import { SemesterArchiveService, SemesterStatus } from '@/lib/semester-archive-service';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useState, useEffect, useCallback } from 'react';
import { Animated, Dimensions, Modal, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { log, warn, error } from '@/lib/logger';
import { Image } from 'expo-image';
import { useFocusEffect } from '@react-navigation/native';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useTheme, type Theme } from '@/contexts/theme-context';
import { useActiveCourse } from '@/contexts/active-course-context';
import { presentCustomerCenter, restorePurchases } from '@/lib/revenuecat-service';

const { width } = Dimensions.get('window');

// ─── Reusable row components ───────────────────────────────────────────────────

function SectionLabel({ text }: { text: string }) {
  const { palette } = useTheme();
  return (
    <View style={s.sectionLabelRow}>
      <Text style={[s.sectionLabel, { color: palette.primary }]}>{text}</Text>
      <View style={[s.sectionLabelLine, { backgroundColor: palette.border }]} />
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
  const { palette } = useTheme();
  return (
    <Wrapper
      style={[s.row, !last && [s.rowBorder, { borderBottomColor: palette.border }]]}
      onPress={onPress}
      activeOpacity={0.65}
    >
      <View style={[s.rowGlyph, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }, danger && s.rowGlyphDanger]}>
        <Text style={[s.rowGlyphText, { color: palette.primary }, danger && s.rowGlyphTextDanger]}>{glyph}</Text>
      </View>
      <View style={s.rowContent}>
        <Text style={[s.rowLabel, { color: palette.text }, danger && s.rowLabelDanger]}>{label}</Text>
        {sub && <Text style={[s.rowSub, { color: palette.muted }]}>{sub}</Text>}
      </View>
      {right && <View style={s.rowRight}>{right}</View>}
    </Wrapper>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const { palette } = useTheme();
  return <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>{children}</View>;
}

function AppearancePicker() {
  const { theme, setTheme, palette, isDark } = useTheme();
  const options: { key: Theme; label: string }[] = [
    { key: 'light', label: 'White' },
    { key: 'dark', label: 'Black' },
    { key: 'system', label: 'Auto' },
  ];
  return (
    <View style={s.appearanceRow}>
      {options.map((o) => {
        const active = theme === o.key;
        return (
          <TouchableOpacity
            key={o.key}
            onPress={() => setTheme(o.key)}
            activeOpacity={0.7}
            style={[s.appearanceChip, { backgroundColor: palette.card, borderColor: active ? palette.tintBorder : palette.border }, active && { backgroundColor: palette.primarySoft }]}
          >
            <Text style={[s.appearanceChipText, { color: palette.muted }, active && { color: isDark ? palette.primary : '#0F766E' }]}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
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
  const { signOut, user, role: userRole } = useAuth();
  const { palette, isDark } = useTheme();
  const { activeClassId, setActiveClass, refresh: refreshActiveCourses } = useActiveCourse();
  const router = useRouter();
  const isGuest = !user;
  const entitlements = useEntitlements(user?.id);
  
  // Class enrollment state
  const [enrolledClass, setEnrolledClass] = useState<any>(null);
  const [viewingPeriodId, setViewingPeriodId] = useState<string | null>(null);
  const [enrollmentCounts, setEnrollmentCounts] = useState<Record<string, number>>({});
  const [semesterStatus, setSemesterStatus] = useState<SemesterStatus | null>(null);
  const [isArchivingSemester, setIsArchivingSemester] = useState(false);
  const [isCreatingSemester, setIsCreatingSemester] = useState(false);
  const [isManageSemestersOpen, setIsManageSemestersOpen] = useState(false);
  /** Re-fetch the semester card state after the manager mutates something. */
  const reloadSemesterStatus = useCallback(async () => {
    if (!user?.id) return;
    try {
      if (userRole === 'class_rep' && enrolledClass?.id) {
        setSemesterStatus(await SemesterArchiveService.getSemesterStatus(enrolledClass.id));
      }
    } catch (e) {
      error('[Settings] semester status reload failed:', e);
    }
  }, [user?.id, userRole, enrolledClass?.id]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  // Load class enrollment on mount
  React.useEffect(() => {
    if (user?.id) {
      loadClassEnrollment();
      loadAvatarUrl();
      loadReferralInfo();
      // Load notification preference
      storage.getData(`NOTIF_PREF_${user.id}`).then((val) => {
        setNotificationsEnabled(val !== 'off');
      });
    }
  }, [user]);

  const loadReferralInfo = async () => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('referral_code, referral_count, referral_reward_paid')
        .eq('id', user.id)
        .maybeSingle();

      if (error || !data) return;

      if (data.referral_code) {
        setReferralCode(data.referral_code);
      } else {
        // Generate a referral code from user ID
        const code = 'SEM-' + user.id.substring(0, 6).toUpperCase();
        const { error: updateError } = await supabase
          .from('users')
          .update({ referral_code: code })
          .eq('id', user.id);
        if (!updateError) setReferralCode(code);
      }

      setReferralCount(data.referral_count || 0);
      setReferralRewardPaid(data.referral_reward_paid || false);
    } catch {
      // Non-critical
    }
  };


  const loadAvatarUrl = async () => {
    try {
      const { data } = await supabase
        .from('users')
        .select('avatar_url')
        .eq('id', user.id)
        .maybeSingle();
      if (data?.avatar_url) {
        setAvatarUrl(data.avatar_url);
      }
    } catch {
      // Non-critical — silently ignore
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      if (user?.id) {
        loadAvatarUrl();
      }
    }, [user?.id])
  );

  const loadClassEnrollment = async () => {
    try {
      // Check if user is a class rep first
      const { data: userData } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();



      if (userData?.role === 'class_rep') {
        // For class reps, get classes they're enrolled/assigned to through class_enrollments
        const { data: enrollmentData, error: enrollmentError } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .eq('user_id', user.id)
          .eq('is_active', true);
        
        log('[Settings] Class rep enrollment result:', { enrollmentData, enrollmentError });

        if (enrollmentError) {
          error('[Settings] Class rep enrollment query failed:', enrollmentError);
          setEnrolledClass(null); // Clear state on enrollment error
        } else if (enrollmentData && enrollmentData.length > 0) {
          // Get all class details for the enrolled classes
          const classIds = enrollmentData.map(e => e.class_id);
          const { data: classesData, error: classesError } = await supabase
            .from('classes')
            .select('id, course_name, name, code, faculty')
            .in('id', classIds);
          
          log('[Settings] Classes data query result:', { classesData, classesError });
          
          if (classesError) {
            error('[Settings] Classes data query failed:', classesError);
            setEnrolledClass(null); // Clear state on class data error
          } else if (classesData && classesData.length > 0) {
            // Fetch enrollment counts for each class
            const counts: Record<string, number> = {};
            for (const classData of classesData) {
              const { count, error: countError } = await supabase
                .from('class_enrollments')
                .select('*', { count: 'exact', head: true })
                .eq('class_id', classData.id)
                .eq('is_active', true);
              
              if (!countError && count !== null) {
                counts[classData.id] = count;
              }
            }
            setEnrollmentCounts(counts);
            
            setEnrolledClass({
              id: classesData[0].id,
              code: classesData[0].code,
              name: classesData[0].name,
              course_name: classesData[0].course_name,
              faculty: classesData[0].faculty || classesData[0].course_name || 'General Studies',
              allClasses: classesData // Store all enrolled classes for display
            });
            setSemesterStatus(await SemesterArchiveService.getSemesterStatus(classesData[0].id));
          } else {
            warn('[Settings] Classes not found for enrollments:', classIds);
            setEnrolledClass(null);
            setSemesterStatus(null);
          }
        } else {
          warn('[Settings] Class rep not enrolled in any class:', user.id);
          setEnrolledClass(null);
          setSemesterStatus(null);
        }
      } else {
        // For students, use the existing method
        const classData = await InviteCodeService.getUserClassEnrollments(user.id);
        setEnrolledClass(classData);
        setSemesterStatus(classData?.id ? await SemesterArchiveService.getSemesterStatus(classData.id) : null);
      }
    } catch (error) {
      error('Error loading class enrollment:', error);
    }
  };

  // Check if user is the super admin via database role
  const isSuperAdmin = userRole === 'super_admin';

  // Payments kill switch (super admin only)
  const [paymentsLive, setPaymentsLive] = useState<boolean | null>(null);
  const [togglingPayments, setTogglingPayments] = useState(false);

  const loadPaymentSettings = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch(`${BACKEND_URL}/payment/admin/settings`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.paymentsEnabled === 'boolean') setPaymentsLive(data.paymentsEnabled);
        return;
      }
      const detail = await res.json().catch(() => null);
      warn('Payment settings unavailable:', detail?.message || res.status);
      Alert.alert(
        'Payments settings unavailable',
        detail?.message || 'Could not load the payments switch. Please try again later.',
      );
    } catch (e) {
      warn('Failed to load payment settings', e);
      // Non-blocking: worst case the switch shows nothing until refocus.
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadPaymentSettings();
  }, [loadPaymentSettings]);

  const togglePayments = async (value: boolean) => {
    if (togglingPayments) return;
    setTogglingPayments(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Not signed in');
      const res = await fetch(`${BACKEND_URL}/payment/admin/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ paymentsEnabled: value }),
      });
      if (!res.ok) {
        const detail = await res.json().catch(() => null);
        throw new Error(detail?.message || `HTTP ${res.status}`);
      }
      setPaymentsLive(value);
      Alert.alert(
        value ? 'Payments are LIVE' : 'Payments disabled',
        value
          ? 'Students can purchase plans again.'
          : 'New purchases are blocked and the paywall shows a "coming soon" state. Existing subscriptions and payment confirmations still work.',
      );
    } catch (e: any) {
      warn('Failed to toggle payments', e);
      Alert.alert('Could not update', e?.message || 'Please try again.');
    } finally {
      setTogglingPayments(false);
    }
  };

  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [periods, setPeriods] = useState<any[]>([]);
  const [promptVisible, setPromptVisible] = useState(false);
  const [promptTitle, setPromptTitle] = useState('');
  const [promptValue, setPromptValue] = useState('');
  const [promptCallback, setPromptCallback] = useState<(val: string) => void>(() => {});

  // Admin panel state
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [showStudentJoin, setShowStudentJoin] = useState(false);
  const [showClassRepManagement, setShowClassRepManagement] = useState(false);
  const [showClassRepInvite, setShowClassRepInvite] = useState(false);
  const [showClassMembers, setShowClassMembers] = useState(false);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [selectedUnitName, setSelectedUnitName] = useState<string>('');

  // Referral state
  const [referralCode, setReferralCode] = useState<string>('');
  const [referralCount, setReferralCount] = useState<number>(0);
  const [referralRewardPaid, setReferralRewardPaid] = useState<boolean>(false);

  // Selection Modal
  const [selectionVisible, setSelectionVisible] = useState(false);
  const [selectionTitle, setSelectionTitle] = useState('');
  const [selectionOptions, setSelectionOptions] = useState<{label: string, value: string}[]>([]);
  const [selectionCallback, setSelectionCallback] = useState<(val: string) => void>(() => {});

  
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

  const handleOpenAdminPanel = () => {
    if (!enrolledClass) {
      Alert.alert('No Class', 'You are not enrolled in any class yet.');
      return;
    }
    
    setSelectedUnitId(enrolledClass.id);
    setSelectedUnitName(enrolledClass.name);
    setShowAdminPanel(true);
  };

  
  const handleOpenStudentJoin = () => {
    setShowStudentJoin(true);
  };

  const handleOpenClassRepManagement = () => {
    setShowClassRepManagement(true);
  };

  const handleOpenClassRepInvite = () => {
    setShowClassRepInvite(true);
  };

  const handleOpenClassMembers = () => {
    if (!enrolledClass) return;
    setSelectedUnitId(enrolledClass.id);
    setSelectedUnitName(enrolledClass.name);
    setShowClassMembers(true);
  };

  const handleArchiveSemester = () => {
    if (!user?.id || !enrolledClass?.id || !semesterStatus?.activePeriod) {
      Alert.alert('No Active Semester', 'There is no active semester to archive right now.');
      return;
    }

    Alert.alert(
      'End Current Semester?',
      `Archive "${semesterStatus.activePeriod.name}" and move the class into the long holiday state? Current units will become inactive, but class membership stays intact.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Archive Semester',
          style: 'destructive',
          onPress: async () => {
            setIsArchivingSemester(true);
            const result = await SemesterArchiveService.archiveCurrentSemester(enrolledClass.id, user.id);
            setIsArchivingSemester(false);

            if (!result.success) {
              Alert.alert('Archive Failed', result.error || 'Could not archive the semester.');
              return;
            }

            await HomeDataService.clearUserCache(user.id);
            await storage.saveData('USER_UNITS', null);
            await storage.saveData('ACADEMIC_INFO', null);
            await loadClassEnrollment();
            Alert.alert(
              'Semester Archived',
              `${result.archivedPeriodName || 'The semester'} has ended. Students will see the long holiday state until the next semester is created.`,
            );
          },
        },
      ],
    );
  };

  const handleEnterArchiveMode = async (period: { id: string; name: string }) => {
    if (!enrolledClass?.id) return;

    await ArchiveModeService.enter({
      periodId: period.id,
      periodName: period.name,
      classId: enrolledClass.id,
    });

    if (user?.id) await HomeDataService.clearUserCache(user.id);
    await storage.saveData('USER_UNITS', null);
    router.push('/(tabs)/unit-dashboard');
  };

  const handleCreateNewSemester = () => {
    if (!user?.id || !enrolledClass?.id) return;

    const hasActive = !!semesterStatus?.activePeriod;
    Alert.alert(
      'Create New Semester?',
      hasActive
        ? `The current semester "${semesterStatus?.activePeriod?.name}" will be archived automatically, then the next semester will open. Students will NOT be notified during this transition — you can add units first and notify them later.`
        : 'The next semester will be created for this class. You can then add units before students see it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create',
          onPress: async () => {
            setIsCreatingSemester(true);
            const result = await SemesterArchiveService.createNextSemester(enrolledClass.id, user.id);
            setIsCreatingSemester(false);

            if (!result.success) {
              Alert.alert('Could Not Create Semester', result.error || 'Failed to create the next semester.');
              return;
            }

            await HomeDataService.clearUserCache(user.id);
            await storage.saveData('USER_UNITS', null);
            await storage.saveData('ACADEMIC_INFO', null);
            await loadClassEnrollment();
            Alert.alert(
              'New Semester Created',
              `${result.period?.name || 'The new semester'} is open. You can now add units for it.`,
              [
                {
                  text: 'Add Units',
                  onPress: () => router.push('/unit/create-unit'),
                },
                { text: 'Later', style: 'cancel' },
              ],
            );
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: palette.bg }]}>
      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={s.glowOrb} pointerEvents="none" />

      <LinearGradient colors={isDark ? ['#060D0C', '#0B1A17', '#060D0C'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
        >
          <FadeIn delay={0}>
            <View style={s.header}>
              <View style={[s.badge, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                <Text style={[s.badgeText, { color: palette.primary }]}>◧ CONFIG</Text>
              </View>
              <Text style={[s.title, { color: palette.text }]}>{isGuest ? 'Explore.' : 'Settings.'}</Text>
              <View style={[s.titleLine, { backgroundColor: palette.primary }]} />
              <Text style={[s.subtitle, { color: palette.muted }]}>
                {isGuest ? 'Browse the app and sign in when you need personal tools' : 'Manage your academic profile'}
              </Text>
            </View>
          </FadeIn>

          {isGuest && (
            <FadeIn delay={80}>
              <Card>
                <View style={s.guestCard}>
                  <Text style={[s.guestTitle, { color: palette.text }]}>Guest mode is open</Text>
                  <Text style={[s.guestSub, { color: palette.muted }]}>
                    You can explore the app freely. Sign in to download notes, upload files, sync progress, and use personalized study tools.
                  </Text>
                  <TouchableOpacity
                    style={s.guestButton}
                    onPress={() => router.push('/auth')}
                  >
                    <Text style={s.guestButtonText}>Sign in</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            </FadeIn>
          )}

          <FadeIn delay={100}>
            <View style={s.section}>
              <SectionLabel text="◉ PROFILE" />
              <Card>
                <SettingRow
                  glyph="👤"
                  label={user?.user_metadata?.full_name || 'Your Name'}
                  sub={user?.email || ''}
                  onPress={() => router.push('/profile-edit')}
                  right={
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {avatarUrl && (
                        <Image
                          source={avatarUrl}
                          style={{ width: 32, height: 32, borderRadius: 16, marginRight: 8 }}
                          contentFit="cover"
                        />
                      )}
                      <Text style={s.arrow}>›</Text>
                    </View>
                  }
                />
              </Card>
              <Card>
                <View style={[s.row, s.rowBorder]}>
                  <View style={s.rowGlyph}>
                    <Text style={s.rowGlyphText}>◈</Text>
                  </View>
                  <View style={s.rowContent}>
                    <Text style={s.courseCode}>ENROLLED CLASS</Text>
                    <Text style={s.courseName}>
                      {enrolledClass ? enrolledClass.name : 'Not enrolled'}
                    </Text>
                    {enrolledClass && (
                      <Text style={s.rowSub}>{enrolledClass.course_name}</Text>
                    )}
                  </View>
                </View>
              </Card>
              <Card>
                <SettingRow
                  glyph="🔗"
                  label="Join Course"
                  sub="Use an invite code to join a course"
                  onPress={handleOpenStudentJoin}
                  right={<Text style={s.arrow}>›</Text>}
                  last
                />
              </Card>
              {!isGuest && userRole === 'class_rep' && enrolledClass && (
                <Card>
                  <SettingRow
                    glyph="👥"
                    label="View My Class Members"
                    sub="See all enrolled students and their emails"
                    onPress={handleOpenClassMembers}
                    right={<Text style={s.arrow}>›</Text>}
                    last
                  />
                </Card>
              )}
              </View>
          </FadeIn>

          <FadeIn delay={130}>
            <View style={s.section}>
              <SectionLabel text="💎 SUBSCRIPTION" />
              <Card>
                <SettingRow
                  glyph="✨"
                  label={entitlements.isPremium ? 'Premium' : entitlements.isPro ? 'Pro' : 'Free Plan'}
                  sub={entitlements.isPremium ? 'All features unlocked' : entitlements.isPro ? 'Pro features active' : 'Upgrade to unlock more'}
                  // TEMPORARILY DISABLED — legal review in progress
                  // onPress={() => router.push('/pricing')}
                  right={<Text style={s.arrow}>{entitlements.isFree ? '↑' : '›'}</Text>}
                />
                {entitlements.isFree && (
                  <SettingRow
                    glyph="🚀"
                    label="Upgrade Now"
                    sub="Pro from KES 250/mo · Premium from KES 500/mo"
                    // TEMPORARILY DISABLED — legal review in progress
                    // onPress={() => router.push('/pricing')}
                    last
                  />
                )}
                {(entitlements.isPro || entitlements.isPremium) && (
                  <SettingRow
                    glyph="⚙️"
                    label="Manage Subscription"
                    sub="Cancel, restore, or change plan"
                    // TEMPORARILY DISABLED — legal review in progress
                    // onPress={() => presentCustomerCenter()}
                    last
                  />
                )}
                <SettingRow
                  glyph="↻"
                  label="Restore Purchases"
                  sub="Re-sync past subscriptions"
                  onPress={async () => {
                    try {
                      await restorePurchases();
                      Alert.alert('Restored', 'Your purchases have been restored.');
                    } catch {
                      Alert.alert('Error', 'Could not restore purchases. Try again later.');
                    }
                  }}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          {enrolledClass && (
            <FadeIn delay={160}>
              <View style={s.section}>
                <SectionLabel text={(!isGuest && userRole === 'class_rep') ? "SEMESTER LIFECYCLE" : "ARCHIVED SEMESTERS"} />
                <Card>
                  {!isGuest && userRole === 'class_rep' && (
                    <View style={[s.row, s.rowBorder]}>
                      <View style={s.rowGlyph}>
                        <Text style={s.rowGlyphText}>◈</Text>
                      </View>
                      <View style={s.rowContent}>
                        <Text style={s.rowLabel}>
                          {semesterStatus?.activePeriod?.name || 'Long Holiday'}
                        </Text>
                        <Text style={s.rowSub}>
                          {semesterStatus?.activePeriod
                            ? 'Active semester is still open'
                            : semesterStatus?.latestArchivedPeriod
                            ? `Last archived: ${semesterStatus.latestArchivedPeriod.name}`
                            : 'No active semester configured'}
                        </Text>
                      </View>
                      <View style={semesterStatus?.activePeriod ? s.statusPillActive : s.statusPillMuted}>
                        <Text style={semesterStatus?.activePeriod ? s.statusPillTextActive : s.statusPillTextMuted}>
                          {semesterStatus?.activePeriod ? 'ACTIVE' : 'HOLIDAY'}
                        </Text>
                      </View>
                    </View>
                  )}

                  {semesterStatus?.archivedPeriods.length ? (
                    semesterStatus.archivedPeriods.map((period, index) => (
                      <TouchableOpacity
                        key={period.id}
                        style={[
                          s.archivePeriodRow,
                          ((!isGuest && userRole === 'class_rep') || index < semesterStatus.archivedPeriods.length - 1) && s.rowBorder,
                        ]}
                        activeOpacity={0.7}
                        onPress={() => handleEnterArchiveMode(period)}
                      >
                        <View style={s.rowGlyph}>
                          <Text style={s.rowGlyphText}>▤</Text>
                        </View>
                        <View style={s.rowContent}>
                          <Text style={s.rowLabel}>{period.name}</Text>
                          <Text style={s.rowSub}>Tap to view this semester as read-only</Text>
                        </View>
                        <Text style={s.arrow}>›</Text>
                      </TouchableOpacity>
                    ))
                  ) : (
                    <View style={[s.row, (!isGuest && userRole === 'class_rep') && s.rowBorder]}>
                      <View style={s.rowGlyph}>
                        <Text style={s.rowGlyphText}>▤</Text>
                      </View>
                      <View style={s.rowContent}>
                        <Text style={s.rowLabel}>No archived semesters yet</Text>
                        <Text style={s.rowSub}>Previous semesters will appear here</Text>
                      </View>
                    </View>
                  )}

                  {!isGuest && userRole === 'class_rep' && (
                    <>
                      <SettingRow
                        glyph="▣"
                        label="End Current Semester"
                        sub={semesterStatus?.activePeriod ? 'Archive this semester without creating a new one' : 'No active semester to archive'}
                        onPress={semesterStatus?.activePeriod && !isArchivingSemester ? handleArchiveSemester : undefined}
                        right={<Text style={s.arrow}>{isArchivingSemester ? '...' : '›'}</Text>}
                        danger={!!semesterStatus?.activePeriod}
                      />
                      <SettingRow
                        glyph="＋"
                        label="Create New Semester"
                        sub={semesterStatus?.activePeriod ? 'Archive current semester and open the next one' : 'Open the next semester for this existing class'}
                        onPress={!isCreatingSemester ? handleCreateNewSemester : undefined}
                        right={<Text style={s.arrow}>{isCreatingSemester ? '...' : '›'}</Text>}
                      />
                      <SettingRow
                        glyph="⚙"
                        label="Manage Semesters"
                        sub="Rename, fix dates, remove accidental semesters — with a confirmation before anything is deleted"
                        onPress={() => setIsManageSemestersOpen(true)}
                        right={<Text style={s.arrow}>›</Text>}
                        last
                      />
                    </>
                  )}
                </Card>
              </View>
            </FadeIn>
          )}

          
          {/* Class Rep: Show Invite Codes */}
          {enrolledClass?.allClasses && enrolledClass.allClasses.length > 0 && (
            <FadeIn delay={180}>
              <View style={s.section}>
                <SectionLabel text="🎫 INVITE CLASS MEMBERS" />
                <View style={s.classCodesContainer}>
                  {enrolledClass.allClasses.map((classItem: any, index: number) => (
                    <View key={classItem.id} style={[s.classCodeCard, { backgroundColor: palette.card, borderColor: activeClassId === classItem.id ? palette.tintBorder : palette.border }, index === enrolledClass.allClasses.length - 1 && s.classCodeCardLast]}>
                      <View style={s.classCodeHeader}>
                        <Text style={[s.classCodeLabel, { color: isDark ? palette.primary : '#0F766E' }]}>INVITE CODE</Text>
                        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                          {activeClassId === classItem.id ? (
                            <View style={[s.permanentPill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft, marginBottom: 0 }]}>
                              <Text style={[s.permanentPillText, { color: isDark ? palette.primary : '#0F766E' }]}>ACTIVE</Text>
                            </View>
                          ) : (
                            <TouchableOpacity
                              style={[s.copyButton, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                              onPress={() => {
                                setActiveClass(classItem.id);
                                Alert.alert('Switched', `Now showing ${classItem.name} across the app.`);
                              }}
                            >
                              <Text style={[s.copyButtonText, { color: palette.primary }]}>⇄</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={[s.copyButton, { borderColor: palette.border, backgroundColor: palette.card }]}
                            onPress={async () => {
                              try {
                                await Clipboard.setStringAsync(classItem.code);
                                Alert.alert('Copied!', `Invite code "${classItem.code}" copied to clipboard`);
                              } catch (error) {
                                error('Failed to copy to clipboard:', error);
                                Alert.alert('Error', 'Failed to copy code to clipboard');
                              }
                            }}
                          >
                            <Text style={s.copyButtonText}>📋</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                      <Text style={[s.classCodeValue, { color: palette.text }]}>{classItem.code}</Text>
                      <View style={[s.permanentPill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                        <Text style={[s.permanentPillText, { color: isDark ? palette.primary : '#0F766E' }]}>PERMANENT — NEVER EXPIRES</Text>
                      </View>
                      <Text style={[s.className, { color: palette.text }]}>{classItem.name}</Text>
                      <Text style={[s.classCourse, { color: palette.muted }]}>{classItem.course_name}</Text>
                      {enrollmentCounts[classItem.id] !== undefined && (
                        <Text style={[s.enrollmentCount, { color: palette.primary }]}>
                          {enrollmentCounts[classItem.id]} member{enrollmentCounts[classItem.id] !== 1 ? 's' : ''} enrolled
                        </Text>
                      )}
                      <Text style={[s.classCodeHint, { color: palette.muted }]}>
                        This is the ONLY code — share it with your class members to join.{'\n'}
                        Download the app: https://play.google.com/store/apps/details?id=com.semestra.app&pcampaignid=web_share
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            </FadeIn>
          )}

          
          {isSuperAdmin && (
            <FadeIn delay={200}>
              <View style={s.section}>
                <SectionLabel text="👑 SUPER ADMIN CONTROLS" />
                <Card>
                  <SettingRow
                    glyph="📊"
                    label="AI Usage Dashboard"
                    sub="Track AI costs, tokens, and usage patterns"
                    onPress={() => router.push('/ai-usage-dashboard')}
                    right={<Text style={s.arrow}>›</Text>}
                  />
                  <SettingRow
                    glyph="💳"
                    label="Payments Live"
                    sub={
                      paymentsLive === null
                        ? 'Loading…'
                        : paymentsLive
                          ? 'Students can purchase plans'
                          : 'Offline — paywall shows "coming soon"'
                    }
                    right={
                      <Switch
                        value={paymentsLive ?? false}
                        onValueChange={togglePayments}
                        disabled={togglingPayments || paymentsLive === null}
                        trackColor={{ false: '#374151', true: 'rgba(20,184,166,0.5)' }}
                        thumbColor={paymentsLive ? '#14B8A6' : '#6b7280'}
                      />
                    }
                  />
                  <SettingRow
                    glyph="👑"
                    label="Manage Class Representatives"
                    sub="Add/remove class reps for any class"
                    onPress={handleOpenClassRepManagement}
                    right={<Text style={s.arrow}>›</Text>}
                  />
                  <SettingRow
                    glyph="🔧"
                    label="System Settings"
                    sub="Global app configuration"
                    onPress={() => Alert.alert('Coming Soon', 'System-wide configuration tools are under development.')}
                    right={<Text style={s.arrow}>›</Text>}
                    last
                  />
                </Card>
              </View>
            </FadeIn>
          )}

          {!isGuest && referralCode && (
            <FadeIn delay={170}>
              <View style={s.section}>
                <SectionLabel text="🎁 SHARE & EARN" />
                <Card>
                  <View style={[s.row, s.rowBorder]}>
                    <View style={s.rowGlyph}>
                      <Text style={s.rowGlyphText}>💰</Text>
                    </View>
                    <View style={s.rowContent}>
                      <Text style={s.rowLabel}>Share with 10 friends = 500 KES</Text>
                      <Text style={s.rowSub}>
                        {referralRewardPaid
                          ? '🎉 Reward earned! We\'ll contact you shortly.'
                          : `${referralCount}/10 referrals — ${10 - referralCount} more to earn 500 KES`}
                      </Text>
                    </View>
                  </View>

                  {/* Progress bar */}
                  <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                    <View style={{
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: '#FFFFFF',
                      overflow: 'hidden',
                    }}>
                      <View style={{
                        height: '100%',
                        width: `${Math.min(referralCount / 10 * 100, 100)}%`,
                        backgroundColor: referralRewardPaid ? '#14B8A6' : '#f59e0b',
                        borderRadius: 3,
                      }} />
                    </View>
                  </View>

                  {/* Referral code */}
                  <View style={[s.row, s.rowBorder]}>
                    <View style={s.rowGlyph}>
                      <Text style={s.rowGlyphText}>🎫</Text>
                    </View>
                    <View style={s.rowContent}>
                      <Text style={s.rowLabel}>Your referral code</Text>
                      <Text style={[s.courseCode, { fontSize: 16, color: '#0F766E', fontWeight: '800', letterSpacing: 2, marginTop: 2 }]}>
                        {referralCode}
                      </Text>
                    </View>
                    <View style={s.rowRight}>
                      <TouchableOpacity
                        onPress={async () => {
                          await Clipboard.setStringAsync(referralCode);
                          Alert.alert('Copied!', 'Referral code copied to clipboard');
                        }}
                        style={{
                          backgroundColor: 'rgba(20,184,166,0.1)',
                          borderWidth: 1,
                          borderColor: '#99F6E4',
                          borderRadius: 8,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                        }}
                      >
                        <Text style={{ color: '#0F766E', fontSize: 11, fontWeight: '700' }}>COPY</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Share button */}
                  <SettingRow
                    glyph="📤"
                    label="Share the app"
                    sub="Send the Play Store link with your code"
                    onPress={async () => {
                      const shareUrl = `https://play.google.com/store/apps/details?id=com.semestra.app&referrer=${referralCode}`;
                      const shareText = `Hey! Check out Semestra — the smart study app for students. Use my referral code ${referralCode} to sign up. Download: ${shareUrl}`;
                      try {
                        const { default: Sharing } = await import('expo-sharing');
                        if (await Sharing.isAvailableAsync()) {
                          await Sharing.shareAsync(shareUrl, {
                            dialogTitle: 'Share Semestra',
                            mimeType: 'text/plain',
                          });
                        } else {
                          await Clipboard.setStringAsync(shareText);
                          Alert.alert('Link Copied', 'Share link with your code has been copied to clipboard.');
                        }
                      } catch {
                        await Clipboard.setStringAsync(shareText);
                        Alert.alert('Link Copied', 'Share link with your code has been copied to clipboard.');
                      }
                    }}
                    right={<Text style={s.arrow}>›</Text>}
                    last
                  />
                </Card>
              </View>
            </FadeIn>
          )}

          
          <FadeIn delay={180}>
            <View style={s.section}>
              <SectionLabel text="◇ PREFERENCES" />
              <Card>
                <SettingRow
                  glyph="◐"
                  label="Appearance"
                  sub="White is default — switch to black anytime"
                  last
                  right={
                    <AppearancePicker />
                  }
                />
                <SettingRow
                  glyph="◉"
                  label="Push Notifications"
                  sub="Announcements and deadline alerts"
                  last
                  right={
                    <Switch
                      value={notificationsEnabled}
                      onValueChange={async (val) => {
                        setNotificationsEnabled(val);
                        if (user?.id) {
                          await storage.saveData(`NOTIF_PREF_${user.id}`, val ? 'on' : 'off');
                        }
                      }}
                      trackColor={{ false: '#1a1a1a', true: 'rgba(20,184,166,0.3)' }}
                      thumbColor={notificationsEnabled ? '#14B8A6' : '#3a3a3a'}
                      ios_backgroundColor="#FFFFFF"
                    />
                  }
                />
              </Card>
            </View>
          </FadeIn>

          <FadeIn delay={260}>
            <View style={s.section}>
              <SectionLabel text="◈ APP MANAGEMENT" />
              <Card>
                <SettingRow
                  glyph="&#x25c9;"
                  label="Clear Cache"
                  sub="Free up local storage space"
                  onPress={() => {
                    Alert.alert(
                      'Clear Cache?',
                      'This will free up local storage. Your data will be re-downloaded when needed.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Clear',
                          style: 'destructive',
                          onPress: async () => {
                            try {
                              if (user?.id) await HomeDataService.clearUserCache(user.id);
                              Alert.alert('Done', 'Local cache has been cleared.');
                            } catch {
                              Alert.alert('Error', 'Failed to clear cache.');
                            }
                          },
                        },
                      ],
                    );
                  }}
                  right={<Text style={s.arrow}>&rsaquo;</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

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
                  onPress={() => {
                    Linking.openURL('https://semestra.co.ke/privacy');
                  }}
                  right={<Text style={s.arrow}>›</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          {!isGuest && (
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
          )}

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>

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
              placeholderTextColor="#4B5563"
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

      <AdminPanel
        visible={showAdminPanel}
        onClose={() => setShowAdminPanel(false)}
        unitId={selectedUnitId}
        unitName={selectedUnitName}
      />

      {user?.id && enrolledClass?.id && (
        <ManageSemestersModal
          visible={isManageSemestersOpen}
          onClose={() => setIsManageSemestersOpen(false)}
          classId={enrolledClass.id}
          userId={user.id}
          className={enrolledClass.name}
          onChanged={reloadSemesterStatus}
        />
      )}

      <StudentJoinModal
        visible={showStudentJoin}
        onClose={() => setShowStudentJoin(false)}
        onRefresh={() => { loadClassEnrollment(); refreshActiveCourses(); }}
      />

      
      <ClassRepManagement
        visible={showClassRepManagement}
        onClose={() => setShowClassRepManagement(false)}
        onOpenInviteModal={handleOpenClassRepInvite}
      />

      <ClassRepInviteModal
        visible={showClassRepInvite}
        onClose={() => setShowClassRepInvite(false)}
        unitId={null}
        unitName="Global System"
      />

      <ClassMembersModal
        visible={showClassMembers}
        onClose={() => setShowClassMembers(false)}
        classId={selectedUnitId}
        className={selectedUnitName}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  gradient: { flex: 1 },
  grid: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0,
  },
  gridLine: {
    position: 'absolute', top: 0, bottom: 0, width: 1,
    backgroundColor: 'rgba(20,184,166,0.04)',
  },
  glowOrb: {
    position: 'absolute', bottom: -80, left: -60,
    width: 260, height: 260, borderRadius: 130,
    backgroundColor: 'rgba(20,184,166,0.05)', zIndex: 0,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1, borderColor: '#99F6E4',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 2, marginBottom: 20,
  },
  badgeText: {
    fontSize: 10, color: '#0F766E', fontWeight: '700', letterSpacing: 2.5,
  },
  title: {
    fontSize: 52, fontWeight: '900', color: '#11181C',
    letterSpacing: -1.5, marginBottom: 14,
  },
  titleLine: {
    width: 48, height: 2, backgroundColor: '#14B8A6', marginBottom: 12,
  },
  subtitle: {
    fontSize: 12, color: '#4B5563',
    letterSpacing: 1, textTransform: 'uppercase',
  },
  section: {
    marginBottom: 20,
  },
  sectionLabelRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 10, color: '#0F766E', fontWeight: '700', letterSpacing: 2.5,
  },
  sectionLabelLine: {
    flex: 1, height: 1, backgroundColor: 'rgba(20,184,166,0.1)',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 2, borderWidth: 1, borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  guestCard: {
    padding: 16,
    gap: 8,
  },
  guestTitle: {
    fontSize: 16,
    color: '#11181C',
    fontWeight: '800',
  },
  guestSub: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 18,
  },
  guestButton: {
    marginTop: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(20,184,166,0.14)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  guestButtonText: {
    color: '#0F766E',
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.5,
  },
  planRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  planButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  planButtonActive: {
    backgroundColor: 'rgba(20,184,166,0.14)',
    borderColor: '#99F6E4',
  },
  planButtonText: {
    color: '#4B5563',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  planButtonTextActive: {
    color: '#0F766E',
  },
  planStatusRow: {
    marginTop: 12,
    gap: 8,
  },
  planStatusPill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(20,184,166,0.12)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  planStatusPillText: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  planStatusText: {
    color: '#4B5563',
    fontSize: 11,
    lineHeight: 16,
  },
  planHint: {
    marginTop: 10,
    color: '#4B5563',
    fontSize: 12,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 16, gap: 14,
  },
  rowBorder: {
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  rowGlyph: {
    width: 34, height: 34, borderRadius: 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E5E7EB',
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  rowGlyphDanger: {
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderColor: 'rgba(239,68,68,0.2)',
  },
  rowGlyphText: {
    fontSize: 16, color: '#0F766E',
  },
  rowGlyphTextDanger: {
    color: '#ef4444',
  },
  rowContent: { flex: 1 },
  rowLabel: {
    fontSize: 14, fontWeight: '600', color: '#4B5563',
    marginBottom: 2,
  },
  rowLabelDanger: { color: '#ef4444' },
  rowSub: {
    fontSize: 11, color: '#4B5563',
    textTransform: 'uppercase', letterSpacing: 0.4,
  },
  rowRight: { flexShrink: 0 },
  appearanceRow: { flexDirection: 'row', gap: 6 },
  appearanceChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20,
    borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF',
  },
  appearanceChipActive: {
    borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.12)',
  },
  appearanceChipText: { fontSize: 11.5, color: '#4B5563', fontWeight: '700' },
  appearanceChipTextActive: { color: '#0F766E' },
  arrow: {
    fontSize: 22, color: '#4B5563', fontWeight: '300',
  },
  archivePeriodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 14,
  },
  metaValue: {
    fontSize: 12, color: '#4B5563',
    fontWeight: '600', letterSpacing: 0.5,
  },
  statusPillActive: {
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.08)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  statusPillMuted: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  statusPillTextActive: {
    fontSize: 9,
    color: '#0F766E',
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  statusPillTextMuted: {
    fontSize: 9,
    color: '#4B5563',
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  courseCode: {
    fontSize: 9, color: '#0F766E', fontWeight: '700',
    letterSpacing: 2, marginBottom: 4,
  },
  courseName: {
    fontSize: 15, fontWeight: '800', color: '#11181C',
    marginBottom: 2, letterSpacing: -0.2,
  },
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#FFFFFF',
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
  exitArchivePill: {
    paddingHorizontal: 10, paddingVertical: 4,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#14B8A6',
    borderRadius: 2,
  },
  exitArchiveText: { fontSize: 8, color: '#0F766E', fontWeight: '800' },
  archiveHint: { fontSize: 10, color: '#4B5563', marginTop: 10, marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 },
  horizontalPeriods: { flexDirection: 'row', paddingBottom: 10 },
  periodCard: {
    width: 140, padding: 16, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 2,
    marginRight: 10,
  },
  periodCardActive: { borderColor: '#14B8A6', backgroundColor: 'rgba(20,184,166,0.04)' },
  periodYear: { fontSize: 8, color: '#4B5563', fontWeight: '800', marginBottom: 4 },
  periodName: { fontSize: 13, fontWeight: '700', color: '#4B5563' },
  periodNameActive: { color: '#11181C' },
  activeIndicator: { 
    position: 'absolute', top: 12, right: 12,
    width: 6, height: 6, borderRadius: 3, backgroundColor: '#14B8A6'
  },
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.85)',
    alignItems: 'center', justifyContent: 'center',
    padding: 24,
  },
  promptCard: {
    width: '100%', maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E5E7EB',
    borderRadius: 2, padding: 24,
  },
  promptTitle: {
    fontSize: 16, fontWeight: '800', color: '#11181C',
    letterSpacing: 1, marginBottom: 20, textTransform: 'uppercase',
  },
  promptInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E5E7EB',
    borderRadius: 2, padding: 14,
    color: '#11181C', fontSize: 14,
    marginBottom: 24,
  },
  promptActions: {
    flexDirection: 'row', justifyContent: 'flex-end', gap: 16,
  },
  promptBtn: {
    paddingVertical: 10, paddingHorizontal: 16,
  },
  promptBtnAction: {
    backgroundColor: '#14B8A6',
    borderRadius: 2,
  },
  promptBtnText: {
    fontSize: 11, fontWeight: '700', color: '#4B5563', letterSpacing: 1,
  },
  promptBtnTextAction: {
    fontSize: 11, fontWeight: '800', color: '#11181C', letterSpacing: 1,
  },
  selectOption: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E5E7EB',
    borderRadius: 2, padding: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  selectOptionText: {
    fontSize: 14, fontWeight: '600', color: '#11181C',
  },
  selectOptionArrow: {
    fontSize: 18, color: '#0F766E',
  },
  
  // Class Codes Styles
  classCodesContainer: {
    gap: 12,
  },
  classCodeCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    padding: 20,
    marginBottom: 12,
  },
  classCodeCardLast: {
    marginBottom: 0,
  },
  classCodeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  classCodeLabel: {
    fontSize: 10,
    color: '#0F766E',
    fontWeight: '600',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  copyButton: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 6,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyButtonText: {
    fontSize: 14,
  },
  classCodeValue: {
    fontSize: 24,
    fontWeight: '700',
    color: '#11181C',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    letterSpacing: 2,
    marginBottom: 8,
    textAlign: 'center',
  },
  className: {
    fontSize: 16,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 4,
    textAlign: 'center',
  },
  classCourse: {
    fontSize: 13,
    color: '#4B5563',
    textAlign: 'center',
  },
  enrollmentCount: {
    fontSize: 12,
    color: '#0F766E',
    textAlign: 'center',
    marginTop: 8,
    fontWeight: '600',
  },
  permanentPill: {
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 8,
  },
  permanentPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  classCodeHint: {
    fontSize: 11,
    color: '#0F766E',
    textAlign: 'center',
    marginTop: 8,
    fontStyle: 'italic',
  },
});

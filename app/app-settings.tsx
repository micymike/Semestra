import { ClassRepInviteModal } from '@/components/admin/ClassRepInviteModal';
import { ClassRepManagement } from '@/components/admin/ClassRepManagement';
import { ManageSemestersModal } from '@/components/settings/manage-semesters-modal';
import { FadeIn, AppearancePicker } from '@/components/settings/setting-ui';
import { ACard, ARow, ASection } from '@/components/settings/account-ui';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useActiveCourse } from '@/contexts/active-course-context';
import { useTheme } from '@/contexts/theme-context';
import { ArchiveModeService } from '@/lib/archive-mode-service';
import HomeDataService from '@/lib/home-data-service';
import { SemesterArchiveService, type SemesterStatus } from '@/lib/semester-archive-service';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { getLastBootReport, type BootReport } from '@/lib/boot-diagnostics';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { warn, error } from '@/lib/logger';
import { useFocusEffect } from '@react-navigation/native';

export default function AppSettingsScreen() {
  const { user, role: userRole } = useAuth();
  const { palette, isDark } = useTheme();
  const { classes, counts, activeClassId, setActiveClass, activeClass } = useActiveCourse();
  const router = useRouter();
  const isGuest = !user;

  const [semesterStatus, setSemesterStatus] = useState<SemesterStatus | null>(null);
  const [isArchivingSemester, setIsArchivingSemester] = useState(false);
  const [isCreatingSemester, setIsCreatingSemester] = useState(false);
  const [isManageSemestersOpen, setIsManageSemestersOpen] = useState(false);
  const [showClassRepManagement, setShowClassRepManagement] = useState(false);
  const [showClassRepInvite, setShowClassRepInvite] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  // Build diagnostics (Settings → About): proves which bundle is running.
  const [bootReport, setBootReport] = useState<BootReport | null>(null);
  useFocusEffect(
    useCallback(() => {
      setBootReport(getLastBootReport());
    }, []),
  );
  const appVersion = Constants.expoConfig?.version ?? Updates.runtimeVersion ?? '';
  const updateShort = typeof Updates.updateId === 'string' ? Updates.updateId.slice(0, 8) : 'dev';

  const isSuperAdmin = userRole === 'super_admin' || userRole === 'admin';
  // Owner-only: AI Usage Dashboard is strictly Moses only, never all super_admins.
  const ownerEmail = (user?.email || '').toLowerCase();
  const isOwner = ownerEmail === 'mosesmichael878@gmail.com';
  const isPrivilegedAdmin = isSuperAdmin || isOwner;
  // Semester lifecycle is privileged: class_rep + admins only. Students never see
  // End Current Semester / Create / Manage. No deletion, just gating.
  const canManageSemester = !isGuest && (userRole === 'class_rep' || isSuperAdmin || isOwner);
  const [paymentsLive, setPaymentsLive] = useState<boolean | null>(null);
  const [togglingPayments, setTogglingPayments] = useState(false);

  const reloadSemesterStatus = useCallback(async () => {
    if (!user?.id || !activeClassId) return;
    try {
      if (userRole === 'class_rep') {
        setSemesterStatus(await SemesterArchiveService.getSemesterStatus(activeClassId));
      } else {
        setSemesterStatus(await SemesterArchiveService.getSemesterStatus(activeClassId));
      }
    } catch (e) {
      error('[AppSettings] semester status reload failed:', e);
    }
  }, [user?.id, userRole, activeClassId]);

  useEffect(() => {
    reloadSemesterStatus();
  }, [reloadSemesterStatus]);

  useFocusEffect(
    React.useCallback(() => {
      reloadSemesterStatus();
    }, [reloadSemesterStatus])
  );

  useEffect(() => {
    if (user?.id) {
      storage.getData(`NOTIF_PREF_${user.id}`).then((val) => {
        setNotificationsEnabled(val !== 'off');
      });
    }
    loadPaymentSettings();
  }, [user?.id]);

  const loadPaymentSettings = async () => {
    if (!isPrivilegedAdmin) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch(`${BACKEND_URL}/payment/admin/settings`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.paymentsEnabled === 'boolean') setPaymentsLive(data.paymentsEnabled);
      }
    } catch (e) {
      warn('Failed to load payment settings', e);
    }
  };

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
        value ? 'Students can purchase plans again.' : 'New purchases are blocked and the paywall shows a "coming soon" state.',
      );
    } catch (e: any) {
      warn('Failed to toggle payments', e);
      Alert.alert('Could not update', e?.message || 'Please try again.');
    } finally {
      setTogglingPayments(false);
    }
  };

  const handleArchiveSemester = () => {
    if (!user?.id || !activeClass?.id || !semesterStatus?.activePeriod) {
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
            const result = await SemesterArchiveService.archiveCurrentSemester(activeClass.id, user.id);
            setIsArchivingSemester(false);
            if (!result.success) {
              Alert.alert('Archive Failed', result.error || 'Could not archive the semester.');
              return;
            }
            await HomeDataService.clearUserCache(user.id);
            await storage.saveData('USER_UNITS', null);
            await storage.saveData('ACADEMIC_INFO', null);
            await reloadSemesterStatus();
            Alert.alert('Semester Archived', `${result.archivedPeriodName || 'The semester'} has ended.`);
          },
        },
      ],
    );
  };

  const handleEnterArchiveMode = async (period: { id: string; name: string }) => {
    if (!activeClass?.id) return;
    await ArchiveModeService.enter({ periodId: period.id, periodName: period.name, classId: activeClass.id });
    if (user?.id) await HomeDataService.clearUserCache(user.id);
    await storage.saveData('USER_UNITS', null);
    router.push('/(tabs)/unit-dashboard');
  };

  const handleCreateNewSemester = () => {
    if (!user?.id || !activeClass?.id) return;
    const hasActive = !!semesterStatus?.activePeriod;
    Alert.alert(
      'Create New Semester?',
      hasActive
        ? `The current semester "${semesterStatus?.activePeriod?.name}" will be archived automatically, then the next semester will open.`
        : 'The next semester will be created for this class. You can then add units before students see it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create',
          onPress: async () => {
            setIsCreatingSemester(true);
            const result = await SemesterArchiveService.createNextSemester(activeClass.id, user.id);
            setIsCreatingSemester(false);
            if (!result.success) {
              Alert.alert('Could Not Create Semester', result.error || 'Failed to create the next semester.');
              return;
            }
            await HomeDataService.clearUserCache(user.id);
            await storage.saveData('USER_UNITS', null);
            await storage.saveData('ACADEMIC_INFO', null);
            await reloadSemesterStatus();
            Alert.alert('New Semester Created', `${result.period?.name || 'The new semester'} is open.`, [
              { text: 'Add Units', onPress: () => router.push('/unit/create-unit') },
              { text: 'Later', style: 'cancel' },
            ]);
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: palette.bg }]}>
      <LinearGradient colors={isDark ? ['#060D0C', '#0B1A17', '#060D0C'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
          <FadeIn delay={0}>
            <View style={s.header}>
              <View style={s.headerTop}>
                <TouchableOpacity
                  style={[s.backBtn, { borderColor: palette.border, backgroundColor: palette.card }]}
                  onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/settings'); }}
                  hitSlop={10}
                  activeOpacity={0.7}
                >
                  <IconSymbol name="chevron.left" size={16} color={palette.text} />
                </TouchableOpacity>
                <View style={s.headerText}>
                  <Text style={[s.title, { color: palette.text }]}>Settings</Text>
                  <Text style={[s.subtitle, { color: palette.muted }]}>Tune the app to your liking</Text>
                </View>
              </View>
            </View>
          </FadeIn>

          {activeClass && (
            <FadeIn delay={100}>
              <ASection title={canManageSemester ? 'Semesters' : 'Archived semesters'}>
                {canManageSemester && (
                  <ARow
                    icon="calendar"
                    label={semesterStatus?.activePeriod?.name || 'Long Holiday'}
                    sub={
                      semesterStatus?.activePeriod
                        ? 'Active semester is still open'
                        : semesterStatus?.latestArchivedPeriod
                        ? `Last archived: ${semesterStatus.latestArchivedPeriod.name}`
                        : 'No active semester configured'
                    }
                    right={
                      <View style={semesterStatus?.activePeriod ? [s.statusPill, s.statusPillActive] : [s.statusPill, s.statusPillMuted, { borderColor: palette.border, backgroundColor: palette.card }]}>
                        <Text style={semesterStatus?.activePeriod ? s.statusPillTextActive : [s.statusPillTextMuted, { color: palette.muted }]}>
                          {semesterStatus?.activePeriod ? 'Active' : 'Holiday'}
                        </Text>
                      </View>
                    }
                  />
                )}

                {semesterStatus?.archivedPeriods.length ? (
                  semesterStatus.archivedPeriods.map((period, index) => (
                    <ARow
                      key={period.id}
                      icon="archivebox"
                      label={period.name}
                      sub="Tap to view this semester as read-only"
                      onPress={() => handleEnterArchiveMode(period)}
                      last={!canManageSemester && index === semesterStatus.archivedPeriods.length - 1}
                    />
                  ))
                ) : (
                  <ARow
                    icon="archivebox"
                    label="No archived semesters yet"
                    sub="Previous semesters will appear here"
                    last={!canManageSemester}
                  />
                )}

                {canManageSemester && (
                  <>
                    <ARow
                      icon="stop.fill"
                      label="End current semester"
                      sub={semesterStatus?.activePeriod ? 'Archive this semester without creating a new one' : 'No active semester to archive'}
                      onPress={semesterStatus?.activePeriod && !isArchivingSemester ? handleArchiveSemester : undefined}
                      right={isArchivingSemester ? <Text style={[s.workingText, { color: palette.muted }]}>Working…</Text> : undefined}
                      danger={!!semesterStatus?.activePeriod}
                    />
                    <ARow
                      icon="plus"
                      label="Create new semester"
                      sub={semesterStatus?.activePeriod ? 'Archive current semester and open the next one' : 'Open the next semester for this existing class'}
                      onPress={!isCreatingSemester ? handleCreateNewSemester : undefined}
                      right={isCreatingSemester ? <Text style={[s.workingText, { color: palette.muted }]}>Working…</Text> : undefined}
                    />
                    <ARow
                      icon="pencil"
                      label="Manage semesters"
                      sub="Rename, fix dates, remove accidental semesters"
                      onPress={() => setIsManageSemestersOpen(true)}
                      last
                    />
                  </>
                )}
              </ASection>
            </FadeIn>
          )}

          <FadeIn delay={160}>
            <ASection title="Preferences">
              <ARow
                icon="moon.fill"
                label="Appearance"
                sub="White is default — switch to black anytime"
                right={<AppearancePicker />}
              />
              <ARow
                icon="bell.fill"
                label="Push notifications"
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
            </ASection>
          </FadeIn>

          <FadeIn delay={180}>
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: palette.muted }]}>Stay updated</Text>
              <ACard style={s.channelCard}>
                <View style={[s.channelIcon, { backgroundColor: 'rgba(37,211,102,0.12)' }]}>
                  <IconSymbol name="message.fill" size={20} color="#25D366" />
                </View>
                <View style={s.channelText}>
                  <Text style={[s.channelTitle, { color: palette.text }]}>WhatsApp channel</Text>
                  <Text style={[s.channelSub, { color: palette.muted }]}>New features, study tips and announcements</Text>
                </View>
                <TouchableOpacity
                  onPress={() => Linking.openURL('https://whatsapp.com/channel/0029VbDnYapInlqWn91kQq3Q')}
                  activeOpacity={0.7}
                  style={[s.followBtn, { backgroundColor: '#25D366' }]}
                >
                  <Text style={s.followBtnText}>Follow</Text>
                </TouchableOpacity>
              </ACard>
            </View>
          </FadeIn>

          <FadeIn delay={200}>
            <ASection title="Storage">
              <ARow
                icon="trash"
                label="Clear cache"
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
                last
              />
            </ASection>
          </FadeIn>

          <FadeIn delay={220}>
            <ASection title="About">
              <ARow
                icon="info.circle"
                label="Version"
                right={<Text style={[s.metaValue, { color: palette.muted }]}>{appVersion || '1.0.10'}</Text>}
              />
              <ARow
                icon="hammer"
                label="Build"
                sub={
                  bootReport
                    ? `ota ${updateShort} · boots ${bootReport.boots}${bootReport.bootAfterPicker ? ` · rebooted ${bootReport.pickerGapSec}s after a picker trip` : ' · last boot unrelated to picker'}`
                    : `ota ${updateShort}`
                }
              />
              <ARow
                icon="doc.text"
                label="Privacy policy"
                onPress={() => {
                  Linking.openURL('https://semestra.co.ke/privacy');
                }}
                last
              />
            </ASection>
          </FadeIn>

          {isPrivilegedAdmin && (
            <FadeIn delay={240}>
              <ASection title="Administration">
                {isOwner && (
                  <ARow
                    icon="chart.line.uptrend.xyaxis"
                    label="AI usage dashboard"
                    sub="Track AI costs, tokens, and usage patterns"
                    onPress={() => router.push('/ai-usage-dashboard')}
                  />
                )}
                <ARow
                  icon="creditcard.fill"
                  label="Payments live"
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
                <ARow
                  icon="person.2.fill"
                  label="Manage class representatives"
                  sub="Add or remove class reps for any class"
                  onPress={() => setShowClassRepManagement(true)}
                />
                <ARow
                  icon="gearshape"
                  label="System settings"
                  sub="Global app configuration"
                  onPress={() => Alert.alert('Coming Soon', 'System-wide configuration tools are under development.')}
                  last
                />
              </ASection>
            </FadeIn>
          )}

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>

      {user?.id && activeClass?.id && (
        <ManageSemestersModal
          visible={isManageSemestersOpen}
          onClose={() => setIsManageSemestersOpen(false)}
          classId={activeClass.id}
          userId={user.id}
          className={activeClass.name}
          onChanged={reloadSemesterStatus}
        />
      )}

      <ClassRepManagement
        visible={showClassRepManagement}
        onClose={() => setShowClassRepManagement(false)}
        onOpenInviteModal={() => setShowClassRepInvite(true)}
      />

      <ClassRepInviteModal
        visible={showClassRepInvite}
        onClose={() => setShowClassRepInvite(false)}
        unitId={null}
        unitName="Global System"
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  gradient: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  section: { marginBottom: 18 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  header: { paddingTop: 8, paddingBottom: 20 },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  statusPill: {
    borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  statusPillActive: {
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.08)',
  },
  statusPillMuted: {},
  statusPillTextActive: { fontSize: 10, color: '#0F766E', fontWeight: '800', letterSpacing: 0.5 },
  statusPillTextMuted: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  workingText: { fontSize: 12, fontWeight: '600' },
  metaValue: { fontSize: 13, fontWeight: '600' },
  channelCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 15,
  },
  channelIcon: {
    width: 44, height: 44, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  channelText: { flex: 1 },
  channelTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  channelSub: { fontSize: 12.5, lineHeight: 17 },
  followBtn: {
    paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20,
  },
  followBtnText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
});

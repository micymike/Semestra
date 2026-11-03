import { ClassMembersModal } from '@/components/class-members-modal';
import { ClassRepInviteModal } from '@/components/admin/ClassRepInviteModal';
import { ClassRepManagement } from '@/components/admin/ClassRepManagement';
import { ManageSemestersModal } from '@/components/settings/manage-semesters-modal';
import { Card, FadeIn, SectionLabel, SettingRow, AppearancePicker } from '@/components/settings/setting-ui';
import { useAuth } from '@/contexts/auth-context';
import { useActiveCourse } from '@/contexts/active-course-context';
import { useTheme } from '@/contexts/theme-context';
import { ArchiveModeService } from '@/lib/archive-mode-service';
import HomeDataService from '@/lib/home-data-service';
import { SemesterArchiveService, type SemesterStatus } from '@/lib/semester-archive-service';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useState } from 'react';
import { Dimensions, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { warn, error } from '@/lib/logger';
import { useFocusEffect } from '@react-navigation/native';

const { width } = Dimensions.get('window');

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
  const [showClassMembers, setShowClassMembers] = useState(false);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [selectedUnitName, setSelectedUnitName] = useState<string>('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);

  const isSuperAdmin = userRole === 'super_admin';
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
    if (userRole !== 'super_admin') return;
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

  const handleOpenClassMembers = (classId: string, className: string) => {
    setSelectedUnitId(classId);
    setSelectedUnitName(className);
    setShowClassMembers(true);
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
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
          <FadeIn delay={0}>
            <View style={s.header}>
              <TouchableOpacity
                style={[s.backBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                onPress={() => router.back()}
                hitSlop={10}
              >
                <Text style={[s.backBtnText, { color: palette.primary }]}>‹</Text>
              </TouchableOpacity>
              <View style={s.badge}>
                <Text style={[s.badgeText, { color: palette.primary }]}>◧ CONFIG</Text>
              </View>
              <Text style={[s.title, { color: palette.text }]}>Settings.</Text>
              <View style={[s.titleLine, { backgroundColor: palette.primary }]} />
              <Text style={[s.subtitle, { color: palette.muted }]}>Tune the app to your liking</Text>
            </View>
          </FadeIn>

          {activeClass && (
            <FadeIn delay={100}>
              <View style={s.section}>
                <SectionLabel text={(!isGuest && userRole === 'class_rep') ? 'SEMESTER LIFECYCLE' : 'ARCHIVED SEMESTERS'} />
                <Card>
                  {!isGuest && userRole === 'class_rep' && (
                    <View style={[uiRow.row, uiRow.rowBorder]}>
                      <View style={uiRow.rowGlyph}>
                        <Text style={uiRow.rowGlyphText}>◈</Text>
                      </View>
                      <View style={uiRow.rowContent}>
                        <Text style={[uiRow.rowLabel, { color: palette.text }]}>
                          {semesterStatus?.activePeriod?.name || 'Long Holiday'}
                        </Text>
                        <Text style={[uiRow.rowSub, { color: palette.muted }]}>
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
                        <View style={uiRow.rowGlyph}>
                          <Text style={uiRow.rowGlyphText}>▤</Text>
                        </View>
                        <View style={uiRow.rowContent}>
                          <Text style={[uiRow.rowLabel, { color: palette.text }]}>{period.name}</Text>
                          <Text style={[uiRow.rowSub, { color: palette.muted }]}>Tap to view this semester as read-only</Text>
                        </View>
                        <Text style={[s.arrow, { color: palette.muted }]}>›</Text>
                      </TouchableOpacity>
                    ))
                  ) : (
                    <View style={[uiRow.row, (!isGuest && userRole === 'class_rep') && uiRow.rowBorder]}>
                      <View style={uiRow.rowGlyph}>
                        <Text style={uiRow.rowGlyphText}>▤</Text>
                      </View>
                      <View style={uiRow.rowContent}>
                        <Text style={[uiRow.rowLabel, { color: palette.text }]}>No archived semesters yet</Text>
                        <Text style={[uiRow.rowSub, { color: palette.muted }]}>Previous semesters will appear here</Text>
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
                        right={<Text style={[s.arrow, { color: palette.muted }]}>{isArchivingSemester ? '...' : '›'}</Text>}
                        danger={!!semesterStatus?.activePeriod}
                      />
                      <SettingRow
                        glyph="＋"
                        label="Create New Semester"
                        sub={semesterStatus?.activePeriod ? 'Archive current semester and open the next one' : 'Open the next semester for this existing class'}
                        onPress={!isCreatingSemester ? handleCreateNewSemester : undefined}
                        right={<Text style={[s.arrow, { color: palette.muted }]}>{isCreatingSemester ? '...' : '›'}</Text>}
                      />
                      <SettingRow
                        glyph="⚙"
                        label="Manage Semesters"
                        sub="Rename, fix dates, remove accidental semesters — with a confirmation before anything is deleted"
                        onPress={() => setIsManageSemestersOpen(true)}
                        right={<Text style={[s.arrow, { color: palette.muted }]}>›</Text>}
                        last
                      />
                    </>
                  )}
                </Card>
              </View>
            </FadeIn>
          )}

          {classes.length > 0 && (
            <FadeIn delay={140}>
              <View style={s.section}>
                <SectionLabel text="🎫 INVITE CLASS MEMBERS" />
                <View style={s.classCodesContainer}>
                  {classes.map((classItem: any, index: number) => (
                    <View key={classItem.id} style={[s.classCodeCard, { backgroundColor: palette.card, borderColor: activeClassId === classItem.id ? palette.tintBorder : palette.border }, index === classes.length - 1 && s.classCodeCardLast]}>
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
                              onPress={() => setActiveClass(classItem.id)}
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
                              } catch {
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
                      {counts[classItem.id] !== undefined && (
                        <Text style={[s.enrollmentCount, { color: palette.primary }]}>
                          {counts[classItem.id]} member{counts[classItem.id] !== 1 ? 's' : ''} enrolled
                        </Text>
                      )}
                      {!isGuest && userRole === 'class_rep' && (
                        <TouchableOpacity
                          style={[s.membersBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                          onPress={() => handleOpenClassMembers(classItem.id, classItem.name)}
                        >
                          <Text style={[s.membersBtnText, { color: palette.primary }]}>View members</Text>
                        </TouchableOpacity>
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

          <FadeIn delay={160}>
            <View style={s.section}>
              <SectionLabel text="◇ PREFERENCES" />
              <Card>
                <SettingRow
                  glyph="◐"
                  label="Appearance"
                  sub="White is default — switch to black anytime"
                  right={<AppearancePicker />}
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

          <FadeIn delay={180}>
            <View style={s.section}>
              <SectionLabel text="📢 STAY UPDATED" />
              <Card>
                <View style={[uiRow.row, { borderBottomWidth: 0 }]}>
                  <View style={[uiRow.rowGlyph, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                    <Text style={[uiRow.rowGlyphText, { color: palette.primary }]}>✆</Text>
                  </View>
                  <View style={uiRow.rowContent}>
                    <Text style={[uiRow.rowLabel, { color: palette.text }]}>WhatsApp Channel</Text>
                    <Text style={[uiRow.rowSub, { color: palette.muted }]}>New features, study tips & announcements</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => Linking.openURL('https://whatsapp.com/channel/0029VbDnYapInlqWn91kQq3Q')}
                    activeOpacity={0.7}
                    style={[s.followBtn, { backgroundColor: '#25D366', borderColor: '#25D366' }]}
                  >
                    <Text style={[s.followBtnText, { color: '#FFFFFF' }]}>Follow</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            </View>
          </FadeIn>

          <FadeIn delay={200}>
            <View style={s.section}>
              <SectionLabel text="◈ APP MANAGEMENT" />
              <Card>
                <SettingRow
                  glyph="◉"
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
                  right={<Text style={[s.arrow, { color: palette.muted }]}>›</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          <FadeIn delay={220}>
            <View style={s.section}>
              <SectionLabel text="◉ ABOUT" />
              <Card>
                <SettingRow
                  glyph="◇"
                  label="Version"
                  right={<Text style={[s.metaValue, { color: palette.muted }]}>1.0.0</Text>}
                />
                <SettingRow
                  glyph="◉"
                  label="Privacy Policy"
                  onPress={() => {
                    Linking.openURL('https://semestra.co.ke/privacy');
                  }}
                  right={<Text style={[s.arrow, { color: palette.muted }]}>›</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          {isSuperAdmin && (
            <FadeIn delay={240}>
              <View style={s.section}>
                <SectionLabel text="👑 SUPER ADMIN CONTROLS" />
                <Card>
                  <SettingRow
                    glyph="📊"
                    label="AI Usage Dashboard"
                    sub="Track AI costs, tokens, and usage patterns"
                    onPress={() => router.push('/ai-usage-dashboard')}
                    right={<Text style={[s.arrow, { color: palette.muted }]}>›</Text>}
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
                    onPress={() => setShowClassRepManagement(true)}
                    right={<Text style={[s.arrow, { color: palette.muted }]}>›</Text>}
                  />
                  <SettingRow
                    glyph="🔧"
                    label="System Settings"
                    sub="Global app configuration"
                    onPress={() => Alert.alert('Coming Soon', 'System-wide configuration tools are under development.')}
                    right={<Text style={[s.arrow, { color: palette.muted }]}>›</Text>}
                    last
                  />
                </Card>
              </View>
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
  container: { flex: 1 },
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
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  section: { marginBottom: 20 },
  header: { paddingTop: 16, paddingBottom: 28 },
  backBtn: {
    width: 34, height: 34, borderRadius: 10,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    marginBottom: 16,
  },
  backBtnText: { fontSize: 22, fontWeight: '700', marginTop: -2 },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1, borderColor: '#99F6E4',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 2, marginBottom: 16,
  },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 40, fontWeight: '900', letterSpacing: -1, marginBottom: 10 },
  titleLine: { width: 48, height: 2, marginBottom: 10 },
  subtitle: { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  arrow: { fontSize: 22, fontWeight: '300' },
  metaValue: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  rowBorder: { borderBottomWidth: 1 },
  classCodesContainer: { gap: 12 },
  classCodeCard: {
    borderRadius: 12, borderWidth: 1, padding: 16,
  },
  classCodeCardLast: { marginBottom: 0 },
  classCodeHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10,
  },
  classCodeLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 2 },
  copyButton: {
    borderWidth: 1, borderRadius: 6, padding: 6,
    alignItems: 'center', justifyContent: 'center',
    minWidth: 32, minHeight: 32,
  },
  copyButtonText: { fontSize: 14 },
  classCodeValue: {
    fontSize: 24, fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    letterSpacing: 2, marginBottom: 6, textAlign: 'center',
  },
  permanentPill: {
    alignSelf: 'center', borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 5, marginBottom: 8,
  },
  permanentPillText: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  className: { fontSize: 16, fontWeight: '600', textAlign: 'center', marginBottom: 4 },
  classCourse: { fontSize: 13, textAlign: 'center' },
  enrollmentCount: { fontSize: 12, textAlign: 'center', marginTop: 8, fontWeight: '600' },
  membersBtn: {
    alignSelf: 'center', borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 16, paddingVertical: 7, marginTop: 10,
  },
  membersBtnText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  classCodeHint: { fontSize: 11, textAlign: 'center', marginTop: 8, fontStyle: 'italic' },
  archivePeriodRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 16, gap: 14,
  },
  statusPillActive: {
    borderWidth: 1, borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.08)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 2,
  },
  statusPillMuted: {
    borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 2,
  },
  statusPillTextActive: { fontSize: 9, color: '#0F766E', fontWeight: '800', letterSpacing: 1.5 },
  statusPillTextMuted: { fontSize: 9, color: '#4B5563', fontWeight: '800', letterSpacing: 1.5 },
  followBtn: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1,
  },
  followBtnText: { fontSize: 11.5, fontWeight: '800' },
});

const uiRow = {
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, gap: 14 } as const,
  rowBorder: { borderBottomWidth: 1 } as const,
  rowGlyph: {
    width: 34, height: 34, borderRadius: 2, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  } as const,
  rowGlyphText: { fontSize: 16 } as const,
  rowContent: { flex: 1 } as const,
  rowLabel: { fontSize: 14, fontWeight: '600', marginBottom: 2 } as const,
  rowSub: { fontSize: 11, letterSpacing: 0.4 } as const,
};

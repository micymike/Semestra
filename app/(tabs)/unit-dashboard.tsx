import { UnitBulletinTab } from '@/components/tabs/unit-bulletin-tab';
import { VaultTab } from '@/components/tabs/vault-tab';
import { useAuth } from '@/contexts/auth-context';
import { useOnboarding } from '@/contexts/onboarding-context';
import { PushNotificationService } from '@/lib/push-notification-service';
import { registerAndSavePureExpoToken } from '@/lib/pure-expo-push';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');
const Tab = createMaterialTopTabNavigator();

type Unit = {
  id: string;
  name: string;
  code: string;
};

type AcademicInfo = {
  courseId: string;
  courseName: string;
  currentYear: number;
  joiningYear: number;
  periodId: string | null;
  periodName: string | null;
};

// ─── Role check hook ──────────────────────────────────────────────────────────

/**
 * Checks directly from the DB whether the current user is a class rep.
 *
 * Strategy:
 *   Step 1 — query users.role on mount (only needs user.id, runs immediately).
 *             If role === 'class_rep' we're done — no need for courseId.
 *   Step 2 — if Step 1 didn't confirm rep, and courseId becomes available,
 *             check enrollments.role as a course-scoped fallback.
 *
 * Keeping the two checks in separate effects prevents courseId changes from
 * re-running (and briefly resetting) the users-table check that already passed.
 */
function useIsClassRep(courseId: string | null | undefined) {
  const { user } = useAuth();
  const [isClassRep, setIsClassRep] = useState(false);

  // Step 1: check users table — runs once when user.id is available
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;

    supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('[useIsClassRep] users table check failed:', error);
          return;
        }
        console.log('[useIsClassRep] users.role from DB:', data?.role);
        if (data?.role === 'class_rep') setIsClassRep(true);
      });

    return () => { cancelled = true; };
  }, [user?.id]); // ← only user.id, never re-runs due to courseId changes

  // Step 2: enrollments fallback — only runs if Step 1 didn't already set true
  useEffect(() => {
    if (!user?.id || !courseId || isClassRep) return;
    let cancelled = false;

    supabase
      .from('enrollments')
      .select('role')
      .eq('user_id', user.id)
      .eq('course_id', courseId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('[useIsClassRep] enrollments check failed:', error);
          return;
        }
        console.log('[useIsClassRep] enrollments.role from DB:', data?.role);
        if (data?.role === 'class_rep') setIsClassRep(true);
      });

    return () => { cancelled = true; };
  }, [user?.id, courseId, isClassRep]);

  return { isClassRep };
}

// ─── Data hook ────────────────────────────────────────────────────────────────

function useUserUnits() {
  const { user } = useAuth();
  const { viewingPeriodId } = useOnboarding();
  const [units, setUnits] = useState<Unit[]>([]);
  const [academicInfo, setAcademicInfo] = useState<AcademicInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadData(user.id, viewingPeriodId);
  }, [user, viewingPeriodId]);

  const loadData = async (userId: string, targetPeriodId: string | null) => {
    // Keep ref for timeout so we can clear it in both places
    let timeout: ReturnType<typeof setTimeout> | null = null;

    try {
      setLoading(true);
      setError(null);

      timeout = setTimeout(() => {
        console.warn('[UnitDashboard] Load timeout - forcing complete');
        setLoading(false);
      }, 8000);

      const { data: info, error: infoError } = await supabase
        .from('student_academic_info')
        .select(`
          course_id, 
          current_year, 
          joining_year, 
          current_period_id,
          courses (
            name
          )
        `)
        .eq('user_id', userId)
        .maybeSingle();

      if (timeout) clearTimeout(timeout);

      if (infoError) throw infoError;
      if (!info) {
        setError('No academic info found. Please complete onboarding.');
        setLoading(false);
        return;
      }

      const courseName = (info as any).courses?.name || (info as any).course_name || 'My Course';

      let periodId: string | null = info.current_period_id ?? null;
      let periodName: string | null = null;

      if (periodId) {
        const { data: period } = await supabase
          .from('academic_periods')
          .select('id, name')
          .eq('id', periodId)
          .maybeSingle();
        periodName = period?.name ?? null;
      } else {
        const { data: period } = await supabase
          .from('academic_periods')
          .select('id, name')
          .eq('course_id', info.course_id)
          .eq('joining_year', info.joining_year)
          .eq('is_active', true)
          .order('sequence', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (period) {
          periodId = period.id;
          periodName = period.name;
        }
      }

      const activePeriodId = targetPeriodId || periodId;

      let activePeriodName = periodName;
      if (targetPeriodId && targetPeriodId !== periodId) {
        const { data: p } = await supabase
          .from('academic_periods')
          .select('name')
          .eq('id', targetPeriodId)
          .maybeSingle();
        activePeriodName = p?.name || 'Archive';
      }

      const newInfo: AcademicInfo = {
        courseId: info.course_id,
        courseName,
        currentYear: info.current_year,
        joiningYear: info.joining_year,
        periodId: activePeriodId,
        periodName: activePeriodName,
      };
      setAcademicInfo(newInfo);

      let fetchedUnits: Unit[] = [];
      if (!activePeriodId) {
        const { data: allUnits, error: unitErr } = await supabase
          .from('units')
          .select('id, name, code')
          .eq('course_id', info.course_id)
          .order('code');

        if (unitErr) throw unitErr;
        fetchedUnits = allUnits ?? [];
      } else {
        const { data: periodUnits, error: unitErr } = await supabase
          .from('units')
          .select('id, name, code')
          .eq('course_id', info.course_id)
          .eq('period_id', activePeriodId)
          .order('code');

        if (unitErr) throw unitErr;
        fetchedUnits = periodUnits ?? [];
      }

      setUnits(fetchedUnits);

      await storage.saveData('USER_UNITS', fetchedUnits);
      await storage.saveData('ACADEMIC_INFO', {
        ...info,
        course: { id: info.course_id, name: courseName, duration: 4 },
      });
    } catch (err: any) {
      console.error('Error loading unit dashboard:', err);
      setError('Failed to load units. Please try again.');

      const cachedUnits = await storage.getData<Unit[]>('USER_UNITS');
      if (cachedUnits) {
        setUnits(cachedUnits);
        setError(null);
      }
    } finally {
      if (timeout) clearTimeout(timeout);
      setLoading(false);
    }
  };

  const refresh = () => {
    if (user) loadData(user.id, viewingPeriodId);
  };

  return { units, academicInfo, loading, error, refresh };
}

// ─── Animation helper ─────────────────────────────────────────────────────────

// Manual token generation function
async function generateTokenManually(): Promise<void> {
  console.log('🔧 Manually generating push token...');
  
  try {
    const token = await registerAndSavePureExpoToken();
    
    if (token) {
      Alert.alert(
        '🎉 Token Generated!',
        `Push token created successfully!\n\nToken: ${token.substring(0, 30)}...\n\nYou should now receive push notifications.`,
        [{ text: 'OK' }]
      );
    } else {
      Alert.alert(
        '❌ Token Generation Failed',
        'Could not generate push token. Please check:\n\n• App is running on physical device\n• Permission is granted\n• Network connection is stable\n\nTry restarting the app.',
        [{ text: 'OK' }]
      );
    }
  } catch (error: any) {
    console.error('❌ Manual token generation error:', error);
    Alert.alert(
      '❌ Error',
      `Failed to generate token: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const tx = useRef(new Animated.Value(10)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(tx, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return <Animated.View style={[style, { opacity, transform: [{ translateY: tx }] }]}>{children}</Animated.View>;
}

// ─── Unit list screen ─────────────────────────────────────────────────────────

function CurrentUnitsView({ onSelectUnit }: { onSelectUnit: (unit: Unit) => void }) {
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const { units, academicInfo, loading, error, refresh } = useUserUnits();
  const { viewingPeriodId, setViewingPeriodId } = useOnboarding();
  const { user } = useAuth();

  // ✅ Role checked directly from DB — no reliance on cached auth context role
  const { isClassRep } = useIsClassRep(academicInfo?.courseId);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitCode, setNewUnitCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const periodLabel = academicInfo?.periodName
    ? `${academicInfo.periodName.toUpperCase()} · YEAR ${academicInfo.currentYear}`
    : academicInfo
    ? `YEAR ${academicInfo.currentYear}`
    : '';

  const sendUnitCreationNotification = async (
    unitId: string,
    courseId: string,
    unitName: string,
    creatorName: string,
  ) => {
    try {
      const { data: enrollments, error: enrollmentsError } = await supabase
        .from('enrollments')
        .select('user_id')
        .eq('course_id', courseId);

      if (enrollmentsError) {
        console.error('[UnitDashboard] Error fetching enrollments:', enrollmentsError);
        return;
      }

      const allUserIds = enrollments?.map((e) => e.user_id) || [];

      if (allUserIds.length === 0) return;

      const notificationTitle = '🏛️ New Unit Created';
      const notificationBody = `${creatorName} created unit "${unitName}" for ${academicInfo?.courseName || 'Course'} ${academicInfo?.currentYear || ''}${academicInfo?.periodName ? ` - ${academicInfo.periodName}` : ''}`;

      const { data: usersWithTokens, error: tokenError } = await supabase
        .from('users')
        .select('id, fcm_token')
        .in('id', allUserIds)
        .not('fcm_token', 'is', null);

      if (tokenError) console.error('[UnitDashboard] Error checking FCM tokens:', tokenError);

      if (usersWithTokens && usersWithTokens.length > 0) {
        try {
          await PushNotificationService.sendToUsers(
            allUserIds,
            notificationTitle,
            notificationBody,
            {
              type: 'unit_creation',
              unitId,
              courseId,
              unitName,
              creatorName,
              courseName: academicInfo?.courseName,
              currentYear: academicInfo?.currentYear,
              periodName: academicInfo?.periodName,
            },
          );
        } catch (pushError) {
          console.error('[UnitDashboard] Error sending push notifications:', pushError);
        }
      }

      // Local confirmation notification for the creator
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: '✅ Unit Created',
            body: `"${unitName}" has been created for ${academicInfo?.courseName || 'Course'} ${academicInfo?.currentYear || ''}${academicInfo?.periodName ? ` - ${academicInfo.periodName}` : ''}`,
            data: {
              type: 'unit_complete',
              unitId,
              unitName,
              courseName: academicInfo?.courseName,
              currentYear: academicInfo?.currentYear,
              periodName: academicInfo?.periodName,
            },
            sound: 'default',
          },
          trigger: null,
        });
      } catch (localError) {
        console.error('[UnitDashboard] Error sending local notification:', localError);
      }
    } catch (error) {
      console.error('[UnitDashboard] Error sending unit creation notification:', error);
    }
  };

  const handleCreateUnit = async () => {
    if (!newUnitName.trim() || !newUnitCode.trim()) {
      Alert.alert('Error', 'Please provide both a name and a code.');
      return;
    }

    if (!academicInfo?.courseId || !academicInfo?.periodId) {
      Alert.alert('Error', 'Missing academic context (course or period).');
      return;
    }

    try {
      setIsSubmitting(true);
      const { data, error } = await supabase
        .from('units')
        .insert({
          name: newUnitName,
          code: newUnitCode.toUpperCase(),
          course_id: academicInfo.courseId,
          period_id: academicInfo.periodId,
        })
        .select()
        .single();

      if (error) throw error;

      try {
        await sendUnitCreationNotification(
          data.id,
          academicInfo.courseId,
          newUnitName,
          user?.user_metadata?.full_name || user?.email || 'Class Representative',
        );
      } catch (notificationError) {
        console.error('Error sending unit creation notification:', notificationError);
      }

      setShowAddModal(false);
      setNewUnitName('');
      setNewUnitCode('');
      refresh();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create unit.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <FadeIn delay={0} style={styles.header}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                {periodLabel ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>◈ {periodLabel}</Text>
                  </View>
                ) : null}
                <Text style={styles.title}>{academicInfo?.courseName ?? 'My Units'}</Text>
              </View>

              {viewingPeriodId && (
                <TouchableOpacity style={styles.archiveBadge} onPress={() => setViewingPeriodId(null)}>
                  <Text style={styles.archiveBadgeText}>EXIT ARCHIVE ✕</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.titleLine} />
            <Text style={styles.subtitle}>
              {loading
                ? 'Loading units...'
                : error
                ? error
                : `${units.length} unit${units.length !== 1 ? 's' : ''} for this period`}
            </Text>
            
            {/* Push Token Generation Button */}
            <FadeIn delay={200}>
              <TouchableOpacity 
                style={styles.pushTokenButton}
                onPress={generateTokenManually}
              >
                <Text style={styles.pushTokenButtonText}>🔧 Generate Push Token</Text>
              </TouchableOpacity>
            </FadeIn>
          </FadeIn>

          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator color="#10b981" />
            </View>
          ) : error ? (
            <View style={styles.centered}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={refresh}>
                <Text style={styles.retryText}>RETRY</Text>
              </TouchableOpacity>
            </View>
          ) : units.length === 0 ? (
            <View style={styles.centered}>
              <Text style={styles.emptyIcon}>◫</Text>
              <Text style={styles.emptyTitle}>No Units Yet</Text>
              <Text style={styles.emptyText}>
                Units will appear here once your Class Representative sets them up for this semester.
              </Text>
            </View>
          ) : (
            <FadeIn delay={100} style={styles.tree}>
              {units.map((unit) => {
                const isSelected = selectedUnit === unit.id;
                return (
                  <TouchableOpacity
                    key={unit.id}
                    style={[styles.unitCard, isSelected && styles.unitCardSelected]}
                    onPress={() => {
                      setSelectedUnit(unit.id);
                      onSelectUnit(unit);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={styles.unitIcon}>
                      <Text style={styles.unitIconText}>◈</Text>
                    </View>
                    <View style={styles.unitInfo}>
                      <Text style={styles.unitName}>{unit.name}</Text>
                      <Text style={styles.unitCode}>{unit.code}</Text>
                    </View>
                    <Text style={[styles.unitArrow, isSelected && styles.unitArrowSelected]}>›</Text>
                  </TouchableOpacity>
                );
              })}
            </FadeIn>
          )}

          <View style={{ height: 100 }} />
        </ScrollView>
      </LinearGradient>

      {/* ✅ FAB only shown after role is confirmed from DB */}
      {isClassRep && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setShowAddModal(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
      )}

      <Modal
        visible={showAddModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAddModal(false)}
      >
        <KeyboardAvoidingView behavior="padding" style={styles.modalOverlay}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Create New Unit</Text>

              <Text style={styles.label}>UNIT CODE</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., CSC 111"
                placeholderTextColor="#3a3a3a"
                value={newUnitCode}
                onChangeText={setNewUnitCode}
                autoCapitalize="characters"
              />

              <Text style={styles.label}>UNIT NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Introduction to Programming"
                placeholderTextColor="#3a3a3a"
                value={newUnitName}
                onChangeText={setNewUnitName}
              />

              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.modalButton, styles.cancelButton]}
                  onPress={() => setShowAddModal(false)}
                  disabled={isSubmitting}
                >
                  <Text style={styles.cancelButtonText}>CANCEL</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalButton, styles.submitButton]}
                  onPress={handleCreateUnit}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#000000" />
                  ) : (
                    <Text style={styles.submitButtonText}>CREATE</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Unit detail screen ────────────────────────────────────────────────────────

function UnitDashboard({ unit, onBack }: { unit: Unit; onBack: () => void }) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <FadeIn delay={0} style={styles.dashHeader}>
          <TouchableOpacity style={styles.backButton} onPress={onBack}>
            <Text style={styles.backArrow}>←</Text>
            <Text style={styles.backText}>BACK TO UNITS</Text>
          </TouchableOpacity>

          <View style={styles.unitMeta}>
            <View style={styles.unitBadge}>
              <Text style={styles.unitBadgeText}>◈ {unit.code}</Text>
            </View>
          </View>
        </FadeIn>
        <Text style={styles.dashUnitName}>{unit.name}</Text>
        <View style={styles.unitLine} />
        <Text style={styles.unitSub}>Unit Channel</Text>

        <Tab.Navigator
          screenOptions={{
            tabBarActiveTintColor: '#10b981',
            tabBarInactiveTintColor: '#3a3a3a',
            tabBarIndicatorStyle: { backgroundColor: '#10b981', height: 1 },
            tabBarStyle: { backgroundColor: '#080808', borderBottomWidth: 1, borderBottomColor: '#141414' },
            tabBarLabelStyle: { fontSize: 9, fontWeight: '700', letterSpacing: 1.5 },
          }}
        >
          <Tab.Screen name="Bulletin" children={() => <UnitBulletinTab unitId={unit.id} />} />
          <Tab.Screen name="Vault" children={() => <VaultTab unitId={unit.id} />} />
        </Tab.Navigator>
      </LinearGradient>
    </SafeAreaView>
  );
}

// ─── Root export ──────────────────────────────────────────────────────────────

export default function UnitExplorer() {
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);

  if (selectedUnit) {
    return <UnitDashboard unit={selectedUnit} onBack={() => setSelectedUnit(null)} />;
  }

  return <CurrentUnitsView onSelectUnit={setSelectedUnit} />;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glow: { position: 'absolute', top: -100, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  header: { paddingTop: 16, paddingBottom: 32 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2, marginBottom: 20 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 38, fontWeight: '900', color: '#ffffff', letterSpacing: -1.2, lineHeight: 44, marginBottom: 14 },
  titleLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  subtitle: { fontSize: 12, color: '#4a4a4a', letterSpacing: 1, textTransform: 'uppercase' },
  tree: { backgroundColor: '#080808', borderRadius: 2, borderWidth: 1, borderColor: '#141414', padding: 16 },
  unitCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0a0a0f', borderRadius: 8, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#1e1e1e' },
  unitCardSelected: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: '#10b981' },
  unitIcon: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  unitIconText: { fontSize: 18, color: '#000000' },
  unitInfo: { flex: 1 },
  unitName: { fontSize: 14, fontWeight: '600', color: '#ffffff', marginBottom: 4 },
  unitCode: { fontSize: 11, color: '#6b7280', letterSpacing: 1 },
  unitArrow: { fontSize: 20, color: '#3a3a3a' },
  unitArrowSelected: { color: '#10b981' },
  centered: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 32 },
  errorText: { fontSize: 13, color: '#ef4444', textAlign: 'center', marginBottom: 16, lineHeight: 20 },
  retryBtn: { borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 2 },
  retryText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2 },
  emptyIcon: { fontSize: 40, color: '#2a2a2a', marginBottom: 16 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#3a3a3a', marginBottom: 8, letterSpacing: 1 },
  emptyText: { fontSize: 12, color: '#2a2a2a', textAlign: 'center', lineHeight: 18 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20 },
  backArrow: { fontSize: 16, color: '#10b981' },
  backText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2 },
  dashHeader: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  unitMeta: { marginBottom: 12 },
  unitBadge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2 },
  unitBadgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2 },
  dashUnitName: { fontSize: 32, fontWeight: '900', color: '#ffffff', letterSpacing: -0.8, lineHeight: 36, marginBottom: 12, paddingHorizontal: 20 },
  unitLine: { width: 36, height: 2, backgroundColor: '#10b981', marginBottom: 8, marginHorizontal: 20 },
  unitSub: { fontSize: 11, color: '#4a4a4a', letterSpacing: 1.5, textTransform: 'uppercase', paddingHorizontal: 20, marginBottom: 4 },
  archiveBadge: { backgroundColor: '#ef444420', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4, borderWidth: 1, borderColor: '#ef444440' },
  archiveBadgeText: { color: '#ef4444', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  fab: { position: 'absolute', bottom: 24, right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84 },
  fabIcon: { fontSize: 24, color: '#000000', fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, borderTopWidth: 1, borderTopColor: '#1e1e1e' },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 24, letterSpacing: -0.5 },
  label: { fontSize: 10, fontWeight: '700', color: '#10b981', marginBottom: 8, letterSpacing: 1.5 },
  input: { backgroundColor: '#050505', borderRadius: 8, borderWidth: 1, borderColor: '#1e1e1e', padding: 12, color: '#ffffff', fontSize: 14, marginBottom: 20 },
  modalButtons: { flexDirection: 'row', gap: 12 },
  modalButton: { flex: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { backgroundColor: '#1e1e1e' },
  cancelButtonText: { color: '#ffffff', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  submitButton: { backgroundColor: '#10b981' },
  submitButtonText: { color: '#000000', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  pushTokenButton: { 
    backgroundColor: '#10b981', 
    paddingHorizontal: 16, 
    paddingVertical: 10, 
    borderRadius: 6, 
    alignItems: 'center', 
    marginTop: 16,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)'
  },
  pushTokenButtonText: { 
    color: '#000000', 
    fontSize: 12, 
    fontWeight: '700', 
    letterSpacing: 1 
  },
});
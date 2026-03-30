import { UnitBulletinTab } from '@/components/tabs/unit-bulletin-tab';
import { VaultTab } from '@/components/tabs/vault-tab';
import { useAuth } from '@/contexts/auth-context';
import { useOnboarding } from '@/contexts/onboarding-context';
import { PushNotificationService } from '@/lib/push-notification-service';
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

// ─── Data hook ────────────────────────────────────────────────────────────────

function useUserUnits() {
  const { user, role } = useAuth();
  const { viewingPeriodId } = useOnboarding();
  const [units, setUnits] = useState<Unit[]>([]);
  const [academicInfo, setAcademicInfo] = useState<AcademicInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadData(user.id, viewingPeriodId, role);
  }, [user, viewingPeriodId, role]);

  const loadData = async (userId: string, targetPeriodId: string | null, userRole: string | null) => {
    try {
      console.log('[UnitDashboard] 📊 Loading units data...');
      console.log('[UnitDashboard] 👤 User ID:', userId);
      console.log('[UnitDashboard] 🎭 User Role:', userRole);
      console.log('[UnitDashboard] 🎯 Target Period ID:', targetPeriodId);
      
      setLoading(true);
      setError(null);

      let info: any = null;
      const isClassRep = userRole?.toLowerCase() === 'class_rep' || userRole?.toUpperCase() === 'CLASS_REP';
      
      console.log('[UnitDashboard] 🏫 Is Class Rep:', isClassRep);

      // First try to get student_academic_info (for both students and class reps who went through onboarding)
      console.log('[UnitDashboard] 🔍 Checking student_academic_info first...');
      const { data: studentInfo, error: studentInfoError } = await supabase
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
        .eq('is_archived', false)
        .maybeSingle();

      console.log('[UnitDashboard] 📋 Student info query result:', { studentInfo, studentInfoError });

      if (studentInfoError) {
        console.error('[UnitDashboard] ❌ Student info query error:', studentInfoError);
      }

      if (studentInfo) {
        console.log('[UnitDashboard] ✅ Found student academic info (including for class reps who went through onboarding)');
        info = studentInfo;
      } else if (isClassRep) {
        console.log('[UnitDashboard] 🎓 No student info found for class rep, checking enrollments...');
        // For class reps without student info, get academic context from enrollments table
        const { data: enrollment, error: enrollmentError } = await supabase
          .from('enrollments')
          .select(`
            course_id, 
            joining_year, 
            role,
            courses!enrollments_course_id_fkey(
              name
            )
          `)
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle();

        console.log('[UnitDashboard] 📋 Enrollment query result:', { enrollment, enrollmentError });

        if (enrollmentError) {
          console.error('[UnitDashboard] ❌ Enrollment query error:', enrollmentError);
          throw enrollmentError;
        }
        
        if (!enrollment) {
          console.warn('[UnitDashboard] ⚠️ No active enrollment found for class rep');
          setError('No active enrollment found. Please contact administrator.');
          setLoading(false);
          return;
        }

        info = {
          course_id: enrollment.course_id,
          joining_year: enrollment.joining_year,
          courses: { name: (enrollment as any).courses?.name || 'Course' }
        };
        
        console.log('[UnitDashboard] ✅ Class rep academic context loaded from enrollments:', info);
      } else {
        console.warn('[UnitDashboard] ⚠️ No student academic info found');
        setError('No academic info found. Please complete onboarding.');
        setLoading(false);
        return;
      }

      // Use name from courses table if available, else fallback
      const courseName = (info as any).courses?.name || (info as any).course_name || 'My Course';
      console.log('[UnitDashboard] 📚 Course name resolved:', courseName);

      // 2. Resolve period details (if current_period_id is set for students, or get active period for class reps)
      let periodId: string | null = null;
      let periodName: string | null = null;

      console.log('[UnitDashboard] 📅 Resolving period details...');
      console.log('[UnitDashboard] 📋 Info current_period_id:', info.current_period_id);

      if (info.current_period_id) {
        console.log('[UnitDashboard] 🎓 Student has current period, fetching period details...');
        // Students with current period
        const { data: period, error: periodError } = await supabase
          .from('academic_periods')
          .select('id, name')
          .eq('id', info.current_period_id)
          .maybeSingle();

        console.log('[UnitDashboard] 📅 Period query result:', { period, periodError });

        if (periodError) {
          console.error('[UnitDashboard] ❌ Period query error:', periodError);
        } else {
          periodId = period?.id ?? null;
          periodName = period?.name ?? null;
          console.log('[UnitDashboard] ✅ Student period resolved:', { periodId, periodName });
        }
      } else {
        console.log('[UnitDashboard] 🔍 No current period, searching for active period...');
        // For class reps or students without period, get most recent active period for this course + joining year
        const { data: period, error: periodError } = await supabase
          .from('academic_periods')
          .select('id, name')
          .eq('course_id', info.course_id)
          .eq('joining_year', info.joining_year)
          .eq('is_active', true)
          .order('sequence', { ascending: false })
          .limit(1)
          .maybeSingle();

        console.log('[UnitDashboard] 📅 Active period query result:', { period, periodError });

        if (periodError) {
          console.error('[UnitDashboard] ❌ Active period query error:', periodError);
        } else if (period) {
          periodId = period.id;
          periodName = period.name;
          console.log('[UnitDashboard] ✅ Active period resolved:', { periodId, periodName });
        } else {
          console.warn('[UnitDashboard] ⚠️ No active period found for course/year combination');
        }
      }

      const activePeriodId = targetPeriodId || periodId;
      console.log('[UnitDashboard] 🎯 Final active period ID:', activePeriodId);
      
      // Fetch period name for display if viewing archive
      let activePeriodName = periodName;
      if (targetPeriodId && targetPeriodId !== periodId) {
        console.log('[UnitDashboard] 📦 Fetching archive period name...');
        const { data: p } = await supabase.from('academic_periods').select('name').eq('id', targetPeriodId).maybeSingle();
        activePeriodName = p?.name || 'Archive';
        console.log('[UnitDashboard] 📦 Archive period name resolved:', activePeriodName);
      }

      const newInfo = {
        courseId: info.course_id,
        courseName: courseName,
        currentYear: info.current_year || info.joining_year, // Use joining_year for class reps
        joiningYear: info.joining_year,
        periodId: activePeriodId,
        periodName: activePeriodName,
      };
      
      console.log('[UnitDashboard] 📋 Final academic info:', newInfo);
      setAcademicInfo(newInfo);

      // 3. Fetch units for this course + period
      console.log('[UnitDashboard] 🏛️ Fetching units...');
      let fetchedUnits = [];
      
      if (!activePeriodId) {
        console.log('[UnitDashboard] 📚 No period, fetching all units for course...');
        // No period yet — show all units for the course
        const { data: allUnits, error: unitErr } = await supabase
          .from('units')
          .select('id, name, code')
          .eq('course_id', info.course_id)
          .order('code');

        console.log('[UnitDashboard] 📚 All units query result:', { allUnits, unitErr });

        if (unitErr) throw unitErr;
        fetchedUnits = allUnits ?? [];
      } else {
        console.log('[UnitDashboard] 📅 Fetching units for specific period...');
        const { data: periodUnits, error: unitErr } = await supabase
          .from('units')
          .select('id, name, code')
          .eq('course_id', info.course_id)
          .eq('period_id', activePeriodId)
          .order('code');

        console.log('[UnitDashboard] 📅 Period units query result:', { periodUnits, unitErr });

        if (unitErr) throw unitErr;
        fetchedUnits = periodUnits ?? [];
      }
      
      console.log('[UnitDashboard] ✅ Units fetched successfully:', fetchedUnits.length, 'units');
      setUnits(fetchedUnits);
      
      // Cache the loaded data
      console.log('[UnitDashboard] 💾 Caching data...');
      await storage.saveData('USER_UNITS', fetchedUnits);
      await storage.saveData('ACADEMIC_INFO', {
        ...info,
        course: { id: info.course_id, name: courseName, duration: 4 }
      });
      console.log('[UnitDashboard] ✅ Data cached successfully');
      
    } catch (err: any) {
      console.error('[UnitDashboard] ❌ Error loading unit dashboard:', err);
      console.error('[UnitDashboard] 📊 Error details:', {
        message: err.message,
        code: err.code,
        details: err.details,
        hint: err.hint
      });
      setError('Failed to load units. Please try again.');
      
      // Try to load fallback from cache
      console.log('[UnitDashboard] 🔄 Attempting to load from cache...');
      const cachedUnits = await storage.getData<any[]>('USER_UNITS');
      if (cachedUnits) {
        console.log('[UnitDashboard] ✅ Loaded', cachedUnits.length, 'units from cache');
        setUnits(cachedUnits);
        setError(null); // Clear error if we have cached data
      } else {
        console.log('[UnitDashboard] ⚠️ No cached data available');
      }
    } finally {
      setLoading(false);
      console.log('[UnitDashboard] 🏁 Loading process completed');
    }
  };

  const refresh = () => {
    if (user) loadData(user.id, viewingPeriodId, role);
  };

  return { units, academicInfo, loading, error, refresh };
}

// ─── Animation helper ─────────────────────────────────────────────────────────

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
  const { user, role } = useAuth();
  
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitCode, setNewUnitCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Period creation states
  const [newPeriodName, setNewPeriodName] = useState('');
  const [newPeriodSlug, setNewPeriodSlug] = useState('');
  const [newPeriodSequence, setNewPeriodSequence] = useState(1);
  const [newPeriodStartDate, setNewPeriodStartDate] = useState('');
  const [newPeriodEndDate, setNewPeriodEndDate] = useState('');
  const [isSubmittingPeriod, setIsSubmittingPeriod] = useState(false);

  const periodLabel = academicInfo?.periodName
    ? `${academicInfo.periodName.toUpperCase()} · YEAR ${academicInfo.currentYear || academicInfo.joiningYear || 'Unknown'}`
    : academicInfo
    ? `YEAR ${academicInfo.currentYear || academicInfo.joiningYear || 'Unknown'}`
    : '';

  const isClassRep = role?.toLowerCase() === 'class_rep' || role?.toUpperCase() === 'CLASS_REP';

  // Add debug logs
  console.log('[UnitDashboard] 📊 Component state:', {
    academicInfo,
    periodLabel,
    isClassRep,
    unitsCount: units.length,
    loading,
    error
  });

  // Send unit creation notification to users in course
  const sendUnitCreationNotification = async (unitId: string, courseId: string, unitName: string, creatorName: string) => {
    try {
      console.log('[UnitDashboard] 📡 Sending unit creation notification...');
      
      // Get all users enrolled in the course
      const { data: enrollments, error: enrollmentsError } = await supabase
        .from('enrollments')
        .select('user_id')
        .eq('course_id', courseId);
      
      if (enrollmentsError) {
        console.error('[UnitDashboard] ❌ Error fetching enrollments:', enrollmentsError);
        return;
      }
      
      const allUserIds = enrollments?.map(e => e.user_id) || [];
      
      console.log('[UnitDashboard] 👥 Found', allUserIds.length, 'users to notify');
      
      if (allUserIds.length > 0) {
        const notificationTitle = '🏛️ New Unit Created';
        const notificationBody = `${creatorName} created unit "${unitName}" for ${academicInfo?.courseName || 'Course'} ${academicInfo?.currentYear || ''}${academicInfo?.periodName ? ` - ${academicInfo.periodName}` : ''}`;
        
        // Check if users have FCM tokens first
        const { data: usersWithTokens, error: tokenError } = await supabase
          .from('users')
          .select('id, fcm_token')
          .in('id', allUserIds)
          .not('fcm_token', 'is', null);
        
        console.log('[UnitDashboard] 📱 Users with FCM tokens:', usersWithTokens?.length || 0);
        
        if (tokenError) {
          console.error('[UnitDashboard] ❌ Error checking FCM tokens:', tokenError);
        }
        
        // Only try push notifications if users have tokens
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
                periodName: academicInfo?.periodName
              }
            );
            
            console.log('[UnitDashboard] ✅ Push notifications sent successfully');
          } catch (pushError) {
            console.error('[UnitDashboard] ❌ Error sending push notifications:', pushError);
            console.log('[UnitDashboard] 📬 Notification details:', {
              title: notificationTitle,
              body: notificationBody,
              recipients: allUserIds.length,
              unitId,
              courseId
            });
          }
        } else {
          console.log('[UnitDashboard] ⚠️ No FCM tokens found, skipping push notifications');
        }
        
        // Also send a local notification to current user as confirmation
        try {
          await Notifications.scheduleNotificationAsync({
            content: {
              title: '✅ Unit Created',
              body: `"${unitName}" has been created for ${academicInfo?.courseName || 'Course'} ${academicInfo?.currentYear || ''}${academicInfo?.periodName ? ` - ${academicInfo.periodName}` : ''}`,
              data: { type: 'unit_complete', unitId, unitName, courseName: academicInfo?.courseName, currentYear: academicInfo?.currentYear, periodName: academicInfo?.periodName },
              sound: 'default',
            },
            trigger: null, // Show immediately
          });
        } catch (localError) {
          console.error('[UnitDashboard] ❌ Error sending local notification:', localError);
        }
      }
      
      console.log('[UnitDashboard] ✅ Unit creation notification processed');
      
    } catch (error) {
      console.error('[UnitDashboard] ❌ Error sending unit creation notification:', error);
    }
  };

  const handleCreateUnit = async () => {
    console.log('[UnitDashboard] 🏛️ Starting unit creation...');
    console.log('[UnitDashboard] 📝 Unit name:', newUnitName);
    console.log('[UnitDashboard] 📝 Unit code:', newUnitCode);
    console.log('[UnitDashboard] 📋 Academic info:', academicInfo);
    console.log('[UnitDashboard] 🎭 User role:', role);
    
    if (!newUnitName.trim() || !newUnitCode.trim()) {
      console.warn('[UnitDashboard] ⚠️ Missing unit name or code');
      Alert.alert('Error', 'Please provide both a name and a code.');
      return;
    }
    
    if (!academicInfo?.courseId) {
      console.error('[UnitDashboard] ❌ Missing course context');
      Alert.alert('Error', 'Missing course context.');
      return;
    }

    // Check if period exists (required for all users)
    if (!academicInfo?.periodId) {
      console.error('[UnitDashboard] ❌ Missing period context:', {
        courseId: academicInfo?.courseId,
        periodId: academicInfo?.periodId,
        isClassRep,
        hasAcademicInfo: !!academicInfo
      });
      
      if (isClassRep) {
        // Show period creation modal instead of error
        setShowAddModal(false);
        setShowPeriodModal(true);
      } else {
        Alert.alert('Error', 'Missing academic context (course or period).');
      }
      return;
    }

    console.log('[UnitDashboard] ✅ Validation passed, proceeding with unit creation...');

    try {
      setIsSubmitting(true);
      console.log('[UnitDashboard] 📤 Inserting unit into database...');
      
      const unitData = {
        name: newUnitName,
        code: newUnitCode.toUpperCase(),
        course_id: academicInfo.courseId,
        period_id: academicInfo.periodId // Always required
      };

      console.log('[UnitDashboard] 📊 Unit data to insert:', unitData);
      
      const { data, error } = await supabase
        .from('units')
        .insert(unitData)
        .select()
        .single();

      console.log('[UnitDashboard] 📊 Unit insertion result:', { data, error });
        
      if (error) {
        console.error('[UnitDashboard] ❌ Unit insertion error:', error);
        throw error;
      }
      
      console.log('[UnitDashboard] ✅ Unit created successfully:', data);
      
      // Send notification to enrolled students about new unit
      try {
        console.log('[UnitDashboard] 📡 Sending unit creation notifications...');
        await sendUnitCreationNotification(
          data.id,
          academicInfo.courseId,
          newUnitName,
          user?.user_metadata?.full_name || user?.email || 'Class Representative'
        );
        console.log('[UnitDashboard] ✅ Notifications sent successfully');
      } catch (notificationError) {
        console.error('[UnitDashboard] ❌ Error sending unit creation notification:', notificationError);
        // Don't fail the unit creation if notification fails
      }
      
      console.log('[UnitDashboard] 🧹 Cleaning up modal state...');
      setShowAddModal(false);
      setNewUnitName('');
      setNewUnitCode('');
      
      console.log('[UnitDashboard] 🔄 Refreshing units list...');
      refresh();
      
      console.log('[UnitDashboard] ✅ Unit creation process completed successfully');
    } catch (err: any) {
      console.error('[UnitDashboard] ❌ Unit creation failed:', err);
      console.error('[UnitDashboard] 📊 Error details:', {
        message: err.message,
        code: err.code,
        details: err.details,
        hint: err.hint
      });
      Alert.alert('Error', err.message || 'Failed to create unit.');
    } finally {
      setIsSubmitting(false);
      console.log('[UnitDashboard] 🏁 Unit creation process finished');
    }
  };

  const handleCreatePeriod = async () => {
    console.log('[UnitDashboard] 📅 Starting period creation...');
    console.log('[UnitDashboard] 📝 Period name:', newPeriodName);
    console.log('[UnitDashboard] 📝 Period slug:', newPeriodSlug);
    
    if (!newPeriodName.trim() || !newPeriodSlug.trim()) {
      Alert.alert('Error', 'Please provide both a period name and slug.');
      return;
    }

    if (!academicInfo?.courseId) {
      Alert.alert('Error', 'Missing course context.');
      return;
    }

    try {
      setIsSubmittingPeriod(true);
      console.log('[UnitDashboard] 📤 Inserting period into database...');
      
      const { data, error } = await supabase
        .from('academic_periods')
        .insert({
          course_id: academicInfo.courseId,
          joining_year: academicInfo.joiningYear,
          name: newPeriodName,
          slug: newPeriodSlug.toLowerCase().replace(/\s+/g, '-'),
          sequence: newPeriodSequence,
          start_date: newPeriodStartDate || new Date().toISOString().split('T')[0],
          end_date: newPeriodEndDate || new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
          is_active: true,
          is_archived: false,
          created_by: user?.id
        })
        .select()
        .single();

      console.log('[UnitDashboard] 📊 Period insertion result:', { data, error });
        
      if (error) {
        console.error('[UnitDashboard] ❌ Period insertion error:', error);
        throw error;
      }
      
      console.log('[UnitDashboard] ✅ Period created successfully:', data);
      
      // Send notification to enrolled students about new period
      try {
        console.log('[UnitDashboard] 📡 Sending period creation notifications...');
        
        // Get all users enrolled in the course
        const { data: enrollments, error: enrollmentsError } = await supabase
          .from('enrollments')
          .select('user_id')
          .eq('course_id', academicInfo.courseId);
        
        if (enrollmentsError) {
          console.error('[UnitDashboard] ❌ Error fetching enrollments:', enrollmentsError);
        } else {
          const allUserIds = enrollments?.map(e => e.user_id) || [];
          
          console.log('[UnitDashboard] 👥 Found', allUserIds.length, 'students to notify about new period');
          
          if (allUserIds.length > 0) {
            const notificationTitle = '📅 New Academic Period Created';
            const notificationBody = `${user?.user_metadata?.full_name || user?.email || 'Class Representative'} created academic period "${newPeriodName}" for ${academicInfo?.courseName || 'Course'} ${academicInfo?.joiningYear || ''}`;
            
            // Check if users have FCM tokens first
            const { data: usersWithTokens, error: tokenError } = await supabase
              .from('users')
              .select('id, fcm_token')
              .in('id', allUserIds)
              .not('fcm_token', 'is', null);
            
            console.log('[UnitDashboard] 📱 Users with FCM tokens:', usersWithTokens?.length || 0);
            
            if (tokenError) {
              console.error('[UnitDashboard] ❌ Error checking FCM tokens:', tokenError);
            }
            
            // Only try push notifications if users have tokens
            if (usersWithTokens && usersWithTokens.length > 0) {
              try {
                await PushNotificationService.sendToUsers(
                  allUserIds,
                  notificationTitle,
                  notificationBody,
                  {
                    type: 'period_creation',
                    periodId: data.id,
                    courseId: academicInfo.courseId,
                    periodName: newPeriodName,
                    creatorName: user?.user_metadata?.full_name || user?.email || 'Class Representative',
                    courseName: academicInfo?.courseName,
                    joiningYear: academicInfo?.joiningYear
                  }
                );
                
                console.log('[UnitDashboard] ✅ Push notifications sent successfully');
              } catch (pushError) {
                console.error('[UnitDashboard] ❌ Error sending push notifications:', pushError);
              }
            } else {
              console.log('[UnitDashboard] ⚠️ No FCM tokens found, skipping push notifications');
            }
            
            // Also send a local notification to current user as confirmation
            try {
              await Notifications.scheduleNotificationAsync({
                content: {
                  title: '✅ Academic Period Created',
                  body: `"${newPeriodName}" has been created for ${academicInfo?.courseName || 'Course'} ${academicInfo?.joiningYear || ''}`,
                  data: { type: 'period_complete', periodId: data.id, periodName: newPeriodName, courseName: academicInfo?.courseName, joiningYear: academicInfo?.joiningYear },
                  sound: 'default',
                },
                trigger: null, // Show immediately
              });
            } catch (localError) {
              console.error('[UnitDashboard] ❌ Error sending local notification:', localError);
            }
          }
        }
        
        console.log('[UnitDashboard] ✅ Period creation notification processed');
        
      } catch (notificationError) {
        console.error('[UnitDashboard] ❌ Error sending period creation notification:', notificationError);
        // Don't fail period creation if notification fails
      }
      
      // Clean up modal state
      setShowPeriodModal(false);
      setNewPeriodName('');
      setNewPeriodSlug('');
      setNewPeriodSequence(1);
      setNewPeriodStartDate('');
      setNewPeriodEndDate('');
      
      // Refresh to load the new period
      refresh();
      
      // Show unit creation modal now that period exists
      setTimeout(() => {
        setShowAddModal(true);
      }, 500);
      
      Alert.alert('Success', 'Academic period created successfully! Students have been notified.');
      
    } catch (err: any) {
      console.error('[UnitDashboard] ❌ Period creation failed:', err);
      Alert.alert('Error', err.message || 'Failed to create academic period.');
    } finally {
      setIsSubmittingPeriod(false);
      console.log('[UnitDashboard] 🏁 Period creation process finished');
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

                <Text style={styles.title}>
                  {academicInfo?.courseName ?? 'My Units'}
                </Text>
              </View>

              {viewingPeriodId && (
                <TouchableOpacity 
                   style={styles.archiveBadge}
                   onPress={() => setViewingPeriodId(null)}
                >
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

      {isClassRep && (
        <TouchableOpacity 
          style={styles.fab} 
          onPress={() => setShowAddModal(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
      )}

      {/* Add Unit Modal */}
      <Modal
        visible={showAddModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAddModal(false)}
      >
        <SafeAreaView style={styles.modalOverlay}>
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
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
          </SafeAreaView>
        </Modal>

      {/* Create Period Modal */}
      <Modal
        visible={showPeriodModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPeriodModal(false)}
      >
        <SafeAreaView style={styles.modalOverlay}>
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Create Academic Period</Text>
              
              <Text style={styles.label}>PERIOD NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., First Semester 2024"
                placeholderTextColor="#3a3a3a"
                value={newPeriodName}
                onChangeText={setNewPeriodName}
              />

              <Text style={styles.label}>PERIOD SLUG</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., first-semester-2024"
                placeholderTextColor="#3a3a3a"
                value={newPeriodSlug}
                onChangeText={setNewPeriodSlug}
                autoCapitalize="none"
              />

              <Text style={styles.label}>SEQUENCE</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., 1"
                placeholderTextColor="#3a3a3a"
                value={newPeriodSequence.toString()}
                onChangeText={(text) => setNewPeriodSequence(parseInt(text) || 1)}
                keyboardType="numeric"
              />

              <Text style={styles.label}>START DATE (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#3a3a3a"
                value={newPeriodStartDate}
                onChangeText={setNewPeriodStartDate}
              />

              <Text style={styles.label}>END DATE (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#3a3a3a"
                value={newPeriodEndDate}
                onChangeText={setNewPeriodEndDate}
              />

              <View style={styles.modalButtons}>
                <TouchableOpacity 
                  style={[styles.modalButton, styles.cancelButton]} 
                  onPress={() => setShowPeriodModal(false)}
                  disabled={isSubmittingPeriod}
                >
                  <Text style={styles.cancelButtonText}>CANCEL</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[styles.modalButton, styles.submitButton]} 
                  onPress={handleCreatePeriod}
                  disabled={isSubmittingPeriod}
                >
                  {isSubmittingPeriod ? (
                    <ActivityIndicator size="small" color="#000000" />
                  ) : (
                    <Text style={styles.submitButtonText}>CREATE PERIOD</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
        </SafeAreaView>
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
    return (
      <UnitDashboard
        unit={selectedUnit}
        onBack={() => setSelectedUnit(null)}
      />
    );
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
  // Modal & FAB styles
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
});

import { useAuth } from '@/contexts/auth-context';
import { ArchiveMode, ArchiveModeService } from '@/lib/archive-mode-service';
import HomeDataService from '@/lib/home-data-service';
import { SupabaseHelper, supabase } from '@/lib/supabase-client';
import { storage } from '@/lib/storage';
import { useDataWithCache } from '@/lib/use-data-with-cache';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FloatingHelpButton } from '@/components/ui/floating-help-button';

const { width } = Dimensions.get('window');

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  glowOrb: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(16,185,129,0.07)',
    zIndex: 0,
  },
  scrollView: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotContainer: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  dotRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 3,
  },
  dateText: {
    fontSize: 10,
    color: '#4a4a4a',
    letterSpacing: 2,
    fontWeight: '600',
  },
  greeting: {
    fontSize: 52,
    fontWeight: '900',
    color: '#ffffff',
    lineHeight: 56,
    letterSpacing: -1.5,
    marginBottom: 16,
  },
  greetingLine: {
    width: 48,
    height: 2,
    backgroundColor: '#10b981',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '500',
  },
  courseCard: {
    borderRadius: 2,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    overflow: 'hidden',
  },
  courseGradient: {
    padding: 24,
  },
  courseTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  courseBadge: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  courseBadgeText: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2,
  },
  changeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  changeButtonText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  courseName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.5,
    marginBottom: 12,
    lineHeight: 30,
  },
  courseDivider: {
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.15)',
    marginBottom: 12,
  },
  courseFaculty: {
    fontSize: 12,
    color: '#6a6a6a',
    marginBottom: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  courseDepartment: {
    fontSize: 12,
    color: '#5a5a5a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  unitsInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  unitsCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  enrollmentInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  enrollmentCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  playStoreInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  playStoreText: {
    fontSize: 10,
    color: '#6a6a6a',
    fontWeight: '500',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  noCourseCard: {
    borderRadius: 2,
    padding: 32,
    marginBottom: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderStyle: 'dashed',
    backgroundColor: '#080808',
  },
  noCourseGlyph: {
    fontSize: 40,
    color: '#2a2a2a',
    marginBottom: 16,
  },
  noCourseTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  noCourseSubtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  holidayCard: {
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 20,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.18)',
  },
  holidayEyebrow: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  holidayTitle: {
    fontSize: 18,
    color: '#ffffff',
    fontWeight: '800',
    marginBottom: 8,
  },
  holidayText: {
    fontSize: 12,
    color: '#5a5a5a',
    lineHeight: 18,
  },
  archiveModeCard: {
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderRadius: 2,
    padding: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.24)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  archiveModeTextWrap: {
    flex: 1,
  },
  archiveModeLabel: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 3,
  },
  archiveModeTitle: {
    fontSize: 13,
    color: '#ffffff',
    fontWeight: '700',
  },
  archiveExitButton: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 2,
  },
  archiveExitText: {
    color: '#10b981',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 2.5,
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  statsSection: {
    marginBottom: 32,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#181818',
  },
  statIcon: {
    fontSize: 16,
    color: '#10b981',
    marginBottom: 10,
  },
  statNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -1,
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 10,
    color: '#4a4a4a',
    textAlign: 'center',
    lineHeight: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activitySection: {
    marginBottom: 16,
  },
  activityList: {
    gap: 8,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 16,
    borderWidth: 1,
    borderColor: '#141414',
    gap: 14,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityIcon: {
    fontSize: 13,
    color: '#10b981',
    fontWeight: '700',
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#e0e0e0',
    marginBottom: 3,
    letterSpacing: 0.1,
  },
  activityTime: {
    fontSize: 11,
    color: '#3a3a3a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activityArrow: {
    fontSize: 20,
    color: '#2a2a2a',
    fontWeight: '300',
  },
  noActivity: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
  },
  noActivityText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4a4a4a',
    marginBottom: 8,
    textAlign: 'center',
  },
  noActivitySubtext: {
    fontSize: 12,
    color: '#2a2a2a',
    textAlign: 'center',
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#0a0a0a',
    borderRadius: 8,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 16,
    textAlign: 'center',
  },
  courseList: {
    gap: 8,
  },
  courseOption: {
    backgroundColor: '#080808',
    borderRadius: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: '#141414',
  },
  selectedCourseOption: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: '#10b981',
  },
  courseOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 2,
  },
  courseOptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  selectedIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedIndicatorText: {
    fontSize: 12,
    color: '#000000',
    fontWeight: '700',
  },
  courseOptionSubtext: {
    fontSize: 12,
    color: '#6a6a6a',
  },
  modalCancelButton: {
    backgroundColor: '#141414',
    borderRadius: 4,
    padding: 12,
    marginTop: 8,
  },
  modalCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    textAlign: 'center',
  },
});
//home screen showing the course, and stats
function FadeInView({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 600,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 600,
        delay,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

function PulsingDot() {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.6, duration: 900, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 900, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0, duration: 900, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0.4, duration: 900, useNativeDriver: true }),
        ]),
      ])
    ).start();
  }, []);

  return (
    <View style={styles.dotContainer}>
      <Animated.View style={[styles.dotRing, { transform: [{ scale }], opacity }]} />
      <View style={styles.dot} />
    </View>
  );
}

export default function HomeScreen() {
  const { user, role, isEnrolled, loading: authLoading } = useAuth();
  const router = useRouter();

  // Simplified state for invite code flow
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [academicInfo, setAcademicInfo] = useState<any>(null);
  const [availableCourses, setAvailableCourses] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showCourseSwitcher, setShowCourseSwitcher] = useState(false);
  const [enrollmentCounts, setEnrollmentCounts] = useState<Record<string, number>>({});
  const [archiveMode, setArchiveMode] = useState<ArchiveMode | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Enrollment check
  useEffect(() => {
    if (!authLoading && user && !isEnrolled && role !== 'admin') {
      router.replace('/auth');
    }
  }, [authLoading, user, isEnrolled, role]);

  // Simplified functions - using same method as settings.tsx
  const refreshCourse = async () => {
   // console.log('Course refresh requested');
    try {
      if (!user?.id) return;

      // Get user's enrollment/course info using the same reliable method as settings
      const { data: userData } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

      const isClassRep = userData?.role === 'class_rep';
      
      let courseInfo = null;
      
      if (isClassRep) {
        // For class reps, get all classes they're enrolled/assigned to through class_enrollments
        const { data: enrollmentData, error: enrollmentError } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .eq('user_id', user.id)
          .eq('is_active', true);
        
        if (enrollmentError) {
          console.error('[Index] Class rep enrollment query failed:', enrollmentError);
        } else if (enrollmentData && enrollmentData.length > 0) {
          // Get all class details for the enrolled classes
          const classIds = enrollmentData.map(e => e.class_id);
          const { data: classesData, error: classesError } = await supabase
            .from('classes')
            .select('id, course_name, name, code, faculty')
            .in('id', classIds);
          
          if (classesError) {
            console.error('[Index] Classes data query failed:', classesError);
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
                console.log('[Index] Enrollment count for class', classData.id, ':', count, 'Error:', countError);
              } else if (countError) {
                console.error('[Index] Failed to get enrollment count for class', classData.id, countError);
                // Fallback: try without is_active filter
                const { count: fallbackCount, error: fallbackError } = await supabase
                  .from('class_enrollments')
                  .select('*', { count: 'exact', head: true })
                  .eq('class_id', classData.id);
                
                if (!fallbackError && fallbackCount !== null) {
                  counts[classData.id] = fallbackCount;
                  console.log('[Index] Fallback count for class', classData.id, ':', fallbackCount);
                }
              }
            }
            setEnrollmentCounts(counts);
            
            // Transform class data for course switcher
            const allCourses = classesData.map(classData => ({
              id: classData.id,
              name: classData.course_name,
              faculty: classData.faculty || classData.course_name || 'General Studies',
              department: classData.course_name || classData.faculty || 'General Studies',
              code: classData.code,
              displayName: classData.name
            }));
            
            // Set available courses for switcher
            setAvailableCourses(allCourses);
            
            // Use first course as default (or maintain previously selected if it exists)
            const defaultCourse = selectedCourse && allCourses.find(c => c.id === selectedCourse.id) 
              ? selectedCourse 
              : allCourses[0];
            
            courseInfo = defaultCourse;
            
            console.log('[Index] Class rep enrolled in multiple classes:', {
              totalEnrollments: enrollmentData.length,
              availableCourses: allCourses.length,
              selectedCourse: defaultCourse.name
            });
          }
        } else {
          console.warn('[Index] Class rep not enrolled in any class:', user.id);
          setAvailableCourses([]);
        }
      } else {
        // For students, use same reliable method as settings.tsx
        try {
          const { InviteCodeService } = await import('@/lib/invite-code-service');
          const enrolledClass = await InviteCodeService.getUserClassEnrollments(user.id);
          if (enrolledClass) {
            courseInfo = {
              id: enrolledClass.id,
              name: enrolledClass.course_name,
              faculty: enrolledClass.course_name || 'General Studies',
              department: enrolledClass.course_name || 'General Studies'
            };
          }
        } catch (error) {
          console.error('[Home] Error loading course enrollment:', error);
        }
      }

      if (courseInfo) {
        setSelectedCourse(courseInfo);
        console.log('[Home] Course loaded:', courseInfo);
      } else {
        console.log('[Home] No course info available');
      }
    } catch (error) {
      console.error('[Home] Error loading course:', error);
    }
  };

  const switchCourse = (course: any) => {
    setSelectedCourse(course);
    setShowCourseSwitcher(false);
  };
// add a functionility of indicating when there is no internet instead of routing to the login screen
  // Cache-first data loading: shows cached data immediately, syncs fresh data in background
  const { data: homeData, loading, refresh: refreshHomeData } = useDataWithCache({
    cacheKey: '@cache_home_data',
    fetchFn: () => HomeDataService.getHomeData(false),
  });

  
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (user?.id) {
        await HomeDataService.clearUserCache(user.id);
      } else {
        await storage.clearCache();
      }
      await refreshHomeData();
      await refreshCourse();
    } catch (err) {
      console.error('[Home] Refresh failed:', err);
    } finally {
      setRefreshing(false);
    }
  }, [refreshCourse, refreshHomeData, user?.id]);

  // Load course on component mount (only if no course already selected)
  useEffect(() => {
    if (user && !selectedCourse) {
      refreshCourse();
    }
  }, [user]);

  useEffect(() => {
    // Set up real-time subscriptions after initial data loads
    const user = SupabaseHelper.getCurrentUser();
    if (!user) return;

    user.then((currentUser) => {
      if (!currentUser) return;

      unsubscribeRef.current = HomeDataService.subscribeToHomeUpdates(
        currentUser.id,
        () => {
          // Refresh data when real-time updates arrive
          refreshHomeData().catch(console.error);
        }
      );
    });

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      ArchiveModeService.get().then((mode) => {
        if (mounted) setArchiveMode(mode);
      });
      refreshHomeData().catch(console.error);
      return () => {
        mounted = false;
      };
    }, [refreshHomeData]),
  );

  const stats = [
    { number: homeData?.stats.activeUnits.toString() || '0', label: 'Active\nUnits', icon: '◈' },
    { number: homeData?.stats.totalMaterials.toString() || '0', label: 'Study\nMaterials', icon: '◉' },
  ];

  const activities = homeData?.activities.slice(0, 5) || [];
  const isHolidayState = !!selectedCourse && !loading && !archiveMode && (homeData?.stats.activeUnits || 0) === 0;

  const exitArchiveMode = async () => {
    await ArchiveModeService.exit();
    setArchiveMode(null);
    if (user?.id) await HomeDataService.clearUserCache(user.id);
    await refreshHomeData();
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'announcement':
        return '!';
      case 'assignment':
        return '✓';
      case 'file':
        return '+';
      case 'material':
        return '+';
      default:
        return '';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Ambient background grid */}
      <View style={styles.gridOverlay} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      {/* Glow orb */}
      <View style={styles.glowOrb} pointerEvents="none" />

      <LinearGradient
        colors={['#000000', '#050f05', '#000000']}
        style={styles.gradient}
      >
        <ScrollView
          style={styles.scrollView}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#10b981"
              colors={["#10b981"]}
            />
          }
        >
          {/* Header */}
          <FadeInView delay={0} style={styles.header}>
            <View style={styles.headerTop}>
              <View style={styles.liveIndicator}>
                <PulsingDot />
                <Text style={styles.liveText}>LIVE</Text>
              </View>
              <Text style={styles.dateText}>
                {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()}
              </Text>
            </View>
            <Text style={styles.greeting}>Welcome{'\n'}back.</Text>
            <View style={styles.greetingLine} />
            <Text style={styles.subtitle}>Your academic journey continues</Text>
          </FadeInView>

          {/* Course Card */}
          <FadeInView delay={120}>
            {selectedCourse ? (
              <View style={styles.courseCard}>
                <LinearGradient
                  colors={['rgba(16,185,129,0.08)', 'rgba(16,185,129,0.02)']}
                  style={styles.courseGradient}
                >
                  <View style={styles.courseTopRow}>
                    <View style={styles.courseBadge}>
                      <Text style={styles.courseBadgeText}>◈ ENROLLED</Text>
                    </View>
                    {availableCourses.length > 1 && (
                      <TouchableOpacity style={styles.changeButton} onPress={() => setShowCourseSwitcher(true)}>
                        <Text style={styles.changeButtonText}>SWITCH →</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={styles.courseName}>
                    {selectedCourse?.name || 'No Course Selected'}
                  </Text>
                  <View style={styles.courseDivider} />
                  <Text style={styles.courseFaculty}>
                    {selectedCourse?.faculty || 'Faculty'}
                  </Text>
                  <Text style={styles.courseDepartment}>
                    {selectedCourse?.department || 'Department'}
                  </Text>
                  {homeData?.enrolledUnits && homeData.enrolledUnits.length > 0 && (
                    <View style={styles.unitsInfo}>
                      <Text style={styles.unitsCount}>
                        {homeData.enrolledUnits.length} units enrolled
                      </Text>
                    </View>
                  )}
                  {role === 'class_rep' && enrollmentCounts[selectedCourse?.id] !== undefined && (
                    <View style={styles.enrollmentInfo}>
                      <Text style={styles.enrollmentCount}>
                        {enrollmentCounts[selectedCourse.id]} member{enrollmentCounts[selectedCourse.id] !== 1 ? 's' : ''} enrolled
                      </Text>
                    </View>
                  )}
                  {role === 'class_rep' && (
                    <View style={styles.playStoreInfo}>
                      <Text style={styles.playStoreText}>
                        Share: https://play.google.com/store/apps/details?id=com.semestra.app&pcampaignid=web_share
                      </Text>
                    </View>
                  )}
                </LinearGradient>
              </View>
            ) : (
              <View style={styles.noCourseCard}>
                <Text style={styles.noCourseGlyph}>◎</Text>
                <Text style={styles.noCourseTitle}>No Course Linked</Text>
                <Text style={styles.noCourseSubtitle}>
                  Please complete your profile to connect your course
                </Text>
              </View>
            )}
          </FadeInView>

          {archiveMode && (
            <FadeInView delay={170}>
              <View style={styles.archiveModeCard}>
                <View style={styles.archiveModeTextWrap}>
                  <Text style={styles.archiveModeLabel}>ARCHIVE MODE</Text>
                  <Text style={styles.archiveModeTitle}>{archiveMode.periodName}</Text>
                </View>
                <TouchableOpacity style={styles.archiveExitButton} onPress={exitArchiveMode}>
                  <Text style={styles.archiveExitText}>EXIT</Text>
                </TouchableOpacity>
              </View>
            </FadeInView>
          )}

          {isHolidayState && (
            <FadeInView delay={180}>
              <View style={styles.holidayCard}>
                <Text style={styles.holidayEyebrow}>SEMESTER ENDED</Text>
                <Text style={styles.holidayTitle}>Long holiday mode</Text>
                <Text style={styles.holidayText}>
                  Your class is between semesters right now. Current units are paused until your class representative opens the next semester.
                </Text>
              </View>
            </FadeInView>
          )}

          {/* Stats */}
          <FadeInView delay={220} style={styles.statsSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>◈ PROGRESS</Text>
              <View style={styles.sectionLine} />
            </View>
            <View style={styles.statsGrid}>
              {stats.map((stat, i) => (
                <View key={i} style={styles.statCard}>
                  <Text style={styles.statIcon}>{stat.icon}</Text>
                  <Text style={styles.statNumber}>{stat.number}</Text>
                  <Text style={styles.statLabel}>{stat.label}</Text>
                </View>
              ))}
            </View>
          </FadeInView>

          {/* Activity Feed */}
          <FadeInView delay={320} style={styles.activitySection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>◉ ACTIVITY</Text>
              <View style={styles.sectionLine} />
            </View>
            <View style={styles.activityList}>
              {activities.length > 0 ? (
                activities.map((item, i) => (
                  <View key={item.id} style={styles.activityItem}>
                    <View style={styles.activityIconWrap}>
                      <Text style={styles.activityIcon}>
                        {getActivityIcon(item.type)}
                      </Text>
                    </View>
                    <View style={styles.activityContent}>
                      <Text style={styles.activityTitle}>{item.title}</Text>
                      <Text style={styles.activityTime}>
                        {item.unitName && `${item.unitName} • `}{item.time}
                      </Text>
                    </View>
                    <Text style={styles.activityArrow}>›</Text>
                  </View>
                ))
              ) : (
                <View style={styles.noActivity}>
                  <Text style={styles.noActivityText}>No recent activity</Text>
                  <Text style={styles.noActivitySubtext}>
                    {isHolidayState
                      ? 'New updates will appear when the next semester starts.'
                      : 'Activity from your enrolled units will appear here'}
                  </Text>
                </View>
              )}
            </View>
          </FadeInView>

          <View style={{ height: 32 }} />
        </ScrollView>
      </LinearGradient>

      {/* Course Switcher Modal */}
      <Modal
        visible={showCourseSwitcher}
        animationType="slide"
        presentationStyle="overFullScreen"
        onRequestClose={() => setShowCourseSwitcher(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Switch Course</Text>
            <View style={styles.courseList}>
              {availableCourses.map((course) => (
                <TouchableOpacity
                  key={course.id}
                  style={[
                    styles.courseOption,
                    selectedCourse?.id === course.id && styles.selectedCourseOption
                  ]}
                  onPress={() => {
                    switchCourse(course);
                    setShowCourseSwitcher(false);
                  }}
                >
                  <View style={styles.courseOptionHeader}>
                    <Text style={styles.courseOptionText}>{course.displayName || course.name}</Text>
                    {selectedCourse?.id === course.id && (
                      <View style={styles.selectedIndicator}>
                        <Text style={styles.selectedIndicatorText}>✓</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.courseOptionSubtext}>
                    {course.code} • {course.faculty}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={() => setShowCourseSwitcher(false)}
            >
              <Text style={styles.modalCancelButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <FloatingHelpButton screenKey="index" />
    </SafeAreaView>
  );
}

/* const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  glowOrb: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(16,185,129,0.07)',
    zIndex: 0,
  },
  scrollView: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotContainer: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  dotRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 3,
  },
  dateText: {
    fontSize: 10,
    color: '#4a4a4a',
    letterSpacing: 2,
    fontWeight: '600',
  },
  greeting: {
    fontSize: 52,
    fontWeight: '900',
    color: '#ffffff',
    lineHeight: 56,
    letterSpacing: -1.5,
    marginBottom: 16,
  },
  greetingLine: {
    width: 48,
    height: 2,
    backgroundColor: '#10b981',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '500',
  },
  courseCard: {
    borderRadius: 2,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    overflow: 'hidden',
  },
  courseGradient: {
    padding: 24,
  },
  courseTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  courseBadge: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  courseBadgeText: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2,
  },
  changeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  changeButtonText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  courseName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.5,
    marginBottom: 12,
    lineHeight: 30,
  },
  courseDivider: {
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.15)',
    marginBottom: 12,
  },
  courseFaculty: {
    fontSize: 12,
    color: '#6a6a6a',
    marginBottom: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  courseDepartment: {
    fontSize: 12,
    color: '#5a5a5a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  unitsInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  unitsCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  enrollmentInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  enrollmentCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  playStoreInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  playStoreText: {
    fontSize: 10,
    color: '#6a6a6a',
    fontWeight: '500',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  noCourseCard: {
    borderRadius: 2,
    padding: 32,
    marginBottom: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderStyle: 'dashed',
    backgroundColor: '#080808',
  },
  noCourseGlyph: {
    fontSize: 40,
    color: '#2a2a2a',
    marginBottom: 16,
  },
  noCourseTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  noCourseSubtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 2.5,
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  statsSection: {
    marginBottom: 32,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#181818',
  },
  statIcon: {
    fontSize: 16,
    color: '#10b981',
    marginBottom: 10,
  },
  statNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -1,
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 10,
    color: '#4a4a4a',
    textAlign: 'center',
    lineHeight: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activitySection: {
    marginBottom: 16,
  },
  activityList: {
    gap: 8,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 16,
    borderWidth: 1,
    borderColor: '#141414',
    gap: 14,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityIcon: {
    fontSize: 13,
    color: '#10b981',
    fontWeight: '700',
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#e0e0e0',
    marginBottom: 3,
    letterSpacing: 0.1,
  },
  activityTime: {
    fontSize: 11,
    color: '#3a3a3a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activityArrow: {
    fontSize: 20,
    color: '#2a2a2a',
    fontWeight: '300',
  },
  noActivity: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
  },
  noActivityText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4a4a4a',
    marginBottom: 8,
    textAlign: 'center',
  },
  noActivitySubtext: {
    fontSize: 12,
    color: '#2a2a2a',
    textAlign: 'center',
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#0a0a0a',
    borderRadius: 8,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 16,
    textAlign: 'center',
  },
  courseList: {
    gap: 8,
  },
  courseOption: {
    backgroundColor: '#080808',
    borderRadius: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: '#141414',
  },
  selectedCourseOption: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: '#10b981',
  },
  courseOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 2,
  },
  courseOptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  selectedIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedIndicatorText: {
    fontSize: 12,
    color: '#000000',
    fontWeight: '700',
  },
  courseOptionSubtext: {
    fontSize: 12,
    color: '#6a6a6a',
  },
  modalCancelButton: {
    backgroundColor: '#141414',
    borderRadius: 4,
    padding: 12,
    marginTop: 8,
  },
  modalCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    textAlign: 'center',
  },
});
 */

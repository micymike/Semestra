import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import * as CoursesConstants from '@/constants/courses';
import { useAuth } from '@/contexts/auth-context';
import AcademicConfigService, {
  AcademicConfig,
  AcademicYear,
  StudentAcademicInfo,
} from '@/lib/academic-config-service';
import { Course } from '@/lib/course-service';
import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { supabase } from '@/lib/supabase-client';

const AVAILABLE_COURSES = CoursesConstants.AVAILABLE_COURSES;
const { width } = Dimensions.get('window');

// ─── Types ─────────────────────────────────────────────────────────────────────

interface AcademicOnboardingProps {
  onComplete: (academicInfo: StudentAcademicInfo) => void;
  onCancel: () => void;
}

// ─── Animation helper ──────────────────────────────────────────────────────────

function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(14)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(ty, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return <Animated.View style={[style, { opacity, transform: [{ translateY: ty }] }]}>{children}</Animated.View>;
}

// ─── Shared sub-components ─────────────────────────────────────────────────────

function SectionLabel({ text }: { text: string }) {
  return (
    <View style={s.sectionLabelRow}>
      <Text style={s.sectionLabel}>{text}</Text>
      <View style={s.sectionLabelLine} />
    </View>
  );
}

function SelectChip({ label, sub, selected, onPress }: { label: string; sub?: string; selected: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.chip, selected && s.chipSelected]} onPress={onPress} activeOpacity={0.7}>
      {selected && <Text style={s.chipCheck}>◈</Text>}
      <View style={{ flex: 1 }}>
        <Text style={[s.chipLabel, selected && s.chipLabelSelected]}>{label}</Text>
        {sub && <Text style={s.chipSub}>{sub}</Text>}
      </View>
      {selected && <Text style={s.chipArrow}>›</Text>}
    </TouchableOpacity>
  );
}

function PillChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.pill, selected && s.pillSelected]} onPress={onPress} activeOpacity={0.7}>
      <Text style={[s.pillLabel, selected && s.pillLabelSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function AcademicOnboarding({ onComplete, onCancel }: AcademicOnboardingProps) {
  const { user, refreshSession } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  const [availableCourses, setAvailableCourses] = useState<Course[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [joiningYear, setJoiningYear] = useState(new Date().getFullYear());

  const [academicConfig, setAcademicConfig] = useState<AcademicConfig | null>(null);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('');
  const [currentYearLevel, setCurrentYearLevel] = useState(1);

  const [availableGroups, setAvailableGroups] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('');

  useEffect(() => { loadInitialData(); }, []);

  useEffect(() => {
    if (selectedCourse && selectedPeriod && academicConfig?.hasGroups) {
      loadGroups(selectedPeriod);
    }
  }, [selectedCourse, selectedPeriod, academicConfig, joiningYear]);

  const loadInitialData = async () => {
    try {
      setAvailableCourses(AVAILABLE_COURSES);
    } catch (error) {
      Alert.alert('Error', 'Failed to load courses.');
    }
  };

  const handleCourseSelect = async (course: any) => {
    setSelectedCourse(course);
    setLoading(true);
    try {
      const config = await AcademicConfigService.getAcademicConfig(course.id);
      if (!config) {
        throw new Error('No academic configuration found for this course');
      }
      
      setAcademicConfig(config);
      const years = await AcademicConfigService.getAcademicYears(course.id);
      setAcademicYears(years);

      const currentYear = years.find((y: AcademicYear) => y.isActive) || years[0];
      if (currentYear) {
        setSelectedYear(currentYear.id);
        const currentPeriod = currentYear.periods.find((p: any) => p.isActive) || currentYear.periods[0];
        if (currentPeriod) {
          setSelectedPeriod(currentPeriod.id);
          if (config?.hasGroups) loadGroups(currentPeriod.id);
        }
      }
      setStep(2);
    } catch (error) {
      console.error('Error loading course configuration:', error);
      Alert.alert('Error', 'Failed to load course configuration. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleYearSelect = (yearId: string) => {
    setSelectedYear(yearId);
    setSelectedPeriod('');
    setSelectedGroup('');
  };

  const handlePeriodSelect = (periodId: string) => {
    setSelectedPeriod(periodId);
    setSelectedGroup('');
    loadGroups(periodId);
  };

  const loadGroups = async (periodId?: string) => {
    try {
      if (!selectedCourse) {
        throw new Error('No course selected');
      }
      
      const groups = await AcademicConfigService.getAvailableGroups(selectedCourse.id, periodId, joiningYear);
      setAvailableGroups(groups);
    } catch (error) {
      console.error('Error loading groups:', error);
      Alert.alert('Error', 'Failed to load groups. Please try again.');
      setAvailableGroups([]); // Clear groups on error
    }
  };

  const handleComplete = async () => {
    let currentUser = user;
    
    if (!currentUser) {
      try {
        console.log('User not in auth context, trying session refresh...');
        
        // Method 1: Try to refresh session first
        const refreshed = await refreshSession();
        
        if (refreshed) {
          currentUser = user; // Try again after refresh
        }
        
        if (!currentUser) {
          console.log('Session refresh failed, trying direct methods...');
          
          // Method 2: Get session
          const { data: { session }, error: sessionError } = await supabase.auth.getSession();
          if (sessionError) {
            console.error('Supabase session error:', sessionError);
          } else if (session?.user) {
            currentUser = session.user;
            console.log('Got user from session:', currentUser.id);
          } else {
            console.log('No user in session, trying getUser...');
            
            // Method 3: Get user directly
            const { data: { user: directUser }, error: userError } = await supabase.auth.getUser();
            if (userError) {
              console.error('Supabase getUser error:', userError);
            } else if (directUser) {
              currentUser = directUser;
              console.log('Got user from getUser:', currentUser.id);
            } else {
              console.error('No user found in any method');
              Alert.alert('Authentication Error', 'Your session has expired. Please sign in again.');
              return;
            }
          }
        }
      } catch (error) {
        console.error('Error getting user:', error);
        Alert.alert('Authentication Error', 'Unable to verify your identity. Please try signing in again.');
        return;
      }
    }

    const isGroupRequired = academicConfig?.hasGroups && availableGroups.length > 0;
    if (!selectedCourse || !selectedYear || !selectedPeriod || !currentUser || !currentYearLevel) {
      Alert.alert('Incomplete', 'Please complete all required fields');
      return;
    }

    if (isGroupRequired && !selectedGroup) {
      Alert.alert('Incomplete', `Please select a ${academicConfig?.groupLabel || 'Group'}`);
      return;
    }

    try {
      setLoading(true);
      const academicInfo: StudentAcademicInfo = {
        joiningYear,
        currentYear: currentYearLevel,
        currentPeriod: selectedPeriod,
        selectedAcademicYear: selectedYear,
        selectedGroup: isGroupRequired ? selectedGroup : undefined,
        course: {
          id: selectedCourse.id,
          name: selectedCourse.name,
          duration: selectedCourse.duration || 4,
        }
      };

      const saved = await AcademicConfigService.saveStudentAcademicInfo(currentUser.id, academicInfo);
      if (saved) {
        await OnboardingService.completeOnboardingStep(currentUser.id, OnboardingStep.COURSE_SELECTION);
        await OnboardingService.completeOnboardingStep(currentUser.id, OnboardingStep.ACADEMIC_INFO);
        onComplete(academicInfo);
      }
    } catch {
      Alert.alert('Error', 'Failed to save academic profile.');
    } finally {
      setLoading(false);
    }
  };

  const renderCourseSelection = () => (
    <FadeIn delay={0}>
      <View style={s.stepHead}>
        <Text style={s.stepTitle}>Choose{'\n'}your course.</Text>
        <View style={s.stepLine} />
        <Text style={s.stepSub}>Select the programme you're currently enrolled in</Text>
      </View>
      <SectionLabel text="◈ AVAILABLE COURSES" />
      <View style={s.courseList}>
        {availableCourses.map((course) => (
          <SelectChip
            key={course.id}
            label={course.name}
            sub={`${course.faculty} · ${course.department}`}
            selected={selectedCourse?.id === course.id}
            onPress={() => handleCourseSelect(course)}
          />
        ))}
      </View>
    </FadeIn>
  );

  const renderAcademicSelection = () => {
    const selectedYearData = academicYears.find(y => y.id === selectedYear);
    return (
      <FadeIn delay={0}>
        <View style={s.stepHead}>
          <Text style={s.stepTitle}>Academic{'\n'}profile.</Text>
          <View style={s.stepLine} />
          <Text style={s.stepSub}>Configure your current year and semester</Text>
        </View>

        <View style={s.inputGroup}>
          <SectionLabel text="◇ JOINING YEAR" />
          <View style={s.yearPickerRow}>
            {[joiningYear - 2, joiningYear - 1, joiningYear, joiningYear + 1].map(y => (
              <TouchableOpacity
                key={y}
                style={[s.yearPill, joiningYear === y && s.yearPillSelected]}
                onPress={() => setJoiningYear(y)}
              >
                <Text style={[s.yearPillText, joiningYear === y && s.yearPillTextSelected]}>{y}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {academicConfig?.hasGroups && availableGroups.length > 0 && (
          <View style={s.inputGroup}>
            <SectionLabel text={`◈ ${(academicConfig.groupLabel ?? 'GROUP').toUpperCase()} *`} />
            <View style={s.pillRow}>
              {availableGroups.map(group => (
                <PillChip key={group} label={group} selected={selectedGroup === group} onPress={() => setSelectedGroup(group)} />
              ))}
            </View>
          </View>
        )}

        <View style={s.inputGroup}>
          <SectionLabel text="◉ CURRENT YEAR LEVEL" />
          <View style={s.pillRow}>
            {[1, 2, 3, 4, 5, 6].map(y => (
              <PillChip key={y} label={`Y${y}`} selected={currentYearLevel === y} onPress={() => setCurrentYearLevel(y)} />
            ))}
          </View>
        </View>

        <View style={s.inputGroup}>
          <SectionLabel text="◫ ACADEMIC YEAR" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hScroll}>
            {academicYears.map(year => (
              <TouchableOpacity
                key={year.id}
                style={[s.yearCard, selectedYear === year.id && s.yearCardSelected]}
                onPress={() => handleYearSelect(year.id)}
              >
                <Text style={[s.yearCardTitle, selectedYear === year.id && s.yearCardTitleSelected]}>{year.startYear}/{year.endYear}</Text>
                <Text style={s.yearCardSub}>Year {year.year}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {(selectedYearData || academicYears.length > 0) && (
          <View style={s.inputGroup}>
            <SectionLabel text={`◧ ${academicConfig?.type === 'SEMESTER' ? 'SEMESTER' : 'PERIOD'}`} />
            <View style={s.pillRow}>
              {(selectedYearData?.periods || academicConfig?.periodNames || ['First Semester', 'Second Semester']).map((period: any, index: number) => {
                const periodId = typeof period === 'string' ? `period-${index}` : period.id;
                const periodName = typeof period === 'string' ? period : period.name;
                return (
                  <PillChip key={periodId} label={periodName} selected={selectedPeriod === periodId} onPress={() => handlePeriodSelect(periodId)} />
                );
              })}
            </View>
          </View>
        )}
      </FadeIn>
    );
  };

  return (
    <SafeAreaView style={s.container}>
      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />)}
      </View>
      <View style={s.glowOrb} pointerEvents="none" />
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
        <View style={s.topBar}>
          <View style={s.badge}><Text style={s.badgeText}>◈ ONBOARDING</Text></View>
          <View style={s.stepDots}>
            {[1, 2].map(n => <View key={n} style={[s.stepDot, step >= n && s.stepDotActive, step === n && s.stepDotCurrent]} />)}
          </View>
        </View>

        <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
          {step === 1 ? renderCourseSelection() : renderAcademicSelection()}
          <View style={{ height: 120 }} />
        </ScrollView>

        <View style={s.footer}>
          <TouchableOpacity style={s.backBtn} onPress={step > 1 ? () => setStep(1) : onCancel}>
            <Text style={s.backBtnText}>{step > 1 ? '← BACK' : 'CANCEL'}</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[s.nextBtn, loading && s.nextBtnDisabled]} 
            onPress={step === 1 ? () => setStep(2) : handleComplete}
            disabled={loading || (step === 1 && !selectedCourse)}
          >
            <LinearGradient colors={loading ? ['#141414', '#141414'] : ['#10b981', '#059669']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.nextBtnGradient}>
              <Text style={[s.nextBtnText, loading && s.nextBtnTextDisabled]}>{loading ? 'SAVING...' : step === 1 ? 'NEXT →' : 'COMPLETE →'}</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glowOrb: { position: 'absolute', top: -100, right: -60, width: 280, height: 280, borderRadius: 140, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  badge: { borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  stepDots: { flexDirection: 'row', gap: 6 },
  stepDot: { height: 3, width: 20, borderRadius: 2, backgroundColor: '#1a1a1a' },
  stepDotActive: { backgroundColor: 'rgba(16,185,129,0.4)' },
  stepDotCurrent: { backgroundColor: '#10b981', width: 32 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 8 },
  stepHead: { paddingTop: 16, paddingBottom: 32 },
  stepTitle: { fontSize: 44, fontWeight: '900', color: '#ffffff', letterSpacing: -1.4, lineHeight: 48, marginBottom: 14 },
  stepLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  stepSub: { fontSize: 12, color: '#4a4a4a', letterSpacing: 1, textTransform: 'uppercase' },
  sectionLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  sectionLabel: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  sectionLabelLine: { flex: 1, height: 1, backgroundColor: 'rgba(16,185,129,0.1)' },
  inputGroup: { marginBottom: 28 },
  courseList: { gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#080808', borderWidth: 1, borderColor: '#141414', borderRadius: 2, padding: 16, gap: 12 },
  chipSelected: { backgroundColor: 'rgba(16,185,129,0.06)', borderColor: 'rgba(16,185,129,0.35)' },
  chipCheck: { fontSize: 14, color: '#10b981' },
  chipLabel: { fontSize: 14, fontWeight: '700', color: '#8a8a8a', marginBottom: 3 },
  chipLabelSelected: { color: '#ffffff' },
  chipSub: { fontSize: 10, color: '#2a2a2a', textTransform: 'uppercase', letterSpacing: 0.8 },
  chipArrow: { fontSize: 20, color: '#10b981' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingHorizontal: 16, paddingVertical: 11, minWidth: 64, alignItems: 'center' },
  pillSelected: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.45)' },
  pillLabel: { fontSize: 12, fontWeight: '700', color: '#3a3a3a', letterSpacing: 0.5 },
  pillLabelSelected: { color: '#10b981' },
  yearPickerRow: { flexDirection: 'row', gap: 8 },
  yearPill: { flex: 1, backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingVertical: 14, alignItems: 'center' },
  yearPillSelected: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.45)' },
  yearPillText: { fontSize: 14, fontWeight: '700', color: '#3a3a3a' },
  yearPillTextSelected: { color: '#10b981' },
  hScroll: { gap: 8, paddingRight: 4 },
  yearCard: { backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingHorizontal: 20, paddingVertical: 16, minWidth: 110, alignItems: 'center' },
  yearCardSelected: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.4)' },
  yearCardTitle: { fontSize: 15, fontWeight: '800', color: '#3a3a3a', marginBottom: 4 },
  yearCardTitleSelected: { color: '#ffffff' },
  yearCardSub: { fontSize: 10, color: '#2a2a2a', textTransform: 'uppercase', letterSpacing: 1 },
  footer: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 16, paddingBottom: 24, gap: 10, borderTopWidth: 1, borderTopColor: '#0f0f0f', backgroundColor: '#000000' },
  backBtn: { flex: 1, backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  backBtnText: { fontSize: 10, fontWeight: '700', color: '#4a4a4a', letterSpacing: 2 },
  nextBtn: { flex: 2, borderRadius: 2, overflow: 'hidden' },
  nextBtnDisabled: { opacity: 0.45 },
  nextBtnGradient: { paddingVertical: 16, alignItems: 'center' },
  nextBtnText: { fontSize: 11, fontWeight: '800', color: '#000000', letterSpacing: 2 },
  nextBtnTextDisabled: { color: '#4a4a4a' },
});
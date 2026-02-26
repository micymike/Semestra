import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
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
import { GroupService } from '@/lib/group-service';
import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { supabase } from '@/lib/supabase-client';

const AVAILABLE_COURSES = CoursesConstants.AVAILABLE_COURSES;
const { width } = Dimensions.get('window');

// ─── Types ────────────────────────────────────────────────────────────────────

interface AcademicOnboardingProps {
  onComplete: (academicInfo: StudentAcademicInfo) => void;
  onCancel: () => void;
}

// ─── Animation Helper ─────────────────────────────────────────────────────────

function FadeIn({
  delay = 0,
  children,
  style,
}: {
  delay?: number;
  children: React.ReactNode;
  style?: any;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(ty, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY: ty }] }]}>
      {children}
    </Animated.View>
  );
}

// ─── Shared Sub-components ────────────────────────────────────────────────────

function SectionLabel({ text }: { text: string }) {
  return (
    <View style={s.sectionLabelRow}>
      <Text style={s.sectionLabel}>{text}</Text>
      <View style={s.sectionLabelLine} />
    </View>
  );
}

function SelectChip({
  label,
  sub,
  selected,
  onPress,
}: {
  label: string;
  sub?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[s.chip, selected && s.chipSelected]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      {selected && <Text style={s.chipCheck}>◈</Text>}
      <View style={{ flex: 1 }}>
        <Text style={[s.chipLabel, selected && s.chipLabelSelected]}>{label}</Text>
        {sub && <Text style={s.chipSub}>{sub}</Text>}
      </View>
      {selected && <Text style={s.chipArrow}>›</Text>}
    </TouchableOpacity>
  );
}

function PillChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[s.pill, selected && s.pillSelected]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Text style={[s.pillLabel, selected && s.pillLabelSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Resolves a period name/slug to the UUID stored in `selectedPeriod`,
 * falling back to a generated slug when no DB match is found.
 */
function resolvePeriodId(
  selectedPeriod: string,
  selectedPeriods: string[],
  selectedYear: string,
  academicYears: AcademicYear[]
): string {
  if (selectedPeriod) return selectedPeriod;

  const firstPeriodName = selectedPeriods[0] ?? '';
  const yearData =
    academicYears.find((y) => y.id === selectedYear) ?? academicYears[0];

  if (yearData) {
    const match = yearData.periods.find((p: any) => p.name === firstPeriodName);
    if (match) return match.id;
  }

  return `period-${firstPeriodName.toLowerCase().replace(/\s+/g, '-')}`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AcademicOnboarding({
  onComplete,
  onCancel,
}: AcademicOnboardingProps) {
  const { user, role, refreshSession, signOut } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  // Course setup UI state
  const [showCourseSetup, setShowCourseSetup] = useState(false);
  const [isCreatingChannels, setIsCreatingChannels] = useState(false);
  const [channelsCreated, setChannelsCreated] = useState<string[]>([]);
  const [unitInputs, setUnitInputs] = useState(
    Array.from({ length: 6 }, () => ({ code: '', name: '', description: '' }))
  );

  // Group creation state
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  // Academic selection state
  const [availableCourses, setAvailableCourses] = useState<Course[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [joiningYear, setJoiningYear] = useState(new Date().getFullYear());
  const [academicConfig, setAcademicConfig] = useState<AcademicConfig | null>(null);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('');
  const [selectedPeriods, setSelectedPeriods] = useState<string[]>([]);
  const [currentYearLevel, setCurrentYearLevel] = useState(1);
  const [availableGroups, setAvailableGroups] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('');

  // ── Effects ────────────────────────────────────────────────────────────────

  useEffect(() => {
    setAvailableCourses(AVAILABLE_COURSES);
  }, []);

  useEffect(() => {
    if (selectedCourse && selectedPeriod && academicConfig?.hasGroups) {
      loadGroups(selectedPeriod);
    }
  }, [selectedCourse, selectedPeriod, academicConfig, joiningYear]);

  // ── Auth helper ────────────────────────────────────────────────────────────

  const resolveCurrentUser = async () => {
    if (user) return user;

    const refreshed = await refreshSession();
    if (refreshed && user) return user;

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) return session.user;

    const { data: { user: directUser } } = await supabase.auth.getUser();
    return directUser ?? null;
  };

  // ── Navigation ─────────────────────────────────────────────────────────────

  const handleGoToSignUp = () => {
    Alert.alert('Create an account', 'You will be signed out first.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Continue',
        onPress: async () => {
          try {
            await signOut();
          } finally {
            router.replace('/auth?mode=signup');
          }
        },
      },
    ]);
  };

  // ── Course selection ───────────────────────────────────────────────────────

  const handleCourseSelect = async (course: Course) => {
    setSelectedCourse(course);
    setLoading(true);
    try {
      const config = await AcademicConfigService.getAcademicConfig(course.id);
      if (!config) throw new Error('No academic configuration found for this course');

      setAcademicConfig(config);
      const years = await AcademicConfigService.getAcademicYears(course.id);
      setAcademicYears(years);

      const activeYear = years.find((y) => y.isActive) ?? years[0];
      if (activeYear) {
        setSelectedYear(activeYear.id);
        const activePeriod = activeYear.periods.find((p: any) => p.isActive) ?? activeYear.periods[0];
        if (activePeriod) {
          setSelectedPeriod(activePeriod.id);
          if (config.hasGroups) loadGroups(activePeriod.id);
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

  // ── Groups ─────────────────────────────────────────────────────────────────

  const loadGroups = async (periodId?: string) => {
    if (!selectedCourse) return;
    try {
      const groups = await AcademicConfigService.getAvailableGroups(
        selectedCourse.id,
        periodId,
        joiningYear
      );
      setAvailableGroups(groups);
    } catch (error) {
      console.error('Error loading groups:', error);
      setAvailableGroups([]);
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) {
      Alert.alert('Error', 'Please enter a group name');
      return;
    }
    if (!selectedCourse) {
      Alert.alert('Error', 'Please select a course first');
      return;
    }
    if (!selectedPeriod && selectedPeriods.length === 0) {
      Alert.alert('Error', 'Please select an academic period first');
      return;
    }

    const periodToUse = resolvePeriodId(selectedPeriod, selectedPeriods, selectedYear, academicYears);

    try {
      setLoading(true);
      const { error } = await supabase
        .from('course_groups')
        .insert({
          course_id: selectedCourse.id,
          period_id: periodToUse,
          name: newGroupName.trim(),
          joining_year: joiningYear,
          is_active: true,
        })
        .select('id')
        .single();

      if (error) throw error;

      setNewGroupName('');
      setShowCreateGroup(false);
      await loadGroups(selectedPeriod);
      Alert.alert('Success', 'Group created successfully!');
    } catch (error) {
      console.error('Error creating group:', error);
      Alert.alert('Error', 'Failed to create group. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Course UUID lookup ─────────────────────────────────────────────────────

  const lookupCourseUuid = async (courseCode: string): Promise<string> => {
    const { data, error } = await supabase
      .from('courses')
      .select('id')
      .eq('code', courseCode)
      .single();

    if (error || !data) {
      throw new Error(`Course with code "${courseCode}" not found in database`);
    }
    return data.id;
  };

  // ── Save academic info (shared logic) ─────────────────────────────────────

  const buildAndSaveAcademicInfo = async (
    userId: string,
    courseUuid: string,
    periodToUse: string,
    resolvedGroupName: string
  ): Promise<StudentAcademicInfo> => {
    if (!selectedCourse) throw new Error('No course selected');

    const academicInfo: StudentAcademicInfo = {
      joiningYear,
      currentYear: currentYearLevel,
      currentPeriod: periodToUse,
      selectedAcademicYear: selectedYear || academicYears[0]?.id || '',
      selectedGroup: resolvedGroupName,
      course: {
        id: courseUuid,
        name: selectedCourse.name,
        duration: selectedCourse.duration ?? 4,
      },
    };

    const saved = await AcademicConfigService.saveStudentAcademicInfo(userId, academicInfo);
    if (!saved) throw new Error('Failed to save academic information');

    return academicInfo;
  };

  // ── Course setup (class rep flow) ──────────────────────────────────────────

  const startCourseSetup = async () => {
    if (!selectedCourse || !academicConfig) {
      Alert.alert('Error', 'Please select a course first');
      return;
    }
    if (!selectedPeriod && selectedPeriods.length === 0) {
      Alert.alert('Error', 'Please select an academic period first');
      return;
    }

    setLoading(true);
    try {
      const currentUser = await resolveCurrentUser();
      if (!currentUser) {
        Alert.alert('Error', 'User not authenticated');
        return;
      }

      const periodToUse = resolvePeriodId(selectedPeriod, selectedPeriods, selectedYear, academicYears);
      const courseHasGroups = !!academicConfig.hasGroups;
      const resolvedGroupName =
        courseHasGroups && availableGroups.length > 0 ? selectedGroup : 'General Class';

      const courseUuid = await lookupCourseUuid(selectedCourse.id);

      await buildAndSaveAcademicInfo(currentUser.id, courseUuid, periodToUse, resolvedGroupName);

      await OnboardingService.completeOnboardingStep(currentUser.id, OnboardingStep.COURSE_SELECTION);
      await OnboardingService.completeOnboardingStep(currentUser.id, OnboardingStep.ACADEMIC_INFO);

      setShowCourseSetup(true);
    } catch (error) {
      console.error('Error in startCourseSetup:', error);
      Alert.alert('Error', 'Failed to save academic information. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Unit inputs ────────────────────────────────────────────────────────────

  const updateUnitInput = (
    index: number,
    field: 'code' | 'name' | 'description',
    value: string
  ) => {
    setUnitInputs((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const addMoreInputs = () => {
    setUnitInputs((prev) => [
      ...prev,
      { code: '', name: '', description: '' },
      { code: '', name: '', description: '' },
      { code: '', name: '', description: '' },
    ]);
  };

  const removeUnitInput = (index: number) => {
    setUnitInputs((prev) => prev.filter((_, i) => i !== index));
  };

  // ── Create units + channels ────────────────────────────────────────────────

  const createUnitsAndChannels = async () => {
    const validUnits = unitInputs.filter((u) => u.code.trim() && u.name.trim());
    if (validUnits.length === 0) {
      Alert.alert('Error', 'Please add at least one unit');
      return;
    }

    setIsCreatingChannels(true);
    setChannelsCreated([]);

    try {
      const currentUser = await resolveCurrentUser();
      if (!currentUser) throw new Error('User not authenticated');

      // Retrieve saved academic info with retry + exponential backoff
      let savedAcademicInfo = null;
      for (let attempt = 1; attempt <= 5; attempt++) {
        savedAcademicInfo = await AcademicConfigService.getStudentAcademicInfo(currentUser.id);
        if (savedAcademicInfo) break;
        await new Promise((r) => setTimeout(r, attempt * 1000));
      }

      if (!savedAcademicInfo) {
        throw new Error('Academic information not found. Please complete onboarding first.');
      }

      // Resolve period to UUID
      let actualPeriodUuid = savedAcademicInfo.currentPeriod;
      if (!AcademicConfigService.isValidUUID(actualPeriodUuid)) {
        const humanName = actualPeriodUuid
          .replace('period-', '')
          .replace(/-/g, ' ')
          .replace(/\b\w/g, (l) => l.toUpperCase());

        const { data: periodData, error: periodError } = await supabase
          .from('academic_periods')
          .select('id')
          .eq('name', humanName)
          .maybeSingle();

        if (periodError || !periodData) {
          throw new Error(`Could not resolve period UUID for: ${actualPeriodUuid}`);
        }
        actualPeriodUuid = periodData.id;
      }

      // Insert units
      const createdUnits: { id: string; name: string; code: string }[] = [];
      for (const unit of validUnits) {
        const { data, error } = await supabase
          .from('units')
          .insert({
            code: unit.code.trim(),
            name: unit.name.trim(),
            description: unit.description.trim(),
            semester_id: actualPeriodUuid,
          })
          .select('id, name, code')
          .single();

        if (error) throw error;
        createdUnits.push(data);
        setChannelsCreated((prev) => [...prev, `${unit.code}: ${unit.name}`]);
        await new Promise((r) => setTimeout(r, 500));
      }

      // Insert unit channels
      const { error: channelsError } = await supabase.from('channels').insert(
        createdUnits.map((unit) => ({
          id: `channel-${unit.id}`,
          unit_id: unit.id,
          name: `${unit.code}: ${unit.name}`,
          type: 'unit_channel',
          description: `All announcements and discussions for ${unit.code} - ${unit.name}.`,
          is_active: true,
          created_by: user?.id,
        }))
      );
      if (channelsError) throw channelsError;

      // Insert general channel
      if (selectedCourse) {
        await supabase.from('channels').insert({
          id: `general-${selectedCourse.id}`,
          name: 'General',
          type: 'general',
          description: 'General announcements and discussions for all course members.',
          is_active: true,
          created_by: user?.id,
        });
      }

      setChannelsCreated((prev) => [...prev, 'General Channel']);

      setTimeout(() => {
        setIsCreatingChannels(false);
        Alert.alert(
          'Success',
          `Created ${validUnits.length} unit channels and 1 general channel!`
        );
        setShowCourseSetup(false);
      }, 1000);
    } catch (error) {
      console.error('Error creating units and channels:', error);
      Alert.alert('Error', 'Failed to create units and channels. Please try again.');
      setIsCreatingChannels(false);
    }
  };

  // ── Complete onboarding (student flow) ────────────────────────────────────

  const handleComplete = async () => {
    const currentUser = await resolveCurrentUser();
    if (!currentUser) {
      Alert.alert('Authentication Error', 'Your session has expired. Please sign in again.');
      return;
    }

    const courseHasGroups = !!academicConfig?.hasGroups;
    const hasAvailableGroups = availableGroups.length > 0;

    if (courseHasGroups && !hasAvailableGroups) {
      if (role === 'class_rep') {
        Alert.alert(
          'Course Setup Required',
          'As a Class Representative, you need to set up the course structure first.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Start Setup', onPress: startCourseSetup },
          ]
        );
      } else {
        Alert.alert(
          'Groups not ready',
          'No groups are available yet. Ask your class rep to create groups first.'
        );
      }
      return;
    }

    if (!selectedCourse || !selectedYear || !selectedPeriod || !currentYearLevel) {
      Alert.alert('Incomplete', 'Please complete all required fields');
      return;
    }

    if (courseHasGroups && !selectedGroup) {
      Alert.alert('Incomplete', `Please select a ${academicConfig?.groupLabel ?? 'Group'}`);
      return;
    }

    setLoading(true);
    try {
      const resolvedGroupName = courseHasGroups ? selectedGroup : 'General Class';

      const academicInfo: StudentAcademicInfo = {
        joiningYear,
        currentYear: currentYearLevel,
        currentPeriod: selectedPeriod,
        selectedAcademicYear: selectedYear,
        selectedGroup: resolvedGroupName,
        course: {
          id: selectedCourse.id,
          name: selectedCourse.name,
          duration: selectedCourse.duration ?? 4,
        },
      };

      const saved = await AcademicConfigService.saveStudentAcademicInfo(
        currentUser.id,
        academicInfo
      );
      if (!saved) throw new Error('Failed to save');

      await GroupService.ensureUserAssignedToGroupByName({
        courseId: selectedCourse.id,
        joiningYear,
        periodId: selectedPeriod,
        groupName: resolvedGroupName,
      });

      await OnboardingService.completeOnboardingStep(currentUser.id, OnboardingStep.COURSE_SELECTION);
      await OnboardingService.completeOnboardingStep(currentUser.id, OnboardingStep.ACADEMIC_INFO);

      onComplete(academicInfo);
    } catch {
      Alert.alert('Error', 'Failed to save academic profile.');
    } finally {
      setLoading(false);
    }
  };

  // ── Render: Step 1 – Course Selection ─────────────────────────────────────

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

      <View style={s.signUpRow}>
        <Text style={s.signUpText}>New here?</Text>
        <Text style={s.signUpLink} onPress={handleGoToSignUp}>
          Sign Up
        </Text>
      </View>
    </FadeIn>
  );

  // ── Render: Step 2 – Academic Profile ─────────────────────────────────────

  const renderAcademicSelection = () => {
    const selectedYearData = academicYears.find((y) => y.id === selectedYear);

    return (
      <FadeIn delay={0}>
        <View style={s.stepHead}>
          <Text style={s.stepTitle}>Academic{'\n'}profile.</Text>
          <View style={s.stepLine} />
          <Text style={s.stepSub}>Configure your current year and semester</Text>
        </View>

        {/* Joining Year */}
        <View style={s.inputGroup}>
          <SectionLabel text="◇ JOINING YEAR" />
          <View style={s.yearPickerRow}>
            {[joiningYear - 2, joiningYear - 1, joiningYear, joiningYear + 1].map((y) => (
              <TouchableOpacity
                key={y}
                style={[s.yearPill, joiningYear === y && s.yearPillSelected]}
                onPress={() => setJoiningYear(y)}
              >
                <Text style={[s.yearPillText, joiningYear === y && s.yearPillTextSelected]}>
                  {y}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Groups (if available) */}
        {academicConfig?.hasGroups && availableGroups.length > 0 && (
          <View style={s.inputGroup}>
            <SectionLabel text={`◈ ${(academicConfig.groupLabel ?? 'GROUP').toUpperCase()} *`} />
            <View style={s.pillRow}>
              {availableGroups.map((group) => (
                <PillChip
                  key={group}
                  label={group}
                  selected={selectedGroup === group}
                  onPress={() => setSelectedGroup(group)}
                />
              ))}
            </View>
          </View>
        )}

        {/* Class Rep: Create Group */}
        {academicConfig?.hasGroups && role === 'class_rep' && availableGroups.length === 0 && (
          <View style={s.inputGroup}>
            <SectionLabel text="◈ CREATE GROUP (CLASS REP)" />
            <View style={s.createClassContainer}>
              <Text style={s.createClassSub}>
                No groups exist yet. As a Class Representative, create the first group for your
                course.
              </Text>
              <TouchableOpacity
                style={[s.createClassBtn, showCreateGroup && s.createClassBtnActive]}
                onPress={() => setShowCreateGroup((v) => !v)}
              >
                <Text style={s.createClassBtnText}>
                  {showCreateGroup ? 'CANCEL' : 'CREATE GROUP'}
                </Text>
              </TouchableOpacity>

              {showCreateGroup && (
                <View style={s.createGroupForm}>
                  <TextInput
                    style={s.groupNameInput}
                    placeholder="Enter group name (e.g., Group A, Section 1)"
                    placeholderTextColor="#4a4a4a"
                    value={newGroupName}
                    onChangeText={setNewGroupName}
                    maxLength={50}
                  />
                  <TouchableOpacity
                    style={[
                      s.submitGroupBtn,
                      newGroupName.trim() ? s.submitGroupBtnActive : s.submitGroupBtnDisabled,
                    ]}
                    onPress={handleCreateGroup}
                    disabled={!newGroupName.trim() || loading}
                  >
                    <Text style={s.submitGroupBtnText}>
                      {loading ? 'CREATING...' : 'CREATE GROUP'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Select Periods */}
        <View style={s.inputGroup}>
          <SectionLabel text="◈ SELECT PERIODS" />
          <Text style={s.setupDescription}>
            Choose the academic periods for your course. Each period represents a semester or
            trimester.
          </Text>
          <View style={s.periodsList}>
            {academicConfig?.periodNames.map((periodName, index) => (
              <TouchableOpacity
                key={index}
                style={[
                  s.periodChip,
                  selectedPeriods.includes(periodName) && s.periodChipSelected,
                ]}
                onPress={() =>
                  setSelectedPeriods((prev) =>
                    prev.includes(periodName)
                      ? prev.filter((p) => p !== periodName)
                      : [...prev, periodName]
                  )
                }
              >
                <Text
                  style={[
                    s.periodChipText,
                    selectedPeriods.includes(periodName) && s.periodChipTextSelected,
                  ]}
                >
                  {periodName}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Year Level */}
        <View style={s.inputGroup}>
          <SectionLabel text="◉ CURRENT YEAR LEVEL" />
          <View style={s.pillRow}>
            {[1, 2, 3, 4, 5, 6].map((y) => (
              <PillChip
                key={y}
                label={`Y${y}`}
                selected={currentYearLevel === y}
                onPress={() => setCurrentYearLevel(y)}
              />
            ))}
          </View>
        </View>

        {/* Academic Year */}
        <View style={s.inputGroup}>
          <SectionLabel text="◫ ACADEMIC YEAR" />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.hScroll}
          >
            {academicYears.map((year) => (
              <TouchableOpacity
                key={year.id}
                style={[s.yearCard, selectedYear === year.id && s.yearCardSelected]}
                onPress={() => handleYearSelect(year.id)}
              >
                <Text style={[s.yearCardTitle, selectedYear === year.id && s.yearCardTitleSelected]}>
                  {year.startYear}/{year.endYear}
                </Text>
                <Text style={s.yearCardSub}>Year {year.year}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Semester / Period picker */}
        {(selectedYearData || academicYears.length > 0) && (
          <View style={s.inputGroup}>
            <SectionLabel
              text={`◧ ${academicConfig?.type === 'SEMESTER' ? 'SEMESTER' : 'PERIOD'}`}
            />
            <View style={s.pillRow}>
              {(
                selectedYearData?.periods ??
                academicConfig?.periodNames ??
                ['First Semester', 'Second Semester']
              ).map((period: any, index: number) => {
                const periodId = typeof period === 'string' ? `period-${index}` : period.id;
                const periodName = typeof period === 'string' ? period : period.name;
                return (
                  <PillChip
                    key={periodId}
                    label={periodName}
                    selected={selectedPeriod === periodId}
                    onPress={() => handlePeriodSelect(periodId)}
                  />
                );
              })}
            </View>
          </View>
        )}
      </FadeIn>
    );
  };

  // ── Render: Course Setup Screen ────────────────────────────────────────────

  const renderCourseSetup = () => (
    <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
      <View style={s.topBar}>
        <View style={s.badge}>
          <Text style={s.badgeText}>◈ COURSE SETUP</Text>
        </View>
        <TouchableOpacity onPress={() => setShowCourseSetup(false)}>
          <Text style={s.closeBtn}>✕</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {!isCreatingChannels ? (
          <FadeIn delay={0}>
            <View style={s.stepHead}>
              <Text style={s.stepTitle}>Add your{'\n'}units.</Text>
              <View style={s.stepLine} />
              <Text style={s.stepSub}>
                Enter unit details for{' '}
                {selectedPeriods.includes('Semester 2') ? 'Semester 2' : 'this semester'}
              </Text>
            </View>

            <SectionLabel text="◈ UNIT INFORMATION" />
            <Text style={s.setupDescription}>
              Each unit will automatically create its own dedicated channel.
            </Text>
            <Text style={s.setupInfo}>📢 Each unit becomes an individual communication channel</Text>
            <Text style={s.setupInfo}>💡 Post unit-specific content in dedicated channels</Text>
            <Text style={s.setupInfo}>
              🌐 General announcements go in the automatically created General channel
            </Text>

            <View style={s.unitsContainer}>
              {unitInputs.map((unit, index) => (
                <View key={index} style={s.unitInputCard}>
                  <View style={s.unitInputHeader}>
                    <Text style={s.unitInputTitle}>Unit {index + 1}</Text>
                    {index >= 6 && (
                      <TouchableOpacity
                        style={s.removeUnitBtn}
                        onPress={() => removeUnitInput(index)}
                      >
                        <Text style={s.removeUnitText}>✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <TextInput
                    style={s.unitInput}
                    placeholder="Unit Code (e.g., CS301)"
                    placeholderTextColor="#4a4a4a"
                    value={unit.code}
                    onChangeText={(v) => updateUnitInput(index, 'code', v)}
                    maxLength={10}
                  />
                  <TextInput
                    style={s.unitInput}
                    placeholder="Unit Name (e.g., Data Structures)"
                    placeholderTextColor="#4a4a4a"
                    value={unit.name}
                    onChangeText={(v) => updateUnitInput(index, 'name', v)}
                  />
                  <TextInput
                    style={[s.unitInput, s.unitDescriptionInput]}
                    placeholder="Unit Description (optional)"
                    placeholderTextColor="#4a4a4a"
                    value={unit.description}
                    onChangeText={(v) => updateUnitInput(index, 'description', v)}
                    multiline
                  />
                </View>
              ))}
            </View>

            <TouchableOpacity style={s.addMoreBtn} onPress={addMoreInputs}>
              <Text style={s.addMoreBtnText}>+ ADD MORE UNITS</Text>
            </TouchableOpacity>

            <View style={s.setupFooter}>
              <TouchableOpacity
                style={[s.doneBtn, loading && s.doneBtnDisabled]}
                onPress={createUnitsAndChannels}
                disabled={loading}
              >
                <Text style={s.doneBtnText}>{loading ? 'CREATING...' : 'DONE'}</Text>
              </TouchableOpacity>
            </View>
          </FadeIn>
        ) : (
          <View style={s.carouselContainer}>
            <View style={s.stepHead}>
              <Text style={s.stepTitle}>Creating{'\n'}channels...</Text>
              <View style={s.stepLine} />
              <Text style={s.stepSub}>Setting up your course structure</Text>
            </View>

            <View style={s.carouselContent}>
              <View style={s.carouselItem}>
                <Text style={s.carouselIcon}>📢</Text>
                <Text style={s.carouselTitle}>Creating Channels</Text>
                <Text style={s.carouselSubtext}>Each unit gets its dedicated channel</Text>
              </View>

              <ScrollView style={s.channelsList} showsVerticalScrollIndicator={false}>
                {channelsCreated.map((channel, index) => (
                  <FadeIn key={index} delay={index * 200}>
                    <View style={s.channelCreatedItem}>
                      <Text style={s.channelCreatedIcon}>✓</Text>
                      <Text style={s.channelCreatedText}>{channel}</Text>
                    </View>
                  </FadeIn>
                ))}
              </ScrollView>
            </View>
          </View>
        )}
      </ScrollView>
    </LinearGradient>
  );

  // ── Render: Main Onboarding Flow ───────────────────────────────────────────

  const renderOnboardingFlow = () => (
    <>
      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={s.glowOrb} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
        <View style={s.topBar}>
          <View style={s.badge}>
            <Text style={s.badgeText}>◈ ONBOARDING</Text>
          </View>
          <View style={s.stepDots}>
            {[1, 2].map((n) => (
              <View
                key={n}
                style={[
                  s.stepDot,
                  step >= n && s.stepDotActive,
                  step === n && s.stepDotCurrent,
                ]}
              />
            ))}
          </View>
        </View>

        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {step === 1 ? renderCourseSelection() : renderAcademicSelection()}
          <View style={{ height: 120 }} />
        </ScrollView>

        <View style={s.footer}>
          <TouchableOpacity
            style={s.backBtn}
            onPress={step > 1 ? () => setStep(1) : onCancel}
          >
            <Text style={s.backBtnText}>{step > 1 ? '← BACK' : 'CANCEL'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.nextBtn, loading && s.nextBtnDisabled]}
            onPress={step === 1 ? () => setStep(2) : handleComplete}
            disabled={loading || (step === 1 && !selectedCourse)}
          >
            <LinearGradient
              colors={loading ? ['#141414', '#141414'] : ['#10b981', '#059669']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.nextBtnGradient}
            >
              <Text style={[s.nextBtnText, loading && s.nextBtnTextDisabled]}>
                {loading ? 'SAVING...' : step === 1 ? 'NEXT →' : 'COMPLETE →'}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </>
  );

  // ── Root ───────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={s.container}>
      {showCourseSetup ? renderCourseSetup() : renderOnboardingFlow()}
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glowOrb: { position: 'absolute', top: -100, right: -60, width: 280, height: 280, borderRadius: 140, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  badge: { borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  closeBtn: { fontSize: 20, color: '#4a4a4a', padding: 4 },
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
  signUpRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 16, gap: 8 },
  signUpText: { color: '#9ca3af', fontSize: 13 },
  signUpLink: { color: '#10b981', fontSize: 13, fontWeight: '700' },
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
  createClassContainer: { gap: 12 },
  createClassSub: { fontSize: 12, color: '#4a4a4a', lineHeight: 18, marginBottom: 8 },
  createClassBtn: { backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingVertical: 12, alignItems: 'center' },
  createClassBtnActive: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.45)' },
  createClassBtnText: { fontSize: 12, fontWeight: '700', color: '#3a3a3a', letterSpacing: 1 },
  createGroupForm: { gap: 12, marginTop: 8 },
  groupNameInput: { backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingHorizontal: 16, paddingVertical: 14, fontSize: 14, color: '#ffffff' },
  submitGroupBtn: { backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingVertical: 14, alignItems: 'center' },
  submitGroupBtnActive: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.45)' },
  submitGroupBtnDisabled: { opacity: 0.45 },
  submitGroupBtnText: { fontSize: 12, fontWeight: '700', color: '#3a3a3a', letterSpacing: 1 },
  unitsContainer: { gap: 16, marginBottom: 24 },
  unitInputCard: { backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#181818', borderRadius: 8, padding: 16, marginBottom: 12 },
  unitInputHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  unitInputTitle: { fontSize: 14, fontWeight: '700', color: '#10b981', marginBottom: 8 },
  removeUnitBtn: { padding: 4, borderRadius: 4, backgroundColor: '#ef4444' },
  removeUnitText: { fontSize: 12, color: '#ffffff', fontWeight: '700' },
  unitInput: { backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingHorizontal: 16, paddingVertical: 14, fontSize: 14, color: '#ffffff' },
  unitDescriptionInput: { height: 80, textAlignVertical: 'top' },
  addMoreBtn: { backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#181818', borderRadius: 8, paddingVertical: 16, paddingHorizontal: 24, alignItems: 'center', marginBottom: 24 },
  addMoreBtnText: { fontSize: 14, fontWeight: '700', color: '#10b981', letterSpacing: 1 },
  doneBtn: { backgroundColor: '#10b981', borderRadius: 8, paddingVertical: 16, alignItems: 'center' },
  doneBtnDisabled: { opacity: 0.45 },
  doneBtnText: { fontSize: 14, fontWeight: '800', color: '#000000', letterSpacing: 2 },
  setupFooter: { padding: 20, borderTopWidth: 1, borderTopColor: 'rgba(16,185,129,0.1)' },
  setupDescription: { fontSize: 14, color: '#8a8a8a', lineHeight: 20, marginBottom: 16 },
  setupInfo: { fontSize: 12, color: '#4a4a4a', lineHeight: 18, marginBottom: 8 },
  periodsList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  periodChip: { backgroundColor: '#080808', borderWidth: 1, borderColor: '#181818', borderRadius: 2, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center' },
  periodChipSelected: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.45)' },
  periodChipText: { fontSize: 12, fontWeight: '700', color: '#3a3a3a' },
  periodChipTextSelected: { color: '#10b981' },
  carouselContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  carouselContent: { alignItems: 'center', marginTop: 60 },
  carouselItem: { alignItems: 'center', marginBottom: 32 },
  carouselIcon: { fontSize: 48, marginBottom: 16 },
  carouselTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 8 },
  carouselSubtext: { fontSize: 14, color: '#8a8a8a', textAlign: 'center' },
  channelsList: { maxHeight: 200, marginBottom: 32 },
  channelCreatedItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16,185,129,0.1)', padding: 12, borderRadius: 8, marginBottom: 8 },
  channelCreatedIcon: { fontSize: 16, color: '#10b981', marginRight: 12, fontWeight: '700' },
  channelCreatedText: { fontSize: 14, color: '#ffffff', fontWeight: '600' },
});
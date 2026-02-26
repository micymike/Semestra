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
import { GroupService } from '@/lib/group-service';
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
  const { user, role, refreshSession, signOut } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [showCourseSetup, setShowCourseSetup] = useState(false);
  const [unitInputs, setUnitInputs] = useState([
    { code: '', name: '', description: '' },
    { code: '', name: '', description: '' },
    { code: '', name: '', description: '' },
    { code: '', name: '', description: '' },
    { code: '', name: '', description: '' },
    { code: '', name: '', description: '' }
  ]);
  const [isCreatingChannels, setIsCreatingChannels] = useState(false);
  const [channelsCreated, setChannelsCreated] = useState<string[]>([]);

  const handleGoToSignUp = () => {
    Alert.alert(
      'Create an account',
      'You will be signed out first.',
      [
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
      ]
    );
  };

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

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) {
      Alert.alert('Error', 'Please enter a group name');
      return;
    }

    if (!selectedCourse || !selectedPeriod) {
      Alert.alert('Error', 'Please select a course and period first');
      return;
    }

    try {
      setLoading(true);
      
      // Create the group using the enhanced auth service or direct database call
      const { data, error } = await supabase
        .from('course_groups')
        .insert({
          course_id: selectedCourse.id,
          period_id: selectedPeriod,
          name: newGroupName.trim(),
          joining_year: joiningYear,
          is_active: true,
          created_by: user?.id,
        })
        .select('id')
        .single();

      if (error) throw error;

      console.log('Group created successfully:', data);
      setNewGroupName('');
      setShowCreateGroup(false);
      
      // Reload groups to include the newly created one
      await loadGroups(selectedPeriod);
      
      Alert.alert('Success', 'Group created successfully!');
    } catch (error) {
      console.error('Error creating group:', error);
      Alert.alert('Error', 'Failed to create group. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const startCourseSetup = async () => {
    if (!selectedCourse || !academicConfig) {
      Alert.alert('Error', 'Please select a course first');
      return;
    }

    // Show course setup screen
    setShowCourseSetup(true);
  };

  const updateUnitInput = (index: number, field: 'code' | 'name' | 'description', value: string) => {
    const newInputs = [...unitInputs];
    newInputs[index][field] = value;
    setUnitInputs(newInputs);
  };

  const addMoreInputs = () => {
    setUnitInputs([
      ...unitInputs,
      { code: '', name: '', description: '' },
      { code: '', name: '', description: '' },
      { code: '', name: '', description: '' }
    ]);
  };

  const createUnitsAndChannels = async () => {
    // Filter out empty inputs
    const validUnits = unitInputs.filter(unit => unit.code.trim() && unit.name.trim());
    
    if (validUnits.length === 0) {
      Alert.alert('Error', 'Please add at least one unit');
      return;
    }

    if (!selectedCourse || !selectedPeriod) {
      Alert.alert('Error', 'Please select a course and period first');
      return;
    }

    try {
      setIsCreatingChannels(true);
      setChannelsCreated([]);

      // Create units first
      const createdUnits = [];
      for (const unit of validUnits) {
        const { data, error } = await supabase
          .from('units')
          .insert({
            code: unit.code.trim(),
            name: unit.name.trim(),
            description: unit.description.trim(),
            semester_id: selectedPeriod,
          })
          .select('id, name, code')
          .single();

        if (error) throw error;
        createdUnits.push(data);
        
        // Update carousel with created unit
        setChannelsCreated(prev => [...prev, `${unit.code}: ${unit.name}`]);
        
        // Small delay for carousel effect
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      // Create channels for all units
      const channelsToCreate = createdUnits.map(unit => ({
        id: `channel-${unit.id}`,
        unit_id: unit.id,
        name: `${unit.code}: ${unit.name}`,
        type: 'unit_channel',
        description: `All announcements and discussions for ${unit.code} - ${unit.name}. This channel is dedicated to content related specifically to this unit.`,
        is_active: true,
        created_by: user?.id,
      }));

      const { error: channelsError } = await supabase
        .from('channels')
        .insert(channelsToCreate);

      if (channelsError) throw channelsError;

      // Create general channel
      await supabase
        .from('channels')
        .insert({
          id: `general-${selectedCourse.id}`,
          name: 'General',
          type: 'general',
          description: 'General announcements and discussions for all course members.',
          is_active: true,
          created_by: user?.id,
        });

      setChannelsCreated(prev => [...prev, 'General Channel']);
      
      setTimeout(() => {
        setIsCreatingChannels(false);
        Alert.alert('Success', `Created ${validUnits.length} unit channels and 1 general channel! Each unit has its dedicated channel for specific content.`);
        setShowCourseSetup(false);
      }, 1000);

    } catch (error) {
      console.error('Error creating units and channels:', error);
      Alert.alert('Error', 'Failed to create units and channels. Please try again.');
      setIsCreatingChannels(false);
    }
  };

  const loadUnits = async () => {
    if (!selectedCourse) return;
    
    try {
      // First get semesters for the selected course through academic years
      const { data: semesters, error: semestersError } = await supabase
        .from('semesters')
        .select(`
          id,
          academic_years!inner(
            cohorts!inner(
              departments!inner(
                faculties!inner(
                  institutions(id)
                )
              )
            )
          )
        `)
        .eq('academic_years.cohorts.departments.faculties.institutions.id', selectedCourse.id);

      if (semestersError) throw semestersError;

      if (!semesters || semesters.length === 0) {
        console.log('No semesters found for this course');
        setUnits([]);
        return;
      }

      // Get units for these semesters
      const semesterIds = semesters.map((s: any) => s.id);
      const { data: unitsData, error: unitsError } = await supabase
        .from('units')
        .select('id, name, code, description')
        .in('semester_id', semesterIds)
        .order('code');

      if (unitsError) throw unitsError;
      setUnits(unitsData || []);
    } catch (error) {
      console.error('Error loading units:', error);
      Alert.alert('Error', 'Failed to load units. Please try again.');
    }
  };

  const handleAddUnit = async () => {
    if (!newUnitName.trim() || !newUnitCode.trim()) {
      Alert.alert('Error', 'Please enter both unit name and code');
      return;
    }

    if (!selectedPeriod) {
      Alert.alert('Error', 'Please select a period first');
      return;
    }

    try {
      setLoading(true);
      
      // Check if unit code already exists
      const existingUnit = units.find((u: any) => u.code.toLowerCase() === newUnitCode.trim().toLowerCase());
      if (existingUnit) {
        Alert.alert('Error', 'A unit with this code already exists');
        return;
      }

      const { data, error } = await supabase
        .from('units')
        .insert({
          code: newUnitCode.trim(),
          name: newUnitName.trim(),
          description: newUnitDescription.trim(),
          semester_id: selectedPeriod,
        })
        .select('id, name, code, description')
        .single();

      if (error) throw error;

      // Add to local state
      setUnits([...units, data]);
      
      // Clear form
      setNewUnitName('');
      setNewUnitCode('');
      setNewUnitDescription('');
      
      Alert.alert('Success', 'Unit added successfully!');
    } catch (error) {
      console.error('Error adding unit:', error);
      Alert.alert('Error', 'Failed to add unit. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUnit = async (unitId: string) => {
    try {
      const { error } = await supabase
        .from('units')
        .delete()
        .eq('id', unitId);

      if (error) throw error;

      // Remove from local state
      setUnits(units.filter((u: any) => u.id !== unitId));
      
      Alert.alert('Success', 'Unit deleted successfully!');
    } catch (error) {
      console.error('Error deleting unit:', error);
      Alert.alert('Error', 'Failed to delete unit. Please try again.');
    }
  };

  const handleCreatePeriods = async () => {
    if (selectedPeriods.length === 0) {
      Alert.alert('Error', 'Please select at least one period');
      return;
    }

    try {
      setLoading(true);
      
      const currentYear = new Date().getFullYear();
      const academicYearId = `year-${currentYear}`;
      
      // Create academic year
      const { data: yearData, error: yearError } = await supabase
        .from('academic_years')
        .insert({
          id: academicYearId,
          course_id: selectedCourse.id,
          year: currentYear,
          start_year: currentYear,
          end_year: currentYear + 1,
          is_active: true,
        })
        .select('id')
        .single();

      if (yearError) throw yearError;

      // Create selected periods
      const periodsToCreate = selectedPeriods.map((periodName, index) => ({
        id: `${academicYearId}-period-${index + 1}`,
        academic_year_id: academicYearId,
        config_id: academicConfig.id,
        name: periodName,
        sequence: index + 1,
        is_active: index === 0, // First period is active
      }));

      const { error: periodsError } = await supabase
        .from('academic_periods')
        .insert(periodsToCreate);

      if (periodsError) throw periodsError;

      // Auto-select the first period
      if (periodsToCreate.length > 0) {
        setSelectedPeriod(periodsToCreate[0].id);
      }

      console.log('Academic periods created successfully');
      Alert.alert('Success', 'Periods created successfully!');
    } catch (error) {
      console.error('Error creating periods:', error);
      Alert.alert('Error', 'Failed to create periods. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateChannels = async () => {
    if (units.length === 0) {
      Alert.alert('Error', 'Please add at least one unit first');
      return;
    }

    try {
      setLoading(true);

      // Create a channel for each unit
      const channelsToCreate = units.map(unit => ({
        id: `channel-${unit.id}`,
        unit_id: unit.id,
        name: `${unit.code}: ${unit.name}`,
        type: 'unit_channel',
        description: `All announcements and discussions for ${unit.code} - ${unit.name}. This channel is dedicated to content related specifically to this unit.`,
        is_active: true,
        created_by: user?.id,
      }));

      const { error: channelsError } = await supabase
        .from('channels')
        .insert(channelsToCreate);

      if (channelsError) throw channelsError;

      console.log(`Created ${channelsToCreate.length} unit channels`);
      Alert.alert('Success', `Created ${channelsToCreate.length} unit channels! Each channel is dedicated to its specific unit content.`);
    } catch (error) {
      console.error('Error creating channels:', error);
      Alert.alert('Error', 'Failed to create channels. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleNextSetupStep = () => {
    if (setupStep === 2) {
      // Moving from units to channels
      setSetupStep(3);
    } else if (setupStep === 3) {
      // Moving from channels to groups
      setSetupStep(4);
      setShowCreateGroup(true);
    } else if (setupStep === 4) {
      // Complete setup
      setShowCourseSetup(false);
      Alert.alert('Setup Complete', 'Course setup completed successfully! You can now create your first group.');
    }
  };

  const createAcademicPeriods = async () => {
    if (!selectedCourse || !academicConfig) return [];

    // ... rest of the code remains the same ...
    const currentYear = new Date().getFullYear();
    const academicYearId = `year-${currentYear}`;
    
    // Create academic year
    const { data: yearData, error: yearError } = await supabase
      .from('academic_years')
      .insert({
        id: academicYearId,
        course_id: selectedCourse.id,
        year: currentYear,
        start_year: currentYear,
        end_year: currentYear + 1,
        is_active: true,
      })
      .select('id')
      .single();

    if (yearError) throw yearError;

    // Create periods based on academic config
    const periodsToCreate = academicConfig.periodNames.map((periodName, index) => ({
      id: `${academicYearId}-period-${index + 1}`,
      academic_year_id: academicYearId,
      config_id: academicConfig.id,
      name: periodName,
      sequence: index + 1,
      is_active: index === 0, // First period is active
    }));

    const { error: periodsError } = await supabase
      .from('academic_periods')
      .insert(periodsToCreate);

    if (periodsError) throw periodsError;

    console.log('Academic periods created successfully');
    return periodsToCreate; // Return the created periods
  };

  const createUnitChannels = async () => {
    if (!selectedCourse) return;

    // Get units for the selected course
    const { data: units, error: unitsError } = await supabase
      .from('units')
      .select('id, name, code')
      .eq('course_id', selectedCourse.id);

    if (unitsError) throw unitsError;
    if (!units || units.length === 0) {
      console.log('No units found for this course');
      return;
    }

    // Create a channel for each unit
    const channelsToCreate = units.map(unit => ({
      id: `channel-${unit.id}`,
      unit_id: unit.id,
      name: `${unit.code}: ${unit.name}`,
      type: 'unit_channel',
      is_active: true,
      created_by: user?.id,
    }));

    const { error: channelsError } = await supabase
      .from('channels')
      .insert(channelsToCreate);

    if (channelsError) throw channelsError;

    console.log(`Created ${channelsToCreate.length} unit channels`);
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
            console.log('Got user from session:', currentUser?.id);
          } else {
            console.log('No user in session, trying getUser...');
            
            // Method 3: Get user directly
            const { data: { user: directUser }, error: userError } = await supabase.auth.getUser();
            if (userError) {
              console.error('Supabase getUser error:', userError);
            } else if (directUser) {
              currentUser = directUser;
              console.log('Got user from getUser:', currentUser?.id);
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

    const courseHasGroups = !!academicConfig?.hasGroups;
    const hasAvailableGroups = availableGroups.length > 0;

    // Production rule (A): user must end up assigned to a real course_group.
    // - If course has groups enabled: groups must exist and user must pick one.
    // - If course has no groups: we auto-assign to a default "General Class" group.
    if (courseHasGroups && !hasAvailableGroups) {
      // Check if user is class_rep - they can create groups and setup the course structure
      if (role === 'class_rep') {
        Alert.alert(
          'Course Setup Required',
          'As a Class Representative, you need to set up the course structure. This includes:\n\n• Create groups for students\n• Create semesters/periods\n• Create channels for each unit\n\nWould you like to start the setup process?',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Start Setup', onPress: () => startCourseSetup() }
          ]
        );
        return;
      } else {
        Alert.alert('Groups not ready', 'No groups are available for your course/semester yet. Ask your class rep to create groups first.');
        return;
      }
    }

    const isGroupRequired = courseHasGroups;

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
          duration: selectedCourse.duration || 4,
        }
      };

      const saved = await AcademicConfigService.saveStudentAcademicInfo(currentUser.id, academicInfo);
      if (saved) {
        await GroupService.ensureUserAssignedToGroupByName({
          courseId: selectedCourse.id,
          joiningYear,
          periodId: selectedPeriod,
          groupName: resolvedGroupName,
        });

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

  const renderCourseSetupScreen = () => {
    if (!showCourseSetup) return null;

    return (
      <SafeAreaView style={s.container}>
        <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
          <View style={s.topBar}>
            <View style={s.badge}><Text style={s.badgeText}>◈ COURSE SETUP</Text></View>
            <TouchableOpacity onPress={() => setShowCourseSetup(false)}>
              <Text style={s.closeBtn}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
            {!isCreatingChannels ? (
              <FadeIn delay={0}>
                <View style={s.stepHead}>
                  <Text style={s.stepTitle}>Add your{'\n'}units.</Text>
                  <View style={s.stepLine} />
                  <Text style={s.stepSub}>Enter unit details for {selectedPeriods.includes('Semester 2') ? 'Semester 2' : 'this semester'}</Text>
                </View>

                <SectionLabel text="◈ UNIT INFORMATION" />
                <Text style={s.setupDescription}>
                  Each unit will automatically create its own dedicated channel. Post unit-specific content in their respective channels.
                </Text>
                <Text style={s.setupInfo}>
                  📢 Each unit becomes an individual communication channel
                </Text>
                <Text style={s.setupInfo}>
                  💡 Post unit-specific content in dedicated channels
                </Text>
                <Text style={s.setupInfo}>
                  🌐 General announcements go in automatically created General channel
                </Text>

                <View style={s.unitsContainer}>
                  {unitInputs.map((unit, index) => (
                    <View key={index} style={s.unitInputCard}>
                      <View style={s.unitInputHeader}>
                        <Text style={s.unitInputTitle}>Unit {index + 1}</Text>
                        {index >= 6 && (
                          <TouchableOpacity
                            style={s.removeUnitBtn}
                            onPress={() => {
                              const newInputs = unitInputs.filter((_, i) => i !== index);
                              setUnitInputs(newInputs);
                            }}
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
                        onChangeText={(value) => updateUnitInput(index, 'code', value)}
                        maxLength={10}
                      />
                      <TextInput
                        style={s.unitInput}
                        placeholder="Unit Name (e.g., Data Structures)"
                        placeholderTextColor="#4a4a4a"
                        value={unit.name}
                        onChangeText={(value) => updateUnitInput(index, 'name', value)}
                      />
                      <TextInput
                        style={[s.unitInput, s.unitDescriptionInput]}
                        placeholder="Unit Description (optional)"
                        placeholderTextColor="#4a4a4a"
                        value={unit.description}
                        onChangeText={(value) => updateUnitInput(index, 'description', value)}
                        multiline
                      />
                    </View>
                  ))}
                </View>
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

        {/* Class Rep Create Group Section */}
        {academicConfig?.hasGroups && role === 'class_rep' && availableGroups.length === 0 && (
          <View style={s.inputGroup}>
            <SectionLabel text="◈ CREATE GROUP (CLASS REP)" />
            <View style={s.createClassContainer}>
              <Text style={s.createClassSub}>No groups exist yet. As a Class Representative, create the first group for your course.</Text>
              <TouchableOpacity 
                style={[s.createClassBtn, showCreateGroup && s.createClassBtnActive]} 
                onPress={() => setShowCreateGroup(!showCreateGroup)}
              >
                <Text style={s.createClassBtnText}>{showCreateGroup ? 'CANCEL' : 'CREATE GROUP'}</Text>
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
                    style={[s.submitGroupBtn, newGroupName.trim() ? s.submitGroupBtnActive : s.submitGroupBtnDisabled]} 
                    onPress={handleCreateGroup}
                    disabled={!newGroupName.trim() || loading}
                  >
                    <Text style={s.submitGroupBtnText}>{loading ? 'CREATING...' : 'CREATE GROUP'}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        )}

        <View style={s.inputGroup}>
          <SectionLabel text="◈ SELECT PERIODS" />
          <Text style={s.setupDescription}>
            Choose the academic periods for your course. Each period represents a semester or trimester.
          </Text>
          <View style={s.periodsList}>
            {academicConfig?.periodNames.map((periodName, index) => (
              <TouchableOpacity
                key={index}
                style={[s.periodChip, selectedPeriods.includes(periodName) && s.periodChipSelected]}
                onPress={() => {
                  if (selectedPeriods.includes(periodName)) {
                    setSelectedPeriods(selectedPeriods.filter(p => p !== periodName));
                  } else {
                    setSelectedPeriods([...selectedPeriods, periodName]);
                  }
                }}
              >
                <Text style={[s.periodChipText, selectedPeriods.includes(periodName) && s.periodChipTextSelected]}>
                  {periodName}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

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

        {renderCourseSetupScreen()}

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
};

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
  // Class Rep Create Group Styles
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
  // Course Setup Modal Styles
  setupModalOverlay: { 
    position: 'absolute', 
    top: 0, 
    left: 0, 
    right: 0, 
    bottom: 0, 
    backgroundColor: 'rgba(0,0,0,0.8)', 
    zIndex: 1000, 
    justifyContent: 'center', 
    alignItems: 'center' 
  },
  setupModal: { 
    backgroundColor: '#0a0a0a', 
    borderRadius: 12, 
    width: '90%', 
    maxHeight: '80%', 
    borderWidth: 1, 
    borderColor: 'rgba(16,185,129,0.2)' 
  },
  setupHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    padding: 20, 
    borderBottomWidth: 1, 
    borderBottomColor: 'rgba(16,185,129,0.1)' 
  },
  setupTitle: { 
    fontSize: 18, 
    fontWeight: '800', 
    color: '#ffffff' 
  },
  closeBtn: { 
    fontSize: 20, 
    color: '#4a4a4a', 
    padding: 4 
  },
  setupContent: { 
    flex: 1, 
    padding: 20 
  },
  setupDescription: { 
    fontSize: 14, 
    color: '#8a8a8a', 
    lineHeight: 20, 
    marginBottom: 16 
  },
  setupInfo: { 
    fontSize: 12, 
    color: '#4a4a4a', 
    lineHeight: 18, 
    marginBottom: 8 
  },
  periodsList: { 
    flexDirection: 'row', 
    flexWrap: 'wrap', 
    gap: 8 
  },
  periodChip: { 
    backgroundColor: '#080808', 
    borderWidth: 1, 
    borderColor: '#181818', 
    borderRadius: 2, 
    paddingHorizontal: 16, 
    paddingVertical: 12, 
    alignItems: 'center' 
  },
  periodChipSelected: { 
    backgroundColor: 'rgba(16,185,129,0.1)', 
    borderColor: 'rgba(16,185,129,0.45)' 
  },
  periodChipText: { 
    fontSize: 12, 
    fontWeight: '700', 
    color: '#3a3a3a' 
  },
  periodChipTextSelected: { 
    color: '#10b981' 
  },
  unitsList: { 
    gap: 8, 
    marginBottom: 16 
  },
  unitItem: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    backgroundColor: '#080808', 
    borderWidth: 1, 
    borderColor: '#181818', 
    borderRadius: 2, 
    padding: 12 
  },
  unitInfo: { 
    flex: 1 
  },
  unitCode: { 
    fontSize: 12, 
    fontWeight: '700', 
    color: '#10b981', 
    marginBottom: 2 
  },
  unitName: { 
    fontSize: 14, 
    fontWeight: '700', 
    color: '#ffffff', 
    marginBottom: 2 
  },
  unitDescription: { 
    fontSize: 12, 
    color: '#4a4a4a' 
  },
  deleteUnitBtn: { 
    padding: 8 
  },
  deleteUnitText: { 
    fontSize: 16, 
    color: '#ef4444' 
  },
  addUnitForm: { 
    gap: 12 
  },
  unitInput: { 
    backgroundColor: '#080808', 
    borderWidth: 1, 
    borderColor: '#181818', 
    borderRadius: 2, 
    paddingHorizontal: 16, 
    paddingVertical: 14, 
    fontSize: 14, 
    color: '#ffffff' 
  },
  unitDescriptionInput: { 
    height: 80, 
    textAlignVertical: 'top' 
  },
  addUnitBtn: { 
    backgroundColor: '#080808', 
    borderWidth: 1, 
    borderColor: '#181818', 
    borderRadius: 2, 
    paddingVertical: 14, 
    alignItems: 'center' 
  },
  addUnitBtnActive: { 
    backgroundColor: 'rgba(16,185,129,0.1)', 
    borderColor: 'rgba(16,185,129,0.45)' 
  },
  addUnitBtnText: { 
    fontSize: 12, 
    fontWeight: '700', 
    color: '#3a3a3a' 
  },
  setupFooter: { 
    padding: 20, 
    borderTopWidth: 1, 
    borderTopColor: 'rgba(16,185,129,0.1)' 
  },
  setupBtn: { 
    backgroundColor: '#080808', 
    borderWidth: 1, 
    borderColor: '#181818', 
    borderRadius: 2, 
    paddingVertical: 14, 
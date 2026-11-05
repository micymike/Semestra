import { useAuth } from '@/contexts/auth-context';
import { AcademicConfigService, Course } from '@/lib/academic-config-service';
import { supabase } from '@/lib/supabase-client';
import { storage } from '@/lib/storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

// Constants for better maintainability
const MAX_GENERATION_ATTEMPTS = 10;
const DATABASE_UNIQUE_VIOLATION_CODE = '23505';
const RETRY_DELAY_MS = 100;
//const CLASS_CODE_LENGTH = 6;
const COURSE_INITIALS_LENGTH = 2;
const YEAR_SUFFIX_LENGTH = 2;
const RANDOM_CODE_LETTERS = 3;
const RANDOM_CODE_NUMBERS = 3;
const FALLBACK_COURSE_INITIALS = 'XX';
const POSTGRES_NOT_FOUND_CODE = 'PGRST116';
const DEFAULT_UNIT_CODE = 'GEN';
import { ActivityIndicator, Clipboard, Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');

type Step = 'details' | 'success' | 'units';

export default function ClassCreationScreen() {
  const { user, refreshUser } = useAuth();
  const router = useRouter();
  
  const [step, setStep] = useState<Step>('details');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [courseSearch, setCourseSearch] = useState('');
  const [customCourseName, setCustomCourseName] = useState('');
  const [customCourseCode, setCustomCourseCode] = useState('');
  const [addingCustomCourse, setAddingCustomCourse] = useState(false);
  
  // Class details
  const [classRepAccessCode, setClassRepAccessCode] = useState('');
  const [intakeYear, setIntakeYear] = useState(new Date().getFullYear().toString());
  const [intakeMonth, setIntakeMonth] = useState('September');
  const [currentYear, setCurrentYear] = useState(1);
  const [semester, setSemester] = useState('1');
  
  // Generated Class Info
  const [classCode, setClassCode] = useState('');
  const [createdPeriodId, setCreatedPeriodId] = useState('');
  const [generalUnitId, setGeneralUnitId] = useState('');
  const [createdClassId, setCreatedClassId] = useState('');

  // Unit creation state
  const [units, setUnits] = useState<{code: string, name: string}[]>([]);
  const [newUnitCode, setNewUnitCode] = useState('');
  const [newUnitName, setNewUnitName] = useState('');

  useEffect(() => {
    loadCourses();
    checkExistingEnrollment();
  }, [user]);

  const checkExistingEnrollment = async () => {
    if (!user) return;
    
    try {
      console.log('ClassCreationScreen - checking existing enrollment for user:', user.email);
      
      // Check if user created any classes (class rep) OR is enrolled in any classes (student)
      const [classCheck, classEnrollmentCheck] = await Promise.all([
        supabase
          .from('classes')
          .select('id, name, course_name, code')
          .eq('created_by', user.id),
        supabase
          .from('class_enrollments')
          .select('id')
          .eq('user_id', user.id)
      ]);
      
      const hasClasses = classCheck.data && classCheck.data.length > 0;
      const hasClassEnrollments = classEnrollmentCheck.data && classEnrollmentCheck.data.length > 0;
      const isEnrolled = hasClasses || hasClassEnrollments;

      console.log('ClassCreationScreen - enrollment check result:', { 
        userId: user.id, 
        isEnrolled,
        hasClasses,
        hasClassEnrollments,
        classesCount: classCheck.data?.length || 0,
        classEnrollmentsCount: classEnrollmentCheck.data?.length || 0
      });

      if (isEnrolled) {
        // Check if this is a class rep with an active period but potentially unfinished unit setup
        if (hasClasses && classCheck.data && classCheck.data.length > 0) {
          const existingClass = classCheck.data[0];
          
          // Check for active period on this class
          const { data: activePeriod } = await supabase
            .from('academic_periods')
            .select('id, name')
            .eq('class_id', existingClass.id)
            .eq('is_active', true)
            .eq('is_archived', false)
            .maybeSingle();

          if (activePeriod) {
            // Check how many units exist for this period
            const { data: existingUnits } = await supabase
              .from('units')
              .select('id, code, name')
              .eq('class_id', existingClass.id)
              .eq('period_id', activePeriod.id);

            const unitCount = existingUnits?.length || 0;
            console.log('ClassCreationScreen - class rep has active period:', {
              classId: existingClass.id,
              periodId: activePeriod.id,
              periodName: activePeriod.name,
              unitCount
            });

            // If there's only the default "General Group" unit (or none), resume unit creation
            if (unitCount <= 1) {
              console.log('Class rep has active period with few units, resuming unit creation');
              
              // Find the course
              const { data: courseData } = await supabase
                .from('courses')
                .select('id, name, code')
                .eq('name', existingClass.course_name)
                .maybeSingle();

              // Set up state for resuming
              setSelectedCourse(courseData || { id: existingClass.id, name: existingClass.course_name, code: '' } as any);
              setCreatedClassId(existingClass.id);
              setCreatedPeriodId(activePeriod.id);
              setClassCode(existingClass.code || '');
              
              // Load existing units from DB (skip the default General Group)
              // Also check cache for any units added before a crash
              const cachedUnits = await storage.getData<{code: string, name: string}[]>('CREATION_UNITS');
              let userUnits: {code: string, name: string}[] = [];
              
              if (existingUnits && existingUnits.length > 0) {
                userUnits = existingUnits
                  .filter(u => u.name !== 'General Group')
                  .map(u => ({ code: u.code, name: u.name }));
              }
              
              // Merge cached units that aren't already in DB
              if (cachedUnits && cachedUnits.length > 0) {
                for (const cached of cachedUnits) {
                  if (!userUnits.some(u => u.code === cached.code)) {
                    userUnits.push(cached);
                  }
                }
              }
              
              setUnits(userUnits);
              
              setStep('units');
              setLoading(false);
              return;
            }
          }
        }

        // Otherwise, redirect to main app (fully set up)
        console.log('User fully enrolled and set up, redirecting to main app');
        router.replace('/(tabs)');
        return;
      }
    } catch (error) {
      console.error('Error checking existing enrollment:', error);
    }
  };

  const loadCourses = async () => {
    try {
      const allCourses = await AcademicConfigService.getAllCourses();
      setCourses(allCourses);
    } catch (error) {
      console.error('Error loading courses:', error);
      Alert.alert('Error', 'Failed to load courses. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const addCustomCourse = async () => {
    const name = customCourseName.trim();
    const code = customCourseCode.trim().toUpperCase();

    if (!name) {
      Alert.alert('Missing name', 'Please enter the course name.');
      return;
    }
    if (!code) {
      Alert.alert('Missing code', 'Please enter a short course code, e.g. BSC-CS.');
      return;
    }

    setAddingCustomCourse(true);
    try {
      const { data, error } = await supabase
        .from('courses')
        .insert({ name, code })
        .select('id, code, name, description, duration')
        .single();

      if (error) {
        if (error.code === DATABASE_UNIQUE_VIOLATION_CODE) {
          Alert.alert('Code taken', 'A course with that code already exists. Try a different code.');
        } else {
          Alert.alert('Error', error.message || 'Failed to add course.');
        }
        return;
      }

      const newCourse: Course = {
        id: data.id,
        code: data.code,
        name: data.name,
        description: data.description,
        duration: data.duration ?? 4,
      };

      setCourses((prev) => [...prev, newCourse]);
      setSelectedCourse(newCourse);
      setCustomCourseName('');
      setCustomCourseCode('');
      setCourseSearch('');
    } catch (error: any) {
      Alert.alert('Error', error?.message || 'Failed to add course.');
    } finally {
      setAddingCustomCourse(false);
    }
  };

  const filteredCourses = courseSearch.trim()
    ? courses.filter((c) => {
        const q = courseSearch.toLowerCase();
        return c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
      })
    : courses;

  const showCustomCourseInput = courseSearch.trim().length > 0 && filteredCourses.length === 0;

  const validateClassRepAccessCode = async () => {
    const code = classRepAccessCode.trim().toUpperCase();
    if (!code) {
      throw new Error('Please enter the admin class creation code.');
    }

    const { data: invite, error } = await supabase
      .from('invite_codes')
      .select('id, code, is_class_rep, is_active, expires_at, uses_count, max_uses')
      .eq('code', code)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !invite) {
      throw new Error('Invalid admin code. Please request a class creation code from the administrator.');
    }

    if (!(invite as any).is_class_rep) {
      throw new Error('This code is for joining a class, not creating one. Please request a class rep code from the administrator.');
    }

    const expiresAt = (invite as any).expires_at;
    if (expiresAt && new Date(expiresAt) < new Date()) {
      throw new Error('This admin code has expired. Please request a new code from the administrator.');
    }

    const usesCount = Number((invite as any).uses_count || 0);
    const maxUses = Number((invite as any).max_uses || 0);
    if (maxUses > 0 && usesCount >= maxUses) {
      throw new Error('This admin code has already been used the maximum number of times.');
    }

    return { id: (invite as any).id, usesCount };
  };

  const requestClassRepCode = () => {
    const message = encodeURIComponent(
      `Hi Semestra Admin, I need a class representative invite code so I can create and manage a class. My email is ${user?.email || 'N/A'}. Can you please provide me with a code?`
    );
    const whatsappUrl = `https://wa.me/254703222614?text=${message}`;
    Linking.openURL(whatsappUrl).catch((error) => {
      console.error('Failed to open WhatsApp:', error);
      Alert.alert(
        'Contact Semestra Admin',
        'Please message +254703222614 on WhatsApp and request a class representative invite code.'
      );
    });
  };

  const handleCreateClass = async () => {
    if (!selectedCourse) {
      Alert.alert('Error', 'Please select a course');
      return;
    }

    // Owner bypass so you never lock yourself out even with no invite_codes seeded.
    const ownerEmail = (user?.email || '').toLowerCase();
    const isOwner = ownerEmail === 'mosesmichael878@gmail.com';
    if (!isOwner) {
      try {
        const invite = await validateClassRepAccessCode();
        // Count this use so single-use codes can't be reused forever.
        try {
          await supabase
            .from('invite_codes')
            .update({ uses_count: Number(invite.usesCount || 0) + 1 })
            .eq('id', invite.id);
        } catch {}
      } catch (e: any) {
        Alert.alert('Rep code needed', e?.message || 'Please enter a valid class-rep code.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Get code', onPress: requestClassRepCode },
        ]);
        return;
      }
    }

    setSubmitting(true);
    try {
      // 0. Update user role in users table to class_rep if not already
      await supabase
        .from('users')
        .update({ role: 'class_rep' })
        .eq('id', user?.id);

      // Force session refresh to update JWT with new role/permissions
      await supabase.auth.refreshSession();

      // 1. Create Class first
      const className = `${intakeYear} ${intakeMonth} Intake - ${currentYear}${currentYear === 1 ? 'st' : currentYear === 2 ? 'nd' : currentYear === 3 ? 'rd' : 'th'} Year - ${semester}`;
      
      // Generate unique class code using atomic operations
      const generateClassCode = async (courseName: string, intakeYear: string) => {
        // Input validation
        if (!courseName || !intakeYear || !user?.id) {
          throw new Error('Invalid input parameters for code generation');
        }
        
        // Validate course name format
        if (typeof courseName !== 'string' || courseName.trim().length === 0) {
          throw new Error('Invalid course name format');
        }
        
        // Validate intake year format
        if (!/^\d{4}$/.test(intakeYear)) {
          throw new Error('Invalid intake year format');
        }
        
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const numbers = '0123456789';
        
        // Extract course initials (handle both uppercase and lowercase)
        const cleanCourseName = courseName.toUpperCase().replace(/[^A-Z]/g, '');
        const courseInitials = cleanCourseName.slice(0, COURSE_INITIALS_LENGTH) || FALLBACK_COURSE_INITIALS;
        const randomLetter = letters.charAt(Math.floor(Math.random() * letters.length));
        
        // Use year suffix for last 2 digits + random third number
        const yearSuffix = intakeYear.slice(-YEAR_SUFFIX_LENGTH);
        const randomNumber = Math.floor(Math.random() * 10);
        
        let attempts = 0;
        
        while (attempts < MAX_GENERATION_ATTEMPTS) {
          let code = '';
          
          if (attempts === 0) {
            // First attempt: use semi-meaningful pattern
            code = `${courseInitials}${randomLetter}${yearSuffix}${randomNumber}`;
          } else {
            // Fallback: generate completely random code
            for (let i = 0; i < RANDOM_CODE_LETTERS; i++) {
              code += letters.charAt(Math.floor(Math.random() * letters.length));
            }
            for (let i = 0; i < RANDOM_CODE_NUMBERS; i++) {
              code += numbers.charAt(Math.floor(Math.random() * numbers.length));
            }
          }
          
          try {
            // Check if code exists using a simple query instead of insert-delete
            const { data: existingClass, error: checkError } = await supabase
              .from('classes')
              .select('id')
              .eq('code', code)
              .single();
            
            if (checkError) {
              if (checkError.code === POSTGRES_NOT_FOUND_CODE) {
                // Code doesn't exist, we can use it
                return code;
              } else {
                // Other database error
                console.error('Database error during code generation:', checkError);
                throw new Error('Failed to generate class code due to database error');
              }
            }
            
            // Code exists, try again
            attempts++;
            if (attempts < MAX_GENERATION_ATTEMPTS) {
              // Add small delay to prevent rapid retries
              await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
            }
            
          } catch (error) {
            console.error('Error during code generation attempt:', error);
            attempts++;
            
            if (attempts >= MAX_GENERATION_ATTEMPTS) {
              throw new Error('Unable to generate unique class code. Please try again.');
            }
            
            // Add exponential backoff
            await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * Math.pow(2, attempts)));
          }
        }
        
        throw new Error('Unable to generate unique class code. Please try again.');
      };
      
      const classCode = await generateClassCode(selectedCourse.name, intakeYear);
      setClassCode(classCode);
      
      // Validate user data before database operations
      if (!user?.id || !user?.email) {
        throw new Error('User authentication required');
      }
      
      const { data: newClass, error: classError } = await supabase
        .from('classes')
        .insert({
          code: classCode,
          name: className,
          course_name: selectedCourse.name,
          created_by_email: user.email,
          created_by: user.id,
        })
        .select()
        .single();
      
      if (classError) throw classError;
      
      // Store the class ID for unit creation
      setCreatedClassId(newClass.id);
      
      // 2. Create Academic Period referencing the new class
      const semesterNum = parseInt(semester) || 1;
      const periodName = `Year ${currentYear} Semester ${semesterNum}`;
      const periodSlug = `year-${currentYear}-semester-${semesterNum}`;
      
      const { data: period, error: periodError } = await supabase
        .from('academic_periods')
        .insert({
          course_id: selectedCourse.id,
          class_id: newClass.id, // Reference the newly created class
          joining_year: parseInt(intakeYear),
          intake_month: intakeMonth,
          current_year: currentYear,
          semester: periodName, // Store full name for backwards compat
          name: periodName,
          slug: periodSlug,
          sequence: semesterNum,
          is_active: true,
          created_by: user?.id,
        })
        .select()
        .single();

      if (periodError) throw periodError;
      setCreatedPeriodId(period.id);

      // 2. Create a default "General" unit for the class
      let generalUnitCode = DEFAULT_UNIT_CODE;
      
      try {
        // Check if GEN code exists and generate unique if needed
        const { data: existingGenUnit, error: unitCheckError } = await supabase
          .from('units')
          .select('code')
          .eq('code', generalUnitCode)
          .single();
        
        if (unitCheckError && unitCheckError.code !== POSTGRES_NOT_FOUND_CODE) {
          // Real database error, not "not found"
          console.error('Error checking general unit code:', unitCheckError);
          throw new Error('Failed to validate unit code');
        }
        
        if (existingGenUnit) {
          // Generate unique code for general unit
          generalUnitCode = `${DEFAULT_UNIT_CODE}-${classCode}`;
        }
      } catch (error) {
        console.error('Error during general unit code generation:', error);
        // Fallback to class-based code
        generalUnitCode = `${DEFAULT_UNIT_CODE}-${classCode}`;
      }
      
      const { data: unit, error: unitError } = await supabase
        .from('units')
        .insert({
          course_id: selectedCourse.id,
          class_id: newClass.id, // Reference the newly created class
          period_id: period.id,
          code: generalUnitCode,
          name: 'General Group',
          created_by: user?.id,
        })
        .select()
        .single();

      if (unitError) throw unitError;
      setGeneralUnitId(unit.id);

      // 3. Enroll Class Rep in ALL enrollment tables to satisfy any RLS policy
      // Many policies check different enrollment tables for permission
      await Promise.all([
        // Unit enrollments (for unit-level permissions)
        supabase.from('enrollments').upsert({
          user_id: user?.id,
          unit_id: unit.id,
          role: 'class_rep',
          is_active: true,
          enrolled_at: new Date().toISOString(),
        }, { onConflict: 'user_id,unit_id' }),
        
        // Alternative unit enrollments table
        supabase.from('unit_enrollments').upsert({
          user_id: user?.id,
          unit_id: unit.id,
          role: 'class_rep',
          joined_at: new Date().toISOString(),
        }, { onConflict: 'user_id,unit_id' }),
        
        // IMPORTANT: Class enrollments (for class-level permissions)
        // This is what unit-dashboard and index.tsx check for class reps
        supabase.from('class_enrollments').upsert({
          user_id: user?.id,
          class_id: newClass.id,
          role: 'class_rep',
          is_active: true,
          joined_at: new Date().toISOString(),
        }, { onConflict: 'user_id,class_id' })
      ]);

      // 4. Join code = the permanent class code (set above from
      // generateClassCode()). No expiring per-unit invite_codes row: the old
      // 30-day rows were never consumed by any join path and only confused
      // reps into sharing dead codes. One code per class, never expires.

      // 5. Update student academic info
      await supabase.from('student_academic_info').upsert({
        user_id: user?.id,
        course_id: selectedCourse.id,
        course_code: selectedCourse.code,
        course_name: selectedCourse.name,
        joining_year: parseInt(intakeYear),
        current_year: currentYear,
        current_period_id: period.id,
        is_archived: false,
      });


      setStep('success');
    } catch (error: any) {
      console.error('Error creating class:', error);
      Alert.alert('Error', error.message || 'Please use a valid class management invite or access token to create a class.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddUnit = async () => {
    if (!newUnitCode.trim() || !newUnitName.trim()) {
      Alert.alert('Error', 'Please enter both unit code and name');
      return;
    }

    if (!createdClassId) {
      Alert.alert('Error', 'Class not created yet. Please create the class first.');
      return;
    }

    setSubmitting(true);
    try {
      const unitCode = newUnitCode.toUpperCase().trim();

      // SAFEGUARD: Always look up the fresh active period before inserting
      // This prevents attaching units to a stale/archived period. We do this
      // FIRST so the duplicate check below can be scoped to this class+period
      // (same code in another university must NOT block you).
      const { data: freshPeriod, error: freshPeriodError } = await supabase
        .from('academic_periods')
        .select('id')
        .eq('class_id', createdClassId)
        .eq('is_active', true)
        .eq('is_archived', false)
        .order('sequence', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (freshPeriodError || !freshPeriod?.id) {
        throw new Error('No active semester found. Please create a new semester in Config first.');
      }

      // Scoped duplicate check: same code is fine in another class/period,
      // only blocked inside THIS class + THIS semester.
      try {
        const { data: existingUnit, error: unitValidationError } = await supabase
          .from('units')
          .select('id')
          .eq('class_id', createdClassId)
          .eq('period_id', freshPeriod.id)
          .eq('code', unitCode)
          .maybeSingle();

        if (unitValidationError) {
          console.error('Error checking unit code:', unitValidationError);
          throw new Error('Failed to validate unit code');
        }

        if (existingUnit) {
          throw new Error(`Unit code "${unitCode}" already exists in this semester. Please use a different code.`);
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes('already exists in this semester')) {
          throw error; // Re-throw the specific error
        }
        console.error('Error during unit code validation:', error);
        throw new Error('Failed to validate unit code');
      }

      const { data: unit, error: unitError } = await supabase
        .from('units')
        .insert({
          course_id: selectedCourse?.id,
          class_id: createdClassId,
          period_id: freshPeriod.id,
          code: unitCode,
          name: newUnitName.trim(),
          created_by: user?.id,
        })
        .select()
        .single();

      if (unitError) throw unitError;

      // Enroll class rep in this unit and ensure class enrollment
      await Promise.all([
        // Unit enrollment
        supabase.from('enrollments').upsert({
          user_id: user?.id,
          unit_id: unit.id,
          role: 'class_rep',
          is_active: true,
          enrolled_at: new Date().toISOString(),
        }, { onConflict: 'user_id,unit_id' }),
        
        // Ensure class enrollment exists (this is what unit-dashboard checks)
        supabase.from('class_enrollments').upsert({
          user_id: user?.id,
          class_id: createdClassId,
          role: 'class_rep',
          is_active: true,
          joined_at: new Date().toISOString(),
        }, { onConflict: 'user_id,class_id' })
      ]);

      const updatedUnits = [...units, { code: unit.code, name: unit.name }];
      setUnits(updatedUnits);
      // Persist to cache so units survive app reload
      await storage.saveData('CREATION_UNITS', updatedUnits);
      setNewUnitCode('');
      setNewUnitName('');
    } catch (error: any) {
      console.error('Error adding unit:', error);
      Alert.alert('Error', 'Failed to add unit');
    } finally {
      setSubmitting(false);
    }
  };

  
  const handleFinish = async () => {
    console.log('handleFinish called - completing setup');
    setLoading(true);
    try {
      // Clean up creation cache
      await storage.saveData('CREATION_UNITS', null);
      await refreshUser();
      console.log('refreshUser completed, navigating to main app');
      router.replace('/(tabs)/unit-dashboard');
    } catch (error) {
      console.error('Error completing setup:', error);
      Alert.alert('Error', 'Failed to complete setup. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = () => {
    Clipboard.setString(classCode);
    Alert.alert('Copied', 'Class code copied to clipboard');
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator color="#0F766E" size="large" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
        <KeyboardAvoidingView
          behavior="padding"
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
          style={styles.keyboardAvoid}
        >
          
          {step === 'details' && (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.header}>
                <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={12}>
                  <Text style={styles.backBtnText}>‹</Text>
                </TouchableOpacity>
                <Text style={styles.title}>Create Your Class</Text>
                <Text style={styles.subtitle}>Admin approval is required before creating a class</Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>1. SELECT COURSE</Text>

                <TextInput
                  style={styles.courseSearchInput}
                  value={courseSearch}
                  onChangeText={setCourseSearch}
                  placeholder="Search by name or code…"
                  placeholderTextColor="#4B5563"
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <View style={styles.courseGrid}>
                  {filteredCourses.map((course) => (
                    <TouchableOpacity
                      key={course.id}
                      style={[
                        styles.courseCard,
                        selectedCourse?.id === course.id && styles.courseCardSelected,
                      ]}
                      onPress={() => setSelectedCourse(course)}
                    >
                      <Text style={styles.courseCode}>{course.code}</Text>
                      <Text style={styles.courseName} numberOfLines={2}>{course.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {filteredCourses.length === 0 && !showCustomCourseInput && (
                  <Text style={styles.noResultsText}>No courses found. Try a different search.</Text>
                )}

                {showCustomCourseInput && (
                  <View style={styles.customCourseBox}>
                    <Text style={styles.customCourseTitle}>Can't find your course? Add it:</Text>
                    <TextInput
                      style={styles.input}
                      value={customCourseName}
                      onChangeText={setCustomCourseName}
                      placeholder="Course name (e.g. Bachelor of Science in Data Science)"
                      placeholderTextColor="#4B5563"
                    />
                    <TextInput
                      style={styles.input}
                      value={customCourseCode}
                      onChangeText={setCustomCourseCode}
                      placeholder="Short code (e.g. BSC-DS)"
                      placeholderTextColor="#4B5563"
                      autoCapitalize="characters"
                      autoCorrect={false}
                    />
                    <TouchableOpacity
                      style={[styles.createBtn, addingCustomCourse && { opacity: 0.6 }]}
                      onPress={addCustomCourse}
                      disabled={addingCustomCourse}
                    >
                      <Text style={styles.createBtnText}>
                        {addingCustomCourse ? 'Adding…' : 'Add & Select Course'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {selectedCourse && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>2. CLASS DETAILS</Text>
                  
                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>INTAKE YEAR</Text>
                    <TextInput
                      style={styles.input}
                      value={intakeYear}
                      onChangeText={setIntakeYear}
                      keyboardType="numeric"
                      placeholder="e.g., 2023"
                      placeholderTextColor="#4B5563"
                    />
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>INTAKE MONTH</Text>
                    <View style={styles.pickerRow}>
                      {['January', 'May', 'September'].map((month) => (
                        <TouchableOpacity
                          key={month}
                          style={[styles.pickerItem, intakeMonth === month && styles.pickerItemSelected]}
                          onPress={() => setIntakeMonth(month)}
                        >
                          <Text style={[styles.pickerText, intakeMonth === month && styles.pickerTextSelected]}>
                            {month}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>CURRENT YEAR</Text>
                    <View style={styles.pickerRow}>
                      {[1, 2, 3, 4, 5, 6].map((year) => (
                        <TouchableOpacity
                          key={year}
                          style={[styles.pickerItem, currentYear === year && styles.pickerItemSelected]}
                          onPress={() => setCurrentYear(year)}
                        >
                          <Text style={[styles.pickerText, currentYear === year && styles.pickerTextSelected]}>
                            Yr {year}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>SEMESTER</Text>
                    <View style={styles.pickerRow}>
                      {[1, 2, 3].map((sem) => (
                        <TouchableOpacity
                          key={sem}
                          style={[styles.pickerItem, semester === `${sem}` && styles.pickerItemSelected]}
                          onPress={() => setSemester(`${sem}`)}
                        >
                          <Text style={[styles.pickerText, semester === `${sem}` && styles.pickerTextSelected]}>
                            Sem {sem}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>CLASS-REP CODE</Text>
                    <TextInput
                      style={styles.input}
                      value={classRepAccessCode}
                      onChangeText={setClassRepAccessCode}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      placeholder="Enter code from admin (e.g. REP-XXXX)"
                      placeholderTextColor="#4B5563"
                    />
                    <TouchableOpacity onPress={requestClassRepCode} activeOpacity={0.7} style={{ marginTop: 8 }}>
                      <Text style={{ color: '#0F766E', fontSize: 12, fontWeight: '700' }}>
                        No code? Request one on WhatsApp →
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={[styles.submitButton, submitting && styles.buttonDisabled]}
                    onPress={handleCreateClass}
                    disabled={submitting}
                  >
                    {submitting ? <ActivityIndicator color="#11181C" /> : <Text style={styles.submitButtonText}>Create Class</Text>}
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}

          {step === 'success' && (
            <View style={styles.successContent}>
              <View style={styles.successIcon}>
                <Text style={styles.successIconText}>🎉</Text>
              </View>
              <Text style={styles.successTitle}>Congratulations, {user?.user_metadata?.full_name || 'Class Rep'}!</Text>
              <Text style={styles.successSubtitle}>
                You have successfully created a class for {'\n'}
                <Text style={styles.highlightText}>{selectedCourse?.name}</Text>
              </Text>

              <View style={styles.codeCard}>
                <Text style={styles.codeLabel}>YOUR CLASS CODE</Text>
                <Text style={styles.codeText}>{classCode}</Text>
                <TouchableOpacity onPress={copyToClipboard} style={styles.copyButton}>
                  <Text style={styles.copyButtonText}>TAP TO COPY</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.codeInfo}>
                You will find this code in Settings. Use this to invite your class members to join.
              </Text>

              <TouchableOpacity
                style={styles.proceedButton}
                onPress={() => setStep('units')}
              >
                <Text style={styles.proceedButtonText}>Proceed to making units</Text>
              </TouchableOpacity>
            </View>
          )}

          {step === 'units' && (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.header}>
                <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={12}>
                  <Text style={styles.backBtnText}>‹</Text>
                </TouchableOpacity>
                <Text style={styles.title}>Add Subjects</Text>
                <Text style={styles.subtitle}>Create units for each subject/topic in this semester</Text>
              </View>

              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  <Text style={styles.boldText}>Units are your subjects.</Text> For example: "Abstract Algebra", "Linear Algebra", "OS 2", etc. Each unit acts as a dedicated channel for that subject.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.importButton}
                onPress={() => router.push('/unit/import-units')}
              >
                <Text style={styles.importButtonIcon}>📸</Text>
                <View style={styles.importButtonContent}>
                  <Text style={styles.importButtonText}>Import from Timetable</Text>
                  <Text style={styles.importButtonSubtext}>Snap a photo — AI extracts all units automatically</Text>
                </View>
                <Text style={styles.importButtonArrow}>›</Text>
              </TouchableOpacity>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or add manually</Text>
                <View style={styles.dividerLine} />
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>ADD A SUBJECT</Text>
                
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>SUBJECT CODE</Text>
                  <TextInput
                    style={styles.input}
                    value={newUnitCode}
                    onChangeText={setNewUnitCode}
                    autoCapitalize="characters"
                    placeholder="e.g., MTH 301"
                    placeholderTextColor="#4B5563"
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>SUBJECT NAME</Text>
                  <TextInput
                    style={styles.input}
                    value={newUnitName}
                    onChangeText={setNewUnitName}
                    placeholder="e.g., Abstract Algebra"
                    placeholderTextColor="#4B5563"
                  />
                </View>

                <TouchableOpacity
                  style={[styles.addButton, submitting && styles.buttonDisabled]}
                  onPress={handleAddUnit}
                  disabled={submitting}
                >
                  {submitting ? <ActivityIndicator color="#11181C" /> : <Text style={styles.addButtonText}>Add Subject</Text>}
                </TouchableOpacity>
              </View>

              {units.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>ADDED SUBJECTS</Text>
                  {units.map((unit, i) => (
                    <View key={i} style={styles.unitItem}>
                      <Text style={styles.unitItemCode}>{unit.code}</Text>
                      <Text style={styles.unitItemName}>{unit.name}</Text>
                    </View>
                  ))}
                </View>
              )}

              <TouchableOpacity
                style={styles.finishButton}
                onPress={handleFinish}
              >
                <Text style={styles.finishButtonText}>Complete Setup</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
          
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  gradient: {
    flex: 1,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyboardAvoid: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 72,
  },
  header: {
    marginBottom: 32,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  backBtnText: { fontSize: 24, color: '#0F766E', fontWeight: '300', marginTop: -4 },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#11181C',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#0F766E',
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 16,
  },
  accessCodeCard: {
    backgroundColor: 'rgba(20,184,166,0.06)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  accessCodeText: {
    color: '#4B5563',
    fontSize: 12,
    lineHeight: 18,
  },
  requestCodeButton: {
    backgroundColor: '#25D366',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#128C7E',
  },
  requestCodeButtonText: {
    color: '#11181C',
    fontSize: 13,
    fontWeight: '800',
  },
  courseGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  courseCard: {
    width: (width - 58) / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 16,
  },
  courseCardSelected: {
    borderColor: '#14B8A6',
    backgroundColor: 'rgba(20,184,166,0.05)',
  },
  courseCode: {
    fontSize: 10,
    color: '#0F766E',
    fontWeight: '700',
    marginBottom: 6,
  },
  courseName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
    lineHeight: 18,
  },
  courseSearchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 14,
    color: '#11181C',
    fontSize: 14,
    marginBottom: 14,
  },
  noResultsText: {
    color: '#4B5563',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 12,
  },
  customCourseBox: {
    backgroundColor: 'rgba(20,184,166,0.04)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 10,
    padding: 16,
    gap: 12,
    marginTop: 8,
  },
  customCourseTitle: {
    color: '#0F766E',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  createBtn: {
    backgroundColor: '#14B8A6',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  createBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 10,
    color: '#4B5563',
    fontWeight: '700',
    marginBottom: 8,
    letterSpacing: 1,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    color: '#11181C',
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pickerItem: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  pickerItemSelected: {
    borderColor: '#14B8A6',
    backgroundColor: 'rgba(20,184,166,0.05)',
  },
  pickerText: {
    fontSize: 12,
    color: '#4B5563',
    fontWeight: '600',
  },
  pickerTextSelected: {
    color: '#0F766E',
  },
  submitButton: {
    backgroundColor: '#14B8A6',
    borderRadius: 8,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 20,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  // Success Step Styles
  successContent: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(20,184,166,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  successIconText: {
    fontSize: 40,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#11181C',
    textAlign: 'center',
    marginBottom: 12,
  },
  successSubtitle: {
    fontSize: 16,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  highlightText: {
    color: '#0F766E',
    fontWeight: '700',
  },
  codeCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#14B8A6',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
  },
  codeLabel: {
    fontSize: 10,
    color: '#0F766E',
    fontWeight: '800',
    letterSpacing: 3,
    marginBottom: 12,
  },
  codeText: {
    fontSize: 48,
    fontWeight: '900',
    color: '#11181C',
    letterSpacing: 8,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 16,
  },
  copyButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 4,
    backgroundColor: 'rgba(20,184,166,0.1)',
  },
  copyButtonText: {
    fontSize: 10,
    color: '#0F766E',
    fontWeight: '700',
    letterSpacing: 1,
  },
  codeInfo: {
    fontSize: 13,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 40,
  },
  proceedButton: {
    width: '100%',
    backgroundColor: '#14B8A6',
    borderRadius: 8,
    paddingVertical: 18,
    alignItems: 'center',
  },
  proceedButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
  // Unit Step Styles
  infoBox: {
    backgroundColor: 'rgba(20,184,166,0.05)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 8,
    padding: 16,
    marginBottom: 32,
  },
  infoText: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 22,
  },
  boldText: {
    fontWeight: '700',
    color: '#0F766E',
  },
  addButton: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  addButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#11181C',
    textTransform: 'uppercase',
  },
  unitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 16,
    marginBottom: 10,
  },
  unitItemCode: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '700',
    marginRight: 12,
    width: 60,
  },
  unitItemName: {
    fontSize: 14,
    color: '#11181C',
    fontWeight: '600',
    flex: 1,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#4B5563',
    marginBottom: 16,
    textAlign: 'center',
  },
  quickCreateButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  quickButton: {
    flex: 1,
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
  },
  quickButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F766E',
  },
  finishButton: {
    backgroundColor: '#14B8A6',
    borderRadius: 8,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 20,
  },
  finishButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
  importButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20,184,166,0.08)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  importButtonIcon: {
    fontSize: 28,
    marginRight: 12,
  },
  importButtonContent: {
    flex: 1,
  },
  importButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F766E',
    marginBottom: 2,
  },
  importButtonSubtext: {
    fontSize: 12,
    color: '#4B5563',
  },
  importButtonArrow: {
    fontSize: 24,
    color: '#0F766E',
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#FFFFFF',
  },
  dividerText: {
    color: '#4B5563',
    fontSize: 11,
    fontWeight: '600',
    marginHorizontal: 12,
  },
});

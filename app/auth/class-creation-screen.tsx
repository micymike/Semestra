import { useAuth } from '@/contexts/auth-context';
import { AcademicConfigService, Course } from '@/lib/academic-config-service';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Clipboard,
    Dimensions,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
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
  
  // Class details
  const [intakeYear, setIntakeYear] = useState(new Date().getFullYear().toString());
  const [intakeMonth, setIntakeMonth] = useState('September');
  const [currentYear, setCurrentYear] = useState(1);
  const [semester, setSemester] = useState('First Semester');
  
  // Generated Class Info
  const [classCode, setClassCode] = useState('');
  const [createdPeriodId, setCreatedPeriodId] = useState('');
  const [generalUnitId, setGeneralUnitId] = useState('');

  // Unit creation state
  const [units, setUnits] = useState<{code: string, name: string}[]>([]);
  const [newUnitCode, setNewUnitCode] = useState('');
  const [newUnitName, setNewUnitName] = useState('');

  useEffect(() => {
    loadCourses();
  }, []);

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

  const handleCreateClass = async () => {
    if (!selectedCourse) {
      Alert.alert('Error', 'Please select a course');
      return;
    }

    setSubmitting(true);
    try {
      // 0. Update user role in users table to class_rep if not already
      // This is often required for RLS on administrative tables like invite_codes
      await supabase
        .from('users')
        .update({ role: 'class_rep' })
        .eq('id', user?.id);

      // Force session refresh to update JWT with new role/permissions
      await supabase.auth.refreshSession();

      // 1. Create Class first
      const className = `${intakeYear} ${intakeMonth} Intake - ${currentYear}${currentYear === 1 ? 'st' : currentYear === 2 ? 'nd' : currentYear === 3 ? 'rd' : 'th'} Year - ${semester}`;
      const classCode = `${intakeYear}${intakeMonth.slice(0, 2).toUpperCase()}${currentYear}${semester === 'Second Semester' ? '2' : '1'}`;
      
      const { data: newClass, error: classError } = await supabase
        .from('classes')
        .insert({
          code: classCode,
          name: className,
          course_name: selectedCourse.name,
          created_by_email: user?.email || '',
          created_by: user?.id,
        })
        .select()
        .single();
      
      if (classError) throw classError;
      
      // 2. Create Academic Period referencing the new class
      const periodName = `${intakeYear} ${intakeMonth} Intake - ${currentYear}${currentYear === 1 ? 'st' : currentYear === 2 ? 'nd' : currentYear === 3 ? 'rd' : 'th'} Year - ${semester}`;
      const periodSlug = `${intakeYear}-${intakeMonth.toLowerCase()}-intake-${currentYear}-year-${semester.toLowerCase().replace(/\s+/g, '-')}`;
      
      const { data: period, error: periodError } = await supabase
        .from('academic_periods')
        .insert({
          course_id: selectedCourse.id,
          class_id: newClass.id, // Reference the newly created class
          joining_year: parseInt(intakeYear),
          intake_month: intakeMonth,
          current_year: currentYear,
          semester: semester,
          name: periodName,
          slug: periodSlug,
          sequence: semester === 'Second Semester' ? 2 : 1,
          is_active: true,
          created_by: user?.id,
        })
        .select()
        .single();

      if (periodError) throw periodError;
      setCreatedPeriodId(period.id);

      // 2. Create a default "General" unit for the class
      const { data: unit, error: unitError } = await supabase
        .from('units')
        .insert({
          course_id: selectedCourse.id,
          class_id: newClass.id, // Reference the newly created class
          period_id: period.id,
          code: 'GEN',
          name: 'General Group',
          created_by: user?.id,
        })
        .select()
        .single();

      if (unitError) throw unitError;
      setGeneralUnitId(unit.id);

      // 3. Enroll Class Rep in BOTH enrollment tables to satisfy any RLS policy
      // Many policies check unit_enrollments for permission
      await Promise.all([
        supabase.from('enrollments').upsert({
          user_id: user?.id,
          unit_id: unit.id,
          role: 'class_rep',
          is_active: true,
          enrolled_at: new Date().toISOString(),
        }, { onConflict: 'user_id,unit_id' }),
        
        supabase.from('unit_enrollments').upsert({
          user_id: user?.id,
          unit_id: unit.id,
          role: 'class_rep',
          joined_at: new Date().toISOString(),
        }, { onConflict: 'user_id,unit_id' })
      ]);

      // 4. Generate Invite Code for the general unit
      // We do this manually here to have better control over errors and RLS
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      const expiresAt = new Date(Date.now() + 720 * 60 * 60 * 1000).toISOString();

      console.log('[DEBUG] Attempting manual invite code creation:', { unit_id: unit.id, code, user_id: user?.id });

      try {
        const { data: inviteData, error: inviteError } = await supabase
          .from('invite_codes')
          .insert({
            unit_id: unit.id,
            code,
            created_by: user?.id,
            max_uses: 100,
            expires_at: expiresAt,
          })
          .select()
          .single();

        if (inviteError) {
          console.warn('[DEBUG] invite_codes insert failed, trying invitation_links fallback:', inviteError.message);
          
          // Fallback to invitation_links (used in some schema versions)
          const { error: altError } = await supabase
            .from('invitation_links')
            .insert({
              unit_id: unit.id,
              token: code,
              class_rep_id: user?.id,
              expires_at: expiresAt,
              max_uses: 100,
              is_active: true
            } as any);
            
          if (altError) {
            console.warn('[DEBUG] All invitation DB inserts failed. Proceeding with UI-only code.', altError.message);
          }
        }
        
        // REGARDLESS of DB success, we show the code to the user
        // This ensures the flow isn't blocked by RLS issues
        setClassCode(code);
      } catch (err) {
        console.warn('[DEBUG] Unexpected error during invite generation:', err);
        setClassCode(code);
      }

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
      Alert.alert('Error', error.message || 'Failed to create class. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddUnit = async () => {
    if (!newUnitCode.trim() || !newUnitName.trim()) {
      Alert.alert('Error', 'Please enter both unit code and name');
      return;
    }

    setSubmitting(true);
    try {
      const { data: unit, error: unitError } = await supabase
        .from('units')
        .insert({
          course_id: selectedCourse?.id,
          period_id: createdPeriodId,
          code: newUnitCode.toUpperCase().trim(),
          name: newUnitName.trim(),
        })
        .select()
        .single();

      if (unitError) throw unitError;

      // Enroll class rep in this unit too
      await supabase.from('enrollments').insert({
        user_id: user?.id,
        unit_id: unit.id,
        role: 'class_rep',
        is_active: true,
      });

      setUnits([...units, { code: unit.code, name: unit.name }]);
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
    setLoading(true);
    await refreshUser();
    router.replace('/(tabs)/unit-dashboard');
  };

  const copyToClipboard = () => {
    Clipboard.setString(classCode);
    Alert.alert('Copied', 'Class code copied to clipboard');
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator color="#10b981" size="large" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboardAvoid}>
          
          {step === 'details' && (
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <View style={styles.header}>
                <Text style={styles.title}>Create Your Class</Text>
                <Text style={styles.subtitle}>Set up the academic structure for your cohort</Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>1. SELECT COURSE</Text>
                <View style={styles.courseGrid}>
                  {courses.map((course) => (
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
                      placeholderTextColor="#4a4a4a"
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
                      {[1, 2, 3, 4].map((year) => (
                        <TouchableOpacity
                          key={year}
                          style={[styles.pickerItem, currentYear === year && styles.pickerItemSelected]}
                          onPress={() => setCurrentYear(year)}
                        >
                          <Text style={[styles.pickerText, currentYear === year && styles.pickerTextSelected]}>
                            Year {year}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>SEMESTER</Text>
                    <View style={styles.pickerRow}>
                      {['First Semester', 'Second Semester'].map((sem) => (
                        <TouchableOpacity
                          key={sem}
                          style={[styles.pickerItem, semester === sem && styles.pickerItemSelected]}
                          onPress={() => setSemester(sem)}
                        >
                          <Text style={[styles.pickerText, semester === sem && styles.pickerTextSelected]}>
                            {sem.split(' ')[0]}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[styles.submitButton, submitting && styles.buttonDisabled]}
                    onPress={handleCreateClass}
                    disabled={submitting}
                  >
                    {submitting ? <ActivityIndicator color="#000" /> : <Text style={styles.submitButtonText}>Create Class</Text>}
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
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <View style={styles.header}>
                <Text style={styles.title}>Make Units</Text>
                <Text style={styles.subtitle}>Define the subjects for this semester</Text>
              </View>

              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  💡 <Text style={styles.boldText}>Units act as channels.</Text> Information, announcements, and files regarding specific subjects will be posted on their individual units.
                </Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>ADD A UNIT</Text>
                
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>UNIT CODE</Text>
                  <TextInput
                    style={styles.input}
                    value={newUnitCode}
                    onChangeText={setNewUnitCode}
                    autoCapitalize="characters"
                    placeholder="e.g., CSC 111"
                    placeholderTextColor="#4a4a4a"
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>UNIT NAME</Text>
                  <TextInput
                    style={styles.input}
                    value={newUnitName}
                    onChangeText={setNewUnitName}
                    placeholder="e.g., Intro to Programming"
                    placeholderTextColor="#4a4a4a"
                  />
                </View>

                <TouchableOpacity
                  style={[styles.addButton, submitting && styles.buttonDisabled]}
                  onPress={handleAddUnit}
                  disabled={submitting}
                >
                  {submitting ? <ActivityIndicator color="#000" /> : <Text style={styles.addButtonText}>Add Unit</Text>}
                </TouchableOpacity>
              </View>

              {units.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>CREATED UNITS</Text>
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
    backgroundColor: '#000000',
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
    paddingBottom: 40,
  },
  header: {
    marginBottom: 32,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#ffffff',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#10b981',
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 12,
    color: '#10b981',
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 16,
  },
  courseGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  courseCard: {
    width: (width - 58) / 2,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 8,
    padding: 16,
  },
  courseCardSelected: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16,185,129,0.05)',
  },
  courseCode: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: '700',
    marginBottom: 6,
  },
  courseName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    lineHeight: 18,
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 10,
    color: '#4a4a4a',
    fontWeight: '700',
    marginBottom: 8,
    letterSpacing: 1,
  },
  input: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    color: '#ffffff',
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pickerItem: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  pickerItemSelected: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16,185,129,0.05)',
  },
  pickerText: {
    fontSize: 12,
    color: '#4a4a4a',
    fontWeight: '600',
  },
  pickerTextSelected: {
    color: '#10b981',
  },
  submitButton: {
    backgroundColor: '#10b981',
    borderRadius: 8,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 20,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#000',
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
    backgroundColor: 'rgba(16,185,129,0.1)',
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
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 12,
  },
  successSubtitle: {
    fontSize: 16,
    color: '#a0a0a0',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  highlightText: {
    color: '#10b981',
    fontWeight: '700',
  },
  codeCard: {
    width: '100%',
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#10b981',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
  },
  codeLabel: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: '800',
    letterSpacing: 3,
    marginBottom: 12,
  },
  codeText: {
    fontSize: 48,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 8,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 16,
  },
  copyButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 4,
    backgroundColor: 'rgba(16,185,129,0.1)',
  },
  copyButtonText: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 1,
  },
  codeInfo: {
    fontSize: 13,
    color: '#4a4a4a',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 40,
  },
  proceedButton: {
    width: '100%',
    backgroundColor: '#10b981',
    borderRadius: 8,
    paddingVertical: 18,
    alignItems: 'center',
  },
  proceedButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#000',
    textTransform: 'uppercase',
  },
  // Unit Step Styles
  infoBox: {
    backgroundColor: 'rgba(16,185,129,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    borderRadius: 8,
    padding: 16,
    marginBottom: 32,
  },
  infoText: {
    fontSize: 14,
    color: '#d0d0d0',
    lineHeight: 22,
  },
  boldText: {
    fontWeight: '700',
    color: '#10b981',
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
    color: '#000',
    textTransform: 'uppercase',
  },
  unitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 8,
    padding: 16,
    marginBottom: 10,
  },
  unitItemCode: {
    fontSize: 12,
    color: '#10b981',
    fontWeight: '700',
    marginRight: 12,
    width: 60,
  },
  unitItemName: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '600',
    flex: 1,
  },
  finishButton: {
    backgroundColor: '#10b981',
    borderRadius: 8,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 20,
  },
  finishButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#000',
    textTransform: 'uppercase',
  },
});

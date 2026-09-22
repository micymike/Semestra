import { useRouter } from 'expo-router';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { StyleSheet, View, Text, TouchableOpacity, TextInput, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { supabase } from '@/lib/supabase-client';
import { useAuth } from '@/contexts/auth-context';
import { storage } from '@/lib/storage';

interface PendingUnit {
  code: string;
  name: string;
}

export default function CreateUnitScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [units, setUnits] = useState<PendingUnit[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const addUnit = () => {
    const unitCode = code.trim().toUpperCase();
    const unitName = name.trim();

    if (!unitCode || !unitName) {
      Alert.alert('Missing details', 'Enter both a unit code and unit name.');
      return;
    }
    if (units.some((u) => u.code === unitCode)) {
      Alert.alert('Duplicate code', `Unit code "${unitCode}" is already in your list.`);
      return;
    }

    setUnits((prev) => [...prev, { code: unitCode, name: unitName }]);
    setCode('');
    setName('');
  };

  const removeUnit = (index: number) => {
    setUnits((prev) => prev.filter((_, i) => i !== index));
  };

  /**
   * Resolve which class/course/period new units should attach to, using the
   * current user's role (admins bypass via a test class, class reps use their
   * active enrollment). Reuses the resolution from the previous single-unit
   * version of this screen.
   */
  const resolveContext = async (): Promise<{ classId: string; courseId: string; periodId: string }> => {
    if (!user) throw new Error('You must be signed in to create units.');

    // Check admin role from database (not hardcoded email)
    const { data: roleData } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    const isAdmin = roleData?.role === 'super_admin' || roleData?.role === 'admin';
    let classId: string | null = null;

    if (isAdmin) {
      // Admin bypass: get or create a default class for testing
      const { data: existingClass } = await supabase
        .from('classes')
        .select('id')
        .eq('created_by', user.id)
        .limit(1)
        .single();

      if (existingClass) {
        classId = existingClass.id;
      } else {
        // Create a default admin class
        const { data: newClass, error: classError } = await supabase
          .from('classes')
          .insert({
            code: 'ADMIN-TEST',
            name: 'Admin Test Class',
            course_name: 'Admin Testing',
            created_by_email: user.email,
            created_by: user.id,
          })
          .select('id')
          .single();

        if (classError) throw classError;
        classId = newClass.id;

        // Auto-enroll admin in class_enrollments
        await supabase.from('class_enrollments').upsert(
          {
            user_id: user.id,
            class_id: classId,
            role: 'class_rep',
            is_active: true,
          },
          { onConflict: 'user_id,class_id' }
        );
      }
    } else {
      // Regular user: get class_id from class_enrollments
      const { data: enrollmentData, error: enrollmentError } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();

      if (enrollmentError || !enrollmentData?.class_id) {
        Alert.alert(
          'Not Enrolled',
          'You must be enrolled in a class before creating units. Please join a class first using your class code.',
          [
            { text: 'Go Back', onPress: () => router.back(), style: 'cancel' },
            {
              text: 'Join Class',
              onPress: () => router.replace('/class-management/role-selection-screen'),
            },
          ]
        );
        return;
      }
      classId = enrollmentData.class_id;
    }

    const { data: classData, error: classLookupError } = await supabase
      .from('classes')
      .select('id, course_name')
      .eq('id', classId)
      .maybeSingle();
    if (classLookupError) throw classLookupError;
    if (!classData?.course_name) throw new Error('This class is not linked to a course.');

    const { data: courseData, error: courseLookupError } = await supabase
      .from('courses')
      .select('id')
      .eq('name', classData.course_name)
      .maybeSingle();
    if (courseLookupError) throw courseLookupError;
    if (!courseData?.id) throw new Error('This class is not linked to a course.');
    const courseId = courseData.id;

    const { data: activePeriod } = await supabase
      .from('academic_periods')
      .select('id')
      .or(`class_id.eq.${classId},course_id.eq.${courseId}`)
      .eq('is_active', true)
      .eq('is_archived', false)
      .order('sequence', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!activePeriod?.id) {
      throw new Error('No active semester found. Create the new semester in Config first.');
    }

    return { classId, courseId, periodId: activePeriod.id };
  };

  const handleCreateAll = async () => {
    if (units.length === 0) {
      Alert.alert('No units yet', 'Add at least one unit before creating.');
      return;
    }
    if (!user) return;

    setIsSubmitting(true);
    try {
      const { classId, courseId, periodId } = await resolveContext();

      // Skip codes that already exist in the database so a single duplicate
      // doesn't block the whole batch.
      const codes = units.map((u) => u.code);
      const { data: existing } = await supabase.from('units').select('code').in('code', codes);
      const existingCodes = new Set((existing ?? []).map((e: { code: string }) => e.code));
      const toCreate = units.filter((u) => !existingCodes.has(u.code));
      const skippedCount = units.length - toCreate.length;

      if (toCreate.length === 0) {
        Alert.alert('Nothing to create', 'All the units you added already exist.');
        return;
      }

      const { error } = await supabase.from('units').insert(
        toCreate.map((u) => ({
          name: u.name,
          code: u.code,
          class_id: classId,
          course_id: courseId,
          period_id: periodId,
          created_by: user.id,
        }))
      );

      if (error) throw error;

      // Clear cached data so dashboard refetches fresh units
      await storage.saveData('USER_UNITS', null);
      await storage.saveData('ACADEMIC_INFO', null);

      const skipNote = skippedCount > 0 ? ` ${skippedCount} skipped (already exist).` : '';
      Alert.alert('Success', `Created ${toCreate.length} unit${toCreate.length === 1 ? '' : 's'}.${skipNote}`);
      // Navigate to dashboard to see the new units
      router.replace('/(tabs)/unit-dashboard');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create units');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
              <Text style={styles.backButton}>← BACK</Text>
            </TouchableOpacity>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>Create Units</Text>
              <Text style={styles.subtitle}>
                Add the units for this semester — you can add several at once.
              </Text>
            </View>
          </View>

          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Add-unit form */}
            <View style={styles.card}>
              <Text style={styles.cardLabel}>UNIT CODE</Text>
              <TextInput
                style={styles.input}
                value={code}
                onChangeText={setCode}
                placeholder="e.g., MTH101"
                placeholderTextColor="#4a4a4a"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={16}
                returnKeyType="next"
              />

              <Text style={styles.cardLabel}>UNIT NAME</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="e.g., Linear Algebra"
                placeholderTextColor="#4a4a4a"
                autoCorrect={false}
                maxLength={80}
                returnKeyType="done"
                onSubmitEditing={addUnit}
              />

              <TouchableOpacity style={styles.addButton} onPress={addUnit} activeOpacity={0.8}>
                <Text style={styles.addButtonIcon}>＋</Text>
                <Text style={styles.addButtonText}>ADD UNIT TO LIST</Text>
              </TouchableOpacity>
            </View>

            {/* Added units */}
            <View style={styles.listHeader}>
              <Text style={styles.listTitle}>UNITS TO CREATE</Text>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{units.length}</Text>
              </View>
            </View>

            {units.length === 0 ? (
              <View style={styles.emptyState}>
                <IconSymbol name="doc.text" size={30} color="#262626" />
                <Text style={styles.emptyTitle}>No units added yet</Text>
                <Text style={styles.emptyHint}>
                  Type a unit code and name above, tap Add unit, then repeat for every subject.
                </Text>
              </View>
            ) : (
              <View style={styles.unitList}>
                {units.map((unit, index) => (
                  <View key={`${unit.code}-${index}`} style={styles.unitRow}>
                    <View style={styles.unitCodeBadge}>
                      <Text style={styles.unitCodeText}>{unit.code}</Text>
                    </View>
                    <Text style={styles.unitNameText} numberOfLines={1}>
                      {unit.name}
                    </Text>
                    <TouchableOpacity
                      style={styles.removeButton}
                      onPress={() => removeUnit(index)}
                      hitSlop={8}
                    >
                      <Text style={styles.removeButtonText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {/* Bulk submit */}
            <TouchableOpacity
              style={[styles.submitButton, units.length === 0 && styles.submitButtonDisabled]}
              onPress={handleCreateAll}
              disabled={isSubmitting || units.length === 0}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#052e21" />
              ) : (
                <Text style={styles.submitButtonText}>
                  CREATE {units.length > 0 ? `${units.length} UNIT${units.length === 1 ? '' : 'S'}` : 'UNITS'}
                </Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  gradient: { flex: 1, paddingHorizontal: 20 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 18,
    gap: 16,
  },
  backButton: { color: '#10b981', fontWeight: '700', fontSize: 14 },
  headerTextWrap: { flex: 1 },
  title: { fontSize: 24, fontWeight: '800', color: '#fff' },
  subtitle: { color: '#888', fontSize: 13, marginTop: 4, lineHeight: 18 },
  scrollContent: { paddingBottom: 40 },
  card: {
    backgroundColor: '#121212',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    padding: 18,
    marginTop: 8,
  },
  cardLabel: {
    color: '#888',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#1a1a1a',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    color: '#fff',
    fontSize: 16,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.15)',
    marginBottom: 16,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
    borderStyle: 'dashed',
    paddingVertical: 13,
    borderRadius: 12,
  },
  addButtonIcon: { color: '#10b981', fontSize: 16, fontWeight: '800' },
  addButtonText: { color: '#10b981', fontSize: 13, fontWeight: '700', letterSpacing: 0.5 },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 26,
    marginBottom: 12,
  },
  listTitle: { color: '#888', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  countBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countBadgeText: { color: '#052e21', fontSize: 12, fontWeight: '800' },
  emptyState: {
    alignItems: 'center',
    backgroundColor: '#0d0d0d',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 16,
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyIcon: { fontSize: 28, marginBottom: 10 },
  emptyTitle: { color: '#ccc', fontSize: 15, fontWeight: '700', marginBottom: 6 },
  emptyHint: { color: '#666', fontSize: 13, textAlign: 'center', lineHeight: 18 },
  unitList: { gap: 8 },
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#121212',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  unitCodeBadge: {
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  unitCodeText: { color: '#10b981', fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  unitNameText: { flex: 1, color: '#eee', fontSize: 15, fontWeight: '600' },
  removeButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(239,68,68,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeButtonText: { color: '#f87171', fontSize: 12, fontWeight: '800' },
  submitButton: {
    backgroundColor: '#10b981',
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 28,
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  submitButtonDisabled: { opacity: 0.35, shadowOpacity: 0, elevation: 0 },
  submitButtonText: { color: '#052e21', fontWeight: '800', fontSize: 15, letterSpacing: 0.6 },
});

import { useRouter } from 'expo-router';
import { StyleSheet, View, Text, SafeAreaView, TouchableOpacity, TextInput, ActivityIndicator, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { supabase } from '@/lib/supabase-client';
import { useAuth } from '@/contexts/auth-context';

export default function CreateUnitScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleCreate = async () => {
    if (!name.trim() || !code.trim() || !user) return;
    setIsSubmitting(true);
    
    try {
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
            await supabase.from('class_enrollments').upsert({
              user_id: user.id,
              class_id: classId,
              role: 'class_rep',
              is_active: true,
            }, { onConflict: 'user_id,class_id' });
          }
        } else {
          // Regular user: get class_id from class_enrollments
          const { data: enrollmentData } = await supabase
            .from('class_enrollments')
            .select('class_id')
            .eq('user_id', user.id)
            .eq('is_active', true)
            .limit(1)
            .single();

          if (!enrollmentData?.class_id) {
            throw new Error('You must be enrolled in a class to create units');
          }
          classId = enrollmentData.class_id;
        }

        const { data: activePeriod } = await supabase
          .from('academic_periods')
          .select('id')
          .or(`class_id.eq.${classId},course_id.eq.${classId}`)
          .eq('is_active', true)
          .eq('is_archived', false)
          .order('sequence', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!activePeriod?.id) {
          throw new Error('No active semester found. Create the new semester in Config first.');
        }

        const { error } = await supabase
            .from('units')
            .insert({
                name: name.trim(),
                code: code.trim().toUpperCase(),
                class_id: classId,
                course_id: classId,
                period_id: activePeriod.id,
                created_by: user.id
            });

        if (error) throw error;

        Alert.alert("Success", "Unit created successfully");
        router.back();
    } catch (err: any) {
        Alert.alert("Error", err.message || "Failed to create unit");
    } finally {
        setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()}>
                <Text style={styles.backButton}>← BACK</Text>
            </TouchableOpacity>
            <Text style={styles.title}>Create Unit</Text>
        </View>

        <View style={styles.form}>
            <Text style={styles.label}>UNIT NAME</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g., Linear Algebra" placeholderTextColor="#555" />
            
            <Text style={styles.label}>UNIT CODE</Text>
            <TextInput style={styles.input} value={code} onChangeText={setCode} placeholder="e.g., MTH101" placeholderTextColor="#555" autoCapitalize="characters" />

            <TouchableOpacity style={styles.button} onPress={handleCreate} disabled={isSubmitting}>
                {isSubmitting ? <ActivityIndicator color="#000" /> : <Text style={styles.buttonText}>CREATE UNIT</Text>}
            </TouchableOpacity>
        </View>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  gradient: { flex: 1, padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 40, marginTop: 20 },
  backButton: { color: '#10b981', fontWeight: '700', fontSize: 14, marginRight: 20 },
  title: { fontSize: 24, fontWeight: '700', color: '#fff' },
  form: { gap: 20 },
  label: { color: '#888', fontSize: 12, fontWeight: '600', letterSpacing: 1 },
  input: { backgroundColor: '#1a1a1a', padding: 16, borderRadius: 12, color: '#fff', fontSize: 16, borderWidth: 1, borderColor: '#333' },
  button: { backgroundColor: '#10b981', padding: 18, borderRadius: 12, alignItems: 'center', marginTop: 10 },
  buttonText: { fontWeight: '700', fontSize: 16 }
});

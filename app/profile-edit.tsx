import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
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
import { Ionicons } from '@expo/vector-icons';

const { width } = Dimensions.get('window');
const EM = '#10b981';

export default function ProfileEditScreen() {
  const { user, refreshUser } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const fadeAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadProfile();
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  const loadProfile = async () => {
    if (!user?.id) return;
    try {
      const { data } = await supabase
        .from('users')
        .select('full_name, student_id, email')
        .eq('id', user.id)
        .maybeSingle();
      if (data) {
        setFullName(data.full_name || '');
        setStudentId(data.student_id || '');
        setEmail(data.email || user.email || '');
      } else {
        setEmail(user.email || '');
        setFullName(user.user_metadata?.full_name || '');
      }
    } catch {
      setEmail(user.email || '');
      setFullName(user.user_metadata?.full_name || '');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!fullName.trim()) {
      Alert.alert('Required', 'Please enter your full name.');
      return;
    }
    if (!user?.id) return;

    setSaving(true);
    try {
      const { error: dbError } = await supabase
        .from('users')
        .update({
          full_name: fullName.trim(),
          student_id: studentId.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (dbError) throw dbError;

      // Also update auth metadata so the app picks up the new name
      await supabase.auth.updateUser({
        data: { full_name: fullName.trim() },
      });

      await refreshUser();
      Alert.alert('Saved', 'Your profile has been updated.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
          <View style={s.center}>
            <ActivityIndicator size="large" color={EM} />
          </View>
        </LinearGradient>
      </SafeAreaView>
    );
  }

  const initials = fullName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SafeAreaView style={s.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Header */}
          <View style={s.header}>
            <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </TouchableOpacity>
            <Text style={s.headerTitle}>Edit Profile</Text>
            <View style={{ width: 40 }} />
          </View>

          <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent}>
            <Animated.View style={{ opacity: fadeAnim }}>
              {/* Avatar */}
              <View style={s.avatarWrap}>
                <View style={s.avatar}>
                  <Text style={s.avatarText}>{initials || '?'}</Text>
                </View>
                <Text style={s.avatarHint}>Profile photo coming soon</Text>
              </View>

              {/* Form */}
              <View style={s.field}>
                <Text style={s.label}>Full Name</Text>
                <TextInput
                  style={s.input}
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Enter your full name"
                  placeholderTextColor="#555"
                  autoCapitalize="words"
                />
              </View>

              <View style={s.field}>
                <Text style={s.label}>Email</Text>
                <TextInput
                  style={[s.input, s.inputDisabled]}
                  value={email}
                  editable={false}
                  selectTextOnFocus={false}
                />
                <Text style={s.fieldHint}>Email cannot be changed</Text>
              </View>

              <View style={s.field}>
                <Text style={s.label}>Student ID</Text>
                <TextInput
                  style={s.input}
                  value={studentId}
                  onChangeText={setStudentId}
                  placeholder="e.g. CT-2024-00123"
                  placeholderTextColor="#555"
                  autoCapitalize="characters"
                />
                <Text style={s.fieldHint}>Optional — helps your class rep identify you</Text>
              </View>

              {/* Save button */}
              <TouchableOpacity
                style={[s.saveBtn, saving && s.saveBtnDisabled]}
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.7}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#000" />
                ) : (
                  <Text style={s.saveBtnText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  gradient: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  avatarWrap: { alignItems: 'center', marginTop: 8, marginBottom: 28 },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderWidth: 2,
    borderColor: 'rgba(16,185,129,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: EM, fontSize: 28, fontWeight: '800' },
  avatarHint: { color: '#555', fontSize: 11, marginTop: 8 },
  field: { marginBottom: 20 },
  label: { color: '#9ca3af', fontSize: 12, fontWeight: '600', marginBottom: 6, letterSpacing: 0.5 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: '#fff',
    fontSize: 15,
  },
  inputDisabled: { opacity: 0.5 },
  fieldHint: { color: '#555', fontSize: 11, marginTop: 4 },
  saveBtn: {
    backgroundColor: EM,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 12,
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: '#000', fontSize: 15, fontWeight: '700' },
});

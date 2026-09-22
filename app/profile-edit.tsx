import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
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
import { error as logError } from '@/lib/logger';

const { width } = Dimensions.get('window');
const EM = '#10b981';

export default function ProfileEditScreen() {
  const { user, refreshUser } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [email, setEmail] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [newAvatarUri, setNewAvatarUri] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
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
        .select('full_name, student_id, email, avatar_url')
        .eq('id', user.id)
        .maybeSingle();
      if (data) {
        setFullName(data.full_name || '');
        setStudentId(data.student_id || '');
        setEmail(data.email || user.email || '');
        setAvatarUrl(data.avatar_url || null);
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

  const handlePickAvatar = async () => {
    if (!user?.id) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        allowsMultipleSelection: false,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;

      setNewAvatarUri(result.assets[0].uri);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to pick image.');
    }
  };

  const uploadAvatar = async (): Promise<string | null> => {
    if (!newAvatarUri || !user?.id) return null;

    setUploadingAvatar(true);
    try {
      const fileExt = newAvatarUri.split('.').pop()?.toLowerCase() || 'jpg';
      const fileName = `avatars/${user.id}/avatar-${Date.now()}.${fileExt}`;
      const contentType = `image/${fileExt === 'jpg' ? 'jpeg' : fileExt}`;

      const response = await fetch(newAvatarUri);
      const blob = await response.blob();

      const { error: uploadError } = await supabase.storage
        .from('files')
        .upload(fileName, blob, {
          contentType,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('files').getPublicUrl(fileName);
      return urlData.publicUrl;
    } catch (e: any) {
      logError('Avatar upload failed:', e);
      Alert.alert('Upload Failed', e?.message || 'Could not upload avatar.');
      return null;
    } finally {
      setUploadingAvatar(false);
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
      let finalAvatarUrl = avatarUrl;

      if (newAvatarUri) {
        const uploadedUrl = await uploadAvatar();
        if (uploadedUrl) {
          finalAvatarUrl = uploadedUrl;
        } else {
          setSaving(false);
          return;
        }
      }

      const { error: dbError } = await supabase
        .from('users')
        .update({
          full_name: fullName.trim(),
          student_id: studentId.trim() || null,
          avatar_url: finalAvatarUrl,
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
                <TouchableOpacity onPress={handlePickAvatar} activeOpacity={0.8}>
                  {newAvatarUri || avatarUrl ? (
                    <Image
                      source={newAvatarUri || avatarUrl}
                      style={s.avatarImage}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={s.avatar}>
                      <Text style={s.avatarText}>{initials || '?'}</Text>
                    </View>
                  )}
                  <View style={s.avatarEditBadge}>
                    {uploadingAvatar ? (
                      <ActivityIndicator size="small" color="#000" />
                    ) : (
                      <Ionicons name="camera" size={14} color="#000" />
                    )}
                  </View>
                </TouchableOpacity>
                <Text style={s.avatarHint}>Tap to {avatarUrl || newAvatarUri ? 'change' : 'upload'} photo</Text>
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
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 2,
    borderColor: 'rgba(16,185,129,0.3)',
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: EM,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#000',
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

import { useAuth } from '@/contexts/auth-context';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef, useState } from 'react';
import { Animated, Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

const { width } = Dimensions.get('window');

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const { resetPasswordForEmail } = useAuth();

  const opacity = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(16)).current;
  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 560, useNativeDriver: true }),
      Animated.timing(ty, { toValue: 0, duration: 560, useNativeDriver: true }),
    ]).start();
  }, []);

  const handleReset = async () => {
    if (!email.trim()) {
      Alert.alert('Required', 'Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      const result = await resetPasswordForEmail(email.trim());
      if (result.success) {
        setSent(true);
      } else {
        Alert.alert('Error', result.error || 'Failed to send reset email');
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={s.container}>
      <TouchableOpacity style={s.backBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/auth'); }} hitSlop={12}>
        <Text style={s.backBtnText}>‹</Text>
      </TouchableOpacity>

      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      <View style={s.glowTop} pointerEvents="none" />
      <View style={s.glowBottom} pointerEvents="none" />

      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
          keyboardVerticalOffset={20}
        >
          <ScrollView
            contentContainerStyle={s.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Animated.View style={[s.header, { opacity, transform: [{ translateY: ty }] }]}>
              <View style={s.badge}>
                <Text style={s.badgeText}>◧ RESET PASSWORD</Text>
              </View>
              <Text style={s.wordmark}>Semestra.</Text>
              <View style={s.wordmarkLine} />
              <Text style={s.tagline}>
                {sent ? 'Check your email' : 'We\'ll send you a reset link'}
              </Text>
            </Animated.View>

            <Animated.View style={[s.form, { opacity, transform: [{ translateY: ty }] }]}>
              {sent ? (
                <View style={s.successBox}>
                  <Text style={s.successIcon}>✓</Text>
                  <Text style={s.successTitle}>Email Sent</Text>
                  <Text style={s.successBody}>
                    We sent a password reset link to{'\n'}
                    <Text style={s.successEmail}>{email}</Text>
                    {'\n\n'}Tap the link in the email to set your new password.
                  </Text>
                  <TouchableOpacity
                    style={s.submitBtn}
                    onPress={() => router.replace('/auth')}
                    activeOpacity={0.85}
                  >
                    <LinearGradient
                      colors={['#14B8A6', '#0F766E']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={s.submitGradient}
                    >
                      <Text style={s.submitText}>BACK TO SIGN IN →</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <View style={s.inputGroup}>
                    <Text style={s.inputLabel}>◇ EMAIL</Text>
                    <View style={s.inputWrap}>
                      <Text style={s.inputGlyph}>@</Text>
                      <TextInput
                        style={s.input}
                        placeholder="you@university.ac"
                        placeholderTextColor="#4B5563"
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[s.submitBtn, loading && s.submitBtnDisabled]}
                    onPress={handleReset}
                    disabled={loading}
                    activeOpacity={0.85}
                  >
                    <LinearGradient
                      colors={loading ? ['#E5E7EB', '#E5E7EB'] : ['#14B8A6', '#0F766E']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={s.submitGradient}
                    >
                      <Text style={[s.submitText, loading && s.submitTextDisabled]}>
                        {loading ? 'PLEASE WAIT...' : 'SEND RESET LINK →'}
                      </Text>
                    </LinearGradient>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={s.toggleRow}
                    onPress={() => router.replace('/auth')}
                    activeOpacity={0.7}
                  >
                    <Text style={s.toggleText}>Remember your password? </Text>
                    <Text style={s.toggleLink}>Sign In</Text>
                  </TouchableOpacity>
                </>
              )}
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1, backgroundColor: '#FFFFFF' },
  backBtn: {
    position: 'absolute',
    top: 16,
    left: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  backBtnText: { fontSize: 24, color: '#0F766E', fontWeight: '300', marginTop: -4 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(20,184,166,0.03)' },
  glowTop: {
    position: 'absolute',
    top: -120,
    left: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(20,184,166,0.06)',
    zIndex: 0,
  },
  glowBottom: {
    position: 'absolute',
    bottom: -100,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(20,184,166,0.04)',
    zIndex: 0,
  },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 40 },
  header: { alignItems: 'center', marginBottom: 36 },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.04)',
    marginBottom: 20,
  },
  badgeText: { fontSize: 10, color: '#0F766E', fontWeight: '700', letterSpacing: 1.5 },
  wordmark: { fontSize: 32, color: '#11181C', fontWeight: '200', letterSpacing: -1 },
  wordmarkLine: { width: 40, height: 1, backgroundColor: '#14B8A6', marginVertical: 12 },
  tagline: { fontSize: 13, color: '#4B5563', letterSpacing: 0.5 },
  form: { width: '100%' },
  inputGroup: { marginBottom: 16 },
  inputLabel: { fontSize: 10, color: '#0F766E', fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 2,
    paddingHorizontal: 14,
  },
  inputGlyph: { fontSize: 14, color: '#4B5563', marginRight: 10 },
  input: { flex: 1, paddingVertical: 14, color: '#11181C', fontSize: 14 },
  submitBtn: { borderRadius: 2, overflow: 'hidden', marginTop: 8 },
  submitBtnDisabled: { opacity: 0.5 },
  submitGradient: { paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  submitText: { color: '#0F766E', fontSize: 13, fontWeight: '900', letterSpacing: 1.5 },
  submitTextDisabled: { color: '#4B5563' },
  toggleRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 24 },
  toggleText: { fontSize: 12, color: '#4B5563' },
  toggleLink: { fontSize: 12, color: '#0F766E', fontWeight: '700' },
  successBox: { alignItems: 'center', paddingVertical: 20 },
  successIcon: { fontSize: 48, color: '#0F766E', marginBottom: 16 },
  successTitle: { fontSize: 20, color: '#11181C', fontWeight: '800', marginBottom: 12 },
  successBody: { fontSize: 13, color: '#4B5563', textAlign: 'center', lineHeight: 22, marginBottom: 28 },
  successEmail: { color: '#0F766E', fontWeight: '700' },
});
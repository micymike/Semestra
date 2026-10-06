import { useAuth } from '@/contexts/auth-context';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase-client';

const { width } = Dimensions.get('window');

export default function ResetPasswordScreen() {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(true);
  const [validSession, setValidSession] = useState(false);
  const { updatePassword } = useAuth();

  const opacity = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(16)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 560, useNativeDriver: true }),
      Animated.timing(ty, { toValue: 0, duration: 560, useNativeDriver: true }),
    ]).start();
  }, []);

  useEffect(() => {
    // The deep link exchange happens in auth-context asynchronously — a
    // one-shot getSession() can race it and wrongly show "invalid link".
    // Listen for the session appearing, with a grace re-check for cold starts.
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        setVerifying(false);
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setValidSession(true);
        finish();
      }
    });

    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          setValidSession(true);
          finish();
          return;
        }
      } catch {
        // ignore — fall through to grace re-check
      }
      // Cold-start: handleDeepLink may still be exchanging tokens.
      setTimeout(async () => {
        try {
          const { data } = await supabase.auth.getSession();
          if (data.session) setValidSession(true);
        } catch {
          // ignore
        }
        finish();
      }, 1500);
    })();

    return () => sub.subscription.unsubscribe();
  }, []);

  const handleReset = async () => {
    if (!newPassword) {
      Alert.alert('Required', 'Please enter a new password.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Too Short', 'Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Mismatch', 'Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const result = await updatePassword(newPassword);
      if (result.success) {
        Alert.alert(
          'Password Updated',
          'Your password has been reset successfully. Please sign in with your new password.',
          [{ text: 'OK', onPress: () => router.replace('/auth') }]
        );
      } else {
        Alert.alert('Error', result.error || 'Failed to update password');
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  if (verifying) {
    return (
      <SafeAreaView style={s.container}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#4a4a4a', fontSize: 14 }}>Verifying reset link...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!validSession) {
    return (
      <SafeAreaView style={s.container}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }}>
          <Text style={{ fontSize: 40, color: '#ef4444', marginBottom: 16 }}>⚠</Text>
          <Text style={{ fontSize: 18, color: '#ffffff', fontWeight: '700', marginBottom: 8 }}>
            Invalid or Expired Link
          </Text>
          <Text style={{ fontSize: 13, color: '#6a6a6a', textAlign: 'center', marginBottom: 24 }}>
            This password reset link has expired or is invalid. Please request a new one.
          </Text>
          <TouchableOpacity
            style={{ paddingHorizontal: 24, paddingVertical: 14, borderRadius: 2, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' }}
            onPress={() => router.replace('/auth/forgot-password')}
          >
            <Text style={{ color: '#10b981', fontSize: 13, fontWeight: '700' }}>REQUEST NEW LINK</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      <View style={s.glowTop} pointerEvents="none" />
      <View style={s.glowBottom} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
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
                <Text style={s.badgeText}>◧ NEW PASSWORD</Text>
              </View>
              <Text style={s.wordmark}>Semestra.</Text>
              <View style={s.wordmarkLine} />
              <Text style={s.tagline}>Enter your new password</Text>
            </Animated.View>

            <Animated.View style={[s.form, { opacity, transform: [{ translateY: ty }] }]}>
              <View style={s.inputGroup}>
                <Text style={s.inputLabel}>◈ NEW PASSWORD</Text>
                <View style={s.inputWrap}>
                  <Text style={s.inputGlyph}>◆</Text>
                  <TextInput
                    style={s.input}
                    placeholder="Min. 6 characters"
                    placeholderTextColor="#2a2a2a"
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
              </View>

              <View style={s.inputGroup}>
                <Text style={s.inputLabel}>◈ CONFIRM PASSWORD</Text>
                <View style={s.inputWrap}>
                  <Text style={s.inputGlyph}>◆</Text>
                  <TextInput
                    style={s.input}
                    placeholder="Repeat your new password"
                    placeholderTextColor="#2a2a2a"
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry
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
                  colors={loading ? ['#141414', '#141414'] : ['#10b981', '#059669']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.submitGradient}
                >
                  <Text style={[s.submitText, loading && s.submitTextDisabled]}>
                    {loading ? 'PLEASE WAIT...' : 'RESET PASSWORD →'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1, backgroundColor: '#000000' },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glowTop: {
    position: 'absolute',
    top: -120,
    left: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(16,185,129,0.06)',
    zIndex: 0,
  },
  glowBottom: {
    position: 'absolute',
    bottom: -100,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(16,185,129,0.04)',
    zIndex: 0,
  },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 40 },
  header: { alignItems: 'center', marginBottom: 36 },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    backgroundColor: 'rgba(16,185,129,0.04)',
    marginBottom: 20,
  },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 1.5 },
  wordmark: { fontSize: 32, color: '#ffffff', fontWeight: '200', letterSpacing: -1 },
  wordmarkLine: { width: 40, height: 1, backgroundColor: '#10b981', marginVertical: 12 },
  tagline: { fontSize: 13, color: '#4a4a4a', letterSpacing: 0.5 },
  form: { width: '100%' },
  inputGroup: { marginBottom: 16 },
  inputLabel: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#080808',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 2,
    paddingHorizontal: 14,
  },
  inputGlyph: { fontSize: 14, color: '#4a4a4a', marginRight: 10 },
  input: { flex: 1, paddingVertical: 14, color: '#ffffff', fontSize: 14 },
  submitBtn: { borderRadius: 2, overflow: 'hidden', marginTop: 8 },
  submitBtnDisabled: { opacity: 0.5 },
  submitGradient: { paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  submitText: { color: '#04130d', fontSize: 13, fontWeight: '900', letterSpacing: 1.5 },
  submitTextDisabled: { color: '#4a4a4a' },
});
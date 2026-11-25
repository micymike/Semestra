import { useAuth } from '@/contexts/auth-context';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

const { width } = Dimensions.get('window');

// ─── Animation helper ──────────────────────────────────────────────────────────

function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(16)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 560, delay, useNativeDriver: true }),
      Animated.timing(ty,      { toValue: 0, duration: 560, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return <Animated.View style={[style, { opacity, transform: [{ translateY: ty }] }]}>{children}</Animated.View>;
}

// ─── Input components ──────────────────────────────────────────────────────────

function InputField({
  label,
  glyph,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  autoCapitalize = 'none',
  autoCorrect = false,
}: {
  label: string;
  glyph: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  keyboardType?: any;
  autoCapitalize?: any;
  autoCorrect?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.inputGroup}>
      <Text style={s.inputLabel}>{label}</Text>
      <View style={[s.inputWrap, focused && s.inputWrapFocused]}>
        <Text style={[s.inputGlyph, focused && s.inputGlyphFocused]}>{glyph}</Text>
        <TextInput
          style={s.input}
          placeholder={placeholder}
          placeholderTextColor="#4B5563"
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </View>
    </View>
  );
}

function PasswordField({
  label,
  glyph,
  value,
  onChangeText,
  placeholder,
}: {
  label: string;
  glyph: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
}) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View style={s.inputGroup}>
      <Text style={s.inputLabel}>{label}</Text>
      <View style={[s.inputWrap, focused && s.inputWrapFocused]}>
        <Text style={[s.inputGlyph, focused && s.inputGlyphFocused]}>{glyph}</Text>
        <TextInput
          style={s.input}
          placeholder={placeholder}
          placeholderTextColor="#4B5563"
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        <TouchableOpacity style={s.eyeBtn} onPress={() => setVisible(v => !v)}>
          {/* Text-based toggle — no emoji */}
          <Text style={[s.eyeText, visible && s.eyeTextVisible]}>
            {visible ? '◉' : '◎'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Screen ────────────────────────────────────────────────────────────────────

interface LoginScreenProps {
  onAuthSuccess: () => void;
  onSignUpSuccess?: () => void;
  onShowOTP?: (email: string) => void;
  initialMode?: 'signin' | 'signup';
}

export default function LoginScreen({ onAuthSuccess, onSignUpSuccess, onShowOTP, initialMode = 'signin' }: LoginScreenProps) {
  const [method, setMethod] = useState<'choice' | 'email'>('choice');
  const [email, setEmail] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(initialMode === 'signup');
  const [googleLoading, setGoogleLoading] = useState(false);

  const { signIn, signUp, signInWithGoogle } = useAuth();

  const handleAuth = async () => {
    console.log('[LoginScreen] Starting authentication process...');
    console.log('[LoginScreen] Mode:', isSignUp ? 'SIGNUP' : 'SIGNIN');
    console.log('[LoginScreen] Email:', email);
    console.log('[LoginScreen] Full name:', fullName);
    console.log('[LoginScreen] Password length:', password?.length);
    //to be removed
    if (!email.trim() || !password) {
      console.log('[LoginScreen] Error: Missing email or password');
      Alert.alert('Required', 'Please enter both email and password.');
      return;
    }

    if (isSignUp && !fullName.trim()) {
      console.log('[LoginScreen] Error: Missing full name');
      Alert.alert('Required', 'Please enter your full name.');
      return;
    }

    if (isSignUp && email !== confirmEmail) {
      console.log('[LoginScreen] Error: Email mismatch', { email, confirmEmail });
      Alert.alert('Mismatch', 'Email addresses do not match.');
      return;
    }

    if (isSignUp && password !== confirmPassword) {
      console.log('[LoginScreen] Error: Password mismatch');
      Alert.alert('Mismatch', 'Passwords do not match.');
      return;
    }

    if (isSignUp && password.length < 6) {
      console.log('[LoginScreen] Error: Password too short:', password.length);
      Alert.alert('Too Short', 'Password must be at least 6 characters.');
      return;
    }

    console.log('[LoginScreen] All validations passed, proceeding with authentication...');
    setLoading(true);
    try {
      const result = isSignUp 
        ? await signUp(email, password, fullName.trim())
        : await signIn(email, password);

      console.log('[LoginScreen] Auth result:', JSON.stringify(result, null, 2));

      if (result.success) {
        console.log('[LoginScreen] Authentication successful!');
        if (isSignUp) {
          console.log('[LoginScreen] Signup successful, showing confirmation message');
          Alert.alert(
            'Check Your Email', 
            'Account created. If email confirmation is enabled, confirm your email before signing in.',
            [{ text: 'OK', onPress: onSignUpSuccess || (() => setIsSignUp(false)) }]
          );
        } else {
          console.log('[LoginScreen] Signin successful, showing welcome message');
          Alert.alert(
            'Welcome Back', 
            'Successfully signed in to Semestra!',
            [{ text: 'OK', onPress: onAuthSuccess }]
          );
        }
      } else {
        console.log('[LoginScreen] Authentication failed:', result.error);
        Alert.alert('Error', result.error || 'Authentication failed');
      }
    } catch (error) {
      console.error('[LoginScreen] Unexpected error during authentication:', error);
      console.error('[LoginScreen] Error details:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : 'No stack available',
        name: error instanceof Error ? error.name : 'Unknown error type'
      });
      Alert.alert('Error', `An unexpected error occurred: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      console.log('[LoginScreen] Authentication process completed');
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (googleLoading) return; // Prevent multiple calls
    
    setGoogleLoading(true);
    try {
      const result = await signInWithGoogle();
      
      if (result.success) {
        // Google OAuth flow initiated - user will be redirected
        // Don't show success alert here as the flow continues
        console.log('[LoginScreen] Google sign in initiated');
      } else {
        Alert.alert('Error', result.error || 'Google sign in failed');
      }
    } catch (error) {
      Alert.alert('Error', 'An unexpected error occurred');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <SafeAreaView style={s.container}>
      {/* Back button — essential for PWA where there's no browser back */}
      <TouchableOpacity
        style={s.backBtn}
        onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }}
        hitSlop={12}
      >
        <Text style={s.backBtnText}>‹</Text>
      </TouchableOpacity>

      {/* Grid */}
      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      {/* Glow orbs */}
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
            {/* ── Wordmark ── */}
            <FadeIn delay={0} style={s.header}>
              <View style={s.badge}>
                <Text style={s.badgeText}>◧ {method === 'choice' ? 'WELCOME' : isSignUp ? 'CREATE ACCOUNT' : 'SIGN IN'}</Text>
              </View>

              <Text style={s.wordmark}>Semestra.</Text>
              <View style={s.wordmarkLine} />
              <Text style={s.tagline}>
                {method === 'choice'
                  ? 'Choose how to continue'
                  : isSignUp
                    ? 'Start your academic journey'
                    : 'Welcome back'}
              </Text>
            </FadeIn>

            {method === 'choice' ? (
              <>
                {/* ── Choice: email vs google first ── */}
                <FadeIn delay={140} style={s.form}>
                  <TouchableOpacity
                    style={s.submitBtn}
                    onPress={() => setMethod('email')}
                    activeOpacity={0.85}
                  >
                    <LinearGradient
                      colors={['#14B8A6', '#0F766E']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={s.submitGradient}
                    >
                      <Text style={s.submitText}>CONTINUE WITH EMAIL →</Text>
                    </LinearGradient>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[s.googleBtn, googleLoading && s.googleBtnDisabled, { marginTop: 12 }]}
                    onPress={handleGoogleSignIn}
                    disabled={loading || googleLoading}
                    activeOpacity={0.85}
                  >
                    <View style={s.googleBtnContent}>
                      <View style={s.googleIconContainer}>
                        <Text style={s.googleIconSymbol}>G</Text>
                      </View>
                      <Text style={[s.googleText, (loading || googleLoading) && s.googleTextDisabled]}>
                        {googleLoading ? 'CONNECTING...' : 'CONTINUE WITH GOOGLE'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </FadeIn>

                {/* ── Toggle sign in / sign up ── */}
                <FadeIn delay={260} style={s.toggleRow}>
                  <Text style={s.toggleText}>
                    {isSignUp ? 'Already have an account?' : "Don't have an account?"}
                  </Text>
                  <TouchableOpacity onPress={() => setIsSignUp(v => !v)} activeOpacity={0.7}>
                    <Text style={s.toggleLink}>
                      {isSignUp ? 'Sign In' : 'Sign Up'}
                    </Text>
                  </TouchableOpacity>
                </FadeIn>
              </>
            ) : (
              <>
            {/* ── Form ── */}
            <FadeIn delay={140} style={s.form}>
              {isSignUp && (
                <InputField
                  label="◈ FULL NAME"
                  glyph="◉"
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Your full name"
                  autoCapitalize="words"
                />
              )}

              <InputField
                label="◇ EMAIL"
                glyph="@"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                keyboardType="email-address"
              />
              <Text style={s.emailHint}>You can use any email — university email not required.</Text>

              {isSignUp && (
                <InputField
                  label="◇ CONFIRM EMAIL"
                  glyph="@"
                  value={confirmEmail}
                  onChangeText={setConfirmEmail}
                  placeholder="Confirm your email"
                  keyboardType="email-address"
                />
              )}

              <PasswordField
                label="◈ PASSWORD"
                glyph="◆"
                value={password}
                onChangeText={setPassword}
                placeholder="Min. 6 characters"
              />

              {!isSignUp && (
                <TouchableOpacity
                  style={s.forgotLink}
                  onPress={() => router.push('/auth/forgot-password')}
                  activeOpacity={0.7}
                >
                  <Text style={s.forgotLinkText}>Forgot password?</Text>
                </TouchableOpacity>
              )}

              {isSignUp && (
                <PasswordField
                  label="◈ CONFIRM PASSWORD"
                  glyph="◆"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Repeat your password"
                />
              )}

              {/* Submit */}
              <TouchableOpacity
                style={[s.submitBtn, loading && s.submitBtnDisabled]}
                onPress={handleAuth}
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
                    {loading
                      ? 'PLEASE WAIT...'
                      : isSignUp
                      ? 'CREATE ACCOUNT →'
                      : 'SIGN IN →'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </FadeIn>

            {/* ── Divider ── */}
            <FadeIn delay={180} style={s.dividerRow}>
              <View style={s.divider} />
              <Text style={s.dividerText}>OR</Text>
              <View style={s.divider} />
            </FadeIn>

            {/* ── Google Sign In ── */}
            <FadeIn delay={200} style={s.googleSection}>
              <TouchableOpacity
                style={[s.googleBtn, (loading || googleLoading) && s.googleBtnDisabled]}
                onPress={handleGoogleSignIn}
                disabled={loading || googleLoading}
                activeOpacity={0.85}
              >
                <View style={s.googleBtnContent}>
                  <View style={s.googleIconContainer}>
                    <Text style={s.googleIconSymbol}>G</Text>
                  </View>
                  <Text style={[s.googleText, (loading || googleLoading) && s.googleTextDisabled]}>
                    {(loading || googleLoading) ? 'CONNECTING...' : 'CONTINUE WITH GOOGLE'}
                  </Text>
                </View>
              </TouchableOpacity>
            </FadeIn>

            {/* ── Toggle sign in / sign up ── */}
            <FadeIn delay={260} style={s.toggleRow}>
              <Text style={s.toggleText}>
                {isSignUp ? 'Already have an account?' : "Don't have an account?"}
              </Text>
              <TouchableOpacity onPress={() => setIsSignUp(v => !v)} activeOpacity={0.7}>
                <Text style={s.toggleLink}>
                  {isSignUp ? 'Sign In' : 'Sign Up'}
                </Text>
              </TouchableOpacity>
            </FadeIn>

            {/* ── Back to choices ── */}
            <FadeIn delay={280} style={[s.toggleRow, { marginTop: -16 }]}>
              <TouchableOpacity onPress={() => setMethod('choice')} activeOpacity={0.7}>
                <Text style={s.toggleLink}>← Other options</Text>
              </TouchableOpacity>
            </FadeIn>
              </>
            )}

            {/* ── Footnote ── */}
            <FadeIn delay={340}>
              <View style={s.footnoteContainer}>
                <Text style={s.footnote}>
                  By continuing you agree to Semestra&apos;s{' '}
                </Text>
                <TouchableOpacity 
                  onPress={() => Linking.openURL('https://semestra.co.ke/terms')}
                  activeOpacity={0.7}
                >
                  <Text style={s.footnoteLink}>Terms of Service</Text>
                </TouchableOpacity>
                <Text style={s.footnote}> and </Text>
                <TouchableOpacity 
                  onPress={() => Linking.openURL('https://semestra.co.ke/privacy')}
                  activeOpacity={0.7}
                >
                  <Text style={s.footnoteLink}>Privacy Policy</Text>
                </TouchableOpacity>
                <Text style={s.footnote}>.</Text>
              </View>
            </FadeIn>

          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient:  { flex: 1, backgroundColor: '#FFFFFF' },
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

  // Background
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: {
    position: 'absolute', top: 0, bottom: 0, width: 1,
    backgroundColor: 'rgba(20,184,166,0.03)',
  },
  glowTop: {
    position: 'absolute', top: -100, right: -60,
    width: 280, height: 280, borderRadius: 140,
    backgroundColor: 'rgba(20,184,166,0.07)', zIndex: 0,
  },
  glowBottom: {
    position: 'absolute', bottom: -80, left: -60,
    width: 240, height: 240, borderRadius: 120,
    backgroundColor: 'rgba(20,184,166,0.04)', zIndex: 0,
  },

  // Scroll
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
  },

  // Header / wordmark
  header: { marginBottom: 52 },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1, borderColor: '#99F6E4',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 2, marginBottom: 24,
  },
  badgeText: { fontSize: 10, color: '#0F766E', fontWeight: '700', letterSpacing: 2.5 },
  wordmark: {
    fontSize: 52, fontWeight: '900', color: '#11181C',
    letterSpacing: -1.8, marginBottom: 12,
  },
  wordmarkLine: {
    width: 48, height: 2, backgroundColor: '#14B8A6', marginBottom: 14,
  },
  tagline: {
    fontSize: 12, color: '#4B5563',
    letterSpacing: 1.2, textTransform: 'uppercase',
  },

  // Form
  form: { marginBottom: 32 },
  inputGroup: { marginBottom: 20 },
  inputLabel: {
    fontSize: 9, color: '#0F766E', fontWeight: '700',
    letterSpacing: 2.5, marginBottom: 8,
  },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E5E7EB',
    borderRadius: 2,
  },
  inputWrapFocused: {
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.03)',
  },
  inputGlyph: {
    width: 44, textAlign: 'center',
    fontSize: 14, color: '#4B5563', fontWeight: '700',
  },
  inputGlyphFocused: { color: '#0F766E' },
  input: {
    flex: 1,
    paddingVertical: 14,
    paddingRight: 14,
    fontSize: 14,
    color: '#11181C',
  },
  eyeBtn: {
    paddingHorizontal: 16, paddingVertical: 14,
  },
  eyeText: {
    fontSize: 16, color: '#4B5563', fontWeight: '700',
  },
  eyeTextVisible: { color: '#0F766E' },

  // Submit
  submitBtn: {
    borderRadius: 2, overflow: 'hidden', marginTop: 8,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitGradient: {
    paddingVertical: 16,
    paddingHorizontal: 24,
  },
  submitText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#11181C',
    textAlign: 'center',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  submitTextDisabled: {
    opacity: 0.7,
  },

  // Divider
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 24,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: '#F9FAFB',
  },
  dividerText: {
    marginHorizontal: 16,
    fontSize: 11,
    color: '#4B5563',
    fontWeight: '600',
    letterSpacing: 1,
  },

  // Google Sign In
  googleSection: {
    marginBottom: 24,
  },
  googleBtn: {
    borderRadius: 2,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  googleBtnDisabled: {
    opacity: 0.5,
  },
  googleBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 24,
  },
  googleIconContainer: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  googleIconSymbol: {
    fontSize: 12,
    fontWeight: '700',
    color: '#11181C',
  },
  googleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
    letterSpacing: 0.5,
  },
  googleTextDisabled: {
    opacity: 0.7,
  },

  // Toggle
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 32,
  },
  toggleText: { fontSize: 13, color: '#4B5563' },
  toggleLink: { fontSize: 13, fontWeight: '700', color: '#0F766E' },

  // Footnote
  footnoteContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  footnote: {
    fontSize: 10, color: '#4B5563',
    textAlign: 'center', lineHeight: 16,
    letterSpacing: 0.2,
  },
  footnoteLink: {
    fontSize: 10, color: '#0F766E',
    textDecorationLine: 'underline',
    textAlign: 'center', lineHeight: 16,
    letterSpacing: 0.2,
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: 4,
    marginBottom: 4,
  },
  forgotLinkText: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '600',
  },
  emailHint: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: -12,
    marginBottom: 20,
  },
});

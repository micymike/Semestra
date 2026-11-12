import { Redirect, router } from 'expo-router';
import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export default function AuthCallbackScreen() {
  const { user, loading } = useAuth();
  const [sessionChecked, setSessionChecked] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      // Native deep link is handled by AuthContext's Linking listener.
      // Wait for it to finish (loading true -> false with user set) instead
      // of instantly falling back to /auth — that instant redirect is what
      // turned a slow exchange into silent guest mode on Android.
      if (user) {
        setSessionChecked(true);
        setTimedOut(false);
        return;
      }
      const t = setTimeout(() => {
        if (mountedRef.current) {
          setSessionChecked(true);
          setTimedOut(true);
        }
      }, 3000);
      return () => clearTimeout(t);
    }

    let cancelled = false;

    const checkSession = async () => {
      // Give Supabase a moment to auto-detect the session from the URL
      await new Promise((r) => setTimeout(r, 500));
      if (cancelled) return;

      // Check if Supabase already detected the session
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;

      if (!data.session) {
        // Try manual code exchange (PKCE flow)
        try {
          const urlParams = new URLSearchParams(window.location.search);
          const code = urlParams.get('code');
          if (code) {
            await supabase.auth.exchangeCodeForSession(code);
          }
        } catch (e) {
          console.warn('[auth/callback] Manual code exchange failed:', e);
        }
      }
      if (!cancelled && mountedRef.current) {
        setSessionChecked(true);
        // If we still have no session after the web check, surface the
        // visible retry state instead of a silent redirect.
        setTimedOut(true);
      }
    };

    checkSession();

    return () => { cancelled = true; };
  }, [user]);

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user && mountedRef.current) {
        // Session appeared in storage after the 3s window — go straight in.
        router.replace('/(tabs)/ai-tools' as any);
        return;
      }
      // No session in storage means the deep link never completed on this
      // install — send the user to sign in again (visible, not silent).
      router.replace('/auth' as any);
    } catch {
      router.replace('/auth' as any);
    } finally {
      if (mountedRef.current) setRetrying(false);
    }
  };

  if (loading || !sessionChecked) {
    // Visible waiting state — never return null (blank white) here. The
    // old `return null` is what the user perceives as the "whitish"
    // glitch: the router paints white while handleDeepLink is still
    // exchanging the code.
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#0F766E" />
        <Text style={styles.title}>Completing Google sign-in…</Text>
        <Text style={styles.subtitle}>Please wait a moment.</Text>
      </View>
    );
  }

  if (user) return <Redirect href="/(tabs)/ai-tools" />;

  if (timedOut) {
    // Hard 3s timeout hit with no user — surface an explicit, actionable
    // state instead of a silent fallback that looks like a white freeze.
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Sign-in didn’t complete</Text>
        <Text style={styles.subtitle}>
          Google approved you, but the app didn’t receive the sign-in in time. Tap try again — closing and reopening the app is no longer required.
        </Text>
        <TouchableOpacity
          style={[styles.primaryBtn, retrying && styles.btnDisabled]}
          onPress={handleRetry}
          disabled={retrying}
          activeOpacity={0.85}
        >
          <Text style={styles.primaryText}>{retrying ? 'CHECKING…' : 'TRY AGAIN'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => router.replace('/auth' as any)}
          activeOpacity={0.85}
        >
          <Text style={styles.secondaryText}>Back to sign-in</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <Redirect href="/auth" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  title: {
    marginTop: 20,
    fontSize: 18,
    fontWeight: '700',
    color: '#11181C',
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: '#4B5563',
    textAlign: 'center',
  },
  primaryBtn: {
    marginTop: 28,
    alignSelf: 'stretch',
    backgroundColor: '#14B8A6',
    borderRadius: 4,
    paddingVertical: 16,
    alignItems: 'center',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  secondaryBtn: {
    marginTop: 12,
    alignSelf: 'stretch',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 4,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F766E',
  },
});

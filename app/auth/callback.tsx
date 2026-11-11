import { Redirect } from 'expo-router';
import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

export default function AuthCallbackScreen() {
  const { user, loading } = useAuth();
  const [sessionChecked, setSessionChecked] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      // Native deep link is handled by AuthContext's Linking listener.
      // Wait for it to finish (loading true -> false with user set) instead
      // of instantly falling back to /auth — that instant redirect is what
      // turned a slow exchange into silent guest mode on Android.
      if (user) setSessionChecked(true);
      else {
        const t = setTimeout(() => setSessionChecked(true), 3000);
        return () => clearTimeout(t);
      }
      return;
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
      if (!cancelled) setSessionChecked(true);
    };

    checkSession();

    return () => { cancelled = true; };
  }, [user]);

  if (loading || !sessionChecked) return null;
  if (user) return <Redirect href="/(tabs)/ai-tools" />;
  return <Redirect href="/auth" />;
}

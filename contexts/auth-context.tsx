import { registerAndSavePushToken } from '@/lib/notification-service';
import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { supabase } from '@/lib/supabase-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { User as SupabaseUser } from '@supabase/supabase-js';
import * as ExpoLinking from 'expo-linking';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Linking } from 'react-native';
import Loader from '../components/ui/SemestraLoader';

interface AuthContextType {
  user: SupabaseUser | null;
  role: string | null;
  loading: boolean;
  onboardingLoading: boolean;
  requiresOnboarding: boolean;
  onboardingStep: OnboardingStep;
  signIn: (
    email: string,
    password: string
  ) => Promise<{ success: boolean; error?: string }>;
  signUp: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ success: boolean; error?: string }>;
  signInWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  checkOnboardingStatus: () => Promise<void>;
  markOnboardingComplete: () => void;
  refreshSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [requiresOnboarding, setRequiresOnboarding] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>(
    OnboardingStep.WELCOME
  );

  const mountedRef = useRef(true);
  const checkingOnboardingRef = useRef(false);
  const processingOAuthRef = useRef(false);

  const safeSetState = useCallback((setter: any, value: any) => {
    if (mountedRef.current) setter(value);
  }, []);

  /**
   * Store session locally
   */
  const storeSession = async (session: any) => {
    try {
      await AsyncStorage.setItem('@supabase_session', JSON.stringify(session));
    } catch (error) {
      console.error('[Auth] Failed to store session:', error);
    }
  };

  const getStoredSession = async () => {
    try {
      const storedSession = await AsyncStorage.getItem('@supabase_session');
      if (storedSession) return JSON.parse(storedSession);
    } catch (error) {
      console.error('[Auth] Failed to retrieve stored session:', error);
    }
    return null;
  };

  const clearStoredSession = async () => {
    try {
      await AsyncStorage.removeItem('@supabase_session');
    } catch (error) {
      console.error('[Auth] Failed to clear stored session:', error);
    }
  };

  /**
   * Sync auth user to users table
   */
  const syncProfile = useCallback(async (authUser: SupabaseUser): Promise<string | null> => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('role')
        .eq('id', authUser.id)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        const { data: existingUser, error: checkError } = await supabase
          .from('users')
          .select('id, role')
          .eq('email', authUser.email)
          .maybeSingle();

        if (checkError) throw checkError;

        if (existingUser) {
          // If user exists by email but has a different auth ID (e.g. Google vs email/password),
          // update the record so it matches the Supabase auth user.
          const { data: updatedUser, error: updateError } = await supabase
            .from('users')
            .update({ id: authUser.id })
            .eq('email', authUser.email)
            .select('role')
            .single();

          if (updateError) throw updateError;

          return updatedUser.role;
        } else {
          const { data: inserted, error: insError } = await supabase
            .from('users')
            .insert({
              id: authUser.id,
              email: authUser.email,
              full_name:
                authUser.user_metadata?.full_name ||
                authUser.user_metadata?.name ||
                authUser.email?.split('@')[0] ||
                'User',
              role: 'student',
              is_active: true,
            })
            .select('role')
            .single();

          if (insError) throw insError;
          return inserted.role;
        }
      }

      return data.role;
    } catch (err) {
      console.error('[Auth] Profile sync failed:', err);
      return null;
    }
  }, []);

  /**
   * Check onboarding in background (doesn't block app UI)
   */
  const runOnboardingCheck = useCallback(
    async (userId: string) => {
      if (checkingOnboardingRef.current) return;
      checkingOnboardingRef.current = true;
      safeSetState(setOnboardingLoading, true);

      try {
        const status = await OnboardingService.checkOnboardingStatus(userId);
        safeSetState(setRequiresOnboarding, !status.hasCompletedOnboarding);
        safeSetState(setOnboardingStep, status.currentStep);
      } catch (error) {
        console.error('[Auth] Onboarding check error:', error);
        safeSetState(setRequiresOnboarding, true);
      } finally {
        safeSetState(setOnboardingLoading, false);
        checkingOnboardingRef.current = false;
      }
    },
    [safeSetState]
  );

  /**
   * Central auth state updater
   */
  const handleAuthChange = useCallback(
    async (sessionUser: SupabaseUser | null) => {
      safeSetState(setUser, sessionUser);

      if (sessionUser) {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session) {
          await storeSession(session);
        }

        const dbRole = await syncProfile(sessionUser);
        safeSetState(setRole, dbRole);

        // Don't block UI while onboarding checks run
        runOnboardingCheck(sessionUser.id).catch(console.error);

        registerAndSavePushToken().catch((error) => {
          console.error('[Auth] Failed to register push token:', error);
        });
      } else {
        await clearStoredSession();
        safeSetState(setRole, null);
        safeSetState(setRequiresOnboarding, false);
        safeSetState(setOnboardingStep, OnboardingStep.WELCOME);
      }

      // Always unblock UI after auth state is resolved
      safeSetState(setLoading, false);
    },
    [runOnboardingCheck, safeSetState, syncProfile]
  );

  /**
   * Handle deep link callback from Google OAuth
   */
  const handleDeepLink = useCallback(
    async (url: string) => {
      if (!url || processingOAuthRef.current) return;

      if (!url.includes('auth/callback')) return;

      processingOAuthRef.current = true;
      safeSetState(setLoading, true);

      try {
        console.log('[Auth] Deep link received:', url);

        // Parse standard query params
        const parsed = ExpoLinking.parse(url);
        console.log('[Auth] Parsed callback:', parsed);

        const code = parsed.queryParams?.code as string | undefined;

        // 1) Preferred Supabase PKCE mobile flow
        if (code) {
          console.log('[Auth] Exchanging code for session...');
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);

          if (error) {
            console.error('[Auth] exchangeCodeForSession error:', error);
            throw error;
          }

          console.log('[Auth] Session exchange success:', !!data.session);

          if (data.session?.user) {
            await handleAuthChange(data.session.user);
            return;
          }
        }

        // 2) Fallback for token-based redirects (sometimes tokens come in URL hash)
        const hashPart = url.includes('#') ? url.split('#')[1] : '';
        const hashParams = new URLSearchParams(hashPart);

        const access_token =
          (parsed.queryParams?.access_token as string | undefined) ||
          hashParams.get('access_token') ||
          undefined;

        const refresh_token =
          (parsed.queryParams?.refresh_token as string | undefined) ||
          hashParams.get('refresh_token') ||
          undefined;

        if (access_token && refresh_token) {
          console.log('[Auth] Setting session from tokens...');
          const { data, error } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });

          if (error) {
            console.error('[Auth] setSession error:', error);
            throw error;
          }

          if (data.session?.user) {
            await handleAuthChange(data.session.user);
            return;
          }
        }

        console.warn('[Auth] No valid code or tokens found in callback URL');
        safeSetState(setLoading, false);
      } catch (err) {
        console.error('[Auth] Deep link handling failed:', err);
        safeSetState(setLoading, false);
      } finally {
        processingOAuthRef.current = false;
      }
    },
    [handleAuthChange, safeSetState]
  );

  /**
   * Refresh auth session manually
   */
  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) throw error;

      if (data.user) {
        await handleAuthChange(data.user);
        return true;
      }

      return false;
    } catch (err) {
      console.warn('[Auth] Session refresh failed:', err);
      await handleAuthChange(null);
      return false;
    }
  }, [handleAuthChange]);

  /**
   * Email/password sign in
   */
  const signIn = async (email: string, password: string) => {
    try {
      safeSetState(setLoading, true);

      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;

      return { success: true };
    } catch (error: any) {
      safeSetState(setLoading, false);
      return {
        success: false,
        error: error.message || 'Invalid login credentials',
      };
    }
  };

  /**
   * Email/password sign up
   */
  const signUp = async (email: string, password: string, fullName?: string) => {
    try {
      safeSetState(setLoading, true);

      const fullNameToUse = fullName?.trim() || email.split('@')[0] || 'Student';

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullNameToUse,
          },
        },
      });

      if (error) throw error;
      if (!data.user) throw new Error('Account creation failed.');

      const { error: insertError } = await supabase.from('users').insert({
        id: data.user.id,
        email: data.user.email,
        full_name: fullNameToUse,
        role: 'student',
        is_active: true,
      });

      if (insertError) {
        console.warn('[Auth] User insert warning:', insertError.message);
      }

      safeSetState(setLoading, false);
      return { success: true };
    } catch (error: any) {
      safeSetState(setLoading, false);
      return {
        success: false,
        error: error.message || 'Could not complete registration',
      };
    }
  };

  /**
   * Google sign in
   */
  const signInWithGoogle = async () => {
    try {
      const redirectTo = 'semestra://auth/callback';

      console.log('[Auth] Starting Google OAuth...');
      console.log('[Auth] Redirect URI:', redirectTo);

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) {
        console.error('[Auth] Google sign in error:', error);
        return {
          success: false,
          error: error.message || 'Google sign in failed',
        };
      }

      if (!data?.url) {
        return {
          success: false,
          error: 'No OAuth URL returned from Supabase',
        };
      }

      console.log('[Auth] Opening OAuth URL:', data.url);
      await Linking.openURL(data.url);

      return { success: true };
    } catch (error: any) {
      console.error('[Auth] Unexpected Google sign in error:', error);
      return {
        success: false,
        error: error.message || 'An unexpected error occurred during Google sign in',
      };
    }
  };

  /**
   * Sign out
   */
  const signOut = async () => {
    try {
      safeSetState(setLoading, true);
      await supabase.auth.signOut();
      await handleAuthChange(null);
    } catch (err) {
      console.error('[Auth] Error during sign out:', err);
      safeSetState(setLoading, false);
    }
  };

  /**
   * App initialization + auth listeners
   */
  useEffect(() => {
    mountedRef.current = true;

    const initializeAuth = async () => {
      try {
        console.log('[Auth] Initializing auth...');

        // 1. Handle cold-start OAuth callback if app was launched from Google redirect
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          console.log('[Auth] Initial URL:', initialUrl);
          await handleDeepLink(initialUrl);
        }

        // 2. Try restoring cached session first
        const storedSession = await getStoredSession();
        if (storedSession) {
          console.log('[Auth] Restoring stored session...');
          const { error } = await supabase.auth.setSession(storedSession);

          if (!error) {
            const {
              data: { session },
            } = await supabase.auth.getSession();

            await handleAuthChange(session?.user ?? null);
            return;
          }

          console.warn('[Auth] Stored session invalid, falling back');
        }

        // 3. Fallback to current Supabase session
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error) throw error;

        await handleAuthChange(session?.user ?? null);
      } catch (err) {
        console.error('[Auth] Init error:', err);
        await handleAuthChange(null);
      }
    };

    initializeAuth();

    // Listen for OAuth redirect while app is already open
    const urlSubscription = Linking.addEventListener('url', async ({ url }) => {
      console.log('[Auth] URL event:', url);
      await handleDeepLink(url);
    });

    // Listen for Supabase auth changes
    const {
      data: { subscription: authSubscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('[Auth] Event:', event, session?.user?.email);

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        await handleAuthChange(session?.user ?? null);
      } else if (event === 'SIGNED_OUT') {
        await handleAuthChange(null);
      }
    });

    return () => {
      mountedRef.current = false;
      urlSubscription.remove();
      authSubscription.unsubscribe();
    };
  }, [handleAuthChange, handleDeepLink]);

  const value = useMemo(
    () => ({
      user,
      role,
      loading,
      onboardingLoading,
      requiresOnboarding,
      onboardingStep,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
      checkOnboardingStatus: async () => {
        if (user) await runOnboardingCheck(user.id);
      },
      markOnboardingComplete: () => {
        safeSetState(setRequiresOnboarding, false);
        safeSetState(setOnboardingStep, OnboardingStep.COMPLETE);
      },
      refreshSession,
    }),
    [
      user,
      role,
      loading,
      onboardingLoading,
      requiresOnboarding,
      onboardingStep,
      refreshSession,
      runOnboardingCheck,
      safeSetState,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {loading ? <Loader /> : children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { supabase } from '@/lib/supabase-client';
import { registerAndSavePushToken } from '@/lib/notification-service';
import { User as SupabaseUser } from '@supabase/supabase-js';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Loader from '../components/ui/SemestraLoader';

interface AuthContextType {
  user: SupabaseUser | null;
  role: string | null;
  loading: boolean;
  onboardingLoading: boolean;
  requiresOnboarding: boolean;
  onboardingStep: OnboardingStep;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ success: boolean; error?: string }>;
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
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>(OnboardingStep.WELCOME);

  const mountedRef = useRef(true);
  const checkingOnboardingRef = useRef(false);

  const safeSetState = useCallback((setter: any, value: any) => {
    if (mountedRef.current) setter(value);
  }, []);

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
          console.log('[Auth] Found existing user with same email, using existing record');
          return existingUser.role;
        } else {
          const { data: inserted, error: insError } = await supabase
            .from('users')
            .insert({
              id: authUser.id,
              email: authUser.email,
              full_name: authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'User',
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

  const runOnboardingCheck = useCallback(async (userId: string) => {
    if (checkingOnboardingRef.current) return;
    checkingOnboardingRef.current = true;
    safeSetState(setOnboardingLoading, true);

    try {
      const status = await OnboardingService.checkOnboardingStatus(userId);
      console.log('[Auth] Onboarding status:', JSON.stringify({
        hasCompletedOnboarding: status.hasCompletedOnboarding,
        currentStep: status.currentStep,
        completedSteps: status.completedSteps,
        hasCourse: !!status.academicInfo?.course?.id,
      }));
      safeSetState(setRequiresOnboarding, !status.hasCompletedOnboarding);
      safeSetState(setOnboardingStep, status.currentStep);
    } catch (error) {
      console.error('[Auth] Onboarding check error:', error);
      safeSetState(setRequiresOnboarding, true);
    } finally {
      safeSetState(setOnboardingLoading, false);
      checkingOnboardingRef.current = false;
    }
  }, [safeSetState]);

  const handleAuthChange = useCallback(async (sessionUser: SupabaseUser | null) => {
    safeSetState(setUser, sessionUser);

    if (sessionUser) {
      const dbRole = await syncProfile(sessionUser);
      safeSetState(setRole, dbRole);
      await runOnboardingCheck(sessionUser.id);
      
      try {
        await registerAndSavePushToken();
      } catch (error) {
        console.error('[Auth] Failed to register push token:', error);
      }
    } else {
      safeSetState(setRole, null);
      safeSetState(setRequiresOnboarding, false);
    }
  }, [syncProfile, runOnboardingCheck, safeSetState]);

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

  const signIn = async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message || 'Invalid login credentials' };
    }
  };

  const signUp = async (email: string, password: string, fullName?: string) => {
    try {
      console.log('[Auth] Starting signup for:', email);
      const fullNameToUse = fullName?.trim() || email.split('@')[0] || 'Student';
      console.log('[Auth] Metadata to send:', { full_name: fullNameToUse });

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullNameToUse } }
      });

      console.log('[Auth] Supabase signup response:', { error, data });

      if (error) {
        console.error('[Auth] Supabase signup error details:', {
          message: error.message,
          status: error.status,
          code: (error as any).code,
          details: (error as any).details,
        });
        throw error;
      }

      if (!data.user) {
        console.error('[Auth] No user returned from signup');
        throw new Error('Account creation failed.');
      }

      console.log('[Auth] Signup successful for user:', data.user.id);

      try {
        const { error: insertError } = await supabase
          .from('users')
          .insert({
            id: data.user.id,
            email: data.user.email,
            full_name: fullNameToUse,
            role: 'student',
            is_active: true,
          })
          .select('id')
          .single();

        if (insertError) {
          console.error('[Auth] Failed to insert into public.users:', insertError);
        }
      } catch (err) {
        console.error('[Auth] Unexpected error inserting user row:', err);
      }

      return { success: true };
    } catch (error: any) {
      console.error('[Auth] Unexpected signup error:', {
        message: error?.message,
        stack: error?.stack,
        status: error?.status,
        code: error?.code,
      });
      return { success: false, error: error.message || 'Could not complete registration' };
    }
  };

  const signInWithGoogle = async () => {
    try {
      console.log('[Auth] Starting Google sign in...');
      
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: 'semestra://auth/callback',
        },
      });

      if (error) {
        console.error('[Auth] Google OAuth error:', error);
        return { success: false, error: error.message || 'Google sign in failed' };
      }

      console.log('[Auth] Google OAuth initiated, URL:', data?.url);
      return { success: true };
    } catch (error: any) {
      console.error('[Auth] Unexpected Google sign in error:', error);
      return { success: false, error: error.message || 'An unexpected error occurred during Google sign in' };
    }
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      await handleAuthChange(null);
    } catch (err) {
      console.error('[Auth] Error during sign out:', err);
    }
  };

  useEffect(() => {
    mountedRef.current = true;

    const initializeAuth = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) throw error;
        await handleAuthChange(session?.user ?? null);
      } catch (err) {
        console.error('[Auth] Init error:', err);
      } finally {
        safeSetState(setLoading, false);
      }
    };

    initializeAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event: string, session: any) => {
      console.log(`[Auth] Event: ${event}`);
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        await handleAuthChange(session?.user ?? null);
      } else if (event === 'SIGNED_OUT') {
        await handleAuthChange(null);
      }
      safeSetState(setLoading, false);
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [handleAuthChange, safeSetState]);

  const value = useMemo(() => ({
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
    checkOnboardingStatus: async () => { if (user) await runOnboardingCheck(user.id); },
    markOnboardingComplete: () => {
      safeSetState(setRequiresOnboarding, false);
      safeSetState(setOnboardingStep, OnboardingStep.COMPLETE);
    },
    refreshSession,
  }), [user, role, loading, onboardingLoading, requiresOnboarding, onboardingStep, refreshSession, runOnboardingCheck, safeSetState]);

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

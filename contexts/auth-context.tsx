import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { supabase } from '@/lib/supabase-client';
import { User as SupabaseUser } from '@supabase/supabase-js';
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import SemestraLoader from '../components/ui/SemestraLoader';

interface AuthContextType {
  user: SupabaseUser | null;
  loading: boolean;
  onboardingLoading: boolean;
  requiresOnboarding: boolean;
  onboardingStep: OnboardingStep;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  checkOnboardingStatus: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [requiresOnboarding, setRequiresOnboarding] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>(OnboardingStep.WELCOME);

  const userIdRef = useRef<string | null>(null);
  const checkingOnboardingRef = useRef(false);
  const mountedRef = useRef(true);

  // -------------------------------
  // SESSION VALIDATION
  // -------------------------------
  const validateSession = async () => {
    try {
      const { data: { session }, error } = await supabase.auth.getSession();
      
      if (error) {
        console.error('Session validation error:', error);
        return false;
      }
      
      if (!session) {
        console.log('No active session found');
        return false;
      }
      
      // Check if session is expired
      const now = Math.floor(Date.now() / 1000);
      if (session.expires_at && session.expires_at < now) {
        console.log('Session expired');
        return false;
      }
      
      return true;
    } catch (error) {
      console.error('Session validation error:', error);
      return false;
    }
  };

  // -------------------------------
  // SESSION REFRESH
  // -------------------------------
  const refreshSession = async (): Promise<boolean> => {
    try {
      console.log('Refreshing authentication session...');
      
      // First validate current session
      const isValid = await validateSession();
      if (isValid) {
        console.log('Current session is still valid');
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          await applyUser(session.user);
          return true;
        }
      }
      
      // Try to refresh the session
      const { data, error } = await supabase.auth.refreshSession();
      
      if (error) {
        // Handle specific auth session missing error gracefully
        if (error.message?.includes('Auth session missing') || error.message?.includes('No session found')) {
          console.log('No active session to refresh - user needs to sign in');
          await applyUser(null);
          return false;
        }
        console.error('Session refresh error:', error);
        await applyUser(null);
        return false;
      }
      
      if (data.session?.user) {
        console.log('Session refreshed successfully:', data.session.user.id);
        await applyUser(data.session.user);
        return true;
      }
      
      // No session after refresh attempt
      console.log('No valid session available after refresh');
      await applyUser(null);
      return false;
    } catch (error: any) {
      console.error('Unexpected session refresh error:', error);
      // Handle session missing errors in catch block as well
      if (error?.message?.includes('Auth session missing') || error?.message?.includes('No session found')) {
        console.log('Session missing - redirecting to login');
        await applyUser(null);
        return false;
      }
      await applyUser(null);
      return false;
    }
  };

  // -------------------------------
  // SAFE ONBOARDING CHECK
  // -------------------------------
  const runOnboardingCheck = async (userId: string) => {
    if (checkingOnboardingRef.current) return;

    checkingOnboardingRef.current = true;
    if (mountedRef.current) setOnboardingLoading(true);

    try {
      const status = await OnboardingService.checkOnboardingStatus(userId);

      if (!mountedRef.current) return;

      setRequiresOnboarding(!status.hasCompletedOnboarding);
      setOnboardingStep(status.currentStep);
    } catch (error) {
      console.error('Onboarding check failed:', error);
      if (mountedRef.current) setRequiresOnboarding(true);
    } finally {
      if (mountedRef.current) setOnboardingLoading(false);
      checkingOnboardingRef.current = false;
    }
  };

  const checkOnboardingStatus = async () => {
    if (!userIdRef.current) return;
    await runOnboardingCheck(userIdRef.current);
  };

  // -------------------------------
  // HANDLE USER CHANGE
  // -------------------------------
  const applyUser = async (newUser: SupabaseUser | null) => {
    const prevId = userIdRef.current;
    const nextId = newUser?.id ?? null;

    if (prevId === nextId) return;

    userIdRef.current = nextId;
    if (mountedRef.current) setUser(newUser);

    if (newUser) {
      console.log('User authenticated:', newUser.id);
      await runOnboardingCheck(newUser.id);
    } else {
      console.log('User signed out');
      if (!mountedRef.current) return;
      setRequiresOnboarding(false);
      setOnboardingStep(OnboardingStep.WELCOME);
    }
  };

  // -------------------------------
  // INIT + AUTH LISTENER
  // -------------------------------
  useEffect(() => {
    mountedRef.current = true;

    const init = async () => {
      try {
        console.log('Initializing authentication...');
        
        // First try to get existing session from AsyncStorage
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        
        if (sessionError) {
          // Handle session missing errors gracefully
          if (sessionError.message?.includes('Auth session missing') || sessionError.message?.includes('No session found')) {
            console.log('No existing session found - user needs to sign in');
            await applyUser(null);
          } else {
            console.error('Session retrieval error:', sessionError);
            await applyUser(null);
          }
        } else if (sessionData.session?.user) {
          console.log('Found existing session:', sessionData.session.user.id);
          await applyUser(sessionData.session.user);
        } else {
          console.log('No existing session found');
          // Try to refresh session as fallback
          const refreshed = await refreshSession();
          if (!refreshed) {
            console.log('No valid session available');
            await applyUser(null);
          }
        }
      } catch (e: any) {
        console.error('Session init error:', e);
        // Handle session missing errors in catch block
        if (e?.message?.includes('Auth session missing') || e?.message?.includes('No session found')) {
          console.log('Session missing during init - redirecting to login');
        }
        await applyUser(null);
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    };

    init();

    // Listen for auth state changes
    const { data: { subscription } } =
      supabase.auth.onAuthStateChange(async (event, session) => {
        console.log('Auth state changed:', event, session?.user?.id);

        // 🔥 Ignore noisy events
        if (
          event !== 'SIGNED_IN' &&
          event !== 'SIGNED_OUT' &&
          event !== 'INITIAL_SESSION'
        ) {
          return;
        }

        await applyUser(session?.user ?? null);

        if (mountedRef.current) setLoading(false);
      });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, []);

  // -------------------------------
  // AUTH ACTIONS
  // -------------------------------
  const signIn = async (email: string, password: string) => {
    try {
      console.log('Signing in user...');
      const { error, data } = await supabase.auth.signInWithPassword({ 
        email, 
        password 
      });
      
      if (error) {
        console.error('Sign in error:', error);
        return { success: false, error: error.message };
      }
      
      if (data.user) {
        console.log('Sign in successful:', data.user.id);
        // Session persistence is handled automatically by Supabase
        return { success: true };
      }
      
      return { success: false, error: 'Authentication failed' };
    } catch (error) {
      console.error('Unexpected sign in error:', error);
      return { success: false, error: 'Unexpected error occurred' };
    }
  };

  const signUp = async (email: string, password: string) => {
    try {
      console.log('Creating account...');
      const { error, data } = await supabase.auth.signUp({ 
        email, 
        password 
      });
      
      if (error) {
        console.error('Sign up error:', error);
        return { success: false, error: error.message };
      }
      
      if (data.user) {
        console.log('Account created successfully:', data.user.id);
        return { success: true };
      }
      
      return { success: false, error: 'Account creation failed' };
    } catch (error) {
      console.error('Unexpected sign up error:', error);
      return { success: false, error: 'Unexpected error occurred' };
    }
  };

  const signOut = async () => {
    try {
      console.log('Signing out user...');
      const { error } = await supabase.auth.signOut();
      
      if (error) {
        console.error('Sign out error:', error);
      } else {
        console.log('Sign out successful');
      }
    } catch (e) {
      console.error('Unexpected sign out error:', e);
    }
  };

  // -------------------------------
  // LOADER
  // -------------------------------
  if (loading || onboardingLoading) {
    return <SemestraLoader />;
  }

  const value: AuthContextType = {
    user,
    loading,
    onboardingLoading,
    requiresOnboarding,
    onboardingStep,
    signIn,
    signUp,
    signOut,
    checkOnboardingStatus,
    refreshSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// -------------------------------
// HOOK
// -------------------------------
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
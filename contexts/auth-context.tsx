import { DataCache } from '@/lib/data-cache';
import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { supabase } from '@/lib/supabase-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { User as SupabaseUser } from '@supabase/supabase-js';
import * as Device from 'expo-device';
import * as ExpoLinking from 'expo-linking';
import * as Notifications from 'expo-notifications';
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
import { Alert, Linking, Platform } from 'react-native';
import Loader from '../components/ui/SemestraLoader';
import { registerAndSavePushToken } from '../lib/notification-service';

// Manual token generation function
async function generateTokenManually(): Promise<void> {
  console.log('🔧 Manually generating push token...');
  
  try {
    const token = await registerAndSavePushToken();
    
    if (token) {
      Alert.alert(
        '🎉 Token Generated!',
        `Push token created successfully!\n\nToken: ${token.substring(0, 30)}...\n\nYou should now receive push notifications.`,
        [{ text: 'OK' }]
      );
    } else {
      Alert.alert(
        '❌ Token Generation Failed',
        'Could not generate push token. Please check:\n\n• App is running on physical device\n• Permission is granted\n• Network connection is stable\n\nTry restarting the app.',
        [{ text: 'OK' }]
      );
    }
  } catch (error: any) {
    console.error('❌ Manual token generation error:', error);
    Alert.alert(
      '❌ Error',
      `Failed to generate token: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

// Inline permission forcing function to avoid import issues
async function forceNotificationPermissionInline(): Promise<void> {
  console.log('🔔 Forcing notification permission check...');
  
  if (!Device.isDevice) {
    Alert.alert('❌ Device Check', 'Push notifications only work on physical devices, not simulators.');
    return;
  }

  try {
    // First, check current permission status
    const perms = await Notifications.getPermissionsAsync() as any;
    const currentStatus = perms.status || perms.granted;
    console.log('📋 Current permission status:', currentStatus);
    
    if (currentStatus === 'granted') {
      console.log('✅ Permission already granted!');
      await registerAndSavePushToken();
      return;
    }
    
    // Show user-friendly permission request
    Alert.alert(
      '🔔 Enable Notifications',
      'Semestra needs permission to send you push notifications for important updates like new documents, announcements, and reminders.',
      [
        {
          text: 'Enable Notifications',
          onPress: async () => {
            console.log('📱 User requested permission...');
            
            try {
              // Request permission
              const reqPerms = await Notifications.requestPermissionsAsync() as any;
              const status = reqPerms.status || reqPerms.granted;
              console.log('📋 Permission request result:', status);
              
              if (status === 'granted') {
                Alert.alert('✅ Success!', 'Notifications enabled. You will receive important updates.');
                
                // Set up Android channel
                if (Platform.OS === 'android') {
                  await Notifications.setNotificationChannelAsync('default', {
                    name: 'Semestra Notifications',
                    importance: Notifications.AndroidImportance.MAX,
                    vibrationPattern: [0, 250, 250, 250],
                    lightColor: '#10b981',
                    sound: 'default',
                  });
                }
                
                // Register for push tokens
                const token = await registerAndSavePushToken();
                
                if (token) {
                  Alert.alert(
                    '🎉 All Set!', 
                    `Push notifications are now enabled!\n\nToken: ${token.substring(0, 20)}...`,
                    [{ text: 'OK' }]
                  );
                } else {
                  Alert.alert(
                    '⚠️ Almost There!', 
                    'Permission granted but token registration failed. Try generating manually.',
                    [
                      { text: 'Generate Token', onPress: () => generateTokenManually() },
                      { text: 'Cancel', style: 'cancel' }
                    ]
                  );
                }
                
              } else if (status === 'denied') {
                Alert.alert(
                  '❌ Permission Denied', 
                  'You denied notification permission. You can enable it in Settings > Notifications > Semestra.',
                  [{ text: 'Go to Settings', onPress: () => {
                    // Open app settings (you might need a library for this)
                    console.log('📱 Opening app settings...');
                  }}]
                );
                
              } else {
                Alert.alert(
                  '⚠️ Unknown Status', 
                  `Permission status: ${status}. Try restarting the app.`,
                  [{ text: 'OK' }]
                );
              }
              
            } catch (error: any) {
              console.error('❌ Permission request error:', error);
              Alert.alert(
                '❌ Error', 
                `Failed to request permission: ${error.message}`,
                [{ text: 'OK' }]
              );
            }
          },
        },
        {
          text: 'Generate Token Manually',
          onPress: () => generateTokenManually(),
        },
        {
          text: 'Maybe Later',
          onPress: () => {
            console.log('📱 User chose to enable later');
            Alert.alert(
              '⏰ Reminder', 
              'You can enable notifications anytime in Settings > Notifications > Semestra.',
              [{ text: 'OK' }]
            );
          },
          style: 'cancel'
        },
      ],
      { cancelable: true }
    );
    
  } catch (error: any) {
    console.error('❌ Force permission error:', error);
    Alert.alert(
      '❌ Error', 
      `Failed to check permissions: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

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
  const processingOAuthRef = useRef(false);
  const initialLoadDoneRef = useRef(false);

  // ─── Deduplication refs ────────────────────────────────────────────────────
  // lastHandledUserIdRef: tracks which user ID was last fully processed.
  //   TOKEN_REFRESHED for the same user is a no-op (just a token rotation).
  //   Reset to null on sign-out so next sign-in always runs fully.
  // isHandlingAuthRef: mutex — drops concurrent calls while one is in flight.
  const lastHandledUserIdRef = useRef<string | null>(null);
  const isHandlingAuthRef = useRef(false);

  const safeSetState = useCallback((setter: any, value: any) => {
    if (mountedRef.current) setter(value);
  }, []);

  const storeSession = async (session: any) => {
    try {
      await AsyncStorage.setItem('@supabase_session', JSON.stringify(session));
    } catch (error) {
      console.error('[Auth] Failed to store session:', error);
    }
  };

  const getStoredSession = async () => {
    try {
      const stored = await AsyncStorage.getItem('@supabase_session');
      if (stored) return JSON.parse(stored);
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

  const runOnboardingCheck = useCallback(async (userId: string) => {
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
  }, [safeSetState]);

  /**
   * Central auth state updater.
   *
   * WHY THE LOCK EXISTS:
   * Supabase fires INITIAL_SESSION immediately on startup, then TOKEN_REFRESHED
   * right after (it refreshes the stored token in the background). Without a lock
   * both events call handleAuthChange concurrently — each doing a DB query,
   * onboarding check, and push token registration. This causes a race that
   * consistently hits the 10s loading timeout on Android.
   *
   * The fix: isHandlingAuthRef drops concurrent calls. lastHandledUserIdRef
   * drops duplicate calls for the same user (TOKEN_REFRESHED after INITIAL_SESSION).
   * forceReprocess=true bypasses deduplication for fresh logins and OAuth callbacks.
   */
  const handleAuthChange = useCallback(async (
    sessionUser: SupabaseUser | null,
    source = 'unknown',
    forceReprocess = false,
  ) => {
    // Skip duplicate events for the same user
    if (!forceReprocess && sessionUser && sessionUser.id === lastHandledUserIdRef.current) {
      console.log(`[Auth] Skipping duplicate event (${source}) for:`, sessionUser.email);
      safeSetState(setLoading, false);
      return;
    }

    // Drop concurrent calls — mutex
    if (isHandlingAuthRef.current) {
      console.log(`[Auth] Already handling, dropping (${source})`);
      return;
    }

    isHandlingAuthRef.current = true;
    console.log(`[Auth] Processing (${source}):`, sessionUser?.email ?? 'signed out');

    // Safety check: ensure we're still mounted before any async work
    if (!mountedRef.current) {
      isHandlingAuthRef.current = false;
      return;
    }

    try {
      safeSetState(setUser, sessionUser);

      if (sessionUser) {
        // Try to get session for persistence, but don't block UI
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session) storeSession(session);
        }).catch(console.error);

        // ✅ Unblock UI IMMEDIATELY - don't wait for any async calls
        safeSetState(setLoading, false);
        safeSetState(setRole, 'student'); // Default role, will be updated in background

        // Fire-and-forget background tasks (no await)
        (async () => {
          try {
            // Fetch actual role from DB
            const { data: userData, error: roleError } = await supabase
              .from('users')
              .select('role')
              .eq('id', sessionUser.id)
              .maybeSingle();

            if (!roleError && userData?.role) {
              safeSetState(setRole, userData.role);
            }
          } catch (e) {
            console.error('[Auth] Role fetch error:', e);
          }
        })();

        runOnboardingCheck(sessionUser.id).catch(console.error);
        registerAndSavePushToken().catch((e: any) =>
          console.warn('[Auth] Push token registration failed (non-blocking):', e?.message || e)
        );

        // Force notification permission if no token exists
        setTimeout(() => {
          forceNotificationPermissionInline().catch(console.error);
        }, 3000);

        lastHandledUserIdRef.current = sessionUser.id;
      } else {
        await clearStoredSession();
        safeSetState(setRole, null);
        safeSetState(setRequiresOnboarding, false);
        safeSetState(setOnboardingStep, OnboardingStep.WELCOME);
        safeSetState(setLoading, false);
        lastHandledUserIdRef.current = null;
      }
    } catch (err) {
      console.error('[Auth] handleAuthChange error:', err);
      safeSetState(setLoading, false);
    } finally {
      isHandlingAuthRef.current = false;
    }
  }, [runOnboardingCheck, safeSetState]);

  const handleDeepLink = useCallback(async (url: string) => {
    if (!url || processingOAuthRef.current) return;
    if (!url.includes('auth/callback')) return;

    processingOAuthRef.current = true;
    safeSetState(setLoading, true);

    try {
      console.log('[Auth] Deep link received:', url);
      const parsed = ExpoLinking.parse(url);
      const code = parsed.queryParams?.code as string | undefined;

      if (code) {
        console.log('[Auth] Exchanging code for session...');
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
        if (data.session?.user) {
          lastHandledUserIdRef.current = null;
          await handleAuthChange(data.session.user, 'deep-link-code', true);
          return;
        }
      }

      const hashPart = url.includes('#') ? url.split('#')[1] : '';
      const hashParams = new URLSearchParams(hashPart);
      const access_token =
        (parsed.queryParams?.access_token as string | undefined) ||
        hashParams.get('access_token') || undefined;
      const refresh_token =
        (parsed.queryParams?.refresh_token as string | undefined) ||
        hashParams.get('refresh_token') || undefined;

      if (access_token && refresh_token) {
        console.log('[Auth] Setting session from tokens...');
        const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (error) throw error;
        if (data.session?.user) {
          lastHandledUserIdRef.current = null;
          await handleAuthChange(data.session.user, 'deep-link-tokens', true);
          return;
        }
      }

      console.warn('[Auth] No valid code or tokens in callback URL');
      safeSetState(setLoading, false);
    } catch (err) {
      console.error('[Auth] Deep link handling failed:', err);
      safeSetState(setLoading, false);
    } finally {
      processingOAuthRef.current = false;
    }
  }, [handleAuthChange, safeSetState]);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) throw error;
      if (data.user) {
        lastHandledUserIdRef.current = null;
        await handleAuthChange(data.user, 'manual-refresh', true);
        return true;
      }
      return false;
    } catch (err) {
      console.warn('[Auth] Session refresh failed:', err);
      await handleAuthChange(null, 'refresh-failed');
      return false;
    }
  }, [handleAuthChange]);

  const signIn = async (email: string, password: string) => {
    try {
      safeSetState(setLoading, true);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return { success: true };
    } catch (error: any) {
      safeSetState(setLoading, false);
      return { success: false, error: error.message || 'Invalid login credentials' };
    }
  };

  const signUp = async (email: string, password: string, fullName?: string) => {
    try {
      safeSetState(setLoading, true);
      const fullNameToUse = fullName?.trim() || email.split('@')[0] || 'Student';

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullNameToUse } },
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

      if (insertError) console.warn('[Auth] User insert warning:', insertError.message);
      safeSetState(setLoading, false);
      return { success: true };
    } catch (error: any) {
      safeSetState(setLoading, false);
      return { success: false, error: error.message || 'Could not complete registration' };
    }
  };

  const signInWithGoogle = async () => {
    try {
      const redirectTo = 'semestra://auth/callback';
      console.log('[Auth] Starting Google OAuth, redirect:', redirectTo);

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: { access_type: 'offline', prompt: 'consent' },
        },
      });

      if (error) return { success: false, error: error.message || 'Google sign in failed' };
      if (!data?.url) return { success: false, error: 'No OAuth URL returned from Supabase' };

      await Linking.openURL(data.url);
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message || 'An unexpected error occurred' };
    }
  };

  const signOut = async () => {
    try {
      safeSetState(setLoading, true);
      await supabase.auth.signOut();
      await handleAuthChange(null, 'sign-out');
    } catch (err) {
      console.error('[Auth] Error during sign out:', err);
      safeSetState(setLoading, false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;

    // ── Subscribe BEFORE any async work so we never miss an event ──────────
    const { data: { subscription: authSubscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        console.log(`[Auth] Event: ${event}`, session?.user?.email ?? 'null');

        if (event === 'INITIAL_SESSION') {
          // Supabase fires this automatically with the persisted session on startup.
          // This replaces the manual getSession() / setSession() init pattern and
          // avoids the triple-call race that was causing the loading timeout.
          await handleAuthChange(session?.user ?? null, 'INITIAL_SESSION');

        } else if (event === 'SIGNED_IN') {
          // New login (email/password or OAuth). Always reprocess, even same user.
          lastHandledUserIdRef.current = null;
          await handleAuthChange(session?.user ?? null, 'SIGNED_IN', true);

        } else if (event === 'TOKEN_REFRESHED') {
          // Background token rotation — deduplicated by lastHandledUserIdRef.
          // Will be a no-op if INITIAL_SESSION already processed this user.
          await handleAuthChange(session?.user ?? null, 'TOKEN_REFRESHED');

        } else if (event === 'SIGNED_OUT') {
          await handleAuthChange(null, 'SIGNED_OUT');
        }
      }
    );

    // ── Deep link listener for OAuth while app is open in background ───────
    const urlSubscription = Linking.addEventListener('url', ({ url }) => {
      console.log('[Auth] URL event:', url);
      handleDeepLink(url);
    });

    // ── Cold-start deep link (app opened fresh via OAuth redirect) ─────────
    Linking.getInitialURL().then((url) => {
      if (url) {
        console.log('[Auth] Cold-start URL:', url);
        handleDeepLink(url);
      }
    });

    // ── Load cached data immediately on first mount ──────────────────────────
    if (!initialLoadDoneRef.current) {
      initialLoadDoneRef.current = true;
      DataCache.getUserData().then((cachedUser) => {
        if (cachedUser && mountedRef.current) {
          console.log('[Auth] Loaded cached user data');
          // Cached data will be shown while fresh data syncs in background
        }
      });
    }

    return () => {
      mountedRef.current = false;
      urlSubscription.remove();
      authSubscription.unsubscribe();
    };
  }, [handleAuthChange, handleDeepLink]);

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
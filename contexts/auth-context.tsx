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
import { InteractionManager, Linking, Platform } from 'react-native';
import { Alert } from '@/lib/alert';
import { log, warn, error as logError } from '@/lib/logger';
import { BACKEND_URL } from '@/lib/api-config';
import { registerAndSavePushToken } from '../lib/notification-service';
import { safeParseJSON, safeStringify } from '../lib/storage';


// Manual token generation function
async function generateTokenManually(): Promise<void> {
  log('Manually generating push token...');
  
  try {
    const token = await registerAndSavePushToken();
    
    if (token) {
      Alert.alert(
        'Token Generated!',
        `Push token created successfully!\n\nToken: ${token.substring(0, 30)}...\n\nYou should now receive push notifications.`,
        [{ text: 'OK' }]
      );
    } else {
      Alert.alert(
        'Token Generation Failed',
        'Could not generate push token. Please check:\n\n- App is running on physical device\n- Permission is granted\n- Network connection is stable\n\nTry restarting the app.',
        [{ text: 'OK' }]
      );
    }
  } catch (error: any) {
    logError('Manual token generation error:', error);
    Alert.alert(
      'Error',
      `Failed to generate token: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

// Inline permission forcing function to avoid import issues
async function forceNotificationPermissionInline(): Promise<void> {
  log('Forcing notification permission check...');
  
  if (!Device.isDevice && Platform.OS !== 'windows') {
    Alert.alert('Device Check', 'Push notifications only work on physical devices, not simulators.');
    return;
  }

  try {
    // First, check current permission status
    const perms = await Notifications.getPermissionsAsync() as any;
    const currentStatus = perms.status || perms.granted;
    log('Current permission status:', currentStatus);
    
    if (currentStatus === 'granted') {
      log('Permission already granted!');
      await registerAndSavePushToken();
      return;
    }
    
    // Show user-friendly permission request
    Alert.alert(
      'Enable Notifications',
      'Semestra needs permission to send you push notifications for important updates like new documents, announcements, and reminders.',
      [
        {
          text: 'Enable Notifications',
          onPress: async () => {
            log('User requested permission...');
            
            try {
              // Request permission
              const reqPerms = await Notifications.requestPermissionsAsync() as any;
              const status = reqPerms.status || reqPerms.granted;
              log('Permission request result:', status);
              
              if (status === 'granted') {
                Alert.alert('Success!', 'Notifications enabled. You will receive important updates.');
                
                // Set up Android channel
                if (Platform.OS === 'android') {
                  await Notifications.setNotificationChannelAsync('default', {
                    name: 'Semestra Notifications',
                    importance: Notifications.AndroidImportance.MAX,
                    vibrationPattern: [0, 250, 250, 250],
                    lightColor: '#14B8A6',
                    sound: 'default',
                  });
                }
                
                // Register for push tokens
                const token = await registerAndSavePushToken();
                
                if (token) {
                  Alert.alert(
                    'All Set!', 
                    `Push notifications are now enabled!\n\nToken: ${token.substring(0, 20)}...`,
                    [{ text: 'OK' }]
                  );
                } else {
                  Alert.alert(
                    'Almost There!', 
                    'Permission granted but token registration failed. Try generating manually.',
                    [
                      { text: 'Generate Token', onPress: () => generateTokenManually() },
                      { text: 'Cancel', style: 'cancel' }
                    ]
                  );
                }
                
              } else if (status === 'denied') {
                Alert.alert(
                  'Permission Denied', 
                  'You denied notification permission. You can enable it in Settings > Notifications > Semestra.',
                  [{ text: 'Go to Settings', onPress: () => {
                    log('Opening app settings...');
                  }}]
                );
                
              } else {
                Alert.alert(
                  'Unknown Status', 
                  `Permission status: ${status}. Try restarting the app.`,
                  [{ text: 'OK' }]
                );
              }
              
            } catch (error: any) {
              logError('Permission request error:', error);
              Alert.alert(
                'Error', 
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
            log('User chose to enable later');
            Alert.alert(
              'Reminder', 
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
    logError('Force permission error:', error);
    Alert.alert(
      'Error', 
      `Failed to check permissions: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

interface AuthContextType {
  user: SupabaseUser | null;
  loading: boolean;
  bootstrapped: boolean;
  bootstrapTimedOut: boolean;
  session: any;
  isEnrolled: boolean;
  refreshSession: () => Promise<boolean>;
  signOut: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ success: boolean; error?: string }>;
  signInWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  resetPasswordForEmail: (email: string) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  requestNotificationPermission: () => Promise<boolean>;
  forceNotificationPermissionInline: () => Promise<void>;
  role: 'student' | 'lecturer' | 'class_rep' | 'admin' | 'super_admin';
  refreshUser: () => Promise<void>;
  selectedCourse: any;
  academicInfo: any;
  viewingPeriodId: string | null;
  setViewingPeriodId: (id: string | null) => void;
  needsAcademicSetup: boolean;

}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // bootstrapped = first real auth event resolved (not the 8s timeout).
  // Survives Tabs remounts because it lives in context, unlike a local ref.
  const [bootstrapped, setBootstrapped] = useState(false);
  const [bootstrapTimedOut, setBootstrapTimedOut] = useState(false);
  const [isEnrolled, setIsEnrolled] = useState(false);


  const mountedRef = useRef(true);
  const processingOAuthRef = useRef(false);
  const lastHandledUserIdRef = useRef<string | null>(null);
  const isHandlingAuthRef = useRef(false);
  const initialLoadDoneRef = useRef(false);
  const userMigrationInProgressRef = useRef(false);

  const safeSetState = useCallback((setter: any, value: any) => {
    if (mountedRef.current) setter(value);
  }, []);

  const storeSession = async (session: any) => {
    try {
      // Deferred off the auth-change tick: JSON.stringify of the full session
      // ran synchronously on the JS thread before setLoading(false) in the
      // old ordering. The session is already persisted by supabase-js itself
      // (persistSession: true), so this mirror write is best-effort and must
      // never block first paint.
      const serialized = safeStringify(session);
      if (serialized == null) return;
      await AsyncStorage.setItem('@supabase_session', serialized);
    } catch (error) {
      logError('Failed to store session:', error);
    }
  };

  const getStoredSession = async () => {
    try {
      const stored = await AsyncStorage.getItem('@supabase_session');
      if (stored) return await safeParseJSON(stored, 'data:@supabase_session');
    } catch (error) {
      logError('Failed to retrieve stored session:', error);
    }
    return null;
  };

  const clearStoredSession = async () => {
    try {
      await AsyncStorage.removeItem('@supabase_session');
    } catch (error) {
      logError('Failed to clear stored session:', error);
    }
  };

  /**
   * Central auth state updater.
   */
  const handleAuthChange = useCallback(async (
    sessionUser: SupabaseUser | null,
    source = 'unknown',
    forceReprocess = false,
  ) => {
    // Skip duplicate events for same user
    if (!forceReprocess && sessionUser && sessionUser.id === lastHandledUserIdRef.current) {
      log(`Skipping duplicate event (${source}) for:`, sessionUser.email);
      safeSetState(setLoading, false);
      return;
    }

    // Mutex: never silently drop a sign-in. INITIAL_SESSION (null) can be
    // in-flight while SIGNED_IN (user) arrives; dropping SIGNED_IN leaves
    // the app in guest mode forever. Queue a retry instead.
    if (isHandlingAuthRef.current) {
      const important = source === 'SIGNED_IN' || source === 'deep-link-code' || source === 'deep-link-tokens' || source === 'manual-refresh';
      log(`Already handling, ${important ? 'queueing retry' : 'dropping'} (${source})`);
      if (important) {
        // Retry once the mutex clears — without this, Google login on
        // Android silently stays in guest mode (verified in GoTrue logs:
        // server login succeeds but client never stores the session).
        setTimeout(() => {
          if (mountedRef.current) {
            handleAuthChange(sessionUser, source + '-retry', true).catch(() => {});
          }
        }, 300);
      }
      return;
    }

    isHandlingAuthRef.current = true;
    log(`Processing (${source}):`, sessionUser?.email ?? 'signed out');

    // Safety check: ensure we're still mounted before any async work
    if (!mountedRef.current) {
      isHandlingAuthRef.current = false;
      return;
    }

    try {
      safeSetState(setUser, sessionUser);

      if (sessionUser) {
        // CRITICAL-PATH INVARIANT: nothing below may await network or storage
        // before setLoading(false). The splash hides on loading===false, so any
        // await here directly extends the user-perceived cold-start time and
        // risks the 5s Play ANR (input dispatch timeout) on low-end Android.
        // Everything non-essential is fire-and-forget after this point.

        // Mirror session write is best-effort background work. supabase-js
        // already persists the session itself; this duplicate write must not
        // block first paint.
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session && mountedRef.current) {
            // Defer past the current tick so JSON.stringify does not run
            // synchronously inside the auth event.
            setTimeout(() => {
              if (mountedRef.current) void storeSession(session);
            }, 0);
          }
        }).catch((sessionError) => logError('Failed to restore session:', sessionError));

        // Unblock UI immediately with an optimistic role. The real role is
        // reconciled in the background task below.
        safeSetState(setLoading, false);
        safeSetState(setRole, 'student');

        // Update last handled user ID to prevent duplicate processing
        lastHandledUserIdRef.current = sessionUser.id;

        const userId = sessionUser.id;
        const email = sessionUser.email ?? '';

        // Background tasks — deferred until after first paint + small idle
        // delay so they do not contend with OTA / active-course / network
        // probes for fetch sockets and the JS promise queue.
        const scheduleBackground = () => {
          InteractionManager.runAfterInteractions(() => {
            void (async () => {
              try {
                if (userMigrationInProgressRef.current) {
                  log('[Auth] User migration already in progress, skipping...');
                  return;
                }

                userMigrationInProgressRef.current = true;
                try {
                  // MERGED: a single select fetches id+role. The old code did
                  // this select, an upsert, then a SECOND identical select for
                  // role — 2 round-trips for the same row on every cold start.
                  const { data: existingUser, error: checkError } = await supabase
                    .from('users')
                    .select('id, role')
                    .eq('id', userId)
                    .maybeSingle();

                  if (!checkError && !existingUser && mountedRef.current) {
                    log('[Auth] User not found in users table, migrating:', email);

                    const { error: insertError } = await supabase.from('users').upsert({
                      id: userId,
                      email: email || '',
                      full_name: sessionUser.user_metadata?.full_name || email?.split('@')[0] || 'User',
                      role: sessionUser.user_metadata?.role || 'student',
                      is_active: true,
                      created_at: new Date().toISOString(),
                    }, {
                      onConflict: 'id',
                      ignoreDuplicates: false
                    });

                    if (insertError) {
                      logError('[Auth] User migration failed:', insertError.message);
                    } else {
                      log('[Auth] User migrated successfully:', email);
                    }
                  }

                  // Reuse the role from the first select; only refetch if the
                  // row was just inserted (avoid second round-trip otherwise).
                  const role = (existingUser as { role?: string } | null)?.role;
                  if (role && mountedRef.current) {
                    safeSetState(setRole, role);
                  } else if (!role && !checkError && mountedRef.current) {
                    // Just migrated — fetch the freshly written role once.
                    const { data: userData } = await supabase
                      .from('users')
                      .select('role')
                      .eq('id', userId)
                      .maybeSingle();
                    const fetchedRole = (userData as { role?: string } | null)?.role;
                    if (fetchedRole && mountedRef.current) {
                      safeSetState(setRole, fetchedRole);
                    }
                  }
                } catch (e) {
                  logError('Error in background migration:', e);
                } finally {
                  userMigrationInProgressRef.current = false;
                }

                // Enrollment: previously 2 parallel queries whose result was
                // discarded (isEnrolled is hardcoded true). That was pure
                // cold-start network cost with zero behavior. Keep the queries
                // but move them to true idle (setTimeout 0 after interactions)
                // and never gate UI on them. They remain for telemetry parity.
                setTimeout(() => {
                  if (!mountedRef.current) return;
                  void (async () => {
                    try {
                      const [classCheck, classEnrollmentCheck] = await Promise.all([
                        supabase
                          .from('classes')
                          .select('id')
                          .eq('created_by', userId),
                        supabase
                          .from('class_enrollments')
                          .select('id')
                          .eq('user_id', userId)
                      ]);
                      const hasClasses = classCheck.data && classCheck.data.length > 0;
                      const hasClassEnrollments = classEnrollmentCheck.data && classEnrollmentCheck.data.length > 0;
                      const isEnrolledResult = true;
                      log('Background tasks - enrollment result:', {
                        userId,
                        isEnrolled: isEnrolledResult,
                        hasClasses,
                        hasClassEnrollments,
                        classesCount: classCheck.data?.length || 0,
                        classEnrollmentsCount: classEnrollmentCheck.data?.length || 0
                      });
                      if (mountedRef.current) {
                        safeSetState(setIsEnrolled, isEnrolledResult);
                      }
                    } catch (e) {
                      logError('Error in background enrollment check:', e);
                    }
                  })();
                }, 0);
              } catch (e) {
                logError('Error in background tasks:', e);
                userMigrationInProgressRef.current = false;
              }
            })();
          });
        };

        // 600ms idle delay after first paint before any migration network.
        setTimeout(scheduleBackground, 600);

        // NOTE: Push-token registration and the notification permission
        // prompt are intentionally NOT duplicated here. They live in a single
        // foreground-gated call site in app/_layout.tsx (AppState 'active'
        // check + one-shot subscription). Having this block — and its
        // InteractionManager.runAfterInteractions gate — compete with the
        // layout copy caused double registration and dialogs shown while
        // backgrounded.

      } else {
        // Sign out — clear state immediately, storage removal is best-effort
        // background work and must not hold loading.
        safeSetState(setRole, null);
        safeSetState(setLoading, false);
        lastHandledUserIdRef.current = null;
        void clearStoredSession();
      }
    } catch (err) {
      logError('handleAuthChange error:', err);
      if (mountedRef.current) {
        safeSetState(setLoading, false);
      }
    } finally {
      isHandlingAuthRef.current = false;
    }
  }, [safeSetState]);

  const handleDeepLink = useCallback(async (url: string) => {
    if (!url || processingOAuthRef.current) return;
    // OAuth lands on auth/callback; password-reset links land on
    // auth/reset-password with recovery tokens in the hash — accept both.
    if (!url.includes('auth/callback') && !url.includes('auth/reset-password')) return;

    processingOAuthRef.current = true;
    safeSetState(setLoading, true);

    // CAP: never sit on the white Loader for more than ~3.5s on a cold
    // deep-link return. If the network exchange is slow, unblock the UI
    // (lets app/auth/callback.tsx render its visible waiting / retry UI)
    // while the exchange continues in the background — a late success
    // still sets the user via handleAuthChange.
    const CAP_MS = 3500;
    const capTimer: ReturnType<typeof setTimeout> = setTimeout(() => {
      if (processingOAuthRef.current && mountedRef.current) {
        log('Deep link loading cap reached — unblocking UI while exchange continues');
        safeSetState(setLoading, false);
      }
    }, CAP_MS);

    const clearCap = () => {
      try {
        clearTimeout(capTimer);
      } catch {
        /* ignore */
      }
    };

    try {
      log('Deep link received:', url);
      const parsed = ExpoLinking.parse(url);
      const code = parsed.queryParams?.code as string | undefined;

      if (code) {
        log('Exchanging code for session...');
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
        if (data.session?.user) {
          const sessionUser = data.session.user;
          lastHandledUserIdRef.current = null;
          // Unblock UI first — the migration writes below are NOT on the
          // critical path. The old order (exchange -> select -> insert ->
          // handleAuthChange) held loading=true for 3 round-trips, which
          // on mobile data reads as a white freeze.
          await handleAuthChange(sessionUser, 'deep-link-code', true);
          clearCap();
          // Fire-and-forget migration (Mirrors handleAuthChange's
          // background task; never blocks the deep-link return).
          void (async () => {
            try {
              const { data: existingUser } = await supabase
                .from('users')
                .select('id')
                .eq('id', sessionUser.id)
                .maybeSingle();
              if (!existingUser) {
                log('[Auth] OAuth user migration needed:', sessionUser.email);
                await supabase.from('users').insert({
                  id: sessionUser.id,
                  email: sessionUser.email || '',
                  full_name: sessionUser.user_metadata?.full_name || sessionUser.email?.split('@')[0] || 'OAuth User',
                  role: 'student',
                  is_active: true,
                  created_at: new Date().toISOString(),
                });
                log('[Auth] OAuth user migrated successfully');
              }
            } catch (error) {
              logError('[Auth] OAuth migration failed (non-blocking):', error);
            }
          })();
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
        log('Setting session from tokens...');
        const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (error) throw error;
        if (data.session?.user) {
          const sessionUser = data.session.user;
          lastHandledUserIdRef.current = null;
          await handleAuthChange(sessionUser, 'deep-link-tokens', true);
          clearCap();
          void (async () => {
            try {
              const { data: existingUser } = await supabase
                .from('users')
                .select('id')
                .eq('id', sessionUser.id)
                .maybeSingle();
              if (!existingUser) {
                log('[Auth] Token OAuth user migration needed:', sessionUser.email);
                await supabase.from('users').insert({
                  id: sessionUser.id,
                  email: sessionUser.email || '',
                  full_name: sessionUser.user_metadata?.full_name || sessionUser.email?.split('@')[0] || 'OAuth User',
                  role: 'student',
                  is_active: true,
                  created_at: new Date().toISOString(),
                });
                log('[Auth] Token OAuth user migrated successfully');
              }
            } catch (error) {
              logError('[Auth] Token OAuth migration failed (non-blocking):', error);
            }
          })();
          return;
        }
      }

      warn('No valid code or tokens in callback URL');
      safeSetState(setLoading, false);
      Alert.alert(
        'Sign-in incomplete',
        'Google approved you but the app didn\'t receive the sign-in. This is a known deep-link issue — please try again.',
        [{ text: 'OK' }],
      );
    } catch (err: any) {
      logError('Deep link handling failed:', err);
      safeSetState(setLoading, false);
      Alert.alert(
        'Sign-in failed',
        err?.message || 'Could not complete Google sign-in. Please try again.',
        [{ text: 'OK' }],
      );
    } finally {
      clearCap();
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
      warn('Session refresh failed:', err);
      await handleAuthChange(null, 'refresh-failed');
      return false;
    }
  }, [handleAuthChange]);

  const signIn = async (email: string, password: string) => {
    try {
      safeSetState(setLoading, true);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      // Do NOT leave loading=true waiting on the SIGNED_IN event.
      // Mid-session UI no longer gates on loading, so clearing here is safe
      // and prevents a stranded true if the event ever drops (timeout was
      // the only backup before). handleAuthChange will set user + false again.
      safeSetState(setLoading, false);
      return { success: true };
    } catch (error: any) {
      safeSetState(setLoading, false);
      logError('Sign in error:', error);
      
      // Handle network errors specifically
      if (error.message?.includes('502') || error.message?.includes('Bad Gateway') || 
          error.message?.includes('network') || error.message?.includes('fetch')) {
        return { success: false, error: 'Network error. Please check your connection and try again.' };
      }
      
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

      // User-row insert: one synchronous attempt, then background retries.
      // The old loop held loading=true for up to 4 sequential network
      // round-trips + 3×500ms sleeps — enough to trip an ANR on slow mobile
      // data during registration. One attempt covers the happy path; later
      // retries run fire-and-forget because sign-up already succeeded.
      const { error: firstInsertError } = await supabase.from('users').insert({
        id: data.user.id,
        email: data.user.email,
        full_name: fullNameToUse,
        role: 'student',
        is_active: true,
        created_at: new Date().toISOString(),
      });

      if (!firstInsertError) {
        log('[Auth] User created successfully during signup:', data.user.email);
      } else {
        logError('[Auth] User insert failed, scheduling background retries:', firstInsertError.message);
        const retryUserId = data.user.id;
        // Fire-and-forget retries — do not hold loading or the register screen.
        void (async () => {
          for (let attempt = 2; attempt <= 4; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 500));
            const { error: retryError } = await supabase.from('users').insert({
              id: retryUserId,
              email: data.user.email,
              full_name: fullNameToUse,
              role: 'student',
              is_active: true,
              created_at: new Date().toISOString(),
            });
            if (!retryError) {
              log('[Auth] Background user insert retry succeeded (attempt', attempt, ')');
              return;
            }
            logError(`[Auth] User insert retry ${attempt} failed:`, retryError.message);
          }
          warn('[Auth] Background user inserts exhausted — migration IIFE will upsert on next sign-in');
        })();
      }

      safeSetState(setLoading, false);
      return { success: true };
    } catch (error: any) {
      safeSetState(setLoading, false);
      return { success: false, error: error.message || 'Could not complete registration' };
    }
  };

  const signInWithGoogle = async () => {
    try {
      // Robust web detection: Platform.OS should be 'web' on Expo web,
      // but also check for window.location as a fallback.
      const isWeb = Platform.OS === 'web' ||
        (typeof window !== 'undefined' && !!window.location?.origin);

      // On web, redirect back to an https route. On native, use the deep link.
      const webOrigin = (typeof window !== 'undefined' && window.location?.origin)
        ? window.location.origin
        : 'https://app.semestra.co.ke';
      const redirectTo = isWeb
        ? `${webOrigin}/auth/callback`
        : 'semestra://auth/callback';
      log('Starting Google OAuth, redirect:', redirectTo, '| isWeb:', isWeb);

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          // Native opens the URL itself; in a browser Supabase should navigate.
          skipBrowserRedirect: !isWeb,
          queryParams: { access_type: 'offline', prompt: 'consent' },
        },
      });

      if (error) return { success: false, error: error.message || 'Google sign in failed' };

      // The browser is already being redirected — nothing left to open.
      if (isWeb) return { success: true };

      if (!data?.url) return { success: false, error: 'No OAuth URL returned from Supabase' };

      await Linking.openURL(data.url);
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message || 'An unexpected error occurred' };
    }
  };

  const resetPasswordForEmail = async (email: string) => {
    try {
      const redirectTo = Platform.OS === 'web'
        ? `${window.location.origin}/auth/reset-password`
        : 'semestra://auth/reset-password';

      // Delivered by our backend (GoTrue has no SMTP — the link is generated
      // server-side and emailed through Resend).
      const res = await fetch(`${BACKEND_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), redirectTo }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) {
        return {
          success: false,
          error: data.message || 'Failed to send reset email. Please try again.',
        };
      }
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message || 'Failed to send reset email' };
    }
  };

  const updatePassword = async (newPassword: string) => {
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message || 'Failed to update password' };
    }
  };

  const signOut = async () => {
    try {
      safeSetState(setLoading, true);
      await supabase.auth.signOut();
      // State reset is the user-visible critical path; storage removal is
      // best-effort background work so a slow AsyncStorage write cannot hold
      // the signed-out screen (or re-trigger a splash-like loader).
      safeSetState(setUser, null);
      safeSetState(setRole, null);
      safeSetState(setIsEnrolled, false);
      safeSetState(setLoading, false);
      lastHandledUserIdRef.current = null;
      void clearStoredSession();
    } catch (error) {
      logError('Error during sign out:', error);
      safeSetState(setLoading, false);
    }
  };


  const requestNotificationPermission = async (): Promise<boolean> => {
    try {
      const perms = await Notifications.getPermissionsAsync() as any;
      const status = perms.status || perms.granted;
      
      if (status === 'granted') {
        await registerAndSavePushToken();
        return true;
      }
      
      const reqPerms = await Notifications.requestPermissionsAsync() as any;
      const reqStatus = reqPerms.status || reqPerms.granted;
      
      if (reqStatus === 'granted') {
        await registerAndSavePushToken();
        return true;
      }
      
      return false;
    } catch (error: any) {
      logError('Permission request error:', error);
      return false;
    }
  };

  const refreshUser = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: userData } = await supabase
          .from('users')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();
        
        if (userData?.role) {
          setRole(userData.role);
        }

        // Also check enrollment status
        log('refreshUser - checking class/class enrollment for user:', user.id);
        
        // Check if user has class enrollments (student enrollment) OR created classes (class rep status)
        const [classResult, classEnrollmentResult] = await Promise.all([
          supabase
            .from('class_enrollments')
            .select('id')
            .eq('user_id', user.id),
          supabase
            .from('classes')
            .select('id')
            .eq('created_by', user.id)
        ]);
        
        // Treat authenticated users as active app users even without a class assignment.
        const hasClassEnrollments = classEnrollmentResult.data && classEnrollmentResult.data.length > 0;
        const hasCreatedClasses = classResult.data && classResult.data.length > 0;
        const isEnrolled = true;

        log('refreshUser - enrollment result:', { 
          userId: user.id, 
          isEnrolled,
          hasClassEnrollments,
          hasCreatedClasses,
          classesCount: classResult.data?.length || 0,
          classEnrollmentsCount: classEnrollmentResult.data?.length || 0
        });

        if (mountedRef.current) {
          safeSetState(setIsEnrolled, isEnrolled);
        }
      }
    } catch (error) {
      logError('Error refreshing user:', error);
    }
  };



    // Initialize auth state and listen for auth changes
  useEffect(() => {
    mountedRef.current = true;
    // Subscribe to auth state changes - this handles ALL auth state including initialization
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        log(`Auth event: ${event}`, session?.user?.email ?? 'null');

        // First real event = bootstrap done (not the timeout path below).
        if (!initialLoadDoneRef.current) {
          initialLoadDoneRef.current = true;
          safeSetState(setBootstrapped, true);
        }

        if (event === 'INITIAL_SESSION') {
          // Supabase automatically handles session restoration
          await handleAuthChange(session?.user ?? null, 'INITIAL_SESSION');
        } else if (event === 'SIGNED_IN') {
          lastHandledUserIdRef.current = null;
          await handleAuthChange(session?.user ?? null, 'SIGNED_IN', true);
        } else if (event === 'TOKEN_REFRESHED') {
          await handleAuthChange(session?.user ?? null, 'TOKEN_REFRESHED');
        } else if (event === 'SIGNED_OUT') {
          await handleAuthChange(null, 'SIGNED_OUT');
        }
      }
    );

    // Set a timeout to ensure loading state is cleared if no auth event comes.
    // 8s ceiling: slow mobile data on the first session restore can exceed
    // the old 3.5s budget and flash a spurious guest state. The splash stays
    // up during this window (auth is the sole gate), so no ANR increment.
    const loadingTimeout = setTimeout(() => {
      if (mountedRef.current && !initialLoadDoneRef.current) {
        log('Auth timeout - clearing loading state due to possible network issues');
        safeSetState(setLoading, false);
        // Timeout is NOT bootstrap: leave bootstrapped=false so UI can show
        // "still signing in / retry" instead of silently flashing guest.
        safeSetState(setBootstrapTimedOut, true);
      }
    }, 8000);

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
      clearTimeout(loadingTimeout);
    };
  }, [handleAuthChange]);



  // Handle deep links (native only — in a browser the OAuth redirect lands on
  // the /auth/callback route and Supabase reads the session from the URL).
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = Linking.addEventListener('url', ({ url }: { url: string }) => handleDeepLink(url));
    // Cold start: app launched BY the reset link (was closed when tapped) —
    // 'url' only fires for links while running, so pull the initial URL too.
    Linking.getInitialURL()
      .then((url) => {
        if (url) handleDeepLink(url);
      })
      .catch(() => { /* no initial url */ });
    return () => subscription?.remove();
  }, [handleDeepLink]);

  
  const value: AuthContextType = useMemo(
    () => ({
      user,
      loading,
      bootstrapped,
      bootstrapTimedOut,
      session: null,
      refreshSession,
      signOut,
      signIn,
      signUp,
      signInWithGoogle,
      resetPasswordForEmail,
      updatePassword,
      requestNotificationPermission,
      forceNotificationPermissionInline,
      role: role as 'student' | 'lecturer' | 'class_rep' | 'admin',
      refreshUser,
      isEnrolled,
      selectedCourse: null,
      academicInfo: null,
      viewingPeriodId: null,
      setViewingPeriodId: () => {},
      needsAcademicSetup: false,
    }),
    [user, loading, bootstrapped, bootstrapTimedOut, role, signIn, signUp, signInWithGoogle, isEnrolled]
  );

  // Always provide context — the splash gate lives in app/_layout.tsx
  // (single light design, one-shot). Returning <Loader/> here unmounted
  // AppContent mid-boot, swapped splash designs, and reset Animated.Values
  // on every loading flip (see _layout one-shot gate). Auth state machine
  // above (loading flag, 8s ceiling, deep-link handling) is unchanged.
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

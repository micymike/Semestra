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
import { Alert, AppState, Linking, Platform } from 'react-native';
import Loader from '../components/ui/SemestraLoader';
import { registerAndSavePushToken } from '../lib/notification-service';
import { SubscriptionService, SubscriptionTier } from '@/lib/subscription-service';

// Manual token generation function
async function generateTokenManually(): Promise<void> {
  console.log('Manually generating push token...');
  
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
    console.error('Manual token generation error:', error);
    Alert.alert(
      'Error',
      `Failed to generate token: ${error.message}`,
      [{ text: 'OK' }]
    );
  }
}

// Inline permission forcing function to avoid import issues
async function forceNotificationPermissionInline(): Promise<void> {
  console.log('Forcing notification permission check...');
  
  if (!Device.isDevice && Platform.OS !== 'windows') {
    Alert.alert('Device Check', 'Push notifications only work on physical devices, not simulators.');
    return;
  }

  try {
    // First, check current permission status
    const perms = await Notifications.getPermissionsAsync() as any;
    const currentStatus = perms.status || perms.granted;
    console.log('Current permission status:', currentStatus);
    
    if (currentStatus === 'granted') {
      console.log('Permission already granted!');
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
            console.log('User requested permission...');
            
            try {
              // Request permission
              const reqPerms = await Notifications.requestPermissionsAsync() as any;
              const status = reqPerms.status || reqPerms.granted;
              console.log('Permission request result:', status);
              
              if (status === 'granted') {
                Alert.alert('Success!', 'Notifications enabled. You will receive important updates.');
                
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
                    console.log('Opening app settings...');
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
              console.error('Permission request error:', error);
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
            console.log('User chose to enable later');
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
    console.error('Force permission error:', error);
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
  session: any;
  isEnrolled: boolean;
  refreshSession: () => Promise<boolean>;
  signOut: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ success: boolean; error?: string }>;
  signInWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  requestNotificationPermission: () => Promise<boolean>;
  forceNotificationPermissionInline: () => Promise<void>;
  role: 'student' | 'lecturer' | 'class_rep' | 'admin';
  refreshUser: () => Promise<void>;
  selectedCourse: any;
  academicInfo: any;
  viewingPeriodId: string | null;
  setViewingPeriodId: (id: string | null) => void;
  needsAcademicSetup: boolean;
  subscriptionTier: SubscriptionTier;
  setSubscriptionTier: (tier: SubscriptionTier) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [subscriptionTier, setSubscriptionTierState] = useState<SubscriptionTier>('free');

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
      await AsyncStorage.setItem('@supabase_session', JSON.stringify(session));
    } catch (error) {
      console.error('Failed to store session:', error);
    }
  };

  const getStoredSession = async () => {
    try {
      const stored = await AsyncStorage.getItem('@supabase_session');
      if (stored) return JSON.parse(stored);
    } catch (error) {
      console.error('Failed to retrieve stored session:', error);
    }
    return null;
  };

  const clearStoredSession = async () => {
    try {
      await AsyncStorage.removeItem('@supabase_session');
    } catch (error) {
      console.error('Failed to clear stored session:', error);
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
      console.log(`Skipping duplicate event (${source}) for:`, sessionUser.email);
      safeSetState(setLoading, false);
      return;
    }

    // Drop concurrent calls - mutex
    if (isHandlingAuthRef.current) {
      console.log(`Already handling, dropping (${source})`);
      return;
    }

    isHandlingAuthRef.current = true;
    console.log(`Processing (${source}):`, sessionUser?.email ?? 'signed out');

    // Safety check: ensure we're still mounted before any async work
    if (!mountedRef.current) {
      isHandlingAuthRef.current = false;
      return;
    }

    try {
      safeSetState(setUser, sessionUser);

      if (sessionUser) {
        // Store session for persistence
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session && mountedRef.current) {
            storeSession(session);
          }
        }).catch(console.error);

        // Set loading to false and default role immediately
        safeSetState(setLoading, false);
        safeSetState(setRole, 'student');

        // Update last handled user ID to prevent duplicate processing
        lastHandledUserIdRef.current = sessionUser.id;

        // Background tasks - don't await to avoid blocking
        (async () => {
          try {
            // Add additional check to prevent duplicate migrations
            if (userMigrationInProgressRef.current) {
              console.log('[Auth] User migration already in progress, skipping...');
              return;
            }
            
            userMigrationInProgressRef.current = true;
            
            // SAFE USER MIGRATION: Check if user exists in users table, create if not
            const { data: existingUser, error: checkError } = await supabase
              .from('users')
              .select('id, role')
              .eq('id', sessionUser.id)
              .maybeSingle();

            if (!checkError && !existingUser && mountedRef.current) {
              console.log('[Auth] User not found in users table, migrating:', sessionUser.email);
              
              // Create user record safely with upsert to handle race conditions
              const { error: insertError } = await supabase.from('users').upsert({
                id: sessionUser.id,
                email: sessionUser.email || '',
                full_name: sessionUser.user_metadata?.full_name || sessionUser.email?.split('@')[0] || 'User',
                role: sessionUser.user_metadata?.role || 'student',
                is_active: true,
                created_at: new Date().toISOString(),
              }, {
                onConflict: 'id',
                ignoreDuplicates: false
              });
              
              if (insertError) {
                console.error('[Auth] User migration failed:', insertError.message);
                // Don't throw - continue with existing flow
              } else {
                console.log('[Auth] User migrated successfully:', sessionUser.email);
              }
            }

            // Fetch actual role from DB (use migrated user if just created)
            const { data: userData, error: roleError } = await supabase
              .from('users')
              .select('role')
              .eq('id', sessionUser.id)
              .maybeSingle();

            if (!roleError && userData?.role && mountedRef.current) {
              safeSetState(setRole, userData.role);
            }

            // Reset migration flag
            userMigrationInProgressRef.current = false;

            // Check onboarding status by looking at classes and class enrollments
            // Class reps create classes, students join via invite codes
            console.log('Background tasks - checking class/class enrollment for user:', sessionUser.id);
            
            // Simple check: Does user have any classes OR class enrollments?
            const [classCheck, classEnrollmentCheck] = await Promise.all([
              supabase
                .from('classes')
                .select('id')
                .eq('created_by', sessionUser.id),
              supabase
                .from('class_enrollments')
                .select('id')
                .eq('user_id', sessionUser.id)
            ]);
            
            // Users can use the app without class linkage; class membership only unlocks class-management features.
            const hasClasses = classCheck.data && classCheck.data.length > 0;
            const hasClassEnrollments = classEnrollmentCheck.data && classEnrollmentCheck.data.length > 0;
            const isEnrolled = true;

            console.log('Background tasks - enrollment result:', { 
              userId: sessionUser.id, 
              isEnrolled,
              hasClasses,
              hasClassEnrollments,
              classesCount: classCheck.data?.length || 0,
              classEnrollmentsCount: classEnrollmentCheck.data?.length || 0
            });

            if (mountedRef.current) {
              safeSetState(setIsEnrolled, isEnrolled);
            }
          } catch (e) {
            console.error('Error in background tasks:', e);
            // Reset migration flag on error
            userMigrationInProgressRef.current = false;
          }
        })();

        // Push token registration (non-blocking)
        registerAndSavePushToken().catch((e: any) =>
          console.warn('Push token registration failed (non-blocking):', e?.message || e)
        );

        // Notification permission prompt (delayed, non-blocking)
        setTimeout(() => {
          if (mountedRef.current) {
            forceNotificationPermissionInline().catch(console.error);
          }
        }, 3000);

      } else {
        // Sign out - clear all state
        await clearStoredSession();
        safeSetState(setRole, null);
        safeSetState(setLoading, false);
        lastHandledUserIdRef.current = null;
      }
    } catch (err) {
      console.error('handleAuthChange error:', err);
      if (mountedRef.current) {
        safeSetState(setLoading, false);
      }
    } finally {
      isHandlingAuthRef.current = false;
    }
  }, [safeSetState]);

  const handleDeepLink = useCallback(async (url: string) => {
    if (!url || processingOAuthRef.current) return;
    if (!url.includes('auth/callback')) return;

    processingOAuthRef.current = true;
    safeSetState(setLoading, true);

    try {
      console.log('Deep link received:', url);
      const parsed = ExpoLinking.parse(url);
      const code = parsed.queryParams?.code as string | undefined;

      if (code) {
        console.log('Exchanging code for session...');
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
        if (data.session?.user) {
          // SAFE OAUTH USER MIGRATION
          try {
            const { data: existingUser } = await supabase
              .from('users')
              .select('id')
              .eq('id', data.session.user.id)
              .maybeSingle();
            
            if (!existingUser) {
              console.log('[Auth] OAuth user migration needed:', data.session.user.email);
              await supabase.from('users').insert({
                id: data.session.user.id,
                email: data.session.user.email || '',
                full_name: data.session.user.user_metadata?.full_name || data.session.user.email?.split('@')[0] || 'OAuth User',
                role: 'student',
                is_active: true,
                created_at: new Date().toISOString(),
              });
              console.log('[Auth] OAuth user migrated successfully');
            }
          } catch (error) {
            console.error('[Auth] OAuth migration failed (non-blocking):', error);
            // Continue anyway - don't break OAuth flow
          }
          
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
        console.log('Setting session from tokens...');
        const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (error) throw error;
        if (data.session?.user) {
          // SAFE TOKEN OAUTH USER MIGRATION
          try {
            const { data: existingUser } = await supabase
              .from('users')
              .select('id')
              .eq('id', data.session.user.id)
              .maybeSingle();
            
            if (!existingUser) {
              console.log('[Auth] Token OAuth user migration needed:', data.session.user.email);
              await supabase.from('users').insert({
                id: data.session.user.id,
                email: data.session.user.email || '',
                full_name: data.session.user.user_metadata?.full_name || data.session.user.email?.split('@')[0] || 'OAuth User',
                role: 'student',
                is_active: true,
                created_at: new Date().toISOString(),
              });
              console.log('[Auth] Token OAuth user migrated successfully');
            }
          } catch (error) {
            console.error('[Auth] Token OAuth migration failed (non-blocking):', error);
            // Continue anyway - don't break OAuth flow
          }
          
          lastHandledUserIdRef.current = null;
          await handleAuthChange(data.session.user, 'deep-link-tokens', true);
          return;
        }
      }

      console.warn('No valid code or tokens in callback URL');
      safeSetState(setLoading, false);
    } catch (err) {
      console.error('Deep link handling failed:', err);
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
      console.warn('Session refresh failed:', err);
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
      console.error('Sign in error:', error);
      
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

      // Improved user insertion with retry logic
      let insertAttempts = 0;
      const maxAttempts = 4;
      let insertSuccess = false;
      
      while (insertAttempts < maxAttempts && !insertSuccess) {
        const { error: insertError } = await supabase.from('users').insert({
          id: data.user.id,
          email: data.user.email,
          full_name: fullNameToUse,
          role: 'student',
          is_active: true,
          created_at: new Date().toISOString(),
        });

        if (!insertError) {
          insertSuccess = true;
          console.log('[Auth] User created successfully during signup:', data.user.email);

          // Attempt to start premium trial silently (backend handles eligibility)
          setTimeout(() => {
            SubscriptionService.startPremiumTrial().catch(() => {});
          }, 2000);
        } else {
          insertAttempts++;
          console.error(`[Auth] User insert attempt ${insertAttempts} failed:`, insertError.message);
          
          if (insertAttempts < maxAttempts) {
            // Wait a bit before retry
            await new Promise(resolve => setTimeout(resolve, 500));
          } else {
            console.warn('[Auth] User creation failed after retries, but continuing with auth flow');
          }
        }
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
      const redirectTo = 'semestra://auth/callback';
      console.log('Starting Google OAuth, redirect:', redirectTo);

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
      await clearStoredSession();
      safeSetState(setUser, null);
      safeSetState(setRole, null);
      safeSetState(setIsEnrolled, false);
      safeSetState(setLoading, false);
      lastHandledUserIdRef.current = null;
    } catch (error) {
      console.error('Error during sign out:', error);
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
      console.error('Permission request error:', error);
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
        console.log('refreshUser - checking class/class enrollment for user:', user.id);
        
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

        console.log('refreshUser - enrollment result:', { 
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
      console.error('Error refreshing user:', error);
    }
  };

  const setSubscriptionTier = useCallback(async (tier: SubscriptionTier) => {
    await SubscriptionService.setTier(tier);
    const serverTier = await SubscriptionService.getTier();
    safeSetState(setSubscriptionTierState, serverTier);
  }, [safeSetState]);

    // Initialize auth state and listen for auth changes
  useEffect(() => {
    mountedRef.current = true;
    SubscriptionService.getTier().then((tier) => {
      if (mountedRef.current) safeSetState(setSubscriptionTierState, tier);
    }).catch(() => {});

    // Subscribe to auth state changes - this handles ALL auth state including initialization
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        console.log(`Auth event: ${event}`, session?.user?.email ?? 'null');

        // Set initial load done on first event
        if (!initialLoadDoneRef.current) {
          initialLoadDoneRef.current = true;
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

    // Set a timeout to ensure loading state is cleared if no auth event comes
    const loadingTimeout = setTimeout(() => {
      if (mountedRef.current && loading) {
        console.log('Auth timeout - clearing loading state due to possible network issues');
        safeSetState(setLoading, false);
        initialLoadDoneRef.current = true;
      }
    }, 8000); // Increased to 8 seconds for network issues

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
      clearTimeout(loadingTimeout);
    };
  }, [handleAuthChange, loading]);

  // Refresh subscription tier when app comes to foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        SubscriptionService.getTier().then((tier) => {
          if (mountedRef.current) safeSetState(setSubscriptionTierState, tier);
        }).catch(() => {});
      }
    });
    return () => sub.remove();
  }, [safeSetState]);

  // Handle deep links
  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }: { url: string }) => handleDeepLink(url));
    return () => subscription?.remove();
  }, [handleDeepLink]);

  
  const value: AuthContextType = useMemo(
    () => ({
      user,
      loading,
      session: null,
      refreshSession,
      signOut,
      signIn,
      signUp,
      signInWithGoogle,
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
      subscriptionTier,
      setSubscriptionTier,
    }),
    [user, loading, role, signIn, signUp, signInWithGoogle, isEnrolled, subscriptionTier, setSubscriptionTier]
  );

  // Show loader while initializing
  if (loading) {
    return <Loader />;
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

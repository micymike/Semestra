import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Linking } from 'react-native';
import { supabase } from '@/lib/supabase-client';

function extractTokensFromHash(url: string): { access_token?: string; refresh_token?: string } {
  try {
    const hashIndex = url.indexOf('#');
    if (hashIndex === -1) return {};
    
    const hash = url.substring(hashIndex + 1);
    const params = new URLSearchParams(hash);
    
    return {
      access_token: params.get('access_token') || undefined,
      refresh_token: params.get('refresh_token') || undefined,
    };
  } catch {
    return {};
  }
}

export default function AuthCallback() {
  const router = useRouter();
  const hasHandled = useRef(false);

  useEffect(() => {
    const handleCallback = async () => {
      if (hasHandled.current) return;
      hasHandled.current = true;

      try {
        console.log('[AuthCallback] Processing OAuth callback...');
        
        const url = await Linking.getInitialURL();
        console.log('[AuthCallback] URL:', url);
        
        if (url) {
          const tokens = extractTokensFromHash(url);
          console.log('[AuthCallback] Tokens:', tokens.access_token ? 'found' : 'not found');
          
          if (tokens.access_token && tokens.refresh_token) {
            console.log('[AuthCallback] Setting session...');
            const { error } = await supabase.auth.setSession({
              access_token: tokens.access_token,
              refresh_token: tokens.refresh_token,
            });
            
            if (error) {
              console.error('[AuthCallback] Session error:', error);
              router.replace('/auth');
              return;
            }
            
            console.log('[AuthCallback] Session set successfully');
            router.replace('/(tabs)');
            return;
          }
        }
        
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          console.log('[AuthCallback] User session exists');
          router.replace('/(tabs)');
        } else {
          console.log('[AuthCallback] No session, redirecting to auth');
          router.replace('/auth');
        }
      } catch (err) {
        console.error('[AuthCallback] Error:', err);
        router.replace('/auth');
      }
    };

    handleCallback();
  }, []);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#10b981" />
      <Text style={styles.text}>Completing sign in...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    color: '#10b981',
    marginTop: 16,
    fontSize: 14,
  },
});

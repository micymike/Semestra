import AsyncStorage from '@react-native-async-storage/async-storage';
import { storage } from './storage';
import { supabase } from './supabase-client';

/**
 * Reset Service - Complete App Data Clear
 * 
 * Provides methods to clear all app data for fresh testing
 */

export class ResetService {
  /**
   * Clear all authentication data
   */
  static async clearAuth(): Promise<void> {
    try {
      await supabase.auth.signOut();
      console.log('Auth session cleared');
    } catch (error) {
      console.log('No active session to clear');
    }
  }

  /**
   * Clear all cached storage data
   */
  static async clearStorage(): Promise<void> {
    try {
      // Use the built-in clearAll method first
      await storage.clearAll();
      
      // Also try to clear any additional keys that might exist
      const additionalKeys = [
        'CLASS_CODE',
        'AUTH_TOKEN',
        'USER_PREFERENCES',
        'CACHED_DATA',
        'ONBOARDING_STATUS',
        'LAST_SYNC',
        'USER_PROFILE',
        'COURSE_DATA',
        'UNIT_DATA',
        'SEMESTER_DATA',
        'CURRENT_PERIOD',
        'VIEWING_PERIOD',
        'ACADEMIC_SETUP'
      ];

      for (const key of additionalKeys) {
        try {
          await AsyncStorage.removeItem(`@semestra_${key.toLowerCase()}`);
        } catch (error) {
          // Ignore errors for keys that don't exist
        }
      }
      
      console.log('Storage cache cleared');
    } catch (error) {
      console.log('Error clearing storage:', error);
    }
  }

  /**
   * Clear all AsyncStorage data (React Native)
   */
  static async clearAsyncStorage(): Promise<void> {
    try {
      // Import AsyncStorage dynamically to avoid web compatibility issues
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      await AsyncStorage.clear();
      console.log('AsyncStorage cleared');
    } catch (error) {
      console.log('AsyncStorage not available or error:', error);
    }
  }

  /**
   * Clear Supabase local storage
   */
  static async clearSupabaseStorage(): Promise<void> {
    try {
      // Clear Supabase auth tokens from storage
      const supabaseKeys = [
        'supabase.auth.token',
        'supabase.auth.refreshToken',
        'supabase.auth.user',
        'sb-auth-token',
        'sb-refresh-token'
      ];

      for (const key of supabaseKeys) {
        try {
          await AsyncStorage.removeItem(key);
        } catch (error) {
          // Ignore errors
        }
      }
      console.log('Supabase storage cleared');
    } catch (error) {
      console.log('Error clearing Supabase storage:', error);
    }
  }

  /**
   * Complete reset - clear everything
   */
  static async completeReset(): Promise<void> {
    console.log('Starting complete app data reset...');

    try {
      // Step 1: Clear auth
      await this.clearAuth();

      // Step 2: Clear app storage
      await this.clearStorage();

      // Step 3: Clear AsyncStorage
      await this.clearAsyncStorage();

      // Step 4: Clear Supabase local data
      await this.clearSupabaseStorage();

      console.log('Complete reset finished - app is ready for fresh testing');
    } catch (error) {
      console.error('Error during reset:', error);
      throw error;
    }
  }

  /**
   * Check if app has any data
   */
  static async hasData(): Promise<boolean> {
    const checkKeys = ['CLASS_CODE', 'USER_UNITS', 'ACADEMIC_INFO'];
    
    for (const key of checkKeys) {
      try {
        const data = await storage.getData(key);
        if (data) return true;
      } catch (error) {
        // Continue checking other keys
      }
    }
    
    return false;
  }

  /**
   * Get reset status
   */
  static async getResetStatus(): Promise<{
    hasAuth: boolean;
    hasStorage: boolean;
    summary: string;
  }> {
    const { data: { user } } = await supabase.auth.getUser();
    const hasStorage = await this.hasData();
    
    return {
      hasAuth: !!user,
      hasStorage,
      summary: !user && !hasStorage ? 'App is clean' : 'App has data'
    };
  }
}

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEYS = {
  SELECTED_COURSE: '@semestra_selected_course',
  ONBOARDING_COMPLETED: '@semestra_onboarding_completed',
  DONT_SHOW_ONBOARDING: '@semestra_dont_show_onboarding',
  ACADEMIC_INFO: '@semestra_academic_info',
  AVAILABLE_COURSES: '@semestra_available_courses',
  USER_UNITS: '@semestra_user_units',
};

export interface Course {
  id: string;
  name: string;
  faculty: string;
  department: string;
  duration?: number;
}

export const storage = {
  // Generic JSON storage
  async saveData<T>(key: keyof typeof STORAGE_KEYS | (string & {}), data: T): Promise<void> {
    try {
      const storageKey = (STORAGE_KEYS as any)[key] || key;
      await AsyncStorage.setItem(storageKey, JSON.stringify(data));
    } catch (error) {
      console.error(`Error saving data for key ${key}:`, error);
    }
  },

  async getData<T>(key: keyof typeof STORAGE_KEYS | (string & {})): Promise<T | null> {
    try {
      const storageKey = (STORAGE_KEYS as any)[key] || key;
      const data = await AsyncStorage.getItem(storageKey);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error(`Error getting data for key ${key}:`, error);
      return null;
    }
  },

  // Raw storage methods for dynamic keys (like VAULT_unitId)
  async saveRawData<T>(key: string, data: T): Promise<void> {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
      console.error(`Error saving raw data for key ${key}:`, error);
    }
  },

  async getRawData<T>(key: string): Promise<T | null> {
    try {
      const data = await AsyncStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error(`Error getting raw data for key ${key}:`, error);
      return null;
    }
  },

  // Specific helpers (maintaining backward compatibility or for convenience)
  async getSelectedCourse(): Promise<Course | null> {
    return this.getData<Course>('SELECTED_COURSE');
  },

  async setSelectedCourse(course: Course): Promise<void> {
    return this.saveData('SELECTED_COURSE', course);
  },

  // Onboarding management
  async getOnboardingStatus(): Promise<{
    completed: boolean;
    dontShowAgain: boolean;
  }> {
    try {
      const completed = await AsyncStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED);
      const dontShowAgain = await AsyncStorage.getItem(STORAGE_KEYS.DONT_SHOW_ONBOARDING);

      return {
        completed: completed === 'true',
        dontShowAgain: dontShowAgain === 'true',
      };
    } catch (error) {
      console.error('Error getting onboarding status:', error);
      return { completed: false, dontShowAgain: false };
    }
  },

  async setOnboardingCompleted(completed: boolean = true): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.ONBOARDING_COMPLETED, completed.toString());
    } catch (error) {
      console.error('Error setting onboarding completed:', error);
    }
  },

  async setDontShowOnboarding(dontShow: boolean): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.DONT_SHOW_ONBOARDING, dontShow.toString());
    } catch (error) {
      console.error('Error setting dont show onboarding:', error);
    }
  },

  async clearAll(): Promise<void> {
    try {
      const keys = Object.values(STORAGE_KEYS);
      await AsyncStorage.multiRemove(keys);
      console.log('All storage data cleared');
    } catch (error) {
      console.error('Error clearing storage:', error);
    }
  },

  async clearCache(): Promise<void> {
    try {
      // Clear specific cache keys
      const cacheKeys = [
        '@cache_home_data',
        '@cache_units_data',
        '@cache_classes_data',
        '@cache_user_data'
      ];
      await AsyncStorage.multiRemove(cacheKeys);
      console.log('Cache data cleared:', cacheKeys);
    } catch (error) {
      console.error('Error clearing cache:', error);
    }
  },
};

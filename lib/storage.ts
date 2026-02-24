import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEYS = {
  SELECTED_COURSE: '@semestra_selected_course',
  ONBOARDING_COMPLETED: '@semestra_onboarding_completed',
  DONT_SHOW_ONBOARDING: '@semestra_dont_show_onboarding',
};

export interface Course {
  id: string;
  name: string;
  faculty: string;
  department: string;
  duration?: number;
}

export const storage = {
  // Course management
  async getSelectedCourse(): Promise<Course | null> {
    try {
      const courseData = await AsyncStorage.getItem(STORAGE_KEYS.SELECTED_COURSE);
      return courseData ? JSON.parse(courseData) : null;
    } catch (error) {
      console.error('Error getting selected course:', error);
      return null;
    }
  },

  async setSelectedCourse(course: Course): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.SELECTED_COURSE, JSON.stringify(course));
    } catch (error) {
      console.error('Error setting selected course:', error);
    }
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
      await AsyncStorage.multiRemove(Object.values(STORAGE_KEYS));
    } catch (error) {
      console.error('Error clearing storage:', error);
    }
  },
};

import AsyncStorage from '@react-native-async-storage/async-storage';
import { safeParseJSON, safeStringify } from './storage';

const CACHE_KEYS = {
  USER_DATA: '@cache_user_data',
  COURSES: '@cache_courses',
  BULLETINS: '@cache_bulletins',
  FILES: '@cache_files',
  MEMBERS: '@cache_members',
  ANNOUNCEMENTS: '@cache_announcements',
  CACHE_TIMESTAMP: '@cache_timestamp',
};

// Enable/disable logging
const DEBUG = false;

export class DataCache {
  static async getCachedData<T>(key: string): Promise<T | null> {
    try {
      const data = await AsyncStorage.getItem(key);
      if (DEBUG && data) console.log(`[Cache] Hit: ${key}`);
      // safeParseJSON already swallows corrupt-blob JSON.parse throws
      // (returns null) and yields before parsing large payloads so the
      // JS thread does not stall into the Play ANR window. The outer
      // try/catch covers only the AsyncStorage read itself.
      if (!data) return null;
      return await safeParseJSON<T>(data, `cache:${key}`);
    } catch (error) {
      console.error(`[Cache] Error reading ${key}:`, error);
      return null;
    }
  }

  static async setCachedData<T>(key: string, data: T): Promise<void> {
    try {
      const serialized = safeStringify(data);
      if (serialized == null) return;
      await AsyncStorage.setItem(key, serialized);
      await AsyncStorage.setItem(CACHE_KEYS.CACHE_TIMESTAMP, new Date().toISOString());
      if (DEBUG) console.log(`[Cache] Set: ${key}`);
    } catch (error) {
      console.error(`[Cache] Error writing ${key}:`, error);
    }
  }

  static async clearCache(): Promise<void> {
    try {
      await AsyncStorage.multiRemove(Object.values(CACHE_KEYS));
      if (DEBUG) console.log('[Cache] Cleared all');
    } catch (error) {
      console.error('[Cache] Error clearing cache:', error);
    }
  }

  static async getUserData() {
    return this.getCachedData(CACHE_KEYS.USER_DATA);
  }

  static async setUserData(data: any) {
    return this.setCachedData(CACHE_KEYS.USER_DATA, data);
  }

  static async getCourses() {
    return this.getCachedData(CACHE_KEYS.COURSES);
  }

  static async setCourses(data: any) {
    return this.setCachedData(CACHE_KEYS.COURSES, data);
  }

  static async getBulletins() {
    return this.getCachedData(CACHE_KEYS.BULLETINS);
  }

  static async setBulletins(data: any) {
    return this.setCachedData(CACHE_KEYS.BULLETINS, data);
  }

  static async getFiles() {
    return this.getCachedData(CACHE_KEYS.FILES);
  }

  static async setFiles(data: any) {
    return this.setCachedData(CACHE_KEYS.FILES, data);
  }

  static async getMembers() {
    return this.getCachedData(CACHE_KEYS.MEMBERS);
  }

  static async setMembers(data: any) {
    return this.setCachedData(CACHE_KEYS.MEMBERS, data);
  }

  static async getAnnouncements() {
    return this.getCachedData(CACHE_KEYS.ANNOUNCEMENTS);
  }

  static async setAnnouncements(data: any) {
    return this.setCachedData(CACHE_KEYS.ANNOUNCEMENTS, data);
  }
}

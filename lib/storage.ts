import AsyncStorage from '@react-native-async-storage/async-storage';

// JS ANR guard: AsyncStorage JSON.parse/stringify runs synchronously on the
// JS thread. Large values (cached course lists, chat histories, plan history)
// can easily be 100KB–1MB and a single parse blocks input dispatch for
// hundreds of ms — on low-end Android that tips into the 5s Play ANR window
// when several stores resolve in the same tick during cold start.
// We yield to the event loop before parsing large payloads so queued input
// events can dispatch first, and we memoize the last parse per key so the same
// blob (e.g. the Supabase session read by 3 callers) is parsed once.
const LARGE_JSON_THRESHOLD = 50_000; // chars ~ 50KB — yield before parse
const MAX_JSON_SIZE = 10_000_000; // 10MB: storage layer must not refuse large but valid blobs (cached course lists, chat histories). The 2MB hard cap dropped legitimate payloads.
const parseCache = new Map<string, { raw: string; value: unknown }>();

function yieldToJS(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// Only the Supabase session blob is safe to cache: it is read by 3+ callers
// in the same tick and never mutated by callers. General storage values
// must not be aliased — returning the same object reference lets one caller
// mutate the cache entry seen by every later reader.
function shouldCache(cacheKey: string): boolean {
  return cacheKey.includes('@supabase_session');
}

export async function safeParseJSON<T>(raw: string, cacheKey: string): Promise<T | null> {
  if (!raw) return null;
  if (raw.length > MAX_JSON_SIZE) {
    if (__DEV__) console.warn(`[ANR-GUARD] refusing to parse ${raw.length} char blob for ${cacheKey}`);
    return null;
  }
  const cacheable = shouldCache(cacheKey);
  if (cacheable) {
    const cached = parseCache.get(cacheKey);
    if (cached && cached.raw === raw) return cached.value as T;
  }
  // Let input dispatch breathe before a heavy synchronous parse.
  if (raw.length > LARGE_JSON_THRESHOLD) {
    if (__DEV__) console.warn(`[ANR-GUARD] large JSON (${raw.length} chars) for ${cacheKey} — yielding before parse`);
    await yieldToJS();
  }
  try {
    const value = JSON.parse(raw);
    if (cacheable) {
      // Keep cache single-entry per key — enough for the session blob hot path.
      parseCache.set(cacheKey, { raw, value });
      if (parseCache.size > 20) {
        // Evict oldest (Map preserves insertion order)
        const oldest = parseCache.keys().next().value;
        if (oldest) parseCache.delete(oldest);
      }
    }
    return value as T;
  } catch (err) {
    if (__DEV__) console.error(`[ANR-GUARD] parse failed for ${cacheKey}`, err);
    return null;
  }
}

export function safeStringify(data: unknown): string | null {
  try {
    return JSON.stringify(data);
  } catch {
    return null;
  }
}

const STORAGE_KEYS = {
  SELECTED_COURSE: '@semestra_selected_course',
  ACADEMIC_INFO: '@semestra_academic_info',
  AVAILABLE_COURSES: '@semestra_available_courses',
  USER_UNITS: '@semestra_user_units',
  AI_PERSONA: '@semestra_ai_persona',
  AI_MEMORY_IMPORT: '@semestra_ai_memory_import',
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
      const serialized = safeStringify(data);
      if (serialized == null) return;
      await AsyncStorage.setItem(storageKey, serialized);
    } catch (error) {
      console.error(`Error saving data for key ${key}:`, error);
    }
  },

  async getData<T>(key: keyof typeof STORAGE_KEYS | (string & {})): Promise<T | null> {
    try {
      const storageKey = (STORAGE_KEYS as any)[key] || key;
      const data = await AsyncStorage.getItem(storageKey);
      if (!data) return null;
      return await safeParseJSON<T>(data, `data:${storageKey}`);
    } catch (error) {
      console.error(`Error getting data for key ${key}:`, error);
      return null;
    }
  },

  // Raw storage methods for dynamic keys (like VAULT_unitId)
  async saveRawData<T>(key: string, data: T): Promise<void> {
    try {
      const serialized = safeStringify(data);
      if (serialized == null) return;
      await AsyncStorage.setItem(key, serialized);
    } catch (error) {
      console.error(`Error saving raw data for key ${key}:`, error);
    }
  },

  async getRawData<T>(key: string): Promise<T | null> {
    try {
      const data = await AsyncStorage.getItem(key);
      if (!data) return null;
      return await safeParseJSON<T>(data, `raw:${key}`);
    } catch (error) {
      console.error(`Error getting raw data for key ${key}:`, error);
      return null;
    }
  },

  // Specific helpers (maintaining backward compatibility or for convenience)
  async getSelectedCourse(): Promise<Course | null> {
    return storage.getData<Course>('SELECTED_COURSE');
  },

  async setSelectedCourse(course: Course): Promise<void> {
    return this.saveData('SELECTED_COURSE', course);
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

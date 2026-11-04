import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Linking, Platform } from 'react-native';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.semestra.app';

// Lazy + optional: the Play Store binary predates the native module, and a
// static `import 'expo-store-review'` THROWS at load on such binaries
// (requireNativeModule), nuking the app at startup. Optional-require keeps
// the banner safe everywhere: native dialog where available, store link
// everywhere else.
type NativeReviewModule = {
  isAvailableAsync?: () => Promise<boolean>;
  requestReview?: () => Promise<void>;
};
function getNativeModule(): NativeReviewModule | null {
  try {
    return requireOptionalNativeModule<NativeReviewModule>('ExpoStoreReview');
  } catch {
    return null;
  }
}

// Gentle, respectful cadence — never naggy:
// - only after real usage (5+ launches, 7+ days installed)
// - at most 3 lifetime prompts, min 30 days apart
// - "Never" is permanent
const MIN_LAUNCHES = 5;
const MIN_INSTALL_DAYS = 7;
const MAX_LIFETIME_PROMPTS = 3;
const DAYS_BETWEEN_PROMPTS = 30;

const K = {
  launches: '@semestra_rate_launch_count',
  firstLaunch: '@semestra_rate_first_launch',
  lastPrompt: '@semestra_rate_last_prompt',
  promptCount: '@semestra_rate_prompt_count',
  optedOut: '@semestra_rate_opted_out',
};

async function getNum(key: string, fallback = 0): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const n = raw == null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : fallback;
  } catch {
    return fallback;
  }
}

export const RateReviewService = {
  /** Call once per app start. */
  async recordAppLaunch(): Promise<void> {
    try {
      const count = await getNum(K.launches);
      await AsyncStorage.setItem(K.launches, String(count + 1));
      const first = await AsyncStorage.getItem(K.firstLaunch);
      if (!first) await AsyncStorage.setItem(K.firstLaunch, new Date().toISOString());
    } catch {
      // never break the app over analytics
    }
  },

  async shouldShowRatePrompt(): Promise<boolean> {
    try {
      if ((await AsyncStorage.getItem(K.optedOut)) === '1') return false;
      if ((await getNum(K.launches)) < MIN_LAUNCHES) return false;
      if ((await getNum(K.promptCount)) >= MAX_LIFETIME_PROMPTS) return false;

      const first = await AsyncStorage.getItem(K.firstLaunch);
      if (!first) return false;
      const installAgeDays = (Date.now() - new Date(first).getTime()) / 86_400_000;
      if (installAgeDays < MIN_INSTALL_DAYS) return false;

      const last = await AsyncStorage.getItem(K.lastPrompt);
      if (last && Date.now() - new Date(last).getTime() < DAYS_BETWEEN_PROMPTS * 86_400_000) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  },

  async markPromptShown(): Promise<void> {
    try {
      await AsyncStorage.setItem(K.lastPrompt, new Date().toISOString());
      await AsyncStorage.setItem(K.promptCount, String((await getNum(K.promptCount)) + 1));
    } catch {}
  },

  /** "Later" — resets the 30-day clock without burning a lifetime prompt. */
  async snooze(): Promise<void> {
    try {
      await AsyncStorage.setItem(K.lastPrompt, new Date().toISOString());
    } catch {}
  },

  async optOut(): Promise<void> {
    try {
      await AsyncStorage.setItem(K.optedOut, '1');
    } catch {}
  },

  /** Native in-app dialog where available; Play Store link everywhere else. */
  async requestReview(): Promise<void> {
    await this.markPromptShown();
    const native = getNativeModule();
    if (native?.requestReview) {
      try {
        if (Platform.OS === 'web') throw new Error('web has no native dialog');
        await native.requestReview();
        return;
      } catch {
        // fall through to store link
      }
    }
    try {
      await Linking.openURL(PLAY_STORE_URL);
    } catch {}
  },
};

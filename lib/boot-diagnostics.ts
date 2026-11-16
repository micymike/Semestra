/**
 * Boot diagnostics — answers "did the app just reboot, and was a picker
 * trip the trigger?" without adb or Play Console.
 *
 * - Pickers (gallery/camera/document) call markPickerLaunch() BEFORE the
 *   external activity opens.
 * - Every boot calls recordBoot(): bumps a persistent boot counter and
 *   checks whether this boot lands within PICKER_TRIP_WINDOW_MS of a
 *   picker launch (i.e. the OS killed us / the bundle reloaded on return,
 *   losing the pick and resetting the router to the initial tab).
 * - Settings → About shows the report: real app version, OTA id, boot
 *   count, and picker correlation. No backend, no new permissions.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const BOOT_INFO_KEY = 'semestra.bootInfo.v1';
const PICKER_TRIP_KEY = 'semestra.pickerTrip.v1';

/** A boot within this long after a picker launch counts as picker-caused. */
const PICKER_TRIP_WINDOW_MS = 120_000;

export interface BootReport {
  boots: number;
  bootAt: number;
  /** Seconds between picker launch and this boot, or null if unrelated. */
  pickerGapSec: number | null;
  bootAfterPicker: boolean;
}

let cached: BootReport | null = null;

export function getLastBootReport(): BootReport | null {
  return cached;
}

export async function markPickerLaunch(): Promise<void> {
  try {
    await AsyncStorage.setItem(PICKER_TRIP_KEY, String(Date.now()));
  } catch {
    // Diagnostics must never break picking.
  }
}

export async function recordBoot(): Promise<BootReport> {
  const now = Date.now();
  let boots = 1;
  try {
    const raw = await AsyncStorage.getItem(BOOT_INFO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { boots?: number };
      if (typeof parsed.boots === 'number' && parsed.boots >= 0 && parsed.boots < 100000) {
        boots = parsed.boots + 1;
      }
    }
    await AsyncStorage.setItem(BOOT_INFO_KEY, JSON.stringify({ boots, bootAt: now }));
  } catch {
    // Keep the in-memory count; storage is best-effort.
  }
  let pickerGapSec: number | null = null;
  try {
    const tripRaw = await AsyncStorage.getItem(PICKER_TRIP_KEY);
    if (tripRaw) {
      const gapMs = now - Number(tripRaw);
      if (gapMs >= 0 && gapMs < PICKER_TRIP_WINDOW_MS) {
        pickerGapSec = Math.round(gapMs / 1000);
      }
    }
  } catch {
    // Unrelated-trip by default.
  }
  cached = { boots, bootAt: now, pickerGapSec, bootAfterPicker: pickerGapSec !== null };
  return cached;
}

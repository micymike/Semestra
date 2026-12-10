import { useCallback, useEffect, useRef, useState } from 'react';
import type { Audio as ExpoAudio } from 'expo-av';

/**
 * The Wrap anthem: a bundled celebratory loop that plays while the story runs.
 * Music is decorative — every failure is silent and the story works without it.
 * `active` should be true only while the story is visible and unpaused.
 */
export function useWrapAnthem(active: boolean) {
  const sound = useRef<ExpoAudio.Sound | null>(null);
  const [muted, setMuted] = useState(false);
  const [ready, setReady] = useState(false);
  const state = useRef({ active, muted });
  state.current = { active, muted };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Lazy: expo-av has no native module under jest. A failed import must
        // never break the story — it just means silence on this runner.
        const { Audio } = await import('expo-av');
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
        const created = await Audio.Sound.createAsync(
          require('@/assets/sounds/wrap-anthem.wav'),
          { isLooping: true, volume: 0.5, shouldPlay: false },
        );
        if (cancelled) {
          await created.sound.unloadAsync().catch(() => {});
          return;
        }
        sound.current = created.sound;
        setReady(true);
        if (state.current.active && !state.current.muted) await created.sound.playAsync();
      } catch {
        // No audio on this device/runner — the Wrap stands on its own.
      }
    })();
    return () => {
      cancelled = true;
      sound.current?.unloadAsync().catch(() => {});
      sound.current = null;
    };
  }, []);

  useEffect(() => {
    const current = sound.current;
    if (!current || !ready) return;
    if (active && !muted) current.playAsync().catch(() => {});
    else current.pauseAsync().catch(() => {});
  }, [active, muted, ready]);

  const toggle = useCallback(() => setMuted((value) => !value), []);
  return { muted, toggle };
}

import { useCallback, useEffect, useRef, useState } from 'react';

export const WRAP_PAGE_MS = 8500;

/** A resumable status clock. Pausing never consumes the remaining page time. */
export function useWrapPlayer(count: number, storyKey: string, paused: boolean) {
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const elapsed = useRef(0);
  const lastTick = useRef(0);
  const reset = useCallback(() => { elapsed.current = 0; setProgress(0); }, []);
  const goTo = useCallback((next: number) => { reset(); setIndex(Math.max(0, Math.min(next, Math.max(0, count - 1)))); }, [count, reset]);
  useEffect(() => { reset(); setIndex(0); }, [storyKey, reset]);
  useEffect(() => {
    if (!count || paused || index >= count - 1) return;
    lastTick.current = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      elapsed.current += now - lastTick.current;
      lastTick.current = now;
      const fraction = Math.min(1, elapsed.current / WRAP_PAGE_MS);
      setProgress(fraction);
      if (fraction >= 1) { reset(); setIndex((current) => Math.min(current + 1, count - 1)); }
    }, 80);
    return () => clearInterval(timer);
  }, [count, index, paused, reset]);
  const next = useCallback(() => goTo(index + 1), [goTo, index]);
  const previous = useCallback(() => goTo(index - 1), [goTo, index]);
  const replay = useCallback(() => goTo(0), [goTo]);
  return { index: Math.min(index, Math.max(0, count - 1)), progress: index >= count - 1 ? 1 : progress, goTo, next, previous, replay };
}

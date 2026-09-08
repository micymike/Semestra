import { useEffect, useState, useRef, useCallback } from 'react';
import { DataCache } from './data-cache';

interface UseDataOptions {
  cacheKey: string;
  fetchFn: () => Promise<any>;
  onSuccess?: (data: any) => void;
  onError?: (error: any) => void;
}

/**
 * WhatsApp-style data loading hook:
 * 1. Load cached data immediately (unblock UI)
 * 2. Fetch fresh data in background
 * 3. Update UI when fresh data arrives
 * 4. Works offline with cached data
 */
export function useDataWithCache({
  cacheKey,
  fetchFn,
  onSuccess,
  onError,
}: UseDataOptions) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>(null);
  const isMountedRef = useRef(true);
  const syncInProgressRef = useRef(false);
  const cacheLoadedRef = useRef(false);
  const lastFetchTimeRef = useRef(0);

  // Memoize fetchFn to prevent unnecessary re-renders
  const memoizedFetchFn = useCallback(fetchFn, [cacheKey]);

  useEffect(() => {
    isMountedRef.current = true;
    let isCancelled = false;

    const loadData = async () => {
      try {
        // Step 1: Load from cache immediately (only once per mount)
        if (!cacheLoadedRef.current) {
          cacheLoadedRef.current = true;
          const cachedData = await DataCache.getCachedData(cacheKey);
          if (cachedData && isMountedRef.current && !isCancelled) {
            setData(cachedData);
            setLoading(false);
            console.log(`[Cache] Loaded from cache: ${cacheKey}`);
          }
        }

        // Step 2: Fetch fresh data in background (debounced)
        const now = Date.now();
        const timeSinceLastFetch = now - lastFetchTimeRef.current;
        
        // Only fetch if 5+ seconds since last fetch (prevent rapid re-fetches)
        if (timeSinceLastFetch < 5000 && data !== null) {
          console.log(`[Cache] Skipping fetch (too soon): ${cacheKey}`);
          return;
        }

        if (!syncInProgressRef.current) {
          syncInProgressRef.current = true;
          lastFetchTimeRef.current = now;
          
          try {
            const freshData = await memoizedFetchFn();
            if (isMountedRef.current && !isCancelled) {
              await DataCache.setCachedData(cacheKey, freshData);
              setData(freshData);
              setError(null);
              onSuccess?.(freshData);
              console.log(`[Cache] Synced fresh data: ${cacheKey}`);
            }
          } catch (err) {
            if (isMountedRef.current && !isCancelled) {
              setError(err);
              onError?.(err);
              console.error(`[Cache] Sync failed for ${cacheKey}:`, err);
            }
          } finally {
            syncInProgressRef.current = false;
          }
        }
      } catch (err) {
        if (isMountedRef.current && !isCancelled) {
          setError(err);
          setLoading(false);
          onError?.(err);
        }
      }
    };

    loadData();

    return () => {
      isCancelled = true;
      isMountedRef.current = false;
    };
  }, [cacheKey, memoizedFetchFn, onSuccess, onError]);

  const refresh = useCallback(async () => {
    if (syncInProgressRef.current) return null;

    syncInProgressRef.current = true;
    setLoading(true);

    try {
      const freshData = await memoizedFetchFn();
      await DataCache.setCachedData(cacheKey, freshData);

      if (isMountedRef.current) {
        setData(freshData);
        setError(null);
        onSuccess?.(freshData);
      }

      lastFetchTimeRef.current = Date.now();
      console.log(`[Cache] Forced refresh: ${cacheKey}`);
      return freshData;
    } catch (err) {
      if (isMountedRef.current) {
        setError(err);
        onError?.(err);
      }
      throw err;
    } finally {
      syncInProgressRef.current = false;
      if (isMountedRef.current) setLoading(false);
    }
  }, [cacheKey, memoizedFetchFn, onSuccess, onError]);

  return { data, loading, error, refresh };
}

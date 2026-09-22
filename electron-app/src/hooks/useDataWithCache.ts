// Cache-first data loading hook — mimics mobile's useDataWithCache pattern
import { useState, useEffect, useCallback, useRef } from 'react'
import { windowsStorage } from './electron-storage'

interface UseCacheOptions<T> {
  cacheKey: string
  fetchFn: () => Promise<T>
  ttl?: number // Cache TTL in ms (default 5 min)
}

interface UseCacheResult<T> {
  data: T | null
  loading: boolean
  refreshing: boolean
  error: string | null
  refresh: () => Promise<void>
}

export function useDataWithCache<T>({ cacheKey, fetchFn, ttl = 5 * 60 * 1000 }: UseCacheOptions<T>): UseCacheResult<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastFetch = useRef<number>(0)
  const mountedRef = useRef(true)

  // Load from cache, then fetch fresh data
  useEffect(() => {
    mountedRef.current = true
    const load = async () => {
      try {
        // 1. Load cached data immediately
        const cached = await windowsStorage.getData<{ data: T; timestamp: number }>(cacheKey)
        if (cached && mountedRef.current) {
          setData(cached.data)
          setLoading(false)
          // If cache is fresh enough, skip fetch
          if (Date.now() - cached.timestamp < ttl) return
        }
      } catch {}

      // 2. Fetch fresh data
      try {
        const fresh = await fetchFn()
        if (mountedRef.current) {
          setData(fresh)
          setError(null)
          // Save to cache
          windowsStorage.saveData(cacheKey, { data: fresh, timestamp: Date.now() }).catch(() => {})
        }
      } catch (err: any) {
        if (mountedRef.current) setError(err.message || 'Failed to load')
      } finally {
        if (mountedRef.current) setLoading(false)
      }
    }
    load()
    return () => { mountedRef.current = false }
  }, [cacheKey])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      const fresh = await fetchFn()
      if (mountedRef.current) {
        setData(fresh)
        setError(null)
        windowsStorage.saveData(cacheKey, { data: fresh, timestamp: Date.now() }).catch(() => {})
      }
    } catch (err: any) {
      if (mountedRef.current) setError(err.message || 'Failed to refresh')
    } finally {
      if (mountedRef.current) setRefreshing(false)
    }
  }, [cacheKey, fetchFn])

  return { data, loading, refreshing, error, refresh }
}

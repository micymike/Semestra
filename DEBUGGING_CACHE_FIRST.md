## Debugging Cache-First Implementation

### Issue: Too Much Logging

**Problem:** Console is flooded with cache logs

**Solution:** Logging is now controlled by `DEBUG` flag in `data-cache.ts`

```typescript
// In lib/data-cache.ts
const DEBUG = false;  // Set to true to enable logging
```

### Enable Debugging

To see cache operations:

```typescript
// lib/data-cache.ts
const DEBUG = true;  // Enable logging
```

This will show:
- `[Cache] Hit: @cache_key` - Cache was found
- `[Cache] Set: @cache_key` - Cache was saved
- `[Cache] Cleared all` - All cache cleared

### Check for Infinite Loops

**Signs of infinite loop:**
- Same log repeated 10+ times per second
- App feels slow/laggy
- High CPU usage

**How to debug:**

1. **Check hook dependencies:**
```typescript
// BAD - causes re-render loop
const { data } = useDataWithCache({
  cacheKey: '@cache_data',
  fetchFn: () => MyService.getData(),  // New function every render!
});

// GOOD - memoized function
const fetchFn = useCallback(() => MyService.getData(), []);
const { data } = useDataWithCache({
  cacheKey: '@cache_data',
  fetchFn: fetchFn,
});
```

2. **Check cache key consistency:**
```typescript
// BAD - different key each render
const { data } = useDataWithCache({
  cacheKey: `@cache_${Math.random()}`,  // New key every render!
  fetchFn: () => MyService.getData(),
});

// GOOD - consistent key
const { data } = useDataWithCache({
  cacheKey: '@cache_data',
  fetchFn: () => MyService.getData(),
});
```

3. **Check parent component re-renders:**
```typescript
// If parent re-renders, hook runs again
// Use React DevTools Profiler to check
```

### Performance Checklist

- [ ] App starts in <1 second
- [ ] No console spam (logging disabled)
- [ ] Cache hits on second load
- [ ] Offline mode works
- [ ] Real-time updates work (2-3 second delay)
- [ ] No duplicate queries in Network tab

### Expected Behavior

**First load:**
```
1. App starts
2. Cache loads (if exists)
3. UI shows cached data
4. Fresh data fetches in background
5. UI updates with fresh data
```

**Second load:**
```
1. App starts
2. Cache loads immediately
3. UI shows cached data
4. Fresh data fetches in background
5. UI updates with fresh data
```

**Offline:**
```
1. App starts
2. Cache loads
3. UI shows cached data
4. No network requests
5. App works normally
```

### Monitoring Cache

**Check what's cached:**
```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';

const keys = await AsyncStorage.getAllKeys();
const cacheKeys = keys.filter(k => k.startsWith('@cache_'));
console.log('Cached keys:', cacheKeys);

// Get specific cache
const data = await AsyncStorage.getItem('@cache_home_data');
console.log('Home data cache:', JSON.parse(data));
```

**Clear cache:**
```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';

const keys = await AsyncStorage.getAllKeys();
const cacheKeys = keys.filter(k => k.startsWith('@cache_'));
await AsyncStorage.multiRemove(cacheKeys);
console.log('Cache cleared');
```

**Check cache size:**
```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';

const keys = await AsyncStorage.getAllKeys();
let totalSize = 0;

for (const key of keys) {
  const data = await AsyncStorage.getItem(key);
  totalSize += data?.length || 0;
}

console.log('Total cache size:', (totalSize / 1024).toFixed(2), 'KB');
```

### Common Issues

**Issue: Cache not updating**
- Check if cache key is correct
- Check if `setCachedData` is being called
- Check if data is being invalidated on changes

**Issue: Stale data showing**
- Check if real-time subscriptions are working
- Check if cache invalidation is happening
- Check if fresh data fetch is completing

**Issue: Slow performance**
- Check if fetchFn is optimized
- Check if too many parallel requests
- Check if AsyncStorage is slow (large cache)

**Issue: Memory leak**
- Check if cleanup function is called
- Check if subscriptions are unsubscribed
- Check if refs are cleared

### Enable Full Debugging

To see all cache operations:

```typescript
// lib/data-cache.ts
const DEBUG = true;

// lib/use-data-with-cache.ts
// Uncomment console.logs in the hook
```

Then check console for:
- Cache hits/misses
- Fetch operations
- Sync operations
- Errors

### Performance Metrics

**Good:**
- Cache hit: <50ms
- First render: <100ms
- Background sync: 500-2000ms
- Real-time update: 2-3 seconds

**Bad:**
- Cache hit: >100ms (AsyncStorage slow)
- First render: >500ms (too much data)
- Background sync: >5 seconds (network slow)
- Real-time update: >10 seconds (subscription issue)

### Network Monitoring

Use React Native DevTools to check:

1. **Number of requests:**
   - Should be 1-2 on startup
   - Should be 0 on second load (cache hit)

2. **Request timing:**
   - Initial requests: <2 seconds
   - Background sync: 500-2000ms

3. **Request size:**
   - Should be reasonable (<1MB)
   - Check if data is being compressed

### Profiling

Use React DevTools Profiler:

1. Open DevTools
2. Go to Profiler tab
3. Record app startup
4. Look for:
   - Unnecessary re-renders
   - Long render times
   - Excessive hook calls

### Support

If issues persist:

1. Check cache key is consistent
2. Check fetchFn is memoized
3. Check dependencies are correct
4. Check for parent re-renders
5. Check AsyncStorage performance
6. Check network connectivity

See `CACHE_FIRST_QUICK_REFERENCE.md` for implementation guide.

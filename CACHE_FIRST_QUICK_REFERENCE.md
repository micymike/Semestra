## QUICK REFERENCE: Cache-First Loading

### Copy-Paste Template

```typescript
import { useDataWithCache } from '@/lib/use-data-with-cache';

export function MyScreen() {
  const [refreshing, setRefreshing] = useState(false);

  // Cache-first data loading
  const { data, loading } = useDataWithCache({
    cacheKey: '@cache_my_feature_${userId}',
    fetchFn: () => MyService.getData(),
  });

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    MyService.getData().finally(() => setRefreshing(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}>
      {/* Render data */}
    </ScrollView>
  );
}
```

### Step-by-Step Integration

**1. Import the hook**
```typescript
import { useDataWithCache } from '@/lib/use-data-with-cache';
```

**2. Replace useState + useEffect**
```typescript
// BEFORE
const [data, setData] = useState(null);
const [loading, setLoading] = useState(true);

useEffect(() => {
  fetchData().then(setData).finally(() => setLoading(false));
}, []);

// AFTER
const { data, loading } = useDataWithCache({
  cacheKey: '@cache_my_data',
  fetchFn: () => fetchData(),
});
```

**3. Update refresh handler**
```typescript
// BEFORE
const onRefresh = () => {
  setRefreshing(true);
  fetchData().finally(() => setRefreshing(false));
};

// AFTER
const onRefresh = useCallback(() => {
  setRefreshing(true);
  fetchData().finally(() => setRefreshing(false));
}, []);
```

### Cache Key Naming

**Format:** `@cache_[feature]_[scope]`

**Examples:**
```typescript
// Home screen
@cache_home_data
@cache_home_stats_${userId}
@cache_activities_${userId}

// Units
@cache_units_${courseId}
@cache_enrolled_units_${userId}

// Bulletins
@cache_bulletins_${courseId}

// Commons
@cache_commons_${courseId}

// Settings
@cache_user_settings_${userId}

// AI
@cache_ai_context_${userId}
```

### Common Patterns

**Pattern 1: Simple list**
```typescript
const { data: items, loading } = useDataWithCache({
  cacheKey: '@cache_items',
  fetchFn: () => ItemService.getAll(),
});
```

**Pattern 2: User-specific data**
```typescript
const { user } = useAuth();
const { data: userData, loading } = useDataWithCache({
  cacheKey: `@cache_user_data_${user?.id}`,
  fetchFn: () => UserService.getData(user!.id),
});
```

**Pattern 3: Course-specific data**
```typescript
const { academicInfo } = useOnboarding();
const { data: courseData, loading } = useDataWithCache({
  cacheKey: `@cache_course_${academicInfo?.course?.id}`,
  fetchFn: () => CourseService.getData(academicInfo!.course!.id),
});
```

**Pattern 4: With error handling**
```typescript
const { data, loading, error } = useDataWithCache({
  cacheKey: '@cache_data',
  fetchFn: () => MyService.getData(),
  onError: (err) => console.error('Failed to load:', err),
});

if (error && !data) return <ErrorScreen error={error} />;
```

### What NOT to Do

❌ **Don't** create multiple hooks for same data
```typescript
// BAD - creates duplicate queries
const { data: data1 } = useDataWithCache({ cacheKey: '@cache_x', fetchFn: () => fetch1() });
const { data: data2 } = useDataWithCache({ cacheKey: '@cache_x', fetchFn: () => fetch1() });
```

❌ **Don't** use different cache keys for same data
```typescript
// BAD - cache misses
const { data } = useDataWithCache({ cacheKey: '@cache_data_v1', fetchFn });
// Later...
const { data } = useDataWithCache({ cacheKey: '@cache_data_v2', fetchFn });
```

❌ **Don't** forget to handle loading state
```typescript
// BAD - no loading indicator
return <FlatList data={data} />;

// GOOD
if (loading && !data) return <LoadingSpinner />;
return <FlatList data={data} />;
```

### Performance Checklist

- [ ] Cache key is consistent across app
- [ ] Loading state is handled
- [ ] Refresh control works
- [ ] Offline mode works (test with network off)
- [ ] Cold start is <1 second
- [ ] No duplicate queries in DevTools
- [ ] Real-time updates work (if applicable)

### Debugging Commands

**Check cache contents:**
```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';

const keys = await AsyncStorage.getAllKeys();
const cacheKeys = keys.filter(k => k.startsWith('@cache_'));
console.log('Cache keys:', cacheKeys);

// Get specific cache
const data = await AsyncStorage.getItem('@cache_home_data');
console.log('Cached data:', JSON.parse(data));
```

**Clear all cache:**
```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';

const keys = await AsyncStorage.getAllKeys();
const cacheKeys = keys.filter(k => k.startsWith('@cache_'));
await AsyncStorage.multiRemove(cacheKeys);
console.log('Cache cleared');
```

**Monitor cache hits:**
```typescript
// In use-data-with-cache.ts, add logging
console.log(`[Cache] Hit for ${cacheKey}`);
console.log(`[Cache] Miss for ${cacheKey}, fetching fresh`);
```

### Real-World Examples

**Home Screen (Already Done)**
```typescript
const { data: homeData, loading } = useDataWithCache({
  cacheKey: '@cache_home_data',
  fetchFn: () => HomeDataService.getHomeData(false),
});
```

**Bulletin Tab (Already Done)**
```typescript
const { data: announcements = [], loading } = useDataWithCache({
  cacheKey: `@cache_bulletins_${academicInfo?.course?.id}`,
  fetchFn: async () => {
    if (!academicInfo?.course?.id) return [];
    return ChannelService.getAnnouncements({ courseId: academicInfo.course.id });
  },
});
```

**Unit Dashboard (To Do)**
```typescript
const { data: units = [], loading } = useDataWithCache({
  cacheKey: `@cache_units_${courseId}`,
  fetchFn: () => UnitService.getUnits(courseId),
});
```

### Performance Metrics

**Expected times:**
- Cache hit: <50ms
- First render: <100ms
- Background sync: 500-2000ms
- Real-time update: 2-3 seconds

**If slower:**
- Check network tab for parallel queries
- Check AsyncStorage performance
- Check if cache key is correct
- Check if fetchFn is optimized

### Support

For issues:
1. Check cache key is consistent
2. Check fetchFn returns correct data
3. Check loading state is handled
4. Check refresh control works
5. Check offline mode works

See `RACE_CONDITION_FIX_SUMMARY.md` for detailed explanation.

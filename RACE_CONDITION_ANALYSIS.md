## RACE CONDITION ANALYSIS & FIX

### THE PROBLEM (Deep Investigation)

**Timeline of what happens on app startup:**

1. **App starts** → `RootLayout` mounts
2. **AuthProvider initializes** → `useEffect` subscribes to `onAuthStateChange`
3. **INITIAL_SESSION fires** → `handleAuthChange` called
4. **Inside handleAuthChange:**
   - Sets `loading = false` immediately ✅ (good)
   - BUT then runs 3 parallel async operations:
     - `storeSession()` - AsyncStorage write
     - `supabase.from('users').select()` - DB query for role
     - `runOnboardingCheck()` - Another DB query + AsyncStorage
     - `registerAndSavePushToken()` - Network call
     - `forceNotificationPermissionInline()` - After 3s delay

5. **Meanwhile, AppContent renders** → Checks `loading` (false) → Shows app
6. **Tabs layout renders** → Calls `useAuth()` → Gets user
7. **Home screen mounts** → Calls `loadHomeData()`
8. **loadHomeData triggers 3 parallel queries:**
   - `getHomeStats()` - 4 DB queries (enrollment, period, units count, files count)
   - `getRecentActivities()` - 1 DB query (announcements)
   - `getEnrolledUnits()` - 1 DB query (visible units)
   - `subscribeToHomeUpdates()` - Sets up 4 real-time subscriptions

9. **BulletinTab mounts** → Calls `fetchAnnouncements()`
   - 2 parallel queries (announcements + isClassRep check)

10. **VaultTab mounts** → Calls data loading
    - Multiple queries for files, metadata, etc.

11. **All tabs load simultaneously** → 20+ DB queries in parallel
    - Supabase connection pool gets overwhelmed
    - Network latency compounds
    - Auth context still processing background tasks
    - Result: Everything hangs for 8-10 seconds

### ROOT CAUSES

1. **No data caching** - Every screen loads fresh data on mount
2. **Parallel query explosion** - All tabs mount at once, all query simultaneously
3. **No request deduplication** - Same data fetched multiple times
4. **Blocking UI initialization** - Waiting for all data before showing anything
5. **Multiple subscriptions** - Real-time listeners set up before initial data loads
6. **Auth background tasks** - Push token registration, onboarding checks running during data load

### THE SOLUTION

**Three-layer approach:**

1. **Layer 1: Cache-First Loading** (useDataWithCache hook)
   - Load cached data immediately (unblock UI)
   - Fetch fresh data in background
   - Update UI when fresh data arrives

2. **Layer 2: Request Deduplication** (DataCache + service layer)
   - Cache all data fetches
   - Prevent duplicate queries for same data
   - Share results across components

3. **Layer 3: Lazy Loading** (Defer non-critical data)
   - Load critical data first (home stats, bulletins)
   - Load secondary data after UI is interactive
   - Load real-time subscriptions after initial data

### IMPLEMENTATION STRATEGY

✅ Already done:
- Created `data-cache.ts` - AsyncStorage persistence layer
- Created `use-data-with-cache.ts` - Cache-first loading hook
- Updated `auth-context.tsx` - Removed 8s timeout, added cache preload

🔄 Now doing:
- Apply hook to all data-loading screens
- Add request deduplication in services
- Implement lazy loading for secondary data
- Optimize subscription timing

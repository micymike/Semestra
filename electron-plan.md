# Electron Migration Plan

## Structure
```
electron-app/
├── package.json
├── vite.config.ts              # electron-vite + React
├── electron/
│   ├── main.ts                 # Main process (dialog IPC, deep links, notifications)
│   └── preload.ts              # Context bridge (electronAPI)
├── src/
│   ├── index.html
│   ├── main.tsx                # React entry
│   ├── App.tsx                 # Router + auth gate
│   ├── global.css              # CSS reset, variables, spinner, modal
│   ├── theme.ts                # Same design tokens (plain JS, no StyleSheet)
│   ├── services/
│   │   └── electron-storage.ts # localStorage wrapper
│   ├── components/
│   │   ├── AppShell.tsx        # Ported sidebar nav (React Router)
│   │   └── WindowsFilePicker.ts
│   ├── screens/                # All 14 screens (RN components → HTML)
│   │   ├── LoginScreen.tsx
│   │   └── ... (13 more)
│   └── contexts/
│       └── AuthContext.tsx      # Ported, OAuth via window.open + deep link IPC
```

## Key Decisions
- **`vite-plugin-electron`** — single config for main + preload + renderer
- **`@/` alias → project root** — `@/lib/*` imports work unchanged
- **Plain JS style objects** (not CSS modules) — fastest port from StyleSheet.create
- **localStorage** replaces AsyncStorage everywhere
- **`<input type="file">` fallback** + Electron `dialog.showOpenDialog` via IPC for file picker
- **React Router** replaces sidebar navigation logic
- **`semestra://` protocol** for OAuth deep links

## Execution Order

### Phase 1: Scaffold (new files)
1. `electron-app/package.json` + install deps (Vite, React, Electron, vite-plugin-electron)
2. `electron-app/vite.config.ts` + tsconfig files
3. `electron/electron/main.ts` + `preload.ts`
4. `electron-app/src/index.html` + `main.tsx`
5. Verify blank window launches

### Phase 2: Adapt lib/ (modify existing files)
6. `lib/supabase-client.ts` — storage adapter pattern for AsyncStorage→localStorage
7. `lib/storage.ts` — replace AsyncStorage with localStorage
8. `lib/data-cache.ts` — same
9. `lib/reset-service.ts` — same
10. `lib/platform-utils.ts` — replace Platform.OS with Electron detection

### Phase 3: Core UI (ported from windows-app)
11. `theme.ts` + `global.css`
12. `electron-storage.ts`
13. `AuthContext.tsx` (fix OAuth, remove `require('react-native')`)
14. `AppShell.tsx` (sidebar nav → React Router links)
15. `App.tsx` (router, auth gate, network context)

### Phase 4: Screens (RN→HTML conversion batch)
16. **Simple**: `LoginScreen`, `SettingsScreen`, `CourseChangeScreen`, `SearchScreen`
17. **Lists**: `UnitsScreen`, `UnitDetailScreen`, `BulletinScreen`, `CommonsScreen`, `ExploreScreen`
18. **Features**: `HomeScreen` (Animated→CSS), `VaultScreen` (file picker), `AITutorScreen`
19. **Interactive**: `FlashcardsScreen`, `ExamPrepScreen`, `PollsScreen`, `AdminScreen`

## RN→Web Component Map
| RN | Web |
|---|---|
| `<View>` | `<div>` |
| `<Text>` | `<span>` / `<p>` |
| `<Pressable>` | `<button>` / `<div onClick>` |
| `<ScrollView>` | `<div style="overflow:auto">` |
| `<TextInput>` | `<input>` / `<textarea>` |
| `<Modal>` | `<dialog>` / portal overlay |
| `<ActivityIndicator>` | CSS spinner `<span>` |
| `Animated.*` | CSS `transition` / `animation` |
| `Dimensions` | `window.innerWidth` |
| `StyleSheet.create` | Plain JS object |
| `Alert.alert` | `window.alert()` / custom modal |
| `RefreshControl` | Remove (not needed) |
| `Share.share` | `navigator.share()` |
| `Linking.openURL` | `window.open()` |
| `Platform.OS` | `electronAPI.platform` |
| `AppState` | `visibilitychange` event |
| `AsyncStorage` | `localStorage` |

## Verification
```bash
cd electron-app
npx tsc --noEmit
npm run dev            # or npm run electron
```

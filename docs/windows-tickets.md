# Semestra Windows (Electron) — Gap Analysis & Tickets

## Current State

The Electron app (`electron-app/`) is a **standalone React+Vite+Electron** app — NOT a wrapper of the Expo mobile app. It has 16 screens already ported using plain HTML/CSS/JS (React Router, not Expo Router).

### What EXISTS in Electron ✅
| Screen | Lines | Status |
|--------|-------|--------|
| Login/Auth (email + Google OAuth) | 342 | Working |
| Home Dashboard | 242 | Working |
| Units Listing | 381 | Working |
| Unit Detail (Bulletin + Vault tabs) | 46 | Working (delegates to child screens) |
| Bulletin/Announcements | 186 | Working |
| Vault (upload, download, AI chat, categories, star, pin) | 2403 | **Very complete** |
| AI Tutor (chat with /thinking /agents /human modes) | 131 | Basic — no attachments, no @ mentions |
| Flashcards (generate + study) | 141 | Basic |
| Exam Prep | 215 | Working |
| Settings (join course, AI persona, cache, sign out) | 149 | Basic — no semester lifecycle |
| Admin | 155 | Basic |
| Course Change | 116 | Working |
| Explore Courses | 81 | Basic |
| Search | 89 | Basic |
| Commons | 133 | Working |
| Polls | 144 | Working |
| AppShell (sidebar nav) | — | Working |
| Auth Context | — | Working |
| Electron main/preload | — | Working (file dialog, notifications, OAuth) |
| Shims (6 files replacing RN/Expo) | — | Working |

### What's MISSING in Electron ❌ (vs Mobile)

---

## PHASE 1 — Core Parity (Must Have for Launch)

### Ticket 1: Class Creation Flow
**Priority:** Critical
**Mobile equivalent:** `role-selection-screen.tsx` + `class-creation-screen.tsx`

The Electron app has NO way to create a class or join as a class rep. Users can only join via invite code in Settings.

**Tasks:**
- [ ] Create `ClassCreationScreen.tsx` — multi-step wizard (Course → Year → Semester → Intake → Units)
- [ ] Create `RoleSelectionScreen.tsx` — Student vs Class Rep picker
- [ ] Add invite code generation + display for class reps
- [ ] Add to navigation (from Home when no course is enrolled, or from Settings)
- [ ] Wire up to `InviteCodeService` and `semester-archive-service`

---

### Ticket 2: Semester Lifecycle Management
**Priority:** Critical
**Mobile equivalent:** Part of `settings.tsx` (class rep controls)

Settings screen has no semester controls. Class reps can't create, archive, or end semesters from Windows.

**Tasks:**
- [ ] Add semester status display to Settings (Active/Holiday indicator)
- [ ] Add "Create New Semester" button (class reps only)
- [ ] Add "End Current Semester" button (archive without creating new)
- [ ] Add archived semester list (tap to view read-only)
- [ ] Wire up to `semester-archive-service`

---

### Ticket 3: Unit Creation
**Priority:** High
**Mobile equivalent:** `create-unit.tsx` + `create-unit-modal.tsx`

No way to create units from the desktop app.

**Tasks:**
- [ ] Create `CreateUnitScreen.tsx` — form with unit code + name
- [ ] Add to Unit Detail or Units screen (class rep only)
- [ ] Wire up to `units.ts` service
- [ ] Add class rep permission check

---

### Ticket 4: Import Units (AI Timetable)
**Priority:** High
**Mobile equivalent:** `import-units.tsx` + `timetable-ai-service.ts`

Mobile has AI-powered timetable photo import. Desktop should support image paste/drop + AI extraction.

**Tasks:**
- [ ] Create `ImportUnitsScreen.tsx` — image drop/paste zone
- [ ] Wire up to `timetable-ai-service.ts` (AI vision extraction)
- [ ] Add review step (edit extracted units before creation)
- [ ] Add batch creation
- [ ] Use Electron file dialog for image selection (already in preload.ts)

---

### Ticket 5: Enhanced AI Tutor
**Priority:** High
**Mobile equivalent:** `ai-tutor-modal.tsx` (very feature-rich)

Current Electron AI Tutor is basic (131 lines). Mobile version has image attachments, document attachments, @ file mentions, context-aware responses, quick prompts, PDF processing panel.

**Tasks:**
- [ ] Add image attachment (drag-drop or file picker → base64 → vision API)
- [ ] Add document attachment (PDF/DOCX → backend extraction → context injection)
- [ ] Add @ file mentions (type @ → file search → inject content into prompt)
- [ ] Add academic context loading (current period, enrolled units, announcements)
- [ ] Add vault context (RAG search over uploaded documents)
- [ ] Add quick prompts (Deadlines, Summarise, Exam tips, etc.)
- [ ] Add AI modes display (Normal/Thinking/Agents/Human) with better UX
- [ ] Add typing indicator animation
- [ ] Add markdown rendering for AI responses

---

### Ticket 6: Push Notifications
**Priority:** High
**Mobile equivalent:** `notification-service.ts` + `push-notification-service.ts` + `expo-push-service.ts`

Electron uses basic `Notification` API via IPC. No push notification registration with the backend — users won't receive document upload or announcement notifications.

**Tasks:**
- [ ] Register device token with backend on login (use Electron's notification permission)
- [ ] Store notification preferences in Supabase
- [ ] Handle notification click → navigate to relevant screen
- [ ] Add notification badge count in sidebar
- [ ] Handle foreground notifications

---

## PHASE 2 — Feature Parity

### Ticket 7: Real-time Data Subscriptions
**Priority:** Medium
**Mobile equivalent:** Supase channel subscriptions in `home-data-service.ts`

Electron screens do static fetches. Mobile gets real-time updates when announcements are posted or files are uploaded.

**Tasks:**
- [ ] Add Supabase channel subscriptions to HomeScreen (announcements, files)
- [ ] Add real-time subscription to BulletinScreen
- [ ] Add real-time subscription to VaultScreen
- [ ] Update UI reactively when data changes

---

### Ticket 8: Cache-First Data Loading
**Priority:** Medium
**Mobile equivalent:** `useDataWithCache` hook + `data-cache.ts`

Electron screens fetch fresh data on every mount. Mobile loads from cache first, then refreshes in background.

**Tasks:**
- [ ] Create `useElectronCache` hook (localStorage-based, like mobile's AsyncStorage)
- [ ] Apply to HomeScreen, UnitsScreen, BulletinScreen, VaultScreen
- [ ] Add pull-to-refresh equivalent (manual refresh button or keyboard shortcut)

---

### Ticket 9: Global Search Enhancement
**Priority:** Medium
**Mobile equivalent:** `global-search-modal.tsx` + `global-search-bar.tsx`

Current search is 89 lines — basic input with no results. Mobile has full-text search across bulletins, resources, and discussions.

**Tasks:**
- [ ] Add search results with categories (Bulletins, Resources, Discussions)
- [ ] Add search by title, description, content
- [ ] Add keyboard shortcut (Ctrl+K) to open search
- [ ] Add recent searches
- [ ] Wire up to Supabase full-text search

---

### Ticket 10: Class Members & Rep Management
**Priority:** Medium
**Mobile equivalent:** `ClassRepManagement.tsx` + `class-members-modal.tsx` + `InviteCodesDisplay.tsx`

Class reps can't manage members or view invite codes from desktop.

**Tasks:**
- [ ] Add "Class Members" view to Settings (class reps only)
- [ ] Add "Manage Class Reps" to Admin (super admin only)
- [ ] Add invite code display with copy-to-clipboard
- [ ] Add student removal (class reps)

---

### Ticket 11: File Versioning & Metadata
**Priority:** Medium
**Mobile equivalent:** `file-versioning.ts`

No file version tracking in Electron.

**Tasks:**
- [ ] Show version history for uploaded files
- [ ] Allow uploading new versions of existing files
- [ ] Show version diff (if applicable)

---

### Ticket 12: Notes Organizer
**Priority:** Low
**Mobile equivalent:** `notes/notes-organizer.tsx`

Study Hub has Notes Organizer on mobile — not on desktop.

**Tasks:**
- [ ] Create `NotesOrganizer.tsx` — local file organization
- [ ] Add to Study Hub section
- [ ] Support creating, editing, organizing local notes

---

## PHASE 3 — Polish & Platform-Specific

### Ticket 13: Keyboard Shortcuts
**Priority:** Medium
**Desktop-specific**

Desktop apps should have keyboard shortcuts for power users.

**Tasks:**
- [ ] Ctrl+K — Global search
- [ ] Ctrl+N — New unit (class rep)
- [ ] Ctrl+U — Upload file
- [ ] Ctrl+/ — AI Tutor focus
- [ ] Ctrl+, — Settings
- [ ] Escape — Close modals / go back
- [ ] 1-4 — Switch sidebar sections

---

### Ticket 14: System Tray & Background
**Priority:** Low
**Desktop-specific**

**Tasks:**
- [ ] Minimize to system tray instead of closing
- [ ] Tray icon with context menu (Show, Quit)
- [ ] Background notification polling
- [ ] Auto-start option

---

### Ticket 15: Auto-Update
**Priority:** Low
**Desktop-specific**

**Tasks:**
- [ ] Add `electron-updater` for auto-updates
- [ ] Check for updates on launch
- [ ] Download and prompt to install
- [ ] Show update progress

---

### Ticket 16: Onboarding Tour
**Priority:** Low
**Mobile equivalent:** `whats-new-tour.tsx`

**Tasks:**
- [ ] Create desktop onboarding flow (first launch)
- [ ] Highlight key features
- [ ] Mark as complete in localStorage

---

### Ticket 17: Deep Linking
**Priority:** Low
**Mobile equivalent:** `invite-link-handler.ts`

Electron main.ts has `semestra://` protocol registered but not fully wired.

**Tasks:**
- [ ] Handle `semestra://invite/CODE` deep links → auto-join class
- [ ] Handle `semestra://unit/ID` → open unit detail
- [ ] Handle `semestra://announcement/ID` → open announcement

---

### Ticket 18: Notification Tap Navigation
**Priority:** Low
**Mobile equivalent:** Deep link handling in notification tap

**Tasks:**
- [ ] Notification click → navigate to relevant screen
- [ ] Map notification types to routes (announcement → bulletin, document → vault, etc.)

---

## Dependency Graph

```
Phase 1 (Core Parity):
  Ticket 1 (Class Creation) → Ticket 2 (Semester Lifecycle) → Ticket 3 (Unit Creation)
  Ticket 4 (Import Units) → depends on Ticket 3
  Ticket 5 (AI Tutor) → independent
  Ticket 6 (Notifications) → independent

Phase 2 (Feature Parity):
  Ticket 7 (Real-time) → independent
  Ticket 8 (Cache) → independent
  Ticket 9 (Search) → independent
  Ticket 10 (Members) → depends on Ticket 1
  Ticket 11 (Versioning) → independent
  Ticket 12 (Notes) → independent

Phase 3 (Polish):
  Ticket 13-18 → all independent, can be done in any order
```

## Effort Estimate

| Phase | Tickets | Estimated Days |
|-------|---------|---------------|
| Phase 1 — Core Parity | 6 tickets | 5-7 days |
| Phase 2 — Feature Parity | 6 tickets | 4-5 days |
| Phase 3 — Polish | 6 tickets | 3-4 days |
| **Total** | **18 tickets** | **12-16 days** |

## Notes

- The Electron app is a **separate codebase** from the mobile app — it shares `lib/` services but NOT components
- All screens use plain HTML/CSS (React.CSSProperties), not React Native StyleSheet
- The VaultScreen (2403 lines) is the most complete screen — it already has upload, download, AI chat, categories, starring, pinning
- The Electron main process already handles file dialogs and basic notifications via IPC
- Shims in `electron-app/src/services/shims/` replace RN/Expo modules for web/Electron
- The `@/` alias in vite.config.ts points to the parent directory (shares `lib/` from mobile)

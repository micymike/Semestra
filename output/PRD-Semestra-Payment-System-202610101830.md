# PRD — Semestra Payment System & Feature Tier Gating

| Field | Value |
|-------|-------|
| **Document Type** | Product Requirements Document (PRD) |
| **Feature** | In-App Subscriptions, Feature Gating, Monetization |
| **Payment Provider** | Google Play Billing (Android) |
| **Backend** | Supabase (entitlements) + NestJS (purchase verification) |
| **Status** | Draft — Pending Mkuu Review |
| **Date** | October 10, 2026 |
| **Author** | Vilya + Mkuu |

---

## 1. Background & Problem Statement

### 1.1 Current State

Semestra has **zero payment infrastructure**. The codebase contains:

- **Marketing copy** referencing "Free / Pro / Premium" plans in two guest chat responses (`ai-tutor.tsx` line 64, `ai-tutor-modal.tsx` line 44) — but no enforcement behind them
- **One dead code prop**: `showPremiumFeatures?: boolean` in `notes-organizer.tsx` (declared, never read, never passed by caller)
- **One stale SQL comment**: `20260627_create_student_flashcards.sql` mentions "GO & Premium users" but no tier column exists
- **Internal AI cost tracking**: `model-pricing.ts` estimates provider costs for the admin dashboard — this is cost accounting, not user billing

No payment SDK is installed. No backend endpoints exist. No database tables for subscriptions. No gating logic. No paywall UI.

### 1.2 Problem

The app is fully free with no monetization. AI provider costs (Azure, Google, Groq) scale with usage but revenue is zero. The marketing copy promises tiers that don't exist, which is misleading to users.

### 1.3 Goal

Implement a feature-based subscription system using Google Play Billing that:
1. Maps every feature to a tier (Free / Pro / Premium)
2. Enforces limits on the free tier to create natural upgrade pressure
3. Handles purchases, verification, and entitlement management
4. Gates features cleanly without degrading the user experience

---

## 2. Complete Feature Inventory

Every feature that exists in the running codebase today.

### 2.1 Tab 1 — Home (`app/(tabs)/index.tsx`)

| # | Feature | Description |
|---|---------|-------------|
| F1 | Dashboard | Notifications, deadlines, quick actions |
| F2 | Vault AI Chat | Query personal notes with streaming AI |
| F3 | File Upload | Upload PDF/DOCX to R2/Backblaze cloud storage |
| F4 | Feature Announcements | Banner for new features |

### 2.2 Tab 2 — Class Management (`app/(tabs)/unit-dashboard.tsx`)

| # | Feature | Description |
|---|---------|-------------|
| F5 | Class/Unit Creation | Create classes and academic units |
| F6 | Invite Codes | Class rep invites students via codes |
| F7 | Role Selection | Student / class rep / lecturer roles |
| F8 | Student Join | Join a class with an invite code |
| F9 | Semester Archive | Archive and restore semesters |
| F10 | Course Change | Request course changes |

### 2.3 Tab 3 — Study Hub (`app/(tabs)/ai-tools.tsx`)

| # | Feature | Description |
|---|---------|-------------|
| F11 | Note Upload | Upload PDF/DOCX notes from device |
| F12 | Note Organization | Folders, tags, labels, full-text search |
| F13 | Note Cloud Sync | Cross-device sync via Supabase `organized_notes` table |
| F14 | Note Quiz | Generate quiz questions from note content |
| F15 | Note Summary | AI-generated summary of a single note |
| F16 | Flashcard Generation | AI-generated flashcards from documents |
| F17 | Flashcard Studying | SM-2 spaced repetition with grade buttons |
| F18 | Cram Mode | Study all / due / forgotten cards intensively |
| F19 | Summary Generator | AI summary from any source document |
| F20 | Notes Summary Generator | AI summary across multiple notes |
| F21 | Exam Simulator | AI-generated mock exams with scoring |
| F22 | Practice Session | AI-generated MCQs with LaTeX rendering |

### 2.4 Tab 4 — AI Tutor (`app/(tabs)/ai-tutor.tsx`)

| # | Feature | Description |
|---|---------|-------------|
| F23 | AI Chat — Normal Mode | Standard AI tutor with intent classification |
| F24 | AI Chat — Deep Thinking | Step-by-step reasoning and analysis mode |
| F25 | AI Chat — Guided Learning | 6-phase flow: plan, diagnose, teach, practice, assess, summary |
| F26 | AI Chat — Essay Writer | Streaming essays up to 12 pages, PDF export, collaboration canvas |
| F27 | AI Chat — Human-like | Natural conversational mode |
| F28 | File Attachments | Attach up to 5 PDF/DOCX files with text extraction |
| F29 | Image Attachments | Send images to AI (vision mode) |
| F30 | Conversation History | Persistent Supabase-backed chat history |
| F31 | @-mention Files | Reference uploaded files in chat messages |
| F32 | YouTube Suggestions | AI suggests relevant YouTube videos |
| F33 | Web Notes Panel | Side-by-side notes browser (web only) |
| F34 | LaTeX Rendering | Mathematical notation in AI responses |
| F35 | Crisis Intervention | Mental health support messages |

### 2.5 Tab 5 — Account (`app/(tabs)/settings.tsx`)

| # | Feature | Description |
|---|---------|-------------|
| F36 | Admin Panel | Cost dashboard, user management |
| F37 | Class Rep Management | Manage class representatives |
| F38 | Profile Editing | User profile and settings |

### 2.6 Standalone Screens

| # | Feature | File | Description |
|---|---------|------|-------------|
| F39 | All Notes Viewer | `all-notes.tsx` | Full note viewer with quiz/summary/study actions |
| F40 | Exam Simulator Screen | `exam-simulator.tsx` | Mock exam interface |
| F41 | Explore Courses | `explore-courses.tsx` | Browse open courses (MIT, CS50, etc.) |
| F42 | Study Planner | `planner.tsx` | AI weekly plans, agent chat, reminders |
| F43 | Podcast | `podcast.tsx` | Text-to-speech audio episodes from notes |
| F44 | Progress Tracking | `progress.tsx` | Streaks, time studied, cards, weekly chart |
| F45 | Study Timer | `study-timer.tsx` | Pomodoro timer (25/5/15 min cycles) |
| F46 | AI Usage Dashboard | `ai-usage-dashboard.tsx` | Admin AI cost tracking |

### 2.7 Cross-Cutting

| # | Feature | Description |
|---|---------|-------------|
| F47 | Ads | House/direct-sold, backend-driven from Supabase |
| F48 | Push Notifications | Expo push notifications |
| F49 | Offline Mode | Offline support with modal |
| F50 | Gamification | Streaks, progress bars, feedback toasts |
| F51 | Goal Tracking | Daily goals, streak tracking |

---

## 3. Tier Mapping — Free / Pro / Premium

### 3.1 FREE Tier

**Philosophy:** Generous enough to hook students and demonstrate value. Limits create natural upgrade pressure at the points where users get the most value.

| Feature | Access | Limit | Rationale |
|---------|--------|-------|-----------|
| F1 Dashboard | Full | Unlimited | Core value prop — let them see what they're missing |
| F2 Vault AI Chat | Limited | 5 queries/day | AI cost — taste it, don't live on it |
| F3 File Upload | Full | Unlimited | File-first is the hook |
| F4 Feature Announcements | Full | Unlimited | — |
| F5 Class/Unit Creation | Limited | View only | Can't create classes — class rep is Pro |
| F6 Invite Codes | None | — | Class rep feature |
| F7 Role Selection | Full | Student role | Can join as student |
| F8 Student Join | Full | Unlimited | Network effect |
| F9 Semester Archive | Full | Unlimited | — |
| F10 Course Change | Full | Unlimited | — |
| F11 Note Upload | Full | Unlimited | File-first hook |
| F12 Note Organization | Full | Unlimited | Local only (no cloud sync) |
| F13 Note Cloud Sync | None | — | Biggest upgrade lever — Pro only |
| F14 Note Quiz | Full | Unlimited | Core study tool |
| F15 Note Summary | Limited | 5 summaries/day | AI cost |
| F16 Flashcard Generation | Limited | 3 decks/month | Creates upgrade pressure |
| F17 Flashcard Studying | Full | Unlimited | Once decks exist, studying is cheap |
| F18 Cram Mode | Full | Unlimited | — |
| F19 Summary Generator | Limited | 5/day | AI cost |
| F20 Notes Summary Generator | Limited | 3/day | Higher AI cost (multi-note) |
| F21 Exam Simulator | None | — | High AI cost — Pro only |
| F22 Practice Session | Full | Unlimited | Core study tool |
| F23 AI Chat Normal | Limited | 20 messages/day | Enough to taste, not enough to live on |
| F24 AI Chat Deep Thinking | None | — | Pro feature |
| F25 AI Chat Guided Learning | None | — | Pro feature |
| F26 AI Chat Essay Writer | None | — | Premium feature |
| F27 AI Chat Human-like | None | — | Pro feature |
| F28 File Attachments | Limited | 1 file per message | Multi-file is Pro |
| F29 Image Attachments | Limited | 5 per day | Vision costs more |
| F30 Conversation History | Limited | 7-day retention | Enough to be useful, creates upgrade pressure |
| F31 @-mention Files | Full | Unlimited | — |
| F32 YouTube Suggestions | Full | Unlimited | No AI cost (YouTube API) |
| F33 Web Notes Panel | Full | Unlimited | — |
| F34 LaTeX Rendering | Full | Unlimited | — |
| F35 Crisis Intervention | Full | Unlimited | Safety feature — always free |
| F36 Admin Panel | Full | Unlimited | Admin only (role-based) |
| F37 Class Rep Management | None | — | Pro feature |
| F38 Profile Editing | Full | Unlimited | — |
| F39 All Notes Viewer | Full | Unlimited | — |
| F40 Exam Simulator Screen | None | — | Pro only |
| F41 Explore Courses | Full | Unlimited | Just external links |
| F42 Study Planner | None | — | AI-powered — Pro only |
| F43 Podcast | None | — | High compute cost — Pro only |
| F44 Progress Tracking | Full | Unlimited | Lightweight, keeps engagement |
| F45 Study Timer | Full | Unlimited | No AI cost |
| F46 AI Usage Dashboard | Full | Unlimited | Admin only |
| F47 Ads | Full | Shown | Revenue offset for free tier |
| F48 Push Notifications | Full | Unlimited | — |
| F49 Offline Mode | Full | Unlimited | — |
| F50 Gamification | Full | Unlimited | — |
| F51 Goal Tracking | Full | Unlimited | — |

### 3.2 PRO Tier

**Philosophy:** The sweet spot for most students. Removes all the annoying limits from Free, adds the core paid features, keeps the most expensive features for Premium.

| Feature | Access | Limit | Change from Free |
|---------|--------|-------|-----------------|
| Everything in Free | — | — | — |
| F2 Vault AI Chat | Full | Unlimited | Was 5/day |
| F5 Class/Unit Creation | Full | Unlimited | Was view only |
| F6 Invite Codes | Full | Unlimited | Was none |
| F13 Note Cloud Sync | Full | Unlimited | Was none — **key Pro feature** |
| F15 Note Summary | Full | Unlimited | Was 5/day |
| F16 Flashcard Generation | Full | Unlimited | Was 3/month |
| F19 Summary Generator | Full | Unlimited | Was 5/day |
| F20 Notes Summary Generator | Full | Unlimited | Was 3/day |
| F21 Exam Simulator | Full | Unlimited | Was none |
| F23 AI Chat Normal | Full | Unlimited | Was 20/day |
| F24 AI Chat Deep Thinking | Full | Unlimited | Was none |
| F25 AI Chat Guided Learning | Full | Unlimited | Was none |
| F27 AI Chat Human-like | Full | Unlimited | Was none |
| F28 File Attachments | Full | Up to 5 per message | Was 1 |
| F29 Image Attachments | Full | Unlimited | Was 5/day |
| F30 Conversation History | Full | Unlimited retention | Was 7 days |
| F37 Class Rep Management | Full | Unlimited | Was none |
| F40 Exam Simulator Screen | Full | Unlimited | Was none |
| F42 Study Planner | Full | Unlimited | Was none |
| F43 Podcast | Limited | 10 episodes/month | Was none |
| F47 Ads | None | Removed | Was shown |

### 3.3 PREMIUM Tier

**Philosophy:** Everything unlocked. For power users who want the full toolkit.

| Feature | Access | Limit | Change from Pro |
|---------|--------|-------|----------------|
| Everything in Pro | — | — | — |
| F26 AI Chat Essay Writer | Full | Unlimited | Was none — **key Premium feature** |
| F43 Podcast | Full | Unlimited | Was 10/month |
| AI Marking | Full | Unlimited | New feature — auto-grade answers |
| Weak-Topic Analysis | Full | Unlimited | New feature — identifies knowledge gaps |
| Auto-Generated Revision Plans | Full | Unlimited | New feature — AI creates targeted plans |
| Priority AI | Full | Unlimited | Faster/larger models, lower latency |

---

## 4. Limit Summary (Quick Reference)

| Limit | Free | Pro | Premium |
|-------|------|-----|---------|
| AI Tutor messages/day | 20 | Unlimited | Unlimited |
| AI Tutor modes available | Normal only | All except Essay | All |
| Vault AI Chat queries/day | 5 | Unlimited | Unlimited |
| Flashcard decks generated/month | 3 | Unlimited | Unlimited |
| Note summaries/day | 5 | Unlimited | Unlimited |
| Notes summaries/day | 3 | Unlimited | Unlimited |
| Cloud sync | No | Yes | Yes |
| Exam simulator | No | Unlimited | Unlimited |
| Essay writer | No | No | Unlimited |
| Podcast episodes/month | 0 | 10 | Unlimited |
| Study planner | No | Yes | Yes |
| Conversation history retention | 7 days | Unlimited | Unlimited |
| File attachments per message | 1 | 5 | 5 |
| Image attachments/day | 5 | Unlimited | Unlimited |
| Ads | Shown | Removed | Removed |
| Class rep capabilities | No | Yes | Yes |
| AI marking | No | No | Yes |
| Weak-topic analysis | No | No | Yes |
| Revision plans | No | No | Yes |
| Priority AI | No | No | Yes |

---

## 5. Pricing

### 5.1 Google Play Products

| Product ID | Tier | Billing Period | Price (KES) | Price (USD) |
|------------|------|----------------|-------------|-------------|
| `semestra_pro_monthly` | Pro | 1 month | 250 | ~$1.99 |
| `semestra_pro_yearly` | Pro | 12 months | 2,500 | ~$19.99 |
| `semestra_premium_monthly` | Premium | 1 month | 500 | ~$3.99 |
| `semestra_premium_yearly` | Premium | 12 months | 5,000 | ~$39.99 |

### 5.2 Pricing Rationale

- **Pro at KES 250/month** — cheaper than a coffee at Java House. Accessible to Kenyan students.
- **Yearly plans give 2 months free** — incentivize annual commitment, reduce churn.
- **Premium at KES 500/month** — double Pro for power features (essay, AI marking, priority AI).
- **Free tier is genuinely useful** — students who never pay still get value and contribute to network effects.

---

## 6. Technical Architecture

### 6.1 System Overview

The payment system has three layers:

1. **Client Layer** — Expo app with Google Play Billing SDK, entitlement hook, feature gate components, paywall modal
2. **Backend Layer** — NestJS payment module with purchase verification and Google Play webhook handler
3. **Data Layer** — Supabase tables for entitlements and usage counters with RLS policies

### 6.2 Data Model

**Table: `user_entitlements`**

| Column | Type | Description |
|--------|------|-------------|
| `user_id` | UUID (FK → auth.users) | User's Supabase auth ID |
| `plan` | ENUM ('free', 'pro', 'premium') | Current subscription tier |
| `status` | ENUM ('active', 'expired', 'cancelled', 'grace_period') | Subscription status |
| `product_id` | TEXT | Google Play product ID (e.g. `semestra_pro_monthly`) |
| `purchase_token` | TEXT | Google Play purchase token for verification |
| `current_period_end` | TIMESTAMPTZ | When the current billing period ends |
| `created_at` | TIMESTAMPTZ | Record creation time |
| `updated_at` | TIMESTAMPTZ | Last update time |

**Table: `usage_counters`**

| Column | Type | Description |
|--------|------|-------------|
| `user_id` | UUID (FK → auth.users) | User's Supabase auth ID |
| `counter_type` | TEXT | Counter key (e.g. `ai_messages`, `flashcard_decks`, `image_attachments`, `vault_queries`, `note_summaries`) |
| `count` | INTEGER | Current count for the period |
| `period_start` | DATE | Start of the counting period |
| `period_end` | DATE | End of the counting period |
| `created_at` | TIMESTAMPTZ | Record creation time |
| `updated_at` | TIMESTAMPTZ | Last update time |

### 6.3 Client Architecture

**Entitlement Hook:**

`hooks/use-entitlements.ts` — React hook that:
- Fetches the user's plan from Supabase on mount and on auth state change
- Caches the plan locally (AsyncStorage) for offline access
- Exposes `{ plan, limits, canAccess(feature), checkLimit(counter), upgrade() }` to components
- Re-fetches when a purchase completes

**Feature Gate Component:**

`components/ui/feature-gate.tsx` — Wrapper that:
- Takes a `feature` prop and optional `tier` prop
- If the user's plan doesn't include the feature, renders a paywall CTA instead of children
- If the user is over a limit, renders a "limit reached" CTA

**Paywall Modal:**

`components/ui/paywall-modal.tsx` — Modal that:
- Shows the pricing tiers
- Handles the Google Play purchase flow
- Calls the backend verification endpoint after purchase
- Updates the entitlement on success

### 6.4 Backend Architecture

**Payment Module (`backend/src/payment/`):**

- `payment.controller.ts` — POST `/payment/verify` — accepts a Google Play purchase token, verifies it with Google Play Developer API, updates `user_entitlements` in Supabase
- `payment.service.ts` — calls Google Play Developer API (androidpublisher v3) to verify purchases and subscriptions
- `webhook.controller.ts` — POST `/payment/webhook` — receives Google Play Real-time Developer Notifications (RTDN), processes subscription cancellations, expirations, and renewals

### 6.5 Purchase Flow

1. User taps "Upgrade" in the app
2. Paywall modal shows pricing tiers
3. User selects a tier and confirms
4. Google Play Billing handles the purchase dialog
5. On success, client sends the purchase token to `POST /payment/verify`
6. Backend verifies the token with Google Play Developer API
7. Backend updates `user_entitlements` in Supabase
8. Client receives confirmation and refreshes the entitlement hook
9. Feature gates update — previously locked features are now accessible

---

## 7. Implementation Plan

### Phase 1: Data Layer (Supabase)

| Step | Description |
|------|-------------|
| 1.1 | Create `user_entitlements` table with RLS policies |
| 1.2 | Create `usage_counters` table with RLS policies |
| 1.3 | Create Supabase function to check and refresh entitlements |
| 1.4 | Create Supabase function to increment usage counters |

### Phase 2: Client Entitlement System

| Step | Description |
|------|-------------|
| 2.1 | Install `expo-in-app-purchases` dependency |
| 2.2 | Create `lib/entitlement-service.ts` — fetch and cache user plan |
| 2.3 | Create `hooks/use-entitlements.ts` — React hook for entitlement checks |
| 2.4 | Create `components/ui/feature-gate.tsx` — feature gating wrapper |
| 2.5 | Create `components/ui/paywall-modal.tsx` — upgrade CTA modal |

### Phase 3: Google Play Billing

| Step | Description |
|------|-------------|
| 3.1 | Configure products in Google Play Console (4 products) |
| 3.2 | Create `lib/billing-service.ts` — purchase flow, restore purchases |
| 3.3 | Create `app/pricing.tsx` — pricing and upgrade screen |
| 3.4 | Add "Restore Purchases" to settings |

### Phase 4: Backend Verification

| Step | Description |
|------|-------------|
| 4.1 | Create `backend/src/payment/` module |
| 4.2 | Implement purchase verification with Google Play Developer API |
| 4.3 | Implement webhook handler for Google RTDN |
| 4.4 | Add entitlement update logic on verification/webhook |

### Phase 5: Feature Gating (Wire It Up)

| Step | Feature | Gate |
|------|---------|------|
| 5.1 | AI Tutor modes | Essay → Premium, Deep/Guided/Human → Pro |
| 5.2 | AI Tutor messages | 20/day free, unlimited Pro+ |
| 5.3 | Flashcard generation | 3/month free, unlimited Pro+ |
| 5.4 | Cloud sync | Pro+ only |
| 5.5 | Exam simulator | Pro+ only |
| 5.6 | Podcast | Pro+ only (10/mo Pro, unlimited Premium) |
| 5.7 | Planner | Pro+ only |
| 5.8 | File attachments | 1 free, 5 Pro+ |
| 5.9 | Conversation history | 7-day free, unlimited Pro+ |
| 5.10 | Ads | Hide for Pro+ |
| 5.11 | Vault AI chat | 5/day free, unlimited Pro+ |
| 5.12 | Class rep | Pro+ only |

### Phase 6: Pricing Screen and Paywall

| Step | Description |
|------|-------------|
| 6.1 | Build `app/pricing.tsx` — pricing screen with tier comparison |
| 6.2 | Add "Upgrade" buttons at every gated feature |
| 6.3 | Add subscription management to settings |
| 6.4 | Add "Restore Purchases" to settings |

---

## 8. Files to Create

| File | Purpose |
|------|---------|
| `supabase/migrations/20261010_create_user_entitlements.sql` | Entitlements and usage counters tables with RLS |
| `lib/entitlement-service.ts` | Fetch and cache user plan from Supabase |
| `lib/billing-service.ts` | Google Play Billing purchase flow |
| `hooks/use-entitlements.ts` | React hook for entitlement and limit checks |
| `components/ui/feature-gate.tsx` | Feature gating wrapper component |
| `components/ui/paywall-modal.tsx` | Upgrade CTA modal with purchase flow |
| `app/pricing.tsx` | Pricing and upgrade screen |
| `backend/src/payment/payment.module.ts` | NestJS payment module |
| `backend/src/payment/payment.controller.ts` | Purchase verification endpoint |
| `backend/src/payment/payment.service.ts` | Google Play API verification service |
| `backend/src/payment/webhook.controller.ts` | Google RTDN webhook handler |

## 9. Files to Modify

| File | Changes |
|------|---------|
| `app/(tabs)/ai-tutor.tsx` | Gate essay/deep/guided/human modes, limit messages/day, limit file attachments to 1 for free |
| `app/(tabs)/ai-tools.tsx` | Gate flashcard generation (3/month free), gate exam simulator |
| `app/(tabs)/settings.tsx` | Add subscription management, restore purchases, current plan display |
| `app/(tabs)/_layout.tsx` | Conditionally hide ads for Pro+ users |
| `app/(tabs)/index.tsx` | Gate vault AI chat (5/day free) |
| `components/notes/notes-organizer.tsx` | Gate cloud sync (Pro+ only), remove dead `showPremiumFeatures` prop |
| `app/podcast.tsx` | Gate podcast access (Pro+ only, 10/mo Pro, unlimited Premium) |
| `app/planner.tsx` | Gate planner access (Pro+ only) |
| `app/exam-simulator.tsx` | Gate exam simulator (Pro+ only) |
| `package.json` | Add `expo-in-app-purchases` dependency |
| `backend/src/app.module.ts` | Register PaymentModule |

---

## 10. Open Questions

These decisions need to be made before or during implementation:

| # | Question | Context |
|---|----------|---------|
| Q1 | Are the KES prices right? | KES 250/mo for Pro, KES 500/mo for Premium. Too high? Too low for the Kenyan student market? |
| Q2 | Is 20 AI messages/day enough for free? | Too restrictive and students bounce. Too generous and no one upgrades. |
| Q3 | Should Essay Writer be Pro instead of Premium? | It's the most compelling AI feature. Moving it to Pro might increase Pro conversions. |
| Q4 | How do we handle web and iOS users? | Google Play Billing only works on Android. Options: (a) Stripe for web, (b) Apple IAP for iOS, (c) web/iOS = free-only for now, (d) RevenueCat to unify all platforms. |
| Q5 | Should Pro have a 7-day free trial? | Reduces friction to upgrade. Google Play supports trial periods. |
| Q6 | Student verification discount? | Offer a discount for verified university students? |
| Q7 | Family/group plans? | Group pricing for study groups? |
| Q8 | What happens to existing users? | All existing users default to Free tier? Or grandfather them into Pro? |

---

## 11. Success Metrics

| Metric | Target | How to Measure |
|--------|--------|----------------|
| Free → Pro conversion rate | 5-10% | `user_entitlements` table — count plan changes |
| Pro → Premium conversion rate | 10-15% | `user_entitlements` table |
| Monthly recurring revenue (MRR) | Growing | Sum of active subscriptions per month |
| Free tier AI cost per user | < KES 50/month | `ai_usage_logs` — sum of `estimated_cost_kes` for free users |
| Pro tier AI cost per user | < KES 150/month | `ai_usage_logs` — sum for Pro users |
| Churn rate | < 5% monthly | `user_entitlements` — count status changes to 'cancelled' or 'expired' |
| Paywall view → purchase rate | > 15% | Paywall modal analytics |

---

## 12. Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Google Play review rejects IAP setup | Delays launch | Test with internal testing track first; follow Google's billing setup guide exactly |
| Users circumvent paywall on web | Revenue loss | Web build can check entitlements server-side; block AI calls at the backend for free users over limit |
| Subscription verification fails | User can't access paid features | Backend re-verifies on each app open; grace period for network failures |
| Free tier too generous | Low conversion | Monitor conversion rate; tighten limits if below 5% |
| Free tier too restrictive | High churn, low retention | Monitor retention; loosen limits if users bounce before hitting paywall |
| AI costs exceed subscription revenue | Negative margin | Monitor per-tier AI cost; adjust limits or increase prices if needed |

---

_Review this document and annotate any changes. Once approved, implementation begins with Phase 1 (Supabase data layer)._
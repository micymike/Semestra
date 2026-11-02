# Semestra — Payment Strategy & Feature Tier Mapping

> **Status:** Draft for review  
> **Date:** Oct 10, 2026  
> **Author:** Vilya (AI) + Mkuu  
> **Payment Provider:** Google Play Billing (Android)  
> **Backend:** Supabase (entitlements) + NestJS (purchase verification)

---

## 1. Complete Feature Inventory

Every feature that exists in the codebase today — not marketing copy, actual running code.

### Tab 1 — Home (`app/(tabs)/index.tsx`)
| # | Feature | Description |
|---|---------|-------------|
| 1 | Dashboard | Notifications, deadlines, quick actions |
| 2 | Vault AI Chat | Query your notes with streaming AI |
| 3 | File Upload | Upload PDF/DOCX to R2/Backblaze |
| 4 | Feature Announcements | Banner for new features |

### Tab 2 — Class Management (`app/(tabs)/unit-dashboard.tsx`)
| # | Feature | Description? |
|---|---------|-------------|
| 5 | Class/Unit Creation | Create classes and units |
| 6 | Invite Codes | Class rep invites students via codes |
| 7 | Role Selection | Student / class rep / lecturer |
| 8 | Student Join | Join a class with a code |
| 9 | Semester Archive | Archive/restore semesters |
| 10 | Course Change | Request course changes |

### Tab 3 — Study Hub (`app/(tabs)/ai-tools.tsx`)
| # | Feature | Description |
|---|---------|-------------|
| 11 | Note Upload | Upload PDF/DOCX notes |
| 12 | Note Organization | Folders, tags, labels, search |
| 13 | Note Cloud Sync | Cross-device sync via Supabase |
| 14 | Note Quiz | Generate quiz from note content |
| 15 | Note Summary | AI summary of note |
| 16 | Flashcard Generation | AI-generated flashcards from documents |
| 17 | Flashcard Studying | SM-2 spaced repetition, grade buttons |
| 18 | Cram Mode | Study all / due / forgotten cards |
| 19 | Summary Generator | AI summary from any source |
| 20 | Notes Summary Generator | AI summary across multiple notes |
| 21 | Exam Simulator | AI-generated mock exams |
| 22 | Practice Session | AI-generated MCQs with LaTeX |

### Tab 4 — AI Tutor (`app/(tabs-)/ai-tutor.tsx`)
| # | Feature | Description |
|---|---------|-------------|
| 23 | AI Chat (Normal) | Standard AI tutor with intent classification |
| 24 | AI Chat (Deep Thinking) | Step-by-step reasoning mode |
| 25 | AI Chat (Guided Learning) | Free-form tutor that follows the student's lead, with topic mastery tracking |
| 26 | AI Chat (Essay Writer) | Streaming essays, PDF export, collaboration canvas, up to 12 pages |
| 27 | AI Chat (Human-like) | Natural conversation mode |
| 28 | File Attachments | Up to 5 PDF/DOCX with text extraction |
| 29 | Image Attachments | Vision mode (send images to AI) |
| 30 | Conversation History | Persistent Supabase-backed chat history |
| 31 | @-mention Files | Reference uploaded files in chat |
| 32 | YouTube Suggestions | AI suggests relevant videos |
| 33 | Web Notes Panel | Side-by-side notes browser (web only) |
| 34 | LaTeX Rendering | Math notation in AI responses |
| 35 | Crisis Intervention | Mental health support messages |

### Tab 5 — Account (`app/(tabs)/settings.tsx`)
| # | Feature | Description |
|---|---------|-------------|
| 36 | Admin Panel | Cost dashboard, user management |
| 37 | Class Rep Management | Manage class reps |
| 38 | Profile Editing | User profile settings |

### Standalone Screens
| # | Feature | File | Description |
|---|---------|------|-------------|
| 39 | All Notes Viewer | `all-notes.tsx` | Full note viewer with quiz/summary/study |
| 40 | Exam Simulator Screen | `exam-simulator.tsx` | Mock exam interface |
| 41 | Explore Courses | `explore-courses.tsx` | Browse open courses (MIT, CS50, etc.) |
| 42 | Study Planner | `planner.tsx` | AI weekly plans, agent chat, reminders |
| 43 | Podcast | `podcast.tsx` | Text-to-speech audio from notes |
| 44 | Progress Tracking | `progress.tsx` | Streaks, time studied, cards, weekly chart |
| 45 | Study Timer | `study-timer.tsx` | Pomodoro (25/5/15 min cycles) |
| 46 | AI Usage Dashboard | `ai-usage-dashboard.tsx` | Admin AI cost tracking |

### Cross-Cutting
| # | Feature | Description |
|---|---------|-------------|
| 47 | Ads | House/direct-sold, backend-driven from Supabase |
| 48 | Push Notifications | Expo push notifications |
| 49 | Offline Mode | Offline support with modal |
| 50 | Gamification | Streaks, progress bars, feedback toasts |
| 51 | Goal Tracking | Daily goals, streak tracking |

---

## 2. Proposed Tier Mapping

### FREE — "Get hooked, hit limits, upgrade"

| Feature | Limit | Rationale |
|---------|-------|-----------|
| Home dashboard | Unlimited | Core value prop, let them see what they're missing |
| Notifications + deadlines | Unlimited | Essential |
| Note upload + local organization | Unlimited | File-first is the hook |
| Note quiz | Unlimited | Core study tool |
| Flashcard **studying** | Unlimited | Once decks exist, studying is cheap |
| Flashcard **generation** | 3 decks/month | Creates upgrade pressure |
| Quizzes / practice sessions | Unlimited | Core study tool |
| AI Tutor (normal mode) | 20 messages/day | Enough to taste, not enough to live on |
| AI Tutor (other modes) | NOT available | Deep thinking, guided, essay, human = paid |
| Progress tracking + gamification | Unlimited | Lightweight, keeps them engaged |
| Study timer (Pomodoro) | Unlimited | Simple, no AI cost |
| Explore courses | Unlimited | Just links to external courses |
| Class management (join/view) | Unlimited | Network effect |
| Class rep capabilities | NOT available | Paid feature |
| Cloud sync | NOT available | Local-only — biggest upgrade lever |
| Exam simulator | NOT available | High AI cost |
| Podcast | NOT available | High compute cost |
| Planner | NOT available | AI-powered, costs money |
| Essay writer | NOT available | Premium feature |
| Conversation history | 7-day retention | Enough to be useful, creates upgrade pressure |
| File attachments in AI chat | 1 file per message | Multi-file is a Pro feature |
| Image attachments | 5 per day | Vision costs more |
| Ads | SHOWN | Revenue offset for free tier |

### PRO — "The sweet spot for most students"

| Feature | Limit | Rationale |
|---------|-------|-----------|
| Everything in Free | — | — |
| Ads | REMOVED | Paying users shouldn't see ads |
| AI Tutor (all modes) | Unlimited | Except essay (Premium) |
| AI Tutor (essay mode) | NOT available | Premium feature |
| Flashcard generation | Unlimited | Core study workflow |
| Cloud sync | Unlimited | Cross-device is the main Pro value |
| Exam simulator | Unlimited | Key exam prep tool |
| Conversation history | Unlimited retention | Full memory |
| File attachments | Up to 5 per message | Multi-file support |
| Image attachments | Unlimited | Vision is useful |
| Podcast | 10 episodes/month | High compute, needs a cap |
| Planner | Unlimited | AI weekly plans |
| Class rep capabilities | Unlimited | Manage classes |
| Cram mode | Unlimited | — |

### PREMIUM — "Power users who want everything"

| Feature | Limit | Rationale |
|---------|-------|-----------|
| Everything in Pro | — | — |
| Essay Writer | Unlimited | With PDF export + collaboration canvas |
| AI marking | Unlimited | Auto-grade student answers |
| Weak-topic analysis | Unlimited | Identifies knowledge gaps |
| Auto-generated revision plans | Unlimited | AI creates targeted study plans |
| Priority AI | Unlimited | Faster/larger models, lower latency |
| Podcast | Unlimited | No cap |

---

## 3. Limit Summary (Quick Reference)

| Limit | Free | Pro | Premium |
|-------|------|-----|---------|
| AI Tutor messages/day | 20 | Unlimited | Unlimited |
| AI Tutor modes | Normal only | All except essay | All |
| Flashcard decks generated/month | 3 | Unlimited | Unlimited |
| Cloud sync | No | Yes | Yes |
| Exam simulator | No | Unlimited | Unlimited |
| Essay writer | No | No | Unlimited |
| Podcast episodes/month | 0 | 10 | Unlimited |
| Planner | No | Yes | Yes |
| Conversation history | 7 days | Unlimited | Unlimited |
| File attachments per message | 1 | 5 | 5 |
| Image attachments/day | 5 | Unlimited | Unlimited |
| Ads | Shown | Removed | Removed |
| Class rep | No | Yes | Yes |
| AI marking | No | No | Yes |
| Weak-topic analysis | No | No | Yes |
| Revision plans | No | No | Yes |
| Priority AI | No | No | Yes |

---

## 4. Technical Implementation Plan

### Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    CLIENT (Expo app)                      │
│                                                           │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │ useEntitle-  │  │ FeatureGate  │  │ PaywallModal   │  │
│  │ ments() hook │  │ <feature=    │  │ (upgrade CTA)  │  │
│  │              │  │  "essay"     │  │                │  │
│  │ plan, limits │  │  tier="pro"> │  │                │  │
│  └──────┬───────┘  └──────────────┘  └────────────────┘  │
│         │                                                 │
│  ┌──────▼───────┐  ┌──────────────┐                      │
│  │ Entitlement  │  │ Google Play  │                      │
│  │ Service      │  │ Billing      │                      │
│  │ (Supabase)   │  │ (expo-in-app-│                      │
│  │              │  │  purchases)  │                      │
│  └──────────────┘  └──────────────┘                      │
└─────────────────────────┬───────────────────────────────┘
                          │
┌─────────────────────────▼───────────────────────────────┐
│                   BACKEND (NestJS)                        │
│                                                           │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │ Payment     │  │ Webhook      │  │ Entitlement    │  │
│  │ Controller  │  │ Handler      │  │ Service        │  │
│  │ (verify     │  │ (Google RTDN │  │ (check/upgrade │  │
│  │  purchase)  │  │  → Supabase) │  │  /expire)      │  │
│  └─────────────┘  └──────────────┘  └────────────────┘  │
└─────────────────────────┬───────────────────────────────┘
                          │
┌─────────────────────────▼───────────────────────────────┐
│                  SUPABASE (Database)                      │
│                                                           │
│  ┌─────────────────────────────────────────────────┐     │
│  │  user_entitlements                               │     │
│  │  ├── user_id (FK → auth.users)                   │     │
│  │  ├── plan ('free' | 'pro' | 'premium')           │     │
│  │  ├── status ('active' | 'expired' | 'cancelled') │     │
│  │  ├── purchase_token (Google Play)                │     │
│  │  ├── product_id ('semestra_pro' | 'semestra_prem')│    │
│  │  ├── current_period_end (timestamp)              │     │
│  │  ├── created_at                                  │     │
│  │  └── updated_at                                  │     │
│  └─────────────────────────────────────────────────┘     │
│                                                           │
│  ┌─────────────────────────────────────────────────┐     │
│  │  usage_counters (for free-tier limits)           │     │
│  │  ├── user_id (FK)                                │     │
│  │  ├── counter_type ('ai_messages' | 'flashcard_   │     │
│  │  │   decks' | 'image_attachments')               │     │
│  │  ├── count                                       │     │
│  │  ├── period_start (date)                         │     │
│  │  └── period_end (date)                           │     │
│  └─────────────────────────────────────────────────┘     │
└─────────────────────────────────────────────────────────┘
```

### Implementation Steps

#### Phase 1: Data Layer (Supabase)
1. Create `user_entitlements` table with RLS
2. Create `usage_counters` table with RLS
3. Create Supabase Edge Function to check/refresh entitlements

#### Phase 2: Client Entitlement System
1. Install `expo-in-app-purchases` (or `react-native-iap`)
2. Create `lib/entitlement-service.ts` — fetches/ caches user's plan from Supabase
3. Create `hooks/use-entitlements.ts` — React hook returning `{ plan, limits, canAccess, checkFeature }`
4. Create `components/ui/feature-gate.tsx` — wrapper that shows paywall if feature not available
5. Create `components/ui/paywall-modal.tsx` — upgrade CTA modal

#### Phase 3: Google Play Billing
1. Configure products in Google Play Console:
   - `semestra_pro_monthly` — Pro monthly subscription
   - `semestra_pro_yearly` — Pro yearly subscription (discount)
   - `semestra_premium_monthly` — Premium monthly subscription
   - `semestra_premium_yearly` — Premium yearly subscription (discount)
2. Create `lib/billing-service.ts` — handles purchase flow, restore purchases
3. Create `app/pricing.tsx` — pricing/upgrade screen

#### Phase 4: Backend Verification
1. Create `backend/src/payment/` module:
   - `payment.controller.ts` — POST `/payment/verify` (verify Google purchase token)
   - `payment.service.ts` — calls Google Play Developer API to verify
   - `webhook.controller.ts` — POST `/payment/webhook` (Google RTDN)
2. On verification, update `user_entitlements` in Supabase
3. On webhook (subscription cancelled/expired), update status

#### Phase 5: Feature Gating (Wire It Up)
1. Gate AI Tutor modes (essay, deep thinking, guided → Pro+)
2. Gate flashcard generation (3/month free → unlimited Pro+)
3. Gate cloud sync (Pro+ only)
4. Gate exam simulator (Pro+ only)
5. Gate podcast (Pro+ only)
6. Gate planner (Pro+ only)
7. Gate essay writer (Premium only)
8. Gate file attachments (1 free → 5 Pro+)
9. Gate conversation history retention (7 days free → unlimited Pro+)
10. Gate ads (hide for Pro+)
11. Add usage counter checks for daily/monthly limits

#### Phase 6: Pricing Screen + Paywall
1. Create `app/pricing.tsx` — beautiful pricing screen
2. Add "Upgrade" buttons throughout the app (when hitting limits)
3. Add "Restore Purchases" in settings
4. Add subscription management in settings

---

## 5. Google Play Products

| Product ID | Tier | Billing Period | Price (KES) | Price (USD) |
|------------|------|----------------|-------------|-------------|
| `semestra_pro_monthly` | Pro | 1 month | 250 | ~$1.99 |
| `semestra_pro_yearly` | Pro | 12 months | 2,500 | ~$19.99 |
| `semestra_premium_monthly` | Premium | 1 month | 500 | ~$3.99 |
| `semestra_premium_yearly` | Premium | 12 months | 5,000 | ~$39.99 |

> **Pricing rationale:** Kenya student market. Pro monthly at KES 250 is cheaper than a coffee at Java House. Yearly gives 2 months free. Premium doubles the price for power features.

---

## 6. Files to Create/Modify

### New Files
| File | Purpose |
|------|---------|
| `supabase/migrations/20261010_create_user_entitlements.sql` | Entitlements + usage counters tables |
| `lib/entitlement-service.ts` | Fetch/cache user plan from Supabase |
| `lib/billing-service.ts` | Google Play Billing purchase flow |
| `hooks/use-entitlements.ts` | React hook for entitlement checks |
| `components/ui/feature-gate.tsx` | Feature gating wrapper component |
| `components/ui/paywall-modal.tsx` | Upgrade CTA modal |
| `app/pricing.tsx` | Pricing/upgrade screen |
| `backend/src/payment/payment.module.ts` | NestJS payment module |
| `backend/src/payment/payment.controller.ts` | Purchase verification endpoint |
| `backend/src/payment/payment.service.ts` | Google Play API verification |
| `backend/src/payment/webhook.controller.ts` | Google RTDN webhook handler |

### Files to Modify
| File | Changes |
|------|---------|
| `app/(tabs)/ai-tutor.tsx` | Gate essay/deep/guided modes, limit messages/day, limit file attachments |
| `app/(tabs)/ai-tools.tsx` | Gate flashcard generation, exam simulator |
| `app/(tabs)/settings.tsx` | Add subscription management, restore purchases |
| `app/(tabs)/_layout.tsx` | Hide ads for Pro+ users |
| `components/notes/notes-organizer.tsx` | Gate cloud sync |
| `app/podcast.tsx` | Gate podcast access |
| `app/planner.tsx` | Gate planner access |
| `app/exam-simulator.tsx` | Gate exam simulator |
| `app/(tabs)/index.tsx` | Gate vault AI chat |
| `package.json` | Add `expo-in-app-purchases` dependency |

---

## 7. Open Questions for Mkuu

1. **Pricing:** Are the KES prices right? Too high? Too low?
2. **Free AI message limit:** Is 20/day enough? Too much?
3. **Essay writer tier:** Should essay be Pro instead of Premium?
4. **Web users:** Google Play Billing only works on Android. How do we handle web/iOS users? (Options: Stripe for web, Apple IAP for iOS, or web = free-only for now)
5. **Free trial:** Should Pro have a 7-day free trial?
6. **Student verification:** Should we offer a discount for verified students?
7. **Family/group plans:** Any interest in group pricing for study groups?

---

_Review this document and mark up any changes. Once you approve, we start building._
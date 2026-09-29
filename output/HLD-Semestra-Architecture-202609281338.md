# Semestra — High-Level Design (Architecture Document)

| Field | Value |
|-------|-------|
| **Document Type** | HLD — High-Level Design |
| **Version** | 1.0.0 |
| **Date** | 2026-09-28 |
| **Status** | Active |
| **Author** | Semestra Engineering |
| **Audience** | Architecture / Engineering / Product |

---

## 1. Executive Overview

### 1.1 Purpose

Semestra is an AI-powered study companion designed for Kenyan university students. It replaces fragmented study workflows — scattered Google Drive folders, generic AI chat tabs, paper flashcards, and forgotten planners — with a single, cohesive mobile-first platform. The system provides AI tutoring, automated exam generation in Kenyan university format, intelligent note summarization with length control, flashcard generation, practice questions, class management, and progress tracking.

### 1.2 Design Goals

| Goal | Description |
|------|-------------|
| **Mobile-first** | Primary experience on Android/iOS; web and Windows as secondary targets |
| **AI-cost-efficient** | Groq (free) as primary LLM; Azure DeepSeek ($0.14/M tokens) as fallback only |
| **Offline-resilient** | Local caching via AsyncStorage; graceful degradation when network is unavailable |
| **Kenyan-context-aware** | Exam format matches Kenyan universities (Section A 30 marks + Section B 2×20 marks = 70 total, 2 hours) |
| **Real-time** | Supabase Realtime for collaborative features (study partner chat, class updates) |
| **Scalable** | Stateless backend with Redis caching; Supabase handles DB scaling, RLS for multi-tenant isolation |

### 1.3 Production Endpoints

| Domain | Purpose |
|--------|---------|
| `api.semestra.co.ke` | NestJS backend API |
| `app.semestra.co.ke` | Expo web app (PWA) |
| `semestra.co.ke` | Marketing site (nginx static) |

---

## 2. System Architecture

### 2.1 Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                              │
│                                                                   │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐    │
│  │  Android  │  │   iOS    │  │   Web    │  │   Windows    │    │
│  │  (Expo)   │  │  (Expo)  │  │  (PWA)   │  │  (RNW)       │    │
│  └─────┬─────┘  └─────┬────┘  └─────┬────┘  └──────┬───────┘    │
│        └──────────────┴─────────────┴──────────────┘            │
│                           │                                      │
│              Expo Router / React Native 0.81                     │
│              Supabase JS SDK (Auth + Realtime)                   │
└───────────────────────────┼──────────────────────────────────────┘
                            │
                    ┌───────┴───────┐
                    │   HTTPS/REST  │
                    └───────┬───────┘
                            │
┌───────────────────────────┼──────────────────────────────────────┐
│                    BACKEND LAYER                                   │
│                    (NestJS :3001)                                  │
│                                                                     │
│  ┌─────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌─────────┐ │
│  │   AI    │ │  Exam    │ │ Summary  │ │Flashcard │ │Practice │ │
│  │ Gateway │ │ Simulator│ │ Service  │ │ Service  │ │ Service │ │
│  └────┬────┘ └──────────┘ └──────────┘ └──────────┘ └─────────┘ │
│       │                                                            │
│  ┌─────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐             │
│  │  File   │ │Embedding │ │ Storage  │ │ Supabase │             │
│  │Extract. │ │ Service  │ │ (R2/S3)  │ │ Service  │             │
│  └─────────┘ └──────────┘ └──────────┘ └──────────┘             │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │                    Redis Cache (6379)                       │  │
│  │          AI response cache · Rate limiting · Sessions       │  │
│  └─────────────────────────────────────────────────────────────┘  │
└───────────────────────────┬───────────────────────────────────────┘
                            │
┌───────────────────────────┼───────────────────────────────────────┐
│                   DATA & INFRASTRUCTURE LAYER                      │
│                                                                     │
│  ┌──────────────────┐  ┌──────────────┐  ┌───────────────────┐   │
│  │    Supabase      │  │ Cloudflare   │  │   AI Providers    │   │
│  │   (PostgreSQL)   │  │      R2      │  │                   │   │
│  │                  │  │  (S3-compat) │  │  Groq (primary)   │   │
│  │  · Auth          │  │  File storage│  │  Azure (fallback)  │   │
│  │  · RLS policies  │  │              │  │  Azure Vision     │   │
│  │  · Realtime      │  │              │  │  Azure Embeddings │   │
│  │  · 37 migrations │  │              │  │                   │   │
│  └──────────────────┘  └──────────────┘  └───────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 Architectural Patterns

| Pattern | Implementation |
|---------|---------------|
| **Client-Server** | REST API over HTTPS; Supabase JS SDK for auth/realtime direct from client |
| **BFF (Backend-for-Frontend)** | NestJS acts as AI orchestration, file processing, and caching layer — not a full BFF, but handles heavy operations the client can't do |
| **Provider Fallback** | Groq → Azure for all AI calls; automatic failover with partial-stream detection |
| **Cache-Aside** | Redis caches AI responses keyed by content hash + action; TTL-based invalidation |
| **Event-Driven (light)** | Supabase Realtime for study partner chat and class updates; push notifications via Expo |
| **Multi-tenant via RLS** | Row-Level Security policies in PostgreSQL enforce data isolation per user/class |
| **Hybrid Storage** | AsyncStorage (client) + Supabase (cloud) with fallback chain for notes |

---

## 3. Technology Stack

### 3.1 Frontend

| Component | Technology | Version |
|-----------|-----------|---------|
| Framework | React Native (Expo) | Expo 54, RN 0.81.5, React 19.1.0 |
| Navigation | Expo Router | ~6.0.23 |
| Language | TypeScript | ~5.9.2 |
| Backend/Auth Client | Supabase JS SDK | ^2.97.0 |
| Storage Client | AWS S3 SDK + Backblaze B2 | ^3.1007.0 |
| Package Manager | pnpm | 12.3.4 |
| Key Expo Modules | notifications, document-picker, file-system, linear-gradient, haptics, image-picker, screen-capture, updates, web-browser | — |
| Windows Support | react-native-windows | ^0.81.20 |
| Web Target | react-native-web (single-page PWA) | ^0.21.0 |

### 3.2 Backend

| Component | Technology | Version |
|-----------|-----------|---------|
| Framework | NestJS (Express) | ^10 |
| Language | TypeScript | ^5 |
| Runtime | Node.js | >=22 |
| API Docs | Swagger | ^7 (at `/api`) |
| Rate Limiting | @nestjs/throttler | ^6.5 (60 req/min global) |
| Scheduling | @nestjs/schedule | ^6.1.3 (cron jobs for embedding) |
| Cache | ioredis + cache-manager-redis-store | Redis 7 |
| Document Parsing | pdf-parse, pdfjs-dist, mammoth, jszip | — |
| Image Processing | @napi-rs/canvas | ^1.0.8 |
| HTTP Client | axios, fetch | — |
| Validation | class-validator, class-transformer | Global ValidationPipe |

### 3.3 Infrastructure

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Database | Supabase (PostgreSQL) | Auth, data, RLS, Realtime |
| File Storage | Cloudflare R2 (S3-compatible) | Uploaded files, community materials |
| Cache | Redis 7 (AOF persistence) | AI response cache, rate limiting |
| AI — Primary | Groq (openai/gpt-oss-120b) | Text generation, streaming, free tier |
| AI — Fallback | Azure OpenAI (DeepSeek) | Text generation when Groq fails, $0.14/M tokens |
| AI — Vision | Azure GPT-4o-mini | OCR for scanned PDFs and image-based questions |
| AI — Embeddings | Azure text-embedding-3-small | Vector embeddings (384 dimensions) for semantic search |
| Email | Resend | OTP and transactional email |
| Push Notifications | Expo Notifications + FCM | Study reminders, test reminders |
| Deployment | Docker + docker-compose + systemd | Multi-stage build, auto-pull deploy on `prod` branch |
| OTA Updates | EAS Update | App updates without app store review |

---

## 4. Component Design

### 4.1 Frontend Architecture

#### App Structure

```
app/
├── _layout.tsx              # Root: AuthProvider → NetworkProvider → AppContent
├── (tabs)/
│   ├── _layout.tsx          # Tab bar: Home, Class Mgmt, Study Hub, AI Tutor, Settings
│   ├── index.tsx            # Home dashboard
│   ├── unit-dashboard.tsx   # Class management
│   ├── ai-tools.tsx         # Study Hub (tools grid + Notes/Flashcards/Study Tools)
│   ├── ai-tutor.tsx         # AI Tutor chat
│   └── settings.tsx         # Account settings
├── auth/                    # Login/Signup
├── class-management/        # Class creation, role selection
├── unit/                    # Create/import units
├── planner.tsx              # Week planner
├── ai-usage-dashboard.tsx   # Admin: AI cost + app usage analytics
└── ...
```

#### Key Contexts & Hooks

| Context/Hook | Responsibility |
|-------------|---------------|
| `AuthProvider` | Supabase auth state, user object, login/logout |
| `NetworkProvider` | Online/offline detection, shows OfflineBanner |
| `useNotificationHandler` | Push notification registration and handling |
| `useAppSession` | Tracks app usage sessions (foreground/background/heartbeat) |

#### Key Components

| Component | Location | Purpose |
|-----------|----------|---------|
| `StudyToolsPanel` | components/study-hub/ | Source selection (My Notes, Semestra, Upload, Decks) + tool actions |
| `ExamSourcePicker` | components/study-hub/ | Source picker → Exam Simulator flow |
| `NotesSummaryPicker` | components/study-hub/ | Source picker → Notes Summary flow |
| `ExamSimulator` | components/exam/ | Kenyan exam format, per-question AI (hint, explain, grade) |
| `SummaryGenerator` | components/summary/ | Quick summary (1-page, structured JSON) |
| `NotesSummaryGenerator` | components/summary/ | Multi-page summary with length control (1-8 pages) |
| `NotesOrganizer` | components/notes/ | Note management with folders, tags, upload |
| `FlashcardStudio` | components/flashcard/ | Deck management, card review, cram mode |
| `PracticeSession` | components/practice/ | AI-generated practice questions |
| `MarkdownText` | components/ | Markdown renderer with LaTeX, tables (horizontal scroll on mobile) |
| `StreakDisplay` | components/gamification/ | Daily streak and momentum tracking |

#### API Configuration

| File | Key Export | Value |
|------|-----------|-------|
| `lib/api-config.ts` | `BACKEND_URL` | `https://api.semestra.co.ke` (production) |
| `lib/supabase-client.ts` | `supabase` | Singleton Supabase client with AsyncStorage persistence |

### 4.2 Backend Architecture

#### Module Map

```
backend/src/
├── main.ts                    # Bootstrap: port 3001, CORS, Swagger, ValidationPipe
├── app.module.ts              # Root module: all 12 modules + ThrottlerGuard
├── ai/                        # AI Gateway (Groq + Azure, streaming, caching, usage tracking)
│   ├── ai-gateway.service.ts  # complete(), completeStream(), completeEssay()
│   ├── ai.controller.ts       # REST endpoints
│   └── youtube-search.service.ts
├── exam-simulator/            # Kenyan exam generation, grading, hints, explanations
├── summary/                   # Note summarization with page-length control + fallback
├── flashcard/                 # Flashcard generation via AI Gateway
├── practice/                  # Practice question generation
├── file-extraction/           # PDF/DOCX/PPTX/image text extraction + OCR
│   ├── file-extraction.service.ts
│   ├── text-extraction.service.ts   # pdf-parse, mammoth, jszip, Azure Vision
│   └── embedding-cron.service.ts   # Scheduled embedding generation
├── embedding/                 # Vector embeddings (Azure text-embedding-3-small, 384-dim)
├── storage/                   # Cloudflare R2 (S3-compatible) file storage
├── supabase/                  # Supabase client wrapper (@Global)
├── common/
│   ├── redis/                 # Redis service (graceful connection failure)
│   ├── study-content.ts       # Content selection utilities
│   └── interfaces.ts          # Shared interfaces
└── types/                     # Shared TypeScript types
```

#### AI Gateway — Core Orchestration

The `AiGatewayService` is the central AI orchestrator. All AI calls in the backend flow through it.

```
Request → Cache Check (Redis) → Groq (primary) → Azure (fallback) → Usage Log → Response
```

| Method | Purpose | Caching | Streaming |
|--------|---------|---------|-----------|
| `complete()` | Non-streaming AI call | Yes (Redis, keyed by content hash + action) | No |
| `completeStream()` | Streaming chat | No (tokens arrive incrementally) | Yes (SSE) |
| `completeEssay()` | Streaming essay generation | No | Yes (SSE) |

**Fallback Logic:**
1. Try Groq streaming → if partial data emitted, abort (don't garble output)
2. Try Azure streaming → if fails, fall through
3. Try Azure non-streaming → emit as single chunk
4. All failures throw `InternalServerErrorException`

**Usage Tracking:** Every call (including streaming) logs to `ai_usage_logs` with provider, model, tokens, latency, cost, success/failure. Streaming calls estimate tokens from text length (~4 chars/token).

#### File Extraction Pipeline

```
Upload → Magic Bytes Check → Route by Type:
  ├── PDF (%PDF-)     → pdf-parse → (fallback: pdfjs-dist → Azure Vision OCR)
  ├── DOCX (PK)       → mammoth
  ├── PPTX (PK)       → jszip (extract text from XML slides)
  ├── Image (.jpg/.png) → Azure GPT-4o-mini Vision
  └── Text (.txt/.md) → direct read
→ Extracted Text → Embedding Service (384-dim vector) → Supabase
```

#### Summary Service — Parsing & Fallback

```
Source Content → AI (JSON prompt) → safeJsonParse (escape sanitization)
  ├── Success → Return structured summary
  └── Failure → AI (plain-text prompt, no JSON) → Return markdown summary
```

**Key defenses:**
- `sanitizeJsonEscapes()`: Fixes unescaped backslashes (LaTeX `\alpha`, `\frac`)
- `safeJsonParse()`: Tries raw parse, then sanitized parse, returns null on failure
- Plain-text fallback: Second AI call asking for markdown (no JSON), with `action: 'summary_fallback'` cache key
- No raw JSON ever shown to users

### 4.3 Request Flow Examples

#### Exam Generation

```
Client (exam-source-picker) → Select source → Fetch file content if thin
  → POST /exam-simulator/generate { sourceContent, sourceTitle, ... }
    → ExamSimulatorService.generate()
      → AiGatewayService.complete() [action: 'exam_generation']
        → Redis cache check → Groq → Azure fallback
      → safeJsonParse() → Validate Kenyan format (70 marks, 2 hours)
      → Return exam questions
  → Client renders exam with per-question AI actions
```

#### Notes Summary with Page Control

```
Client (notes-summary-picker) → Select source → Fetch file content if thin
  → POST /summary/generate { sourceContent, sourceTitle, style, targetPages }
    → SummaryService.generate()
      → Calculate maxTokens from targetPages (pages × 2000 + 1024, cap 16000)
      → AiGatewayService.complete() [action: 'ai_chat']
      → parseSummaryJson() → safeJsonParse()
        ├── Success → Return { mainIdea, keyPoints, definitions, detailedSummary }
        └── Failure → generatePlainTextSummary() [action: 'summary_fallback']
                      → Return { detailedSummary: markdown text }
  → Client renders summary with MarkdownText
```

---

## 5. Data Architecture

### 5.1 Database Overview

**Engine:** PostgreSQL (via Supabase) with Row-Level Security (RLS) for multi-tenant isolation.

**37 migrations** managing schema evolution from initial setup through AI usage tracking and app sessions.

### 5.2 Core Tables

| Table | Purpose | RLS Policy |
|-------|---------|------------|
| `auth.users` | Supabase-managed auth | Built-in |
| `users` | Profile: id, email, role (student/class_rep/super_admin) | Users read own; super_admin read all |
| `organized_notes` | User notes with folders, tags, labels | Users CRUD own |
| `files` | Uploaded files: title, description, file_url, category, ownership_scope | Users read own + community |
| `flashcard_decks` / `flashcards` | AI-generated flashcard decks | Users CRUD own |
| `exam_results` | Exam attempt scores and answers | Users read own |
| `ai_usage_logs` | AI call tracking: provider, model, tokens, cost, latency | Users insert own; super_admin read all |
| `app_sessions` | App usage sessions: start, end, duration, platform | Users insert/update own; super_admin read all |
| `classes` | Class/group management | Members read; class_rep manage |
| `units` | Course units within classes | Class members read; class_rep manage |
| `class_enrollments` | User-class membership with role | Members read own |
| `invite_codes` | Class invitation codes | Class reps manage |
| `courses` | Course catalog | Public read |
| `announcements` | Class announcements | Class members read |
| `chat_messages` | Study partner chat | Participants read/send |
| `ads` | Ad configuration | Super_admin manage |
| `referrals` | Referral system | Users read own |
| `ai_user_memory` | AI tutor conversation memory per user | Users CRUD own |
| `unit_enrollments` | Unit-level enrollment | Members read own |

### 5.3 Vector Search

- **Embedding model:** Azure text-embedding-3-small, 384 dimensions
- **Storage:** Embeddings stored alongside content in Supabase
- **Search:** PostgreSQL RPC functions for similarity search (cosine distance)
- **Cron:** `EmbeddingCronService` periodically generates embeddings for new/updated content

### 5.4 Caching Strategy

| Cache | Technology | Key Pattern | TTL |
|-------|-----------|-------------|-----|
| AI responses | Redis | `{action}:{contentHash}` | Configurable per action |
| Summary results | AsyncStorage (client) | `{sourceId}_{style}_{pages}` | Persistent |
| Exam results | AsyncStorage (client) | Per exam ID | Persistent |
| Notes | AsyncStorage → Supabase fallback | `@semestra_notes` | Session |

---

## 6. AI/ML Pipeline

### 6.1 Provider Strategy

```
                    ┌─────────────┐
                    │   Request   │
                    └──────┬──────┘
                           │
                    ┌──────┴──────┐
                    │ Cache Check │ (Redis)
                    └──────┬──────┘
                     Hit?  │  Miss?
              ┌────────────┴────────────┐
              │                         │
        ┌─────┴─────┐          ┌────────┴────────┐
        │  Return   │          │  Try Groq       │ (free, fast)
        │  Cached   │          │  openai/gpt-oss │
        └───────────┘          └────────┬────────┘
                                  Fail?  │  Success?
                          ┌──────────────┴──────────────┐
                          │                             │
                    ┌─────┴─────┐               ┌───────┴───────┐
                    │ Try Azure │               │  Log Usage    │
                    │ DeepSeek  │               │  Cache Result │
                    └─────┬─────┘               │  Return       │
                          │                     └───────────────┘
                    ┌─────┴─────┐
                    │ Log Usage │
                    │ Return    │
                    └───────────┘
```

### 6.2 Feature → AI Action Mapping

| Feature | Action Key | Provider | Max Tokens | Notes |
|---------|-----------|----------|------------|-------|
| AI Chat (non-stream) | `ai_chat` | Groq → Azure | 4096 | Cached |
| AI Chat (stream) | `ai_chat_stream` | Groq → Azure | 4096 | Not cached, estimated tokens |
| Essay (stream) | `essay_stream` | Groq → Azure | 4096 | Not cached |
| Exam generation | `exam_generation` | Groq → Azure | 8192 | Kenyan format, 2-attempt retry |
| Exam grading | `exam_grading` | Groq → Azure | 2048 | Per-question |
| Exam hint | `exam_hint` | Groq → Azure | 1024 | 3-tier fallback |
| Exam explanation | `exam_explain` | Groq → Azure | 2048 | — |
| Summary | `ai_chat` | Groq → Azure | 1024-16000 | Scales with targetPages |
| Summary fallback | `summary_fallback` | Groq → Azure | 1024-16000 | Plain text, no JSON |
| Flashcards | `flashcard_generator` | Groq → Azure | 8192 | Varied card types |
| Practice | `practice_questions` | Groq → Azure | 4096 | — |
| OCR (Vision) | `ocr_vision` | Azure only | 4096 | GPT-4o-mini |
| Embeddings | `embedding` | Azure only | — | text-embedding-3-small (384-dim) |

### 6.3 Cost Model

| Provider | Cost | Usage |
|----------|------|-------|
| Groq | $0 (free tier) | All text generation (primary) |
| Azure DeepSeek | $0.14 / 1M tokens | Fallback when Groq fails |
| Azure GPT-4o-mini | Pay-per-use | OCR / image understanding |
| Azure text-embedding-3-small | Pay-per-use | Vector embeddings |

**Cost tracking:** Every AI call logs `estimated_cost_kes` to `ai_usage_logs`. Formula: `(totalTokens / 1,000,000) × rate × 150` (KES/USD conversion). Groq = $0.

---

## 7. Security

### 7.1 Authentication & Authorization

| Layer | Mechanism |
|-------|-----------|
| Client auth | Supabase Auth (JWT, AsyncStorage persistence, auto-refresh) |
| API auth | Bearer token (Supabase JWT) passed in `Authorization` header |
| Backend auth | `SupabaseService.getCurrentUser(auth)` validates JWT and returns user |
| Data access | PostgreSQL Row-Level Security (RLS) policies per table |
| Roles | `student`, `class_rep`, `super_admin` |
| Rate limiting | 60 requests / 60 seconds per IP (ThrottlerGuard) |

### 7.2 API Security

- **CORS:** Whitelist `semestra.co.ke`, `app.semestra.co.ke`, localhost (dev only)
- **Validation:** Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, `transform`
- **Body limit:** 15MB (for base64 image uploads)
- **Swagger:** Exposed at `/api` (should be restricted in production)
- **Service role key:** Used only in backend (never exposed to client)

### 7.3 File Upload Security

- **Magic bytes validation:** PDF (`%PDF-`), DOCX/PPTX (`PK`), images by extension
- **File size limit:** 50MB max
- **Upload root restriction:** Files must be within `UPLOAD_ROOT` or `ALLOWED_UPLOAD_ROOT`
- **Storage:** Cloudflare R2 with presigned URLs

---

## 8. Deployment & Infrastructure

### 8.1 Backend Deployment

```
Developer pushes to `prod` branch
        │
        ▼
systemd timer triggers deploy-pull.sh
        │
        ├── git fetch origin prod
        ├── git reset --hard (if changed)
        ├── docker compose build --no-cache app
        ├── docker compose up -d --force-recreate app
        ├── Poll health endpoint (60s timeout)
        ├── publish-web.sh (marketing site → nginx)
        └── publish-webapp.sh (Expo web → app.semestra.co.ke)
```

**Docker Configuration:**
- **Base image:** `node:22-alpine`
- **Multi-stage:** Builder (npm install + build) → Production (non-root user)
- **Production extras:** python3, yt-dlp (pip), docker-cli
- **Health check:** `node dist/health-check.js` every 30s
- **Network:** `host` mode (for Redis on localhost)
- **Redis:** Separate container, AOF persistence, bound to `127.0.0.1:6379`

### 8.2 Frontend Deployment

| Platform | Method | Target |
|----------|--------|--------|
| Android | EAS Build → Play Store | `com.semestra.app` |
| iOS | EAS Build → App Store | `com.micymike.semestra` |
| Web | `publish-webapp.sh` → nginx | `app.semestra.co.ke` |
| Windows | react-native-windows | Local build |
| OTA Updates | EAS Update | All platforms, `checkAutomatically: ON_LOAD` |

### 8.3 Environment Configuration

| Environment | File | Key Variables |
|-------------|------|---------------|
| Frontend | `.env` | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_BACKEND_URL`, R2 keys, Azure keys, Firebase/FCM |
| Backend | `backend/.env` | `PORT=3001`, Supabase URL+service key, Redis, Groq key+model, Azure keys+endpoints, R2, Resend, CORS_ORIGINS |

**Production guard:** `app.config.ts` refuses to build if `EXPO_PUBLIC_BACKEND_URL` is a private/LAN address when `EAS_BUILD_PROFILE=production`.

---

## 9. Performance & Scalability

### 9.1 Caching

| Layer | What | Where | Invalidation |
|-------|------|-------|-------------|
| AI responses | LLM completions by content hash + action | Redis | TTL-based |
| Client data | Notes, summaries, exam results | AsyncStorage | Manual / session |
| File extraction | Extracted text in `files.extracted_text` column | Supabase | Reprocess endpoint |
| Embeddings | 384-dim vectors | Supabase | Cron job for new content |

### 9.2 Optimization Strategies

| Strategy | Implementation |
|----------|---------------|
| **Groq-first** | Free, fast LLM as primary; Azure only on failure |
| **Content truncation** | Source content capped (12K-30K chars depending on feature) |
| **Lazy content fetch** | File content fetched only when needed (source.content < 200 chars) |
| **Streaming** | AI chat and essay use SSE for immediate feedback |
| **Partial-stream protection** | If Groq emits partial data then fails, don't fallback (avoid garbled output) |
| **Redis graceful degradation** | Cache misses don't block; Redis connection failure is non-fatal |
| **Mobile ScrollView fix** | `maxHeight` instead of `flex: 1` for ScrollViews inside `maxHeight` containers |

### 9.3 Known Constraints

| Constraint | Limit | Mitigation |
|-----------|-------|------------|
| Rate limit | 60 req/min per IP | ThrottlerGuard |
| File upload | 50MB | Validated at extraction |
| Body size | 15MB | NestJS JSON body limit |
| Summary pages | 1-10 | Clamped in service |
| maxTokens | 16,000 cap | Scales with page count |
| Content length | 30,000 chars | Truncated before AI call |

---

## 10. Monitoring & Observability

### 10.1 AI Usage Tracking

All AI calls (backend + frontend) log to `ai_usage_logs`:

| Field | Source |
|-------|--------|
| `user_id`, `user_email` | Supabase auth (backend) or direct (frontend) |
| `feature` | Action key (e.g., `exam_generation`, `ai_chat_stream`) |
| `provider` | `groq` or `azure` |
| `model` | Model name (e.g., `openai/gpt-oss-120b`) |
| `input_tokens`, `output_tokens`, `total_tokens` | From API response or estimated (~4 chars/token for streaming) |
| `latency_ms` | Measured from request start to completion |
| `success` | Boolean |
| `fallback_used` | True when Azure used (Groq failed) |
| `estimated_cost_kes` | Calculated from tokens × rate × 150 KES/USD |

### 10.2 App Session Tracking

`useAppSession` hook tracks app engagement:

| Event | Action |
|-------|--------|
| App foreground | Insert new `app_sessions` row with start time |
| Every 30s (heartbeat) | Update `duration_seconds` and `session_end` |
| App background/close | Final update with end time + total duration |
| AppState change | Start new session on foreground, end on background |

### 10.3 Admin Dashboard

The AI Usage Dashboard (`app/ai-usage-dashboard.tsx`, super_admin only) shows:

| Section | Metrics |
|---------|---------|
| Overview | Total requests, unique users, tokens, cost, success rate, avg latency |
| Providers | Groq vs Azure request count |
| Daily Cost | Last 7 days, cost + request count |
| Top Features | By request count + cost |
| Top Users | By AI request count + cost |
| App Usage | Total time, sessions, avg session, active today/this week |
| Daily Active Users | Last 7 days, unique users + session count |
| Users by Time | Top 15 users by total app time, with last seen |
| Admin Management | Search users, grant/revoke admin role |

### 10.4 Health Checks

| Endpoint | Purpose |
|----------|---------|
| `GET /file-extraction/health` | Backend health (used by Docker + deploy script) |
| `node dist/health-check.js` | Container health check (every 30s) |

---

## 11. Key Design Decisions

| Decision | Rationale | Trade-off |
|----------|-----------|-----------|
| **Groq primary, Azure fallback** | Groq is free and fast; Azure is paid but reliable | Slight latency on failover |
| **No MCQs in exams** | Kenyan university exams are essay/short-answer format | Reduces template complexity |
| **JSON + plain-text fallback for summaries** | JSON gives structure; plain-text ensures users never see raw JSON | Extra AI call on parse failure |
| **Redis cache for AI** | Avoid redundant LLM calls for same content | Cache invalidation complexity |
| **Supabase RLS over app-level auth** | Database-enforced security; can't be bypassed by API bugs | Harder to debug permission issues |
| **maxHeight over flex:1 on mobile** | React Native flex bug inside maxHeight containers | Less "perfect" layout but visible content |
| **App session tracking client-side** | Simpler than backend session management; works offline | May miss sessions killed before heartbeat |
| **No teachers** | Platform designed for student-to-student collaboration via class reps | Simplifies role model |
| **EAS OTA updates** | Push bug fixes without app store review delay | Requires runtime version management |

---

## 12. Future Considerations

| Area | Consideration |
|------|--------------|
| **WebSocket support** | Currently using Supabase Realtime; may need dedicated WS for heavy real-time features |
| **Queue-based AI** | Move long-running AI jobs (exam generation, bulk embeddings) to a job queue (BullMQ) |
| **Multi-region** | Currently single VPS; consider multi-region for Kenyan university coverage |
| **Cost optimization** | Monitor Groq free tier limits; may need paid Groq or alternative provider |
| **Analytics expansion** | Per-feature engagement tracking, funnel analysis, retention cohorts |
| **Offline AI** | Explore on-device models (ONNX) for basic features when offline |

---

*End of Document*
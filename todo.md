# Semestra TODO — Competitive gaps vs ChatGPT Plus & Gemini Premium

Source: quick competitive check (Nov 2026). Where we already match them
(AI tutor chat, guided study mode, quizzes + timed mocks with AI grading,
flashcards, summaries, uploads, slide/report artifacts) is not listed here.

## Big gaps

- [x] **Voice tutoring** — DONE Nov 2026: `/voice` backend
      (transcribe via Azure Speech STT + speak via Gemini voice with
      Azure fallback) + mic button in tutor composer (STT → send) +
      read-aloud button for last reply. Key chain reuses the Azure AI
      Services key when no dedicated speech key is set; live audio
      formats need one device pass.
- [x] **Deep Research** — DONE Nov 2026: `/deep-research` backend
      (sub-question planning → parallel web search → cited markdown
      report, quick/standard/deep) + Deep Research screen with history
      and source list.
- [x] **Chat with your documents (NotebookLM-style)** — DONE Nov 2026:
      `/study-docs` backend (ingest → chunk → embed → pgvector) + Study
      Documents library + grounded chat UI with excerpt citations
      (audio overviews still open — see podcast work).
- [x] **Workspace connectors (Google Drive)** — DONE Nov 2026:
      Drive connect via the existing Supabase Google login + drive scope
      (zero console changes) + Drive browser + one-tap import into the
      unit vault (Docs/Slides auto-convert). Tokens last ~1h, then one
      tap to reconnect. Gmail + Notion still open.

## Smaller gaps

- [x] **Image generation** — DONE Nov 2026: `/image` backend
      (FLUX.1-Kontext-pro via Foundry → R2 → gallery history) + Course
      Visuals screen (square/portrait/landscape + gallery). Video
      generation still open (no Veo-class model deployed).
- [x] **Diagnostic quiz hub** — DONE Nov 2026: `/diagnostic` topic
      suggester + Diagnostic screen (2 AI questions/topic, per-topic
      scores, weakest-topic drill into the exam simulator). 3D sims
      parked per scope call.
- [x] **Storage quotas** — DONE Nov 2026: 2GB free default
      (`STORAGE_QUOTA_BYTES` override), `GET /storage/quota` meter in
      Account → Plan, uploads over quota refused with 413.

## Strategic note

- Both competitors are giving students long free premium windows (up to
  12–15 months of Gemini across 140+ countries, likely including Kenya).
  Assume our students already carry premium AI — Semestra wins on structure
  (courses, units, vault, Kenyan exam formats), not raw model power.

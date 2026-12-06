# Semestra Wrap 2026 — research and product proposal

Research date: 5 December 2026. Status: proposal, not a shipped feature.

## Executive recommendation

Build a free, private-by-default, mobile-first annual story: **Your year of showing up.**

Borrow Spotify's narrative format, identity reveal, replayability, and share cards—not its visual identity or the assumption that every user has complete annual telemetry. Borrow Duolingo's inclusive celebration of effort. Semestra's differentiator is a student's learning journey across notes, practice, tutoring, and audio, with an optional short narrated recap.

Launch a selective 2026 experience using verified retained data. Start trustworthy event tracking for 2027 now. Do not delay the whole experience for a speculative AI personalization engine. Do not fabricate hours studied, exam improvements, or percentile rankings.

## 1. What the research says

### Spotify: a story about identity, not a usage dashboard

Spotify's official 2026 announcement describes returning top lists alongside Intro Track, Sound Status, Listening Place, Audio Twin, Time Machine, and new ways to inspect listening history. Its methodology article says the personalized 2026 experience covers January 1–November 15, and individual stories have different eligibility rules. Listening Receipts expose detail behind rankings. [S1, S2]

Product lessons:

- **Recognition:** familiar favorites make the report feel personally accurate.
- **Surprise:** a first moment, strongest month, or distinctive habit reveals something the user had not noticed.
- **Identity:** a memorable label is easier to share than a spreadsheet. These are playful behavioral descriptions, not psychological assessments.
- **Pacing:** reveal a fact, interpret it, then build toward a satisfying summary.
- **Selective eligibility:** show only stories the evidence supports. There is no need to show every card to every user.
- **Trust:** simple receipts explain surprising rankings without making the main experience technical.
- **Distribution:** independently shareable cards bring the story to messaging and social apps.

Spotify's 2025 experience added controls to revisit moments and change pacing; do not make Semestra's story a forced, unpausable animation. [S3]

Spotify also offered an optional two-host Wrapped AI podcast built with NotebookLM in 2024, initially in specified markets. This is a useful precedent for Semestra's existing podcast capability, not proof that narration must be part of our first release. [S4]

### Duolingo: make casual learners proud too

Duolingo's engineering retrospective reports that the top 10% of XP earners produced more than half of its 2020 Year-in-Review shares. Adding behavioral learner styles created another sharing opportunity and significantly increased share rates. The article does not give an exact percentage for that increase; do not invent one. [S5]

Its earlier launch article explains that some attractive metrics were deliberately omitted when their accuracy could not be guaranteed. The team chose a compact image share card rather than requiring friends to scroll a full report. [S6]

Implications for Semestra:

- Avoid making the best experience exclusive to students with the biggest totals.
- Celebrate returning, curiosity, consistency, and creation—not only correct answers.
- Small honest stories are better than large unreliable ones.
- A share card should work without downloading Semestra or opening a long page.
- Finish with an achievable next step, not a guilt-inducing comparison.

### What remains a hypothesis

Identity cards, a narrated recap, and campus sharing may improve Semestra retention and acquisition. Spotify and Duolingo evidence supports exploring these patterns, but does not establish a causal effect in Semestra. Validate with our own rollout and holdout cohort.

## 2. Semestra's data reality

This is a source-code and migration audit, not verification of the live database, deployment dates, actual row counts, or historical completeness. Migration filenames do not prove tracking started on those dates.

| Candidate story | Repository evidence | What we can honestly claim | Limitation |
| --- | --- | --- | --- |
| Days with Semestra | app_sessions; lib/use-app-session.ts; app/_layout.tsx | Distinct recorded visit days in the measured period | App visits are not study days. Client updates can overlap or go stale. |
| Time in Semestra | app_sessions.duration_seconds | Recorded app-session time, after validation and overlap handling | Not focus time or learning time; web visibility behavior requires testing. |
| Tutor conversations | ai_conversations and ai_messages | Retained conversations with qualifying user messages in 2026 | Empty conversations, branches, edits, and deleted history need rules. |
| Questions explored | ai_messages.role = user | Recorded student messages, labeled as messages unless question classification is reliable | A user message is not necessarily a question. Do not expose private message text. |
| Notes collection | organized_notes; lib/note-organizer-service.ts | Notes created/saved in the retained collection | Sync/import timestamps may differ from original creation; created does not mean read. |
| Podcasts created | podcasts with status ready | Retained episodes created | No listening-event history identified. Duration is estimated in AudioService; it is not listened time. |
| Topics practiced | user_topic_mastery; lib/study-session.ts | Current topic records and dated last activity | Rows are cumulative snapshots, not annual attempt history or a learning-growth time series. |
| Flashcard practice | lib/flashcard-service.ts | Owner-attributed retained local sessions | Latest 100 sessions only; local keys are not user-scoped. Lifetime review counters cannot be assigned to 2026. |
| Flashcard game results | flashcard_scores migration | Dated stored game scores, if the active client actually writes them | Validate writer, feature coverage, and differences from self-rated practice. |
| Guided study sessions | lib/study-session.ts | Owner-scoped retained guided sessions | Last 50 only; device-local history, not complete annual cloud history. |
| Focus timer | app/study-timer.tsx | Retained completed timer blocks and their recorded duration | Last 500 logs; device-local, unscoped keys; completed timer is not verified attention. |
| Exam practice | lib/exam-simulator-service.ts | Retained dated submitted practice exams | Last 50 results; local unscoped key; AI-marked practice is not official academic performance. |
| Daily streak/XP | lib/goal-tracker-service.ts; lib/gamification.ts | Some local habit evidence after ownership and year checks | All-time totals, freezes, disabled tracking, and local storage limit annual interpretation. |
| AI tool use | ai_usage_logs | Operational activity after attribution/coverage checks | Requests are not completed learning actions. Repairs, retries, background calls, and NULL users can inflate totals. |

### A significant accuracy issue

GoalTrackerService.onCardStudied increments minutesStudied by **one minute per card**. onMinutesStudied also adds minutes. Therefore this field is not a clean elapsed-time measurement and may double-count depending on call paths. **Never use it as annual hours studied.**

getLocalDateString uses an ISO date, which is UTC rather than necessarily the user's local day. Reusing that history directly for Nairobi streaks can shift late-night activity into the wrong day.

### A significant privacy issue

Some local flashcard, exam, timer, and gamification keys are not namespaced by user. Do not upload their contents into the current user's Wrap merely because that user is now signed in. Account switching and guest use can contaminate attribution. Require ownership metadata or leave uncertain history out.

### A significant access issue

The audited app_sessions and ai_usage_logs migrations expose SELECT to super admins, not normal users. Do not query these tables directly from the Wrap screen or relax their RLS broadly. Use an authenticated backend that derives identity from the bearer token and returns only the caller's sanitized aggregates. Check later migrations and deployed policies before implementation.

## 3. Product concept

**Name:** Semestra Wrap 2026.
**Promise:** Your year of showing up.
**Supporting line:** The questions, practice, and small wins that made your year yours.

The student should feel: “That really is me,” then “I did more than I realized,” then “I want to keep going.” Not: “The app ranked my intelligence.”

### Story sequence: 6–9 evidence-backed cards

All numbers below are illustrative copy, not real user results.

1. **Opening:** “2026. You kept showing up.” Include the recorded date range unobtrusively.
2. **Your rhythm:** “You came back on 38 days.” Use visit-day wording when only app sessions are available. Show study-day wording only with qualified study events.
3. **Your top subject:** “Public Communication kept calling you back.” Rank verified unit-linked study activity. Without stable unit identity, substitute a collection story rather than guessing from private chats.
4. **Your way of learning:** “You made 12 study podcasts” or “You worked through 8 recorded practice sessions.” Select the strongest supported modality.
5. **Your standout moment:** A strongest recorded month, a completed practice milestone, or a confirmed return after a break. Never infer an examination season or personal hardship.
6. **Your study signature:** An evidence-based persona with a short explanation. Omit if signals are weak.
7. **A quieter win:** A genuine smaller milestone so the report is not all leaderboard-style totals.
8. **Your share card:** Persona, up to three safe facts, year, and Semestra branding.
9. **Next chapter:** An optional, achievable 2027 goal linked to a relevant existing feature.

If a user has only four valid stories, show four. Do not pad with zero counts or invented achievements.

### Proposed personas

Use friendly behavioral descriptions, not fixed “learning styles,” personality diagnoses, or claims about how a student learns best.

| Persona | Proposed evidence | Example copy |
| --- | --- | --- |
| The Curious Explorer | Repeated qualifying activity across several stable topics | “One answer usually led to another question.” |
| The Practice Builder | Repeated completed quiz, flashcard, or exam-practice sessions | “You kept putting knowledge to the test.” |
| The Steady Builder | Active study days distributed across several weeks | “Small sessions. Real consistency.” |
| The Audio Explorer | Repeated completed podcast creation; later actual listening | “You gave your notes a voice.” Creation must not be described as listening. |
| The Note Architect | Repeated owner-attributed note organization/creation | “You gave your ideas somewhere to grow.” |
| The Comeback Story | A verified gap followed by several qualifying active days | “You returned—and started building again.” |

These are proposed rules, not research-backed psychological categories. Start with deterministic scoring, minimum sample sizes, fixed tie-breaking, and a neutral fallback. Do not assign a dominant style because of one click or one exceptionally long session. Do not create a Night Owl persona unless timestamps and time-zone attribution are reliable; never celebrate sleep deprivation.

## 4. Date coverage and eligibility

It is December 5, not December 31. Do not present a live report as a completed full calendar year.

Recommended policy:

- Ship **Wrap 2026 — your year so far** as a preview. Every snapshot has an explicit start and exclusive end timestamp.
- Target January 1, 2026–January 1, 2027 in Africa/Nairobi for the final report; store boundaries in UTC. This is a Semestra choice, not Spotify's cutoff.
- Label early-history gaps honestly in an optional details panel, for example “Based on your recorded activity from September 28.” Only use that date if coverage is actually confirmed.
- Use a single consistent reporting time zone per snapshot. International support can later use a saved user time zone.
- Finalize after a defined late-sync grace period; publish a frozen version. Corrections and verified offline additions create an explicit new version rather than silently changing old share cards.

Proposed eligibility, to validate against actual distributions:

- **Full Wrap:** at least 3 qualifying activity days and 5 meaningful attributable actions, with enough evidence for at least 4 personalized cards.
- **Mini Wrap:** some attributable activity, but insufficient history for a full report. Short, encouraging, no percentile or dominant persona.
- **Welcome experience:** no attributable history. Invite the user to create their first chapter; do not manufacture a retrospective.
- **Guest/device history:** local-only until ownership is demonstrable and the user explicitly chooses any import.

Avoid a single all-or-nothing threshold that excludes casual students. These initial thresholds are product proposals, not Spotify or Duolingo criteria.

## 5. Metric contracts

Each fact needs a definition, source, coverage interval, attribution rule, and quality status.

- **Visit days:** count distinct report-zone dates with valid owner-attributed app sessions overlapping the reporting window. A long session crossing midnight needs explicit day-allocation rules.
- **Study days:** distinct dates with a completed eligible learning event—not merely an app open or a backend generation request.
- **Completed practice sessions:** deduplicated session IDs with completion/submission evidence and in-window completion timestamps.
- **Notes created:** unique note IDs with verified original creation timestamps in-window; exclude import/sync duplicates.
- **Podcasts created:** unique ready episode IDs created in-window. If deleted episodes are not retained as events, say “episodes in your library,” not lifetime creations.
- **Top subject:** qualified activity grouped by stable unit/topic ID. Define a session's contribution once so repeated messages do not dominate the result.
- **Longest study run:** consecutive qualified study dates in the report zone, not an all-time streak counter or freeze-extended streak.
- **Completed focus blocks:** completed timer sessions, excluding breaks. Label duration as recorded timer time, not proven study attention.
- **Improvement:** only comparable assessments on the same scope, with sample thresholds and valid earlier/later observations. Current mastery snapshots and unrelated exams are insufficient.
- **Percentiles:** defer until cohort membership, consistent coverage, sample sizes, ties, bots/test exclusion, and privacy safeguards are defined. Never compute an anonymous “top 1%” from an incomplete user table.

A missing metric is **unavailable**, not zero. Choose another story. Report operational fallbacks, retries, tokens, and model costs nowhere in the user narrative.

## 6. Architecture proposal

### Phase A: 2026 historical adapter

Read authoritative cloud artifacts and sessions server-side. Add owner-verified local evidence only where safely attributable. Attach source coverage and completeness metadata to every aggregate. No full-year extrapolation from a recent sample.

### Phase B: a trustworthy event ledger

Proposed learning_events fields:

- event_id, user_id, event_type, occurred_at, received_at
- session_id, entity_id, unit_id/topic_id
- actual_duration_seconds where measured; source and source_version
- environment, origin/device identifier, attribution quality
- minimal typed metadata; no raw chat, exam answers, or document text

Useful event types: practice_session_completed, flashcard_review_completed, guided_session_completed, focus_block_completed, note_created, podcast_created, podcast_listening_progress. Add quiz/exam completion only after their writers are audited.

Idempotency keys must survive offline sync and retries. Server-generated events use server identity; client events require authenticated ownership, bounded timestamps/durations, replay protection, and validation. Distinguish inferred historical artifacts from directly measured completion events.

Do not retain raw interactions forever just for next year's marketing campaign. Agree a proportionate retention policy, aggregate where possible, and support deletion.

### Phase C: versioned snapshots

Proposed wrap_snapshots fields: user_id, year, coverage_start, coverage_end, generated_at, finalized_at, status, metrics_version, story_version, snapshot_version, sanitized_metrics, story_cards, provenance/quality metadata. Unique identity includes the snapshot version.

Processing flow:

1. Verify the bearer token and determine the owner.
2. Retrieve bounded in-window evidence.
3. Deduplicate; exclude test/dev traffic, retries, background-only operations, invalid timestamps, and unknown attribution.
4. Compute deterministic facts and eligibility.
5. Choose supported cards and persona.
6. Render template-based narrative.
7. Cache an immutable snapshot and exportable card.
8. Return a small payload; the client does not aggregate private raw history.

Proposed endpoints:

- GET /wrap/2026 — own cached snapshot or preparation status.
- POST /wrap/2026/prepare — idempotent preparation when needed.
- POST /wrap/2026/share — create an explicitly approved sanitized share artifact.
- DELETE /wrap/shares/:id — revoke a hosted share.
- POST /wrap/2026/audio — optional cached narration generation.

Do not accept a caller-supplied userId as authorization. Use the existing bearer-token verification pattern seen in backend/src/flashcard/flashcard.service.ts and backend/src/supabase/supabase.service.ts.

Precompute at launch when practical; keep a lazy cached path for new/returning users. Do not trigger large raw-log scans or multiple LLM requests every time the Home banner renders.

## 7. Smart recovery and AI boundaries

| Failure | Recovery | User experience |
| --- | --- | --- |
| A data source is absent/incomplete | Omit that metric and choose a supported card | A shorter coherent Wrap |
| One source times out | Use valid cached snapshot; do not finalize false zeros | Retryable simple preparation state if no snapshot exists |
| Persona signals are weak | Use neutral copy or skip identity card | No forced personality label |
| AI writing fails or changes facts | Use deterministic templates | Same factual story, no provider details |
| Narration fails | Keep the visual Wrap fully usable | Optional audio unavailable; main Wrap succeeds |
| Native share is unsupported | Download PNG or copy an approved link | Sharing still works |
| Offline | Display owner-bound cached snapshot | No spinner indefinitely or fake new data |

AI is optional editorial polish, never the source of truth. Pass only approved aggregates and labels. Validate numbers/entity names, enforce bounded outputs, and fall back to templates. Do not send private conversations to a model to discover embarrassing “themes.”

Optional signature feature: **Your year, in two voices**, about 45–90 seconds. Build a dedicated Wrap narration flow from approved snapshot facts. Reuse synthesis helpers, not podcastBeta's ordinary study-source summarization, daily quota, or library side effects. Cache by owner and snapshot version; keep measured audio duration separate from estimation. Narration must never delay or block visual Wrap.

## 8. Visual and interaction direction

Art direction: **The pages you turned.** Bold editorial type, layered note-paper shapes, highlights, notebook marks, and original teal/amber/lilac accents. Use Semestra's own design language; do not clone Spotify branding, logos, animations, or exact illustrations.

- Fullscreen vertical cards on phones; a centered story canvas on web/desktop.
- Large single facts; short warm lines; a clear reveal rather than dense charts.
- Tap/click next and previous, explicit pause, keyboard arrows, and a visible close button.
- Manual progression must work; auto-advance is optional and pauses on interaction.
- Screen-reader semantics, reduced-motion support, readable contrast, text scaling, and no essential audio-only information.
- Replay any card without restarting. Cache progress by owner and snapshot.
- Lightweight vector/CSS/RN animation where practical; no mandatory video download on slow connections.
- A readable static export matters more than animated export for v1.

Share layouts: 1080×1920 portrait and 1080×1080 square, with safe padding. Prioritize WhatsApp Status and chats, Instagram Stories, and image downloads; test actual devices rather than assuming every target supports the same share payload.

Preview exactly what leaves the app. Default to persona plus safe aggregates. Name, campus, subject titles, grades, private note titles, and chat excerpts are excluded unless specifically approved. Sharing is optional and must not be required to unlock a reward.

## 9. Privacy and safety

Smooth UX means hiding implementation complexity—not hiding how personal data is used. Offer a simple optional “About your Wrap” explanation with date range, metric definitions, and privacy controls.

Kenya's ODPC education guidance emphasizes transparency, lawful processing, genuine choice where consent is relied on, and protection of children's data. Have the lawful basis, profiling/AI usage, retention, sharing, cross-border processing, and child-user safeguards reviewed before launch. This proposal is not legal advice. [S7]

- Private by default, independently opt-in sharing.
- User-owned endpoints and caches; no identity in query-string authorization.
- Hosted public cards use unpredictable revocable tokens, not sequential user IDs.
- No full private snapshot on a public URL. Keep narration private by default too.
- Prevent cross-account local-cache leakage.
- Exclude health, crisis, financial, relationship, and other sensitive chat subjects from theme extraction and sharing.
- Avoid intelligence rankings, grade-based public comparison, or shame about inactivity.
- Users can hide cards and decline the experience without losing study access.
- Deletion must cover snapshots, exports, narration, and relevant retained personal evidence according to the approved policy.

## 10. Delivery plan and launch gates

### First: a focused data-validation pass

Verify deployed schema/policies, row coverage, qualifying writers, retention, account attribution, duplicates, and user distributions. Use read-only aggregate checks first; do not read unrelated private message bodies. Agree exact metric contracts and the measured period.

### MVP: the trustworthy story

- Feature-flagged Home/Study Hub entry and /wrap/2026 screen.
- Full, mini, and welcome variants.
- 4–8 supported cards, deterministic narration copy, optional persona.
- Authenticated snapshot endpoint with caching.
- Static share image and privacy preview.
- Replay, accessibility, owner-bound offline cache.

Exclude percentiles, public leaderboards, raw-chat “roasts,” compulsory audio, and study-twin matching. Ship event tracking alongside the MVP for the next reporting year.

### Follow-up

Add asynchronous narrated Wrap; real learning-history comparisons; optional opt-in group/campus celebration using privacy-protected aggregates; and eventual term/semester recaps. Do not turn the annual moment into a weekly notification treadmill.

### Acceptance tests

- Same evidence and versions produce the same facts and ordering.
- Window boundaries, Nairobi midnight, cross-midnight sessions, and late offline sync are correct.
- Retries and duplicate imports never inflate totals.
- Unknown/deleted/incomplete history does not become false zero or a complete-year claim.
- Dev/test traffic never enters production Wrap.
- Generated audio is never labeled listened audio.
- Local unowned histories are never attributed to another signed-in account.
- API ownership, RLS boundaries, revocation, and account-switch cache isolation pass security tests.
- Optional model/audio/export failures do not break the main story.
- Reduced motion, keyboard navigation, screen reader, large text, low-bandwidth loading, and mobile share export pass.

### Success measures

Track wrap_entry_impression, wrap_opened, card_viewed, wrap_completed, replayed, share_previewed, share_initiated, export_succeeded, next_step_started, audio_requested, and audio_played. A share-sheet opening is not proof of a public post.

Primary: percentage completing a coherent Wrap and returning to a meaningful learning action within 7 days. Secondary: successful exports, replays, new attributable referral activations, and audio uptake. Guardrails: error rate, slow devices, privacy complaints, opt-outs, study-session disruption, and cost.

Use a rollout/holdout to assess incremental retention. Report metrics by full/mini coverage and platform so heavy users do not mask a poor casual-user experience. Set numerical targets after baselines, not by borrowing Spotify's scale.

## 11. Open decisions

1. Which retained cloud data is actually complete enough for the first release?
2. Preview now, then finalize in January—or a clearly disclosed December campaign cutoff?
3. Which local histories have demonstrable ownership?
4. Which persona rules feel accurate and kind when tested with students?
5. Should the first share card show a user-approved subject or only neutral aggregate facts?
6. What lawful basis and consent/age safeguards apply to Wrap, external narration, and public sharing?
7. What is the practical launch scope after the data-validation pass?

## Sources

Primary sources were prioritized. Research-derived observations are distinguished above from Semestra proposals and repository findings.

- **S1 — Spotify, 2 December 2026:** [2026 Wrapped user experience](https://newsroom.spotify.com/2026-12-02/2026-wrapped-user-experience).
- **S2 — Spotify, 2 December 2026:** [2026 Wrapped methodology and Listening Receipts](https://newsroom.spotify.com/2026-12-02/wrapped-explained-listening-receipts/). See also [Wrapped support](https://support.spotify.com/us/article/spotify-wrapped/).
- **S3 — Spotify, 3 December 2025:** [2025 Wrapped experience and pacing controls](https://newsroom.spotify.com/2025/12/03/2025-wrapped-user-experience/).
- **S4 — Spotify, 4 December 2024:** [Wrapped AI experiences, including the two-host podcast](https://newsroom.spotify.com/2024-12-04/make-this-years-spotify-wrapped-even-more-about-you-with-these-ai-experiences/).
- **S5 — Duolingo, 8 December 2022:** [How we built a personalized Year-in-Review](https://blog.duolingo.com/year-in-review-behind-the-scenes).
- **S6 — Duolingo, 3 May 2021:** [How Duolingo built its 2020 Year-in-Review](https://blog.duolingo.com/duolingo-2020-year-in-review).
- **S7 — Kenya ODPC:** [Guidance Note for the Education Sector](https://www.odpc.go.ke/wp-content/uploads/2024/02/ODPC-Guidance-Note-for-the-Education-Sector.pdf).

Repository evidence: lib/use-app-session.ts; lib/goal-tracker-service.ts; lib/flashcard-service.ts; lib/gamification.ts; lib/study-session.ts; lib/exam-simulator-service.ts; app/study-timer.tsx; app/_layout.tsx; backend/src/audio/audio.service.ts; backend/src/flashcard/flashcard.service.ts; backend/src/supabase/supabase.service.ts; the app_sessions, ai_conversations, ai_usage_logs, organized_notes, podcasts, user_topic_mastery, and student_flashcards migrations referenced in the data audit.

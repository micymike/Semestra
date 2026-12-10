# Semestra Wrap 2026 — release notes and launch checklist

## Implemented scope

- Study Hub entry and native/web route: /wrap/2026.
- Auto-advancing, replayable status story with full, mini, and welcome variants. Pages advance every 8.5 seconds; the last page stays open. Tap left/right, hold to pause, or use the explicit play/pause and navigation controls.
- Animated stat reveals, floating doodles, note stacks, cassette/clock illustrations, and playful stickers. Reduced-motion users get static visuals; screen-reader/reduced-motion preferences default to manual playback. Backgrounding, route blur, hidden browser tabs, modals, and reading/scrolling pause the clock.
- Five supported sources: recorded visit days, retained user tutor messages, saved notes, ready podcasts, and deduplicated recorded app time.
- Deterministic signatures from repeated note, podcast, or tutor-message activity. Incomplete comparisons do not produce a persona.
- Authenticated, server-generated collectible portrait (1080×1920) and square (1080×1080) PNGs. Users preview the exact bytes before sharing/downloading. Download is separate from Share: browsers download directly, Android saves to a chosen folder through the system picker, and iOS uses its Save Image/Save to Files sheet. No public snapshot link is created.
- Owner-bound offline copies, bounded requests, source omission on partial failure, and simple retry states.
- Private summary clearing. Original study records are not deleted.

This is the trustworthy visual MVP from the research proposal. Narration, cohort percentiles, study-time estimates, grade improvement, and a new learning-event ledger are **not** included. No model calls or paid generation are required for Wrap.

## Reporting semantics

The reporting window is [2025-12-31T21:00:00Z, 2026-12-31T21:00:00Z), equivalent to the Nairobi calendar year. Before the end, the report is explicitly “2026 so far” and ends at preparation time. After the end, the window is capped to 2026; this is still a retained-record report, **not** a frozen historical record of deleted artifacts.

- Visit days count distinct Nairobi dates of session starts. They do not measure study time or every day crossed by a long session.
- Recorded app time uses the earlier of the recorded session end and start plus recorded duration. Intervals are clipped to the report window, capped at 12 hours per stale session, and merged across overlapping tabs/devices. Missing/invalid durations and missing ends are not extrapolated. Display minutes are rounded down. This is not verified studying or focus time; legacy foreground/background tracking can be incomplete. The source is omitted if unavailable, not invented from visits or message counts.
- Tutor messages count retained rows with role=user and the verified owner. They are not question counts or learning outcomes.
- Notes use uploaded_at, so sync/import dates can count; duplicate writes to the same primary-key artifact do not create new rows. They are collection saves, not proof of reading.
- Podcasts must have status=ready and a 2026 created_at timestamp. Only retained library episodes count; creation does not prove listening.
- No raw message, note body, title, user name, grades, campus identity, or local unowned history is read by the aggregate RPC.
- Existing source records do not reliably identify historical development traffic. Do not promise that legacy test activity has been filtered. Verify production attribution and data distributions before launch.

Full reports require at least three recorded visit days, five recorded content actions, and two nonzero supported metrics. Mini reports celebrate smaller histories. A welcome report requires all sources to be available and truly empty. If available sources are empty but other sources failed, return a retryable error instead of declaring no history.

## API and security

All routes derive the owner from the existing bearer-token verification service; no caller-supplied userId is used. New clients request GET /wrap/2026?version=2; GET without a version retains the four-source/version-1 shape for previously released clients. The stored snapshot version is 2, invalidating old server caches.

| Route | Purpose |
| --- | --- |
| GET /wrap/2026 | Fetch or prepare the caller’s summary |
| POST /wrap/2026/share?format=portrait or square | Return private PNG bytes |
| DELETE /wrap/2026 | Clear the server summary |

Responses use Cache-Control: private, no-store. Share generation has a 10/minute throttle in addition to the existing global guard. The service coalesces same-owner preparation requests within a process. Database aggregate calls have five-second SQL statement timeouts and eight-second client abort limits.

wrap_snapshots has RLS enabled, with no anon/authenticated access. Only the service role can access it. wrap_2026_source is SECURITY INVOKER and executable only by service_role. The service role’s existing BYPASSRLS capability is required, as with the rest of this backend.

Snapshots are cached in PostgreSQL for one hour (five minutes when incomplete). Expiry controls reuse, not automatic physical deletion: one row per owner remains until replaced, cleared, or the auth account is deleted. The auth.users foreign key cascades deletion. Agree the retention/legal basis before launch; expired-row purging can be added to the existing maintenance process if required.

Offline summaries are namespaced by backend and owner and used for at most seven days. HTTP 401/403/404 never fall back to local summaries. A cached preview is rejected after the year ends. Clearing removes the server row and this device’s copy; it cannot revoke exported images or copies on other devices. Reopening the feature explicitly rebuilds from original records.

## Deploy order

1. Review the privacy notice/lawful basis, production source completeness, and sample full/mini/welcome reports. This code audit does not certify legal compliance or live data accuracy.
2. Apply supabase/migrations/20261205_create_wrap_2026.sql and supabase/migrations/20261206_wrap_recorded_app_time.sql to the intended Supabase database, in order. The existing backend/deploy/apply-supabase-migrations.sh runner picks them up during the normal deployment workflow. The new migration extends the RPC without rewriting applied migration history. Do not run test fixtures against a real database.
3. Deploy/restart the backend after the migration. The updated backend/Dockerfile installs fontconfig and DejaVu fonts for PNG rendering. Non-container installations also need DejaVu fonts (for example fonts-dejavu-core on Debian/Ubuntu).
4. Publish the frontend web build and native release/update using the project’s normal workflow.
5. Perform the live smoke checks below before promoting the entry broadly.

Flags default to enabled:

- Backend: WRAP_2026_ENABLED=false disables fetch/share preparation with 404. DELETE remains available for privacy cleanup.
- Frontend: EXPO_PUBLIC_WRAP_2026_ENABLED=false hides the Study Hub entry and shows a disabled route state. This is an Expo build-time setting, so rebuild/republish after changing it.
- Optional development override: EXPO_PUBLIC_WRAP_BACKEND_URL. Only web localhost/127.0.0.1/IPv6 loopback automatically routes to http://localhost:3001. Native and LAN hosts retain the normal production URL unless explicitly configured.

The application intentionally returns a retry state if aggregate RPCs are missing. Missing migrations must never turn into a fabricated welcome Wrap.

## Validation commands

From the repository root:

    npm test -- --runInBand __tests__/wrap-service.test.ts __tests__/wrap-screen.test.tsx __tests__/wrap-player.test.ts __tests__/wrap-file-delivery.test.ts __tests__/wrap-download-web.test.ts __tests__/study-hub-quiz-entry.test.tsx
    npx tsc --noEmit
    npx eslint lib/wrap-service.ts lib/use-wrap-player.ts lib/wrap-file-delivery*.ts components/wrap/*.tsx components/study-hub/wrap-entry.tsx app/wrap/2026.tsx 'app/(tabs)/ai-tools.tsx'
    npx expo export --platform web --output-dir /tmp/opencode/semestra-wrap-web
    bash backend/test/test-wrap-migration.sh

From backend/:

    npm test -- --runInBand src/wrap
    npx tsc --noEmit
    npx eslint src/wrap/*.ts

The migration test requires PostgreSQL development binaries and a non-root user. It creates its own local cluster under /tmp/opencode, tests applying the migration twice, verifies Nairobi boundaries, owner/role/status filters, service-role access, and denied public access, then stops that cluster. It never connects to the app database. Temporary cluster files are left in that narrowly named test directory for inspection.

## Live smoke checks (required before launch)

- Signed-out direct route shows sign-in; API rejects missing/invalid tokens.
- Accounts with full, small, and empty histories receive appropriate stories.
- Account switching/sign-out while loading or previewing never displays the previous owner’s story or image.
- Unsupported/missing sources shorten the report; total outage gives a simple retry state.
- Keyboard next/previous, screen-reader labels, large text, small screens, manual replay, and modal closing work on actual target devices.
- Portrait/square previews match actual exports. WhatsApp, Instagram, web download, cancellation, and unsupported native sharing are tested on actual devices.
- Offline copy has a visible saved-copy label; expired copies and authorization failures do not bypass checks.
- Clearing removes the server row/current device summary without touching original study records.
- Observe backend latency and aggregate query plans on production-scale data, plus font rendering in the deployed container.

No production migration, deployment, release publication, or live user/provider validation is implied by the local checks.

## December 2026 spectacle refresh

- Bundled anthem loop (`assets/sounds/wrap-anthem.wav`, synthesized by `scripts/make-wrap-anthem.py`): plays while the story runs, pauses with it, stops on exit/background, with a top-bar mute toggle. Decorative only — any audio failure is silent.
- Full-bleed per-card gradients, ambient blobs, confetti on the opening/signature reveals, count-up hero numbers, breathing numerals, slide-in transitions, orbit/crown scene art, and a restyled sticker. Reduced-motion users get the static end states; all motion pauses with the story clock.
- No backend, snapshot, metric, or share-image changes. Story copy, privacy rules, and testIDs are unchanged.

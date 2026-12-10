# Collaborative study rooms (browser pilot)

## Product behavior

- Entry: Study Hub → More tools → Study Together, or
  https://app.semestra.co.ke/study-together.
- Native apps show an explicit **Open in browser** button. No native WebRTC SDK,
  camera plugin changes, or development-build rebuild are needed. Shipping the
  new mobile entry point still requires delivering the JavaScript change through
  the existing update/release process.
- Browser sign-in is separate from native sign-in. Never put access tokens in an
  invitation or browser URL. Pending invitations survive the browser sign-in flow.
- Authenticated rooms with high-entropy invite links and two hours from
  **room creation**, not two hours per joiner. Private rooms hold five
  students; open rooms hold ten.
- Private rooms stay invite-only. Hosts can list a room in the open lobby at
  creation or flip it later; anyone signed in can quick-create an open room
  ("Start an open room now") or join one from the lobby. Open rooms keep the
  same locks, leases, and creation limits. The lobby shows
  only room names, seat counts, lock state, and expiry — never member names.
- Cameras/microphones are off by default. Users explicitly opt into permissions.
- The fixed study panel is mounted above the page navigator. Minimize it without
  disconnecting audio; navigate to notes/flashcards while the call stays mounted.
- Standard video picture-in-picture is offered when supported, for **one video**.
  It is not a whole-room OS overlay and is not supported by every browser.
- Switching from a mobile browser to the native app can suspend media. Do not
  promise uninterrupted background camera/audio on phones. Prefer the browser
  panel or a second device for multitasking.
- Shared host-controlled 25-minute focus / 5-minute break timer, chat (last 50
  messages), invitation copying, room locking, ending, and leaving.
- Study buddy: the grid always includes a muted study-with-me tile alongside
  member videos. It ships with a built-in deep-work session; you can paste any
  YouTube link instead. It autoplays muted through the privacy-enhanced embed
  and can never unmute itself.
- No recording, public broadcasts, or screen sharing.

## Architecture

Frontend control calls go only to Semestra's existing backend. Audio/video travel
between browser WebRTC connections and Cloudflare Realtime SFU, not through
Semestra's HTTP server. Each participant has at most one publishing connection
and up to nine receiving connections in open rooms (four in private rooms).
One subscription per source is enforced by the backend; replacements close
previous subscriptions.

NestJS's StudyRoomsModule authenticates users through SupabaseService. Redis
stores room state and uses token-owned distributed locks for membership and
media mutations. Coordination fails closed if Redis is unavailable; there is no
in-memory fallback. Use persistent Redis (AOF/backups) and do not flush its study
keys while rooms are active. Rooms/chat are temporary, not a durable study archive.

Cloudflare app and TURN secrets stay server-side. Signaling endpoints do not
accept arbitrary provider URLs, session owners, track names, or subscription
sources. SDP offers are restricted to camera/microphone media. Responses are
checked for request-level and per-track errors; known sessions are retained for
cleanup after partial or lost responses.

Room state is delivered via authenticated streaming fetch (SSE), with a snapshot
approximately every five seconds. Tokens are headers, not URL parameters.
Reconnects refresh authentication; streaming reconnects at least every 20 minutes.
The browser locally renders the shared timer from server deadlines/clock offset.
No network request is made each countdown second.

An active SSE stream renews membership. Disconnected participants are reclaimed
after 90 seconds. A server sweep every 15 seconds closes publishing/receiving
tracks for departed or expired rooms. Failed closures are retained and retried.
The browser stops its captures at the room deadline; server closure can follow
within a sweep interval, or later during provider outages. Reloading the tab
resumes the same membership automatically (a Reconnecting state shows while
media restarts); the room id stays in the URL. If the membership already
expired, the client falls back to its saved invite once before showing the
lobby. A second tab stays a fresh join and the duplicate-tab guard applies.
The host identity is fixed for this pilot; leaving does not transfer host controls.

## Enablement / deployment checklist

1. Create a dedicated Cloudflare Realtime SFU application for this environment.
2. Set backend environment values from backend/study-rooms.env.example:
   - CLOUDFLARE_REALTIME_APP_ID
   - CLOUDFLARE_REALTIME_APP_SECRET
   - STUDY_ROOMS_ENABLED=true (only after configuration/testing)
3. Recommended: create a Cloudflare TURN key and set CLOUDFLARE_TURN_KEY_ID and
   CLOUDFLARE_TURN_KEY_SECRET. The backend issues cached, per-member short-lived
   ICE credentials that expire at the room deadline. Without TURN, STUN-only
   calls can fail on restrictive networks. TURN credentials are usable client
   credentials: protect/monitor their usage too, not only the long-lived key.
4. Ensure Redis is healthy, persistent, and shared across backend replicas.
5. Deploy the updated backend and web JavaScript through the normal release flow.
   No database migration or new dependency is required by this implementation.
6. Ensure web routes fall back to index.html for invitation deep links.
7. Keep HTTPS enabled. Existing backend CORS allows app.semestra.co.ke. On reverse
   proxies serving /study-rooms/*/events, disable response buffering/cache and
   allow long-lived reads. For nginx, use proxy_buffering off and an appropriate
   proxy_read_timeout. NestJS SSE sends X-Accel-Buffering: no; verify proxies honor it.
8. Test two browsers/devices, then four participants, including a TURN-requiring
   campus/mobile network. Verify camera/mic opt-in, autoplay recovery, incoming
   audio, room limits, timer sync, navigation/minimize, disconnect/rejoin,
   host end, expiry, and actual provider-side track closure.

This change does **not** provision Cloudflare or deploy anything automatically.
Live Cloudflare SFU/TURN has passed an isolated four-browser integration test.
Production Supabase authentication, deployed proxy behavior, and real mobile /
campus-network behavior still need release validation.

## Cost safeguards (not a guarantee of zero billing)

- Five students in private rooms, ten in open rooms, and a two-hour room lifetime are enforced server-side.
- Each host can create at most four rooms per UTC day and one active hosted room.
- Local testing: STUDY_ROOMS_UNLIMITED=true lifts creation caps (daily, monthly,
  one-active-room). It is ignored when NODE_ENV=production; never set it on
  the server.
- Default monthly admission budget: 600 GB of conservative reservations, with
  12 GB reserved per private room and 40 GB per open room, without refunds
  (about 50 private or 15 open creations/month at defaults).
- Browser video targets 640×360, 15 fps, max 400 kbps; audio targets 32 kbps.
- Set STUDY_ROOMS_ENABLED=false to stop admissions/signaling and close active
  rooms on the next cleanup sweep. Do not remove provider secrets until cleanup
  finishes, since those credentials are needed to close tracks.

Reservations are **not measured egress** and do not enforce a Cloudflare billing
hard cap. Bitrate controls are browser-side, and custom clients, overhead,
provider outages, credential abuse, or other applications using the same account
can consume more. Monitor actual Cloudflare SFU/TURN egress and set billing alerts.
The published free allowance is shared between SFU and TURN (1,000 GB/month,
then USD 0.05/GB as checked during implementation). Verify current pricing before
launch. A strict no-charge guarantee requires provider-supported spending controls
or a verified actual-usage admission/shutdown mechanism, not this estimate alone.

## Main files

- backend/src/study-rooms/: room control, signaling, expiry and tests.
- contexts/collaborative-study-context.web.tsx: persistent browser session.
- contexts/collaborative-study-context.tsx: dependency-free native fallback.
- lib/browser-study-media.ts: browser camera/audio, SFU offer/answer exchange.
- lib/study-video-effects.ts: Meet-style stackable effects — background blur, procedural scenes (with matched person lighting), studio gradients, custom uploads, whole-video color filters, appearance grading. Segmentation-backed when a background is set, passthrough otherwise; published via replaceTrack.
- lib/study-buddy.ts: YouTube link parsing and muted embed URL for the solo tile.
- components/study-room-panel.web.tsx: full-screen Meet-style stage — video grid, control bar, chat/timer/people/effects side panel, minimize-to-pill.
- lib/collaborative-study-api.ts: authenticated requests and streaming events.
- components/study-room-panel.web.tsx: floating room controls and video tiles.
- app/study-together.tsx: browser lobby / native handoff.

## Validation

Backend: tsc --noEmit --incremental false; Jest study-rooms.spec.ts.
Frontend: tsc --noEmit; expo export --platform web (use a temporary output directory).

### Validation results — December 9, 2026

- Backend: all 24 Jest suites / 240 tests passed; TypeScript check passed.
- Frontend: all 74 Jest suites / 643 tests passed with Node's
  --experimental-vm-modules flag (required by existing dynamic-import tests).
- Web production export and Android/iOS JavaScript exports passed. The mobile
  checks are bundle exports, not native binary builds or device tests.
- Real Cloudflare test: four isolated Chrome contexts using synthetic camera /
  microphone devices published audio/video and each received three peers. The
  test required decoded video and received audio; one context forced relay-only
  ICE and confirmed an actual TURN candidate pair. A fifth student was rejected.
- Actual NestJS study-room controller / service with isolated real Redis passed
  timer/chat over SSE and muting. The authentication adapter used test identities,
  not production Supabase users. No production Redis state was modified.
- Ending the live room removed all members. All 16 provider sessions were checked
  for active tracks; none remained (already-deleted 404/410 responses count as
  terminal cleanup).
- Exported application UI passed guest sign-in gate, camera/mic default-off,
  room creation, chat, timer, lock, minimize/expand, navigation preserving the
  panel, and end/dismiss, with a simulated Supabase session on localhost.
- Fixed two live-test findings: ICE gathering can proceed after a usable route
  arrives even if fallback servers remain pending; provider 410 Gone is treated
  as an already-closed session during cleanup. Regression tests cover both.

These were short automated calls, not a real two-hour soak or subjective audio /
video-quality assessment. Expiry and membership leases are covered by automated
state tests. Real-device camera permissions, phone background suspension, PiP,
production login, deployed SSE proxy behavior, and campus-network coverage remain
manual release checks. Nothing was deployed or restarted in production.

### Fixes — December 10, 2026

- `ready()` rotates `publicationId` on every call, so peers drop stale
  subscriptions and resubscribe after a republish (mute-then-enable-camera and
  Reconnect flows). Regression test added.
- The SSE stream skips snapshot ticks that hit Redis lock contention instead of
  terminating, and `snapshot()` retries short-lived conflicts. Regression tests
  added for both.
- `main.ts` sets `trust proxy` to `loopback`, so the global rate limiter sees
  real client IPs behind nginx instead of one shared 127.0.0.1 bucket.
- Backend: all 24 Jest suites / 243 tests passed; TypeScript check passed.

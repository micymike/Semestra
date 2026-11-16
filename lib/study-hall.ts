/**
 * Study Hall — live presence + ephemeral academic DMs.
 *
 * v1 design (ships via OTA, zero DB migration):
 *  - Presence runs on a SINGLE shared Supabase Realtime channel
 *    (`study-hall`), not a table. Joining/leaving is automatic; no history
 *    is stored anywhere.
 *  - DMs run on the SAME channel via broadcast events addressed to a peer's
 *    session id. Ephemeral: messages live in memory only, vanish on close —
 *    which is exactly the "5 quick texts" vibe requested.
 *
 * Why a module-level singleton: Study Hub AND AI chat both call
 * useStudyHall while both tabs stay mounted. supabase-js returns the SAME
 * channel object for the same topic and throws if you call `.on()` after
 * `.subscribe()` — so a second hook mounting later crashed the app
 * ("cannot add presence callbacks after subscribe()"). One channel per
 * app launch, many hook subscribers. One presence key per device, which
 * is also semantically right (one person, one seat in the room).
 *
 * Constraints (per Mkuu's call):
 *  - Anonymous nicknames only (adjective + animal + number, stable per install).
 *  - Max 20 chars per message, max 5 messages per person per DM thread.
 *  - Global room: everyone studying right now, not scoped by unit.
 *  - Academic-only nudge + client-side PII block (phone/email).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, type AppStateStatus } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase-client';

export const STUDY_HALL_CHANNEL = 'study-hall';
export const MAX_DM_CHARS = 20;
export const MAX_DM_PER_PERSON = 5;
const NICK_KEY = 'studyhall.nickname.v1';

const ADJECTIVES = [
  'Calc', 'Quantum', 'Pixel', 'Solar', 'Nitro', 'Turbo', 'Cosmic', 'Neon',
  'Rapid', 'Clever', 'Bright', 'Swift', 'Mellow', 'Zappy', 'Keen', 'Lucky',
];
const ANIMALS = [
  'Fox', 'Owl', 'Lion', 'Zebra', 'Falcon', 'Koala', 'Tiger', 'Whale',
  'Eagle', 'Panda', 'Shark', 'Wolf', 'Bear', 'Hawk', 'Deer', 'Crab',
];

function randomNickname(): string {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const b = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  const n = Math.floor(Math.random() * 90) + 10;
  return `${a}${b}${n}`;
}

export async function getNickname(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(NICK_KEY);
    if (existing && existing.trim()) return existing;
    const fresh = randomNickname();
    await AsyncStorage.setItem(NICK_KEY, fresh);
    return fresh;
  } catch {
    return randomNickname();
  }
}

export interface StudyPeer {
  sessionId: string;
  nickname: string;
  startedAt: number;
  lastActive: number;
  away: boolean;
}

export interface HallDM {
  id: string;
  fromSession: string;
  fromNickname: string;
  toSession: string;
  body: string;
  at: number;
  mine: boolean;
}

const PII_PATTERNS = [
  /\b\d{7,}\b/, // phone-ish digit runs (7+ digits)
  /\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/, // 0712-345-678 style
  /[\w.+-]+@[\w-]+\.[\w.]+/, // email
  /\b(?:254|\+254)\d{6,}\b/, // KE numbers
  /\b[A-Z]{2}\d{6,}\b/i, // KRA PIN-ish
];

/** True when the text looks like contact info / IDs — blocked client-side. */
export function looksLikePII(text: string): boolean {
  return PII_PATTERNS.some((re) => re.test(text));
}

export function validateDMBody(text: string): string | null {
  const t = text.trim();
  if (!t) return 'Type something first.';
  if (t.length > MAX_DM_CHARS) return `Keep it to ${MAX_DM_CHARS} chars — short bursts only.`;
  if (looksLikePII(t)) return 'No phone numbers, emails or IDs — keep it academic.';
  return null;
}

/** Elapsed study time label: "12m", "1h 5m". */
export function elapsedLabel(sinceMs: number, nowMs: number): string {
  const mins = Math.max(0, Math.floor((nowMs - sinceMs) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// ─── Singleton room ─────────────────────────────────────────────────────────

interface HallSnapshot {
  nickname: string;
  peers: StudyPeer[];
}

const SESSION_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const STARTED_AT = Date.now();

let snapshot: HallSnapshot = { nickname: '', peers: [] };
let dmStore: Record<string, HallDM[]> = {};
const listeners = new Set<() => void>();
let channel: ReturnType<typeof supabase.channel> | null = null;
let channelStarting = false;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;

function notify() {
  listeners.forEach((l) => l());
}

function refreshPeers() {
  if (!channel) return;
  try {
    const state = channel.presenceState<{ nickname: string; startedAt: number; lastActive: number; away: boolean }>();
    const now = Date.now();
    const list: StudyPeer[] = [];
    for (const [key, presences] of Object.entries(state)) {
      if (key === SESSION_ID) continue;
      const p = presences[0];
      if (!p) continue;
      list.push({
        sessionId: key,
        nickname: p.nickname || 'StudyBuddy',
        startedAt: p.startedAt || now,
        lastActive: p.lastActive || now,
        away: !!p.away,
      });
    }
    list.sort((a, b) => a.startedAt - b.startedAt);
    snapshot = { ...snapshot, peers: list };
    notify();
  } catch {
    // Presence not ready yet — next sync will fill it in.
  }
}

function ensureChannel(nickname: string) {
  if (channel || channelStarting || !nickname) return;
  channelStarting = true;
  try {
    const ch = supabase.channel(STUDY_HALL_CHANNEL, {
      config: { presence: { key: SESSION_ID }, broadcast: { self: false } },
    });
    channel = ch;
    const track = (away: boolean) =>
      ch.track({ nickname, startedAt: STARTED_AT, lastActive: Date.now(), away });

    // All `.on()` registrations happen BEFORE `.subscribe()` — exactly once
    // per app launch. That ordering is what supabase-js requires.
    ch
      .on('presence', { event: 'sync' }, refreshPeers)
      .on('presence', { event: 'join' }, refreshPeers)
      .on('presence', { event: 'leave' }, refreshPeers)
      .on('broadcast', { event: 'dm' }, ({ payload }) => {
        const p = payload as { to?: string; from?: string; fromNickname?: string; body?: string; at?: number };
        if (!p || p.to !== SESSION_ID || !p.from || typeof p.body !== 'string') return;
        if (p.body.length > MAX_DM_CHARS + 4) return; // ignore oversized (tampered clients)
        const thread = dmStore[p.from!] ?? [];
        if (thread.filter((m) => !m.mine).length >= MAX_DM_PER_PERSON) return;
        dmStore = {
          ...dmStore,
          [p.from!]: [...thread, {
            id: `${p.at ?? Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            fromSession: p.from!,
            fromNickname: p.fromNickname || 'StudyBuddy',
            toSession: SESSION_ID,
            body: p.body as string,
            at: p.at ?? Date.now(),
            mine: false,
          }],
        };
        notify();
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try { await track(false); } catch { /* retry on next heartbeat */ }
        }
      });

    heartbeat = setInterval(() => {
      ch.track({ nickname, startedAt: STARTED_AT, lastActive: Date.now(), away: AppState.currentState !== 'active' }).catch(() => {});
    }, 30000);

    const onAppState = (s: AppStateStatus) => {
      ch.track({ nickname, startedAt: STARTED_AT, lastActive: Date.now(), away: s !== 'active' }).catch(() => {});
    };
    appStateSub = AppState.addEventListener('change', onAppState);
  } finally {
    channelStarting = false;
  }
}

async function sendDMInternal(toSession: string, body: string, nickname: string): Promise<string | null> {
  const err = validateDMBody(body);
  if (err) return err;
  const thread = dmStore[toSession] ?? [];
  if (thread.filter((m) => m.mine).length >= MAX_DM_PER_PERSON) {
    return `That's your ${MAX_DM_PER_PERSON} — let them reply!`;
  }
  if (!channel) return 'Not connected — reopen the session list.';
  const payload = {
    to: toSession,
    from: SESSION_ID,
    fromNickname: nickname,
    body: body.trim(),
    at: Date.now(),
  };
  const res = await channel.send({ type: 'broadcast', event: 'dm', payload });
  if (res !== 'ok') return 'Send failed — tap to retry.';
  dmStore = {
    ...dmStore,
    [toSession]: [...(dmStore[toSession] ?? []), {
      id: `${payload.at}-mine`,
      fromSession: payload.from,
      fromNickname: nickname,
      toSession,
      body: payload.body,
      at: payload.at,
      mine: true,
    }],
  };
  notify();
  return null;
}

interface UseStudyHallOptions {
  enabled?: boolean;
}

/**
 * Join the study hall while mounted. Returns peers (excluding self),
 * self session info, DM threads keyed by peer session id, and send().
 * Safe to call from many screens at once — one shared channel underneath.
 */
export function useStudyHall(opts: UseStudyHallOptions = {}) {
  const { enabled = true } = opts;
  const [, force] = useState(0);

  useEffect(() => {
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    let alive = true;
    if (enabled) {
      getNickname().then((n) => {
        if (!alive) return;
        if (snapshot.nickname !== n) {
          snapshot = { ...snapshot, nickname: n };
          notify();
        }
        ensureChannel(n);
      });
    }
    return () => {
      alive = false;
      listeners.delete(listener);
    };
  }, [enabled]);

  const sendDM = useCallback(async (toSession: string, body: string): Promise<string | null> => {
    return sendDMInternal(toSession, body, snapshot.nickname);
  }, []);

  const mySentTo = useCallback((peerSession: string) => (dmStore[peerSession] ?? []).filter((m) => m.mine).length, [dmStore]);

  // The module snapshot is read at render time; every `notify()` bumps
  // `force`, so all mounted hooks re-render together.
  return {
    nickname: snapshot.nickname,
    sessionId: SESSION_ID,
    peers: snapshot.peers,
    peerCount: snapshot.peers.length,
    dms: dmStore,
    sendDM,
    mySentTo,
  };
}

/**
 * Study Hall — live presence + ephemeral academic DMs.
 *
 * v1 design (ships via OTA, zero DB migration):
 *  - Presence runs on a Supabase Realtime channel (`study-hall`), not a
 *    table. Joining/leaving is automatic; no history is stored anywhere.
 *  - DMs run on the SAME channel via broadcast events addressed to a peer's
 *    session id. Ephemeral: messages live in memory only, vanish on close —
 *    which is exactly the "5 quick texts" vibe requested.
 *
 * Constraints (per Mkuu's call):
 *  - Anonymous nicknames only (adjective + animal + number, stable per install).
 *  - Max 20 chars per message, max 5 messages per person per DM thread.
 *  - Global room: everyone studying right now, not scoped by unit.
 *  - Academic-only nudge + client-side PII block (phone/email).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, type AppStateStatus } from 'react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

interface UseStudyHallOptions {
  /** Set false to stay out of the room (e.g. guest mode off? guests allowed). */
  enabled?: boolean;
}

/**
 * Join the study hall while mounted. Returns peers (excluding self),
 * self session info, DM threads keyed by peer session id, and send().
 */
export function useStudyHall(opts: UseStudyHallOptions = {}) {
  const { enabled = true } = opts;
  const [nickname, setNickname] = useState<string>('');
  const [peers, setPeers] = useState<StudyPeer[]>([]);
  const [dms, setDms] = useState<Record<string, HallDM[]>>({});
  const sessionIdRef = useRef<string>(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const startedAtRef = useRef<number>(Date.now());
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    let alive = true;
    getNickname().then((n) => alive && setNickname(n));
    return () => { alive = false; };
  }, []);

  const refreshPeers = useCallback(() => {
    const ch = channelRef.current;
    if (!ch) return;
    const state = ch.presenceState<{ nickname: string; startedAt: number; lastActive: number; away: boolean }>();
    const now = Date.now();
    const list: StudyPeer[] = [];
    for (const [key, presences] of Object.entries(state)) {
      if (key === sessionIdRef.current) continue;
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
    setPeers(list);
  }, []);

  useEffect(() => {
    if (!enabled || !nickname) return;
    const sessionId = sessionIdRef.current;
    const ch = supabase.channel(STUDY_HALL_CHANNEL, {
      config: { presence: { key: sessionId }, broadcast: { self: false } },
    });
    channelRef.current = ch;

    const track = (away: boolean) =>
      ch.track({ nickname, startedAt: startedAtRef.current, lastActive: Date.now(), away });

    ch
      .on('presence', { event: 'sync' }, refreshPeers)
      .on('presence', { event: 'join' }, refreshPeers)
      .on('presence', { event: 'leave' }, refreshPeers)
      .on('broadcast', { event: 'dm' }, ({ payload }) => {
        const p = payload as { to?: string; from?: string; fromNickname?: string; body?: string; at?: number };
        if (!p || p.to !== sessionId || !p.from || typeof p.body !== 'string') return;
        if (p.body.length > MAX_DM_CHARS + 4) return; // ignore oversized (tampered clients)
        setDms((prev) => {
          const thread = prev[p.from!] ?? [];
          // Receiver-side cap: never display more than 5 per person.
          if (thread.filter((m) => !m.mine).length >= MAX_DM_PER_PERSON) return prev;
          return {
            ...prev,
            [p.from!]: [...thread, {
              id: `${p.at ?? Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              fromSession: p.from!,
              fromNickname: p.fromNickname || 'StudyBuddy',
              toSession: sessionId,
              body: p.body as string,
              at: p.at ?? Date.now(),
              mine: false,
            }],
          };
        });
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') await track(false);
      });

    const heartbeat = setInterval(() => {
      ch.track({ nickname, startedAt: startedAtRef.current, lastActive: Date.now(), away: AppState.currentState !== 'active' }).catch(() => {});
    }, 30000);

    const onAppState = (s: AppStateStatus) => {
      ch.track({ nickname, startedAt: startedAtRef.current, lastActive: Date.now(), away: s !== 'active' }).catch(() => {});
    };
    const sub = AppState.addEventListener('change', onAppState);

    return () => {
      clearInterval(heartbeat);
      sub.remove();
      supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [enabled, nickname, refreshPeers]);

  const sendDM = useCallback(async (toSession: string, body: string): Promise<string | null> => {
    const err = validateDMBody(body);
    if (err) return err;
    const thread = dms[toSession] ?? [];
    if (thread.filter((m) => m.mine).length >= MAX_DM_PER_PERSON) {
      return `That's your ${MAX_DM_PER_PERSON} — let them reply!`;
    }
    const ch = channelRef.current;
    if (!ch) return 'Not connected — reopen the session list.';
    const payload = {
      to: toSession,
      from: sessionIdRef.current,
      fromNickname: nickname,
      body: body.trim(),
      at: Date.now(),
    };
    const res = await ch.send({ type: 'broadcast', event: 'dm', payload });
    if (res !== 'ok') return 'Send failed — tap to retry.';
    setDms((prev) => ({
      ...prev,
      [toSession]: [...(prev[toSession] ?? []), {
        id: `${payload.at}-mine`,
        fromSession: payload.from,
        fromNickname: nickname,
        toSession,
        body: payload.body,
        at: payload.at,
        mine: true,
      }],
    }));
    return null;
  }, [dms, nickname]);

  const mySentTo = useCallback((peerSession: string) => (dms[peerSession] ?? []).filter((m) => m.mine).length, [dms]);

  return useMemo(() => ({
    nickname,
    sessionId: sessionIdRef.current,
    peers,
    peerCount: peers.length,
    dms,
    sendDM,
    mySentTo,
  }), [nickname, peers, dms, sendDM, mySentTo]);
}

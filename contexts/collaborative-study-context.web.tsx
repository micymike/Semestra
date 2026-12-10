import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './auth-context';
import { BrowserStudyMedia } from '@/lib/browser-study-media';
import { createCollaborativeRoom, joinCollaborativeRoom, joinOpenRoom, quickCreateRoom, streamStudyRoom, studyMemberPath, studyRequest } from '@/lib/collaborative-study-api';
import { clearStudySession, loadStudySession, saveStudySession } from '@/lib/study-session-store';
import { CollaborativeJoin, CollaborativeRoom, CollaborativeStudyContextValue, NO_EFFECT, StudyEffect, StudyMediaOptions } from '@/lib/collaborative-study-types';
import StudyRoomPanel from '@/components/study-room-panel';
const StudyContext = createContext<CollaborativeStudyContextValue | null>(null);
export function useCollaborativeStudy() {
  const value = useContext(StudyContext);
  if (!value) throw new Error('Study rooms require CollaborativeStudyProvider');
  return value;
}
export function CollaborativeStudyProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [room, setRoom] = useState<CollaborativeRoom | null>(null);
  const [memberId, setMemberId] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [options, setOptions] = useState<StudyMediaOptions>({ camera: false, microphone: false });
  const [effect, setEffect] = useState<StudyEffect>(NO_EFFECT);
  const appliedEffect = useRef<StudyEffect>(NO_EFFECT);
  const [clockOffset, setClockOffset] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [resuming, setResuming] = useState(() => loadStudySession() !== null);
  const active = useRef<{ joined: CollaborativeJoin; media: BrowserStudyMedia; userId: string } | null>(null);
  const joining = useRef(false);
  const acceptRoom = useCallback((next: CollaborativeRoom) => {
    if (!active.current || next.id !== active.current.joined.room.id) return;
    setClockOffset(next.serverTime - Date.now()); setRoom(next);
    if (next.ended) { active.current.media.stop(); clearStudySession(); }
    else { void active.current.media.sync(next); }
  }, []);
  const leave = useCallback(async () => {
    const current = active.current; active.current = null;
    current?.media.stop(); setRoom(null); setMemberId(''); setRemoteStreams({}); setLocalStream(null); setError(null); setMinimized(false);
    appliedEffect.current = NO_EFFECT; setEffect(NO_EFFECT); clearStudySession();
    if (current) {
      await studyRequest(studyMemberPath(current.joined.room.id, current.joined.memberId, '/leave'), {}).catch(() => {});
    }
  }, []);
  useEffect(() => {
    if (active.current && active.current.userId !== user?.id) void leave();
  }, [user?.id, leave]);
  useEffect(() => {
    if (!room || room.ended) return;
    const end = setTimeout(() => {
      active.current?.media.stop();
      setOptions({ camera: false, microphone: false });
      setRoom(previous => previous ? { ...previous, ended: true } : null);
    }, Math.max(0, room.expiresAt - Date.now() - clockOffset));
    return () => clearTimeout(end);
  }, [room?.id, room?.expiresAt, room?.ended, clockOffset]);
  useEffect(() => () => { active.current?.media.stop(); active.current = null; }, []);
  const enter = useCallback(async (request: () => Promise<CollaborativeJoin>, initialOptions: StudyMediaOptions) => {
    if (joining.current || active.current) throw new Error('Leave your current study room first.');
    if (!user) throw new Error('Sign in to join a study room.');
    joining.current = true; setBusy(true); setError(null);
    appliedEffect.current = NO_EFFECT; setEffect(NO_EFFECT);
    try {
      const joined = await request();
      const media = new BrowserStudyMedia(joined.room.id, joined.memberId, setLocalStream, (id, stream) => {
        setRemoteStreams(previous => { const next = { ...previous }; if (stream) next[id] = stream; else delete next[id]; return next; });
      }, setError);
      active.current = { joined, media, userId: user.id };
      setMemberId(joined.memberId); setInviteUrl(joined.inviteUrl); setOptions(initialOptions); setMinimized(false);
      let invite: string | null = null;
      try { invite = new URL(joined.inviteUrl).searchParams.get('invite'); } catch { /* invite stays unknown */ }
      saveStudySession({ roomId: joined.room.id, memberId: joined.memberId, inviteUrl: joined.inviteUrl, invite, camera: initialOptions.camera, microphone: initialOptions.microphone });
      acceptRoom(joined.room);
      if (!joined.room.ended) {
        try { await media.initialize(); await media.start(initialOptions); await media.sync(joined.room); }
        catch (e) {
          setOptions({ camera: false, microphone: false });
          setError(e instanceof Error ? e.message : 'Could not start media. You can reconnect from the study panel.');
        }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not join the study room.'); throw e; }
    finally { joining.current = false; setBusy(false); }
  }, [user, acceptRoom]);
  // Keep the resume ticket's media options current without touching membership.
  useEffect(() => {
    const saved = loadStudySession();
    if (active.current && saved && saved.memberId === active.current.joined.memberId) {
      saveStudySession({ ...saved, camera: options.camera, microphone: options.microphone });
    }
  }, [options.camera, options.microphone]);
  // Reload survival: rejoin the same membership, else fall back to the invite once.
  useEffect(() => {
    if (!user || !resuming || active.current) return;
    let cancelled = false;
    (async () => {
      const saved = loadStudySession();
      if (!saved) { setResuming(false); return; }
      const initialOptions = { camera: saved.camera, microphone: saved.microphone };
      try {
        await enter(async () => {
          const resumed = await studyRequest<CollaborativeRoom>(studyMemberPath(saved.roomId, saved.memberId, '/resume'), {});
          return { room: resumed, memberId: saved.memberId, inviteUrl: saved.inviteUrl };
        }, initialOptions);
      } catch {
        if (cancelled || active.current) return;
        try {
          const invite = saved.invite;
          if (!invite) throw new Error('Previous session is gone.');
          await enter(() => joinCollaborativeRoom(invite), initialOptions);
        } catch {
          clearStudySession();
          if (!cancelled) setError('Your previous session ended. Join again below.');
        }
      } finally {
        if (!cancelled) setResuming(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, resuming, enter]);
  // Keep one authenticated SSE stream alive above navigation. Reconnect with refreshed auth.
  useEffect(() => {
    if (!room?.id || !memberId || room.ended) return;
    const lifetime = new AbortController(); let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const run = async (attempt = 0) => {
      if (lifetime.signal.aborted) return;
      const connection = new AbortController();
      const abort = () => connection.abort(); lifetime.signal.addEventListener('abort', abort, { once: true });
      // Renew auth even during a healthy long-lived connection.
      const renew = setTimeout(abort, 20 * 60 * 1000);
      let watchdog = setTimeout(abort, 25000); let received = false;
      try {
        await streamStudyRoom(room.id, memberId, connection.signal, next => {
          received = true; clearTimeout(watchdog); watchdog = setTimeout(abort, 25000); acceptRoom(next);
          setError(previous => previous?.startsWith('Study connection interrupted.') ? null : previous);
        });
      } catch {
        if (!lifetime.signal.aborted) setError('Study connection interrupted. Reconnecting…');
      } finally {
        clearTimeout(watchdog); clearTimeout(renew); lifetime.signal.removeEventListener('abort', abort);
      }
      if (lifetime.signal.aborted) return;
      const nextAttempt = received ? 0 : attempt + 1;
      if (nextAttempt >= 5) {
        active.current?.media.stop(); setOptions({ camera: false, microphone: false });
        setError('The room connection was lost. Leave and rejoin to continue.'); return;
      }
      retryTimer = setTimeout(() => { void run(nextAttempt); }, Math.min(1000 * 2 ** nextAttempt, 10000));
    };
    void run();
    return () => { lifetime.abort(); if (retryTimer) clearTimeout(retryTimer); };
  }, [room?.id, memberId, room?.ended, acceptRoom]);
  // Release captures on reload/tab close. Server lease cleanup handles unreliable unload requests.
  useEffect(() => {
    const close = () => active.current?.media.stop();
    window.addEventListener('pagehide', close);
    return () => window.removeEventListener('pagehide', close);
  }, []);
  const command = async (suffix: string, body: unknown = {}) => {
    const current = active.current; if (!current) return false;
    setBusy(true); setError(null);
    try {
      const result = await studyRequest<CollaborativeRoom | { success: boolean }>(studyMemberPath(current.joined.room.id, current.joined.memberId, suffix), body);
      if ('serverTime' in result) acceptRoom(result);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Study action failed.'); return false; }
    finally { setBusy(false); }
  };
  const toggle = async (kind: 'video' | 'audio') => {
    const current = active.current; if (!current || busy || room?.ended) return;
    const next = { ...options, [kind === 'video' ? 'camera' : 'microphone']: !(kind === 'video' ? options.camera : options.microphone) };
    setBusy(true); setError(null);
    try { await current.media.toggle(kind, next); setOptions(next); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not access camera or microphone.'); }
    finally { setBusy(false); }
  };
  const reconnect = async () => {
    const current = active.current; if (!current || busy) return;
    setBusy(true); setError(null);
    try { await current.media.initialize(); await current.media.start(options); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not reconnect.'); }
    finally { setBusy(false); }
  };
  const changeEffect = async (next: StudyEffect) => {
    const current = active.current; if (!current) return;
    try {
      await current.media.setEffect(next);
      appliedEffect.current = next; setEffect(next);
    } catch (e) {
      setEffect(appliedEffect.current);
      setError(e instanceof Error ? e.message : 'Video effects are unavailable right now.');
    }
  };
  return <StudyContext.Provider value={{ room, busy, error, resuming, create: (name, opts, open) => enter(() => createCollaborativeRoom(name, open), opts), join: (invite, opts) => enter(() => joinCollaborativeRoom(invite), opts), quick: (opts) => enter(() => quickCreateRoom(), opts), joinOpen: (roomId, opts) => enter(() => joinOpenRoom(roomId), opts) }}>
    {children}
    {room && <StudyRoomPanel room={room} memberId={memberId} inviteUrl={inviteUrl} busy={busy} error={error} localStream={localStream} remoteStreams={remoteStreams} options={options} clockOffset={clockOffset} minimized={minimized} effect={effect} onEffect={changeEffect}
      onMinimize={() => setMinimized(v => !v)} onLeave={() => { void leave(); }} onToggle={kind => { void toggle(kind); }} onReconnect={() => { void reconnect(); }}
      onTimer={(action, phase, minutes) => { void command('/timer/update', { action, ...(phase ? { phase } : {}), ...(minutes ? { focusMinutes: minutes.focus, breakMinutes: minutes.break } : {}) }); }}
      onChat={text => command('/chat/send', { text })} onLock={() => { void command('/lock/update', { locked: !room.locked }); }} onVisibility={() => { void command('/visibility/update', { open: room.visibility !== 'open' }); }} onEnd={() => { void command('/end'); }} />}
  </StudyContext.Provider>;
}

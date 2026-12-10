import React, { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StudyRoomPanelProps } from '@/lib/study-room-panel-types';
import { StudyEffect } from '@/lib/collaborative-study-types';
import { APPEARANCE_OPTIONS, BLUR_OPTIONS, FILTER_OPTIONS, SCENE_OPTIONS, STUDIO_PRESETS } from '@/lib/study-video-effects';
import { buddyEmbedUrl, DEFAULT_BUDDY_VIDEO_ID, parseYouTubeId } from '@/lib/study-buddy';

export function studyClock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  return Math.floor(s / 60).toString().padStart(2, '0') + ':' + (s % 60).toString().padStart(2, '0');
}

// Fixed-dark Meet-style stage: video calls stay dark in every app theme.
const INK = '#e8eaed';
const MUTED = '#9aa0a6';
const STAGE = '#0f1115';
const SURFACE = '#1e2126';
const TILE = '#2a2e35';
const CHIP = '#3c4043';
const ACCENT = '#5eead4';
const RED = '#ef4444';
const FONT = 'system-ui, -apple-system, sans-serif';

type SideTab = 'chat' | 'timer' | 'room' | 'effects';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

function gridColumns(count: number): string {
  if (count <= 1) return 'min(960px, 100%)';
  if (count <= 2) return 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))';
  if (count <= 4) return 'repeat(2, minmax(0, 1fr))';
  if (count <= 6) return 'repeat(3, minmax(0, 1fr))';
  return 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))';
}

function ControlButton({ icon, title, onClick, off = false, active = false, disabled = false, wide = false, text }: {
  icon: IconName; title: string; onClick: () => void; off?: boolean; active?: boolean; disabled?: boolean; wide?: boolean; text?: string;
}) {
  return <button onClick={onClick} disabled={disabled} title={title} aria-label={title} aria-pressed={active || undefined}
    style={{
      border: 0, cursor: disabled ? 'not-allowed' : 'pointer', borderRadius: wide ? 24 : '50%',
      width: wide ? undefined : 52, height: 52, padding: wide ? '0 22px' : 0,
      background: off ? RED : active ? ACCENT : CHIP, color: active && !off ? '#042f2e' : '#fff',
      opacity: disabled ? 0.45 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
      fontSize: 15, fontWeight: 600,
    }}>
    <Ionicons name={icon} size={wide ? 18 : 22} color={active && !off ? '#042f2e' : '#fff'} />
    {text ? <span>{text}</span> : null}
  </button>;
}

function StudyTile({ stream, name, tags, muted, emptyLabel, actionLabel, onAction, local }: {
  stream?: MediaStream | null; name: string; tags: string; muted: boolean; emptyLabel: string; actionLabel?: string; onAction?: () => void; local?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const element = video.current; if (!element) return;
    element.srcObject = stream || null;
    if (stream) element.play().then(() => setNeedsPlay(false)).catch(() => setNeedsPlay(true));
    return () => { element.srcObject = null; };
  }, [stream]);
  const pip = async () => {
    try { await video.current?.requestPictureInPicture(); }
    catch { setNotice('Picture-in-picture is unavailable for this video in your browser.'); }
  };
  const hasVideo = !!stream?.getVideoTracks().length;
  const canPip = hasVideo && typeof document !== 'undefined' && document.pictureInPictureEnabled;
  return <div style={{ position: 'relative', background: TILE, borderRadius: 12, overflow: 'hidden', minHeight: 140, minWidth: 0, width: '100%', aspectRatio: '16 / 9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    {/* Always mounted: audio-only streams still need an element for sound. */}
    <video ref={video} autoPlay playsInline muted={local} aria-label={name + ' video'}
      style={hasVideo
        ? { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: local ? 'scaleX(-1)' : undefined }
        : { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />
    {!hasVideo && <div style={{ textAlign: 'center', color: MUTED }}>
      <div style={{ width: 64, height: 64, borderRadius: '50%', background: CHIP, color: INK, fontSize: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px' }}>
        {name.trim().charAt(0).toUpperCase() || '?'}
      </div>
      <small>{emptyLabel}</small>
      {actionLabel && onAction && <div><button onClick={onAction} style={{ marginTop: 8, border: 0, borderRadius: 16, background: ACCENT, color: '#042f2e', fontWeight: 700, fontSize: 12, padding: '7px 14px', cursor: 'pointer' }}>{actionLabel}</button></div>}
    </div>}
    <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 6, alignItems: 'center', maxWidth: 'calc(100% - 20px)' }}>
      <span style={{ background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 12, padding: '4px 10px', borderRadius: 20, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}{tags ? ` · ${tags}` : ''}
      </span>
      {muted && <span style={{ background: RED, color: '#fff', fontSize: 11, fontWeight: 700, padding: '4px 9px', borderRadius: 20 }}>Muted</span>}
    </div>
    {canPip && <button onClick={() => { void pip(); }} title="Picture-in-picture for this video" aria-label={'Picture-in-picture for ' + name}
      style={{ position: 'absolute', right: 8, top: 8, border: 0, borderRadius: '50%', width: 32, height: 32, background: 'rgba(0,0,0,.65)', color: ACCENT, cursor: 'pointer', fontSize: 15 }}>↗</button>}
    {needsPlay && <button onClick={() => { video.current?.play().then(() => setNeedsPlay(false)).catch(() => setNotice('Tap again to enable playback.')); }}
      style={{ position: 'absolute', bottom: 44, left: 10, borderRadius: 8, border: 0, padding: '8px 12px', cursor: 'pointer' }}>Enable audio / playback</button>}
    {notice && <small role="status" style={{ position: 'absolute', bottom: 10, right: 10, color: '#fbbf24', background: 'rgba(0,0,0,.65)', padding: '4px 8px', borderRadius: 8 }}>PiP unavailable</small>}
  </div>;
}

function EffectOption({ label, selected, disabled, onSelect, preview }: {
  label: string; selected: boolean; disabled: boolean; onSelect: () => void; preview: React.ReactNode;
}) {
  return <button onClick={onSelect} disabled={disabled} aria-pressed={selected}
    style={{
      display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: 10, marginBottom: 8,
      borderRadius: 12, border: '2px solid ' + (selected ? ACCENT : 'transparent'),
      background: selected ? 'rgba(94,234,212,.08)' : 'transparent', color: INK,
      cursor: disabled ? 'wait' : 'pointer', textAlign: 'left', fontSize: 14,
    }}>
    <span style={{ width: 60, height: 38, borderRadius: 8, overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: CHIP }}>{preview}</span>
    <span>{label}</span>
    {selected && <Ionicons name="checkmark-circle" size={20} color={ACCENT} style={{ marginLeft: 'auto' }} />}
  </button>;
}

const BUDDY_KEY = 'semestra:study-buddy';

/** Solo company: a muted study-with-me video the student picks themselves. */
function StudyBuddyTile() {
  const [videoId, setVideoId] = useState<string | null>(() => {
    try { return localStorage.getItem(BUDDY_KEY) || DEFAULT_BUDDY_VIDEO_ID; } catch { return DEFAULT_BUDDY_VIDEO_ID; }
  });
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);
  const save = () => {
    const id = parseYouTubeId(draft);
    if (!id) { setInvalid(true); return; }
    try { localStorage.setItem(BUDDY_KEY, id); } catch { /* Private mode: session-only. */ }
    setVideoId(id); setDraft(''); setInvalid(false); setPicking(false);
  };
  const useDefault = () => {
    try { localStorage.setItem(BUDDY_KEY, DEFAULT_BUDDY_VIDEO_ID); } catch { /* Private mode: session-only. */ }
    setVideoId(DEFAULT_BUDDY_VIDEO_ID); setDraft(''); setInvalid(false); setPicking(false);
  };
  if (!videoId || picking) return <div style={{ position: 'relative', background: TILE, borderRadius: 12, overflow: 'hidden', minHeight: 140, minWidth: 0, width: '100%', aspectRatio: '16 / 9', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
    <div style={{ textAlign: 'center', maxWidth: 300 }}>
      <Ionicons name="person-add-outline" size={28} color={MUTED} />
      <p style={{ color: INK, fontSize: 13, fontWeight: 700, margin: '8px 0 4px' }}>Studying solo?</p>
      <p style={{ color: MUTED, fontSize: 12, margin: '0 0 10px', lineHeight: 1.5 }}>Paste a study-with-me video for company. It always plays muted.</p>
      <div style={{ display: 'flex', gap: 6 }}>
        <input aria-label="Study-with-me video link" placeholder="Paste a YouTube link…" value={draft} onChange={e => { setDraft(e.target.value); setInvalid(false); }}
          style={{ minWidth: 0, flex: 1, borderRadius: 8, border: '1px solid #5f6368', background: STAGE, color: INK, padding: '8px 10px', fontSize: 12 }} />
        <button onClick={save} disabled={!draft.trim()} style={{ border: 0, borderRadius: 8, background: ACCENT, color: '#042f2e', fontWeight: 700, fontSize: 12, padding: '8px 12px', cursor: draft.trim() ? 'pointer' : 'not-allowed', opacity: draft.trim() ? 1 : 0.5 }}>Watch</button>
      </div>
      {invalid && <small role="alert" style={{ color: '#fca5a5', fontSize: 11 }}>That doesn&apos;t look like a YouTube link.</small>}
      <div style={{ display: 'flex', gap: 6, marginTop: 8, justifyContent: 'center' }}>
        <button onClick={useDefault} style={{ border: '1px solid #5f6368', borderRadius: 8, background: 'transparent', color: ACCENT, fontSize: 12, padding: '7px 12px', cursor: 'pointer' }}>Hyperfocus room</button>
        {videoId && <button onClick={() => { setPicking(false); setDraft(''); setInvalid(false); }} style={{ border: '1px solid #5f6368', borderRadius: 8, background: 'transparent', color: MUTED, fontSize: 12, padding: '7px 12px', cursor: 'pointer' }}>Cancel</button>}
      </div>
    </div>
  </div>;
  return <div style={{ position: 'relative', background: TILE, borderRadius: 12, overflow: 'hidden', minHeight: 140, minWidth: 0, width: '100%', aspectRatio: '16 / 9' }}>
    <iframe src={buddyEmbedUrl(videoId)} title="Study buddy video (muted)" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
    <div style={{ position: 'absolute', left: 10, bottom: 10 }}>
      <span style={{ background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 12, padding: '4px 10px', borderRadius: 20 }}>Study buddy · muted</span>
    </div>
    <button onClick={() => setPicking(true)} title="Use a different video" aria-label="Use a different study buddy video"
      style={{ position: 'absolute', right: 8, top: 8, border: 0, borderRadius: 16, background: 'rgba(0,0,0,.65)', color: ACCENT, cursor: 'pointer', fontSize: 12, padding: '6px 12px' }}>Change</button>
  </div>;
}

export default function StudyRoomPanel(props: StudyRoomPanelProps) {
  const { room, memberId, busy, error, minimized } = props;
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [side, setSide] = useState<SideTab | null>(null);
  const [seenChat, setSeenChat] = useState(0);
  const [effectBusy, setEffectBusy] = useState(false);
  const [focusMins, setFocusMins] = useState(() => String(Math.round(room.timer.lengths.focus / 60)));
  const [breakMins, setBreakMins] = useState(() => String(Math.round(room.timer.lengths.break / 60)));
  const [lengthsError, setLengthsError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [customBg, setCustomBg] = useState<{ image: unknown; preview: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { const tick = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(tick); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [room.messages.length, side]);
  useEffect(() => { if (side === 'chat') setSeenChat(room.messages.length); }, [side, room.messages.length]);
  useEffect(() => {
    setFocusMins(String(Math.round(room.timer.lengths.focus / 60)));
    setBreakMins(String(Math.round(room.timer.lengths.break / 60)));
  }, [room.timer.lengths.focus, room.timer.lengths.break]);
  const unread = side === 'chat' ? 0 : room.messages.length - seenChat;
  const serverNow = now + props.clockOffset;
  const remaining = room.timer.endsAt !== null ? (room.timer.endsAt - serverNow) / 1000 : room.timer.remainingSeconds;
  const expired = room.ended || serverNow >= room.expiresAt;
  const self = room.members.find(m => m.id === memberId);
  const host = self?.userId === room.hostId;
  const bg = props.effect.background;
  const alone = !expired && room.members.length <= 1;
  const status = `${room.timer.phase} · ${studyClock(remaining)} · ${room.members.length}/${room.maxParticipants}`;
  const ghost: React.CSSProperties = { border: '1px solid #5f6368', background: 'transparent', color: INK, borderRadius: 20, padding: '9px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 };
  const sectionTitle: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: 1.6, textTransform: 'uppercase', color: MUTED, margin: '14px 0 8px' };
  const copy = async () => {
    try { await navigator.clipboard.writeText(props.inviteUrl); setNotice('Invitation copied. Share it with your study group.'); }
    catch { setNotice('Copy the invitation from the field below.'); }
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault(); const text = message.trim(); if (!text || busy) return;
    if (await props.onChat(text)) setMessage('');
  };
  const pickEffect = (next: StudyEffect) => {
    if (effectBusy) return;
    setEffectBusy(true);
    props.onEffect(next).catch(() => {}).finally(() => setEffectBusy(false));
  };
  const pickBackground = (background: StudyEffect['background']) => pickEffect({ ...props.effect, background });
  const pickFilter = (filter: StudyEffect['filter']) => pickEffect({ ...props.effect, filter });
  const pickAppearance = (appearance: StudyEffect['appearance']) => pickEffect({ ...props.effect, appearance });
  const uploadCustom = (file: File) => {
    if (file.size > 8 * 1024 * 1024) { setNotice('Pick an image under 8 MB.'); return; }
    setUploading(true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          // Downscale once so every published frame stays a cheap blit.
          const canvas = document.createElement('canvas');
          canvas.width = 640; canvas.height = 360;
          const ctx = canvas.getContext('2d');
          if (!ctx || !img.naturalWidth) throw new Error('unusable image');
          const scale = Math.max(640 / img.naturalWidth, 360 / img.naturalHeight);
          const w = 640 / scale, h = 360 / scale;
          ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, 640, 360);
          const preview = String(reader.result);
          setCustomBg({ image: canvas, preview });
          pickBackground({ kind: 'custom', image: canvas, preview });
        } catch { setNotice('That image could not be used. Try another.'); }
        finally { setUploading(false); }
      };
      img.onerror = () => { setNotice('That image could not be used. Try another.'); setUploading(false); };
      img.src = String(reader.result);
    };
    reader.onerror = () => { setNotice('That image could not be used. Try another.'); setUploading(false); };
    reader.readAsDataURL(file);
  };
  const toggleSide = (tab: SideTab) => setSide(previous => (previous === tab ? null : tab));
  const saveLengths = () => {
    const focus = Math.round(Number(focusMins)), breakMinsValue = Math.round(Number(breakMins));
    if (!Number.isInteger(focus) || !Number.isInteger(breakMinsValue) || focus < 1 || breakMinsValue < 1 || focus > 120 || breakMinsValue > 120) {
      setLengthsError('Use whole minutes from 1 to 120.');
      return;
    }
    setLengthsError('');
    props.onTimer('lengths', undefined, { focus, break: breakMinsValue });
  };
  const tiles = room.members.map(member => {
    const local = member.id === memberId;
    const tags = [local ? 'you' : '', member.userId === room.hostId ? 'host' : ''].filter(Boolean).join(' · ');
    const stream = local ? props.localStream : props.remoteStreams[member.id];
    const cameraOff = local && !props.options.camera;
    const emptyLabel = local
      ? (cameraOff ? 'Camera is off' : !stream ? (busy ? 'Starting camera…' : 'Connecting…') : '')
      : (!stream ? (member.publicationId ? 'Connecting…' : 'Camera off') : '');
    return <StudyTile key={member.id} name={member.name} tags={tags} local={local}
      muted={local && !props.options.microphone} stream={stream} emptyLabel={emptyLabel}
      actionLabel={cameraOff ? 'Enable camera' : undefined} onAction={cameraOff ? () => props.onToggle('video') : undefined} />;
  });
  if (minimized && !expired) return <>
    {/* Keep media elements mounted while minimized so incoming audio continues. */}
    <div style={{ display: 'none' }} aria-hidden>{tiles}</div>
    <div style={{ position: 'fixed', right: 12, bottom: 78, zIndex: 10000, background: SURFACE, color: INK, border: '1px solid #5f6368', borderRadius: 16, boxShadow: '0 12px 50px rgba(0,0,0,.45)', fontFamily: FONT, padding: 14, width: 280 }}>
      <strong style={{ display: 'block', fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{room.name}</strong>
      <small style={{ color: ACCENT }}>{status}</small>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button style={{ ...ghost, flex: 1, justifyContent: 'center' }} onClick={props.onMinimize} aria-label="Expand study room">Expand</button>
        <button style={{ ...ghost, flex: 1, justifyContent: 'center', color: RED, borderColor: RED }} onClick={props.onLeave}>Leave</button>
      </div>
    </div>
  </>;
  if (expired) return <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: STAGE, color: INK, fontFamily: FONT, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
    <div style={{ background: SURFACE, borderRadius: 20, padding: 32, maxWidth: 420, textAlign: 'center' }}>
      <Ionicons name="videocam-off" size={40} color={MUTED} />
      <h2 style={{ margin: '12px 0 8px' }}>{room.name} has ended</h2>
      <p style={{ color: MUTED, lineHeight: 1.5 }}>The room&apos;s two-hour session has ended. Your camera and microphone have stopped.</p>
      {error && <p role="alert" style={{ color: RED, fontSize: 13 }}>{error}</p>}
      <button onClick={props.onLeave} style={{ ...ghost, margin: '8px auto 0' }}>Dismiss</button>
    </div>
  </div>;
  return <div role="dialog" aria-label="Study room video call" style={{ position: 'fixed', top: 0, left: 0, right: 0, height: '100dvh', maxHeight: '100dvh', zIndex: 10000, background: STAGE, color: INK, fontFamily: FONT, display: 'flex', flexDirection: 'column' }}>
    <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', flexShrink: 0 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong style={{ display: 'block', fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{room.name}</strong>
        <small style={{ color: ACCENT }}>{status} · ends in {studyClock((room.expiresAt - serverNow) / 1000)}</small>
      </div>
      <button style={ghost} onClick={props.onMinimize} title="Minimize and keep studying in Semestra" aria-label="Minimize study room">
        <Ionicons name="chevron-down" size={16} color={INK} /> Keep studying
      </button>
    </header>
    {error && <p role="alert" style={{ margin: '0 auto', background: 'rgba(239,68,68,.15)', border: '1px solid ' + RED, color: '#fca5a5', fontSize: 13, padding: '8px 16px', borderRadius: 20, maxWidth: 'min(640px, calc(100vw - 32px))' }}>{error}</p>}
    <main style={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: 'auto', overflowX: 'hidden', padding: 16 }}>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: gridColumns(room.members.length + (alone ? 1 : 0)), justifyContent: 'center', alignContent: 'center', minHeight: '100%', width: '100%', maxWidth: 1400, margin: '0 auto' }}>
        {tiles}
        {alone && <StudyBuddyTile key="study-buddy" />}
      </div>
    </main>
    <footer style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, padding: 14, flexWrap: 'wrap', flexShrink: 0 }}>
      <ControlButton icon={props.options.microphone ? 'mic' : 'mic-off'} title={props.options.microphone ? 'Mute microphone' : 'Unmute microphone'}
        off={!props.options.microphone} disabled={busy} onClick={() => props.onToggle('audio')} />
      <ControlButton icon={props.options.camera ? 'videocam' : 'videocam-off'} title={props.options.camera ? 'Turn camera off' : 'Turn camera on'}
        off={!props.options.camera} disabled={busy} onClick={() => props.onToggle('video')} />
      <div style={{ position: 'relative' }}>
        <ControlButton icon="chatbubble-ellipses-outline" title="Room chat" active={side === 'chat'} onClick={() => toggleSide('chat')} />
        {unread > 0 && <span style={{ position: 'absolute', top: -4, right: -4, background: ACCENT, color: '#042f2e', fontSize: 11, fontWeight: 800, minWidth: 20, height: 20, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' }}>{unread}</span>}
      </div>
      <ControlButton icon="timer-outline" title="Shared timer" active={side === 'timer'} onClick={() => toggleSide('timer')} />
      <ControlButton icon="people-outline" title="People and invite" active={side === 'room'} onClick={() => toggleSide('room')} />
      <ControlButton icon="color-wand" title="Video effects" active={side === 'effects'} onClick={() => toggleSide('effects')} />
      <ControlButton icon="refresh" title="Reconnect video" disabled={busy} onClick={props.onReconnect} />
      <ControlButton icon="log-out-outline" title="Leave study room" text="Leave" wide off onClick={props.onLeave} />
    </footer>
    {side && <aside aria-label="Study room panel" style={{ position: 'fixed', right: 0, top: 0, bottom: 0, width: 'min(380px, 100vw)', background: SURFACE, borderLeft: '1px solid #5f6368', display: 'flex', flexDirection: 'column', zIndex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid #5f6368', flexShrink: 0 }}>
        {(['chat', 'timer', 'room', 'effects'] as SideTab[]).map(tab => (
          <button key={tab} onClick={() => setSide(tab)} aria-pressed={side === tab}
            style={{ flex: 1, padding: '14px 4px', background: 'transparent', border: 0, borderBottom: '3px solid ' + (side === tab ? ACCENT : 'transparent'), color: side === tab ? INK : MUTED, fontSize: 13, fontWeight: 700, textTransform: 'capitalize', cursor: 'pointer' }}>
            {tab === 'room' ? 'People' : tab}
          </button>
        ))}
        <button onClick={() => setSide(null)} title="Close panel" aria-label="Close panel" style={{ border: 0, background: 'transparent', color: MUTED, cursor: 'pointer', padding: '14px 12px' }}>
          <Ionicons name="close" size={20} color={MUTED} />
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: 16, minHeight: 0 }}>
        {side === 'chat' && <>
          <div style={{ fontSize: 13 }}>
            {!room.messages.length && <p style={{ color: MUTED }}>Share what you&apos;re working on.</p>}
            {room.messages.map(item => <p key={item.id} style={{ margin: '8px 0', overflowWrap: 'anywhere', lineHeight: 1.45 }}><strong>{item.name}: </strong>{item.text}</p>)}
            <div ref={bottom} />
          </div>
          <form onSubmit={event => { void send(event); }} style={{ display: 'flex', gap: 8, marginTop: 12, position: 'sticky', bottom: 0, background: SURFACE, paddingTop: 8 }}>
            <input aria-label="Message your study group" placeholder="Message your study group…" maxLength={500} value={message} onChange={e => setMessage(e.target.value)}
              style={{ minWidth: 0, flex: 1, borderRadius: 20, border: '1px solid #5f6368', background: STAGE, color: INK, padding: '10px 14px', fontSize: 13 }} />
            <button type="submit" disabled={busy || !message.trim()} title="Send message" aria-label="Send message"
              style={{ border: 0, borderRadius: '50%', width: 40, height: 40, background: ACCENT, cursor: busy || !message.trim() ? 'not-allowed' : 'pointer', opacity: busy || !message.trim() ? 0.45 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="send" size={17} color="#042f2e" />
            </button>
          </form>
        </>}
        {side === 'timer' && <section aria-label="Shared Pomodoro timer" style={{ textAlign: 'center', paddingTop: 12 }}>
          <div style={{ color: MUTED, fontSize: 13 }}>{room.timer.phase === 'focus' ? 'Focus together' : 'Take a break'}</div>
          <div style={{ color: ACCENT, fontSize: 56, fontWeight: 700, fontVariantNumeric: 'tabular-nums', margin: '4px 0' }}>{studyClock(remaining)}</div>
          <small style={{ color: MUTED }}>Room time left: {studyClock((room.expiresAt - serverNow) / 1000)}</small>
          {host ? <>
            <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button disabled={busy} style={ghost} onClick={() => props.onTimer(room.timer.status === 'running' && remaining > 0 ? 'pause' : 'start')}>
                {room.timer.status === 'running' && remaining > 0 ? 'Pause' : 'Start'}
              </button>
              <button disabled={busy} style={ghost} onClick={() => props.onTimer('reset', 'focus')}>Focus</button>
              <button disabled={busy} style={ghost} onClick={() => props.onTimer('reset', 'break')}>Break</button>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-end' }}>
              <label style={{ fontSize: 12, color: MUTED, display: 'flex', flexDirection: 'column', gap: 4 }}>Focus (min)
                <input type="number" min={1} max={120} value={focusMins} disabled={busy} onChange={e => { setFocusMins(e.target.value); setLengthsError(''); }}
                  aria-label="Focus length in minutes" style={{ width: 72, borderRadius: 8, border: '1px solid #5f6368', background: STAGE, color: INK, padding: '8px 10px', fontSize: 13 }} />
              </label>
              <label style={{ fontSize: 12, color: MUTED, display: 'flex', flexDirection: 'column', gap: 4 }}>Break (min)
                <input type="number" min={1} max={120} value={breakMins} disabled={busy} onChange={e => { setBreakMins(e.target.value); setLengthsError(''); }}
                  aria-label="Break length in minutes" style={{ width: 72, borderRadius: 8, border: '1px solid #5f6368', background: STAGE, color: INK, padding: '8px 10px', fontSize: 13 }} />
              </label>
              <button disabled={busy} style={ghost} onClick={saveLengths}>Save</button>
            </div>
            {lengthsError && <p role="alert" style={{ color: '#fca5a5', fontSize: 12 }}>{lengthsError}</p>}
          </> : <p style={{ color: MUTED, fontSize: 13 }}>Focus {Math.round(room.timer.lengths.focus / 60)}m · Break {Math.round(room.timer.lengths.break / 60)}m. The host controls the shared timer.</p>}
        </section>}
        {side === 'room' && <>
          <strong style={{ fontSize: 13 }}>In this room ({room.members.length}/{room.maxParticipants})</strong>
          <div style={{ margin: '10px 0 16px' }}>
            {room.members.map(member => (
              <div key={member.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
                <span style={{ width: 32, height: 32, borderRadius: '50%', background: CHIP, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, flexShrink: 0 }}>
                  {member.name.trim().charAt(0).toUpperCase() || '?'}
                </span>
                <span style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.name}</span>
                {member.id === memberId && <small style={{ color: ACCENT }}>· you</small>}
                {member.userId === room.hostId && <small style={{ color: MUTED }}>· host</small>}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button style={ghost} onClick={() => { void copy(); }}><Ionicons name="copy-outline" size={15} color={INK} /> Invite friends</button>
            {host && <button disabled={busy} style={ghost} onClick={props.onLock}>
              <Ionicons name={room.locked ? 'lock-closed-outline' : 'lock-open-outline'} size={15} color={INK} /> {room.locked ? 'Unlock room' : 'Lock room'}
            </button>}
            {host && <button disabled={busy} style={ghost} onClick={props.onVisibility} title={room.visibility === 'open' ? 'Hide from the open lobby' : 'List in the open lobby'}>
              <Ionicons name={room.visibility === 'open' ? 'earth-outline' : 'eye-off-outline'} size={15} color={INK} /> {room.visibility === 'open' ? 'Make private' : 'Make open'}
            </button>}
            {host && <button disabled={busy} style={{ ...ghost, color: RED, borderColor: RED }} onClick={() => { if (window.confirm('End this study session for everyone?')) props.onEnd(); }}>End room</button>}
          </div>
          {notice && <p role="status" style={{ fontSize: 12 }}>{notice}</p>}
          <input readOnly value={props.inviteUrl} aria-label="Private invitation link" onFocus={e => e.target.select()}
            style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, padding: 9, borderRadius: 8, border: '1px solid #5f6368', background: STAGE, color: MUTED, fontSize: 11 }} />
        </>}
        {side === 'effects' && <>
          <p style={{ color: MUTED, fontSize: 12, marginTop: 0, lineHeight: 1.5 }}>Effects run on your device before your video is sent, and stack across sections. If your video stutters, turn them off.</p>
          {(effectBusy || uploading) && <p role="status" style={{ fontSize: 12, color: ACCENT }}>{uploading ? 'Reading image…' : 'Loading effects…'}</p>}
          {!props.options.camera && <p style={{ fontSize: 12, color: '#fbbf24' }}>Your camera is off — effects apply when you enable it.</p>}
          {notice && <p role="status" style={{ fontSize: 12 }}>{notice}</p>}
          <h4 style={sectionTitle}>Backgrounds</h4>
          <EffectOption label="No background effect" selected={bg.kind === 'off'} disabled={effectBusy}
            onSelect={() => pickBackground({ kind: 'off' })} preview={<Ionicons name="videocam" size={20} color={MUTED} />} />
          {BLUR_OPTIONS.map(option => (
            <EffectOption key={option.id} label={option.label} selected={bg.kind === 'blur' && bg.strength === option.id} disabled={effectBusy}
              onSelect={() => pickBackground({ kind: 'blur', strength: option.id })} preview={<span style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg,#6b7280,#1f2937)', filter: `blur(${option.id === 'heavy' ? 4 : 2}px)` }} />} />
          ))}
          {SCENE_OPTIONS.map(scene => (
            <EffectOption key={scene.id} label={scene.label} selected={bg.kind === 'scene' && bg.scene === scene.id} disabled={effectBusy}
              onSelect={() => pickBackground({ kind: 'scene', scene: scene.id })}
              preview={scene.id === 'night'
                ? <span style={{ position: 'relative', width: '100%', height: '100%', background: 'linear-gradient(180deg,#060b26,#0d1440)' }}><span style={{ position: 'absolute', right: 8, top: 6, width: 10, height: 10, borderRadius: 5, background: '#e8ecff' }} /></span>
                : scene.id === 'sunset'
                  ? <span style={{ width: '100%', height: '100%', background: 'linear-gradient(180deg,#7a2d5c,#f08a4b)' }} />
                  : <span style={{ width: '100%', height: '100%', background: 'linear-gradient(180deg,#0a3d5c,#062a44)' }} />} />
          ))}
          {STUDIO_PRESETS.map(preset => (
            <EffectOption key={preset.id} label={preset.label} selected={bg.kind === 'studio' && bg.preset === preset.id} disabled={effectBusy}
              onSelect={() => pickBackground({ kind: 'studio', preset: preset.id })} preview={<span style={{ width: '100%', height: '100%', background: `linear-gradient(180deg,${preset.stops[0]},${preset.stops[1]})` }} />} />
          ))}
          <EffectOption label={customBg ? 'Custom background' : 'Upload your own…'} selected={bg.kind === 'custom'} disabled={effectBusy || uploading}
            onSelect={() => {
              if (customBg && bg.kind !== 'custom') pickBackground({ kind: 'custom', image: customBg.image, preview: customBg.preview });
              else fileInput.current?.click();
            }}
            preview={customBg
              ? <img src={customBg.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <Ionicons name="cloud-upload-outline" size={20} color={MUTED} />} />
          <input ref={fileInput} type="file" accept="image/*" aria-label="Upload a custom background" style={{ display: 'none' }}
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) uploadCustom(file); }} />
          <h4 style={sectionTitle}>Filters</h4>
          {FILTER_OPTIONS.map(option => (
            <EffectOption key={option.id} label={option.label} selected={props.effect.filter.kind === option.id} disabled={effectBusy}
              onSelect={() => pickFilter({ kind: option.id })}
              preview={<span style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg,#f472b6,#facc15,#34d399,#60a5fa)', filter: option.css || undefined }} />} />
          ))}
          <h4 style={sectionTitle}>Appearance</h4>
          {APPEARANCE_OPTIONS.map(option => (
            <EffectOption key={option.id} label={option.label} selected={props.effect.appearance.kind === option.id} disabled={effectBusy}
              onSelect={() => pickAppearance({ kind: option.id })}
              preview={<Ionicons name={option.id === 'off' ? 'person-outline' : option.id === 'studio-light' ? 'sunny-outline' : 'sparkles-outline'} size={20} color={MUTED} />} />
          ))}
        </>}
      </div>
    </aside>}
  </div>;
}

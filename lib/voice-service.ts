import { Platform } from 'react-native';
import { Audio } from 'expo-av';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export interface VoiceAsset {
  uri: string;
  name: string;
  mimeType: string;
  file?: File | Blob | null;
}

export interface SpeakResponse {
  engine: 'gemini' | 'azure';
  audioUrl?: string;
  audioBase64?: string;
  mimeType?: string;
  seconds: number;
}

/**
 * Optional delivery for read-aloud. Numeric (not SSML strings) so callers
 * can't inject markup — the backend validates/clamps into SSML.
 *  - pitch: percent offset, -5 = slight drop for frustrated authority.
 *    Roast never goes above 0 (no sing-song lift).
 *  - volume: percent, 100 = normal; roast slightly under (flat, not shouty).
 * There is deliberately no speed knob: the voice runs at its natural pace
 * (a rate parameter kept making the roast sound rushed, so it was removed).
 */
export interface SpeakProsody {
  pitch?: number;
  volume?: number;
}

export interface SpeakOptions {
  preset?: 'tutor' | 'roast';
  prosody?: SpeakProsody;
  /** Frustration tier driving backend style escalation (2 roast, 3 savage). */
  tier?: number;
}

/**
 * Frustrated-peer preset — PRACTICE ROAST ONLY. The general tutor
 * read-aloud passes no options and keeps its current calm delivery.
 * Backend (voice.service.ts) clamps roast pitch ≤ 0 and forces the Azure
 * SSML path for roast (see there for why). No speed knob: natural pace.
 */
export const ROAST_SPEAK_OPTIONS: SpeakOptions = {
  preset: 'roast',
  prosody: { pitch: -5, volume: 95 },
};

// expo-file-system v19: FileSystemUploadType enum is not re-exported at the
// package root. MULTIPART = 1 is a stable native contract.
const UPLOAD_TYPE_MULTIPART = 1;

async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return { Authorization: `Bearer ${token}` };
}

function apiMessage(rawBody: string, status: number, fallback: string): string {
  try {
    const data = JSON.parse(rawBody);
    return data?.message || fallback;
  } catch {
    return `${fallback} (${status})`;
  }
}

let activeSound: Audio.Sound | null = null;
let lastVoicePath: string | null = null;

/**
 * Roast audio cache — the instant-voice trick other quiz apps use. Roast
 * lines are deterministic local templates, so PracticeSession prefetches
 * their TTS while the student reads the question; a wrong submit then plays
 * an already-cached file instead of waiting ~5s for synthesis. Keyed by a
 * hash of the exact spoken line. LRU-capped (files deleted / URLs revoked
 * on evict). Best-effort: every miss degrades to an on-demand fetch.
 */
const ROAST_AUDIO_CACHE_MAX = 8;
const roastAudioCache = new Map<string, string>();
const roastAudioInflight = new Map<string, Promise<string | null>>();

/**
 * Delivery generation for cached roast audio. Bump this whenever the roast
 * voice changes (voice, style, prosody) so stored files from the previous
 * delivery are never served: the key AND the filename carry the version,
 * and the first prefetch of a session sweeps files from older versions.
 */
const ROAST_AUDIO_CACHE_VERSION = 'v7';
const ROAST_AUDIO_FILE_PREFIX = `roast_${ROAST_AUDIO_CACHE_VERSION}_`;
let roastSweepDone = false;

/** Short deterministic key for a spoken line (djb2 hex). Exported for tests. */
export function roastAudioKey(spokenLine: string): string {
  const input = `${ROAST_AUDIO_CACHE_VERSION}:${spokenLine}`;
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return h.toString(16);
}

/** Delete roast files from older delivery versions (native only, once per session). */
async function sweepStaleRoastAudio(): Promise<void> {
  if (roastSweepDone || Platform.OS === 'web') return;
  roastSweepDone = true;
  const dir = FileSystemLegacy.cacheDirectory;
  if (!dir) return;
  try {
    const names = await FileSystemLegacy.readDirectoryAsync(dir);
    await Promise.all(
      names
        .filter((n) => n.startsWith('roast_') && n.endsWith('.mp3') && !n.startsWith(ROAST_AUDIO_FILE_PREFIX))
        .map((n) => FileSystemLegacy.deleteAsync(dir + n, { idempotent: true }).catch(() => {})),
    );
  } catch {
    /* best-effort — stale files just sit in the OS-managed cache dir */
  }
}

function touchRoastCache(key: string, uri: string): void {
  roastAudioCache.delete(key);
  roastAudioCache.set(key, uri);
  while (roastAudioCache.size > ROAST_AUDIO_CACHE_MAX) {
    const oldest = roastAudioCache.keys().next();
    if (oldest.done) break;
    const oldestKey = oldest.value as string;
    const oldestUri = roastAudioCache.get(oldestKey);
    roastAudioCache.delete(oldestKey);
    if (oldestUri) void deleteCachedRoastAudio(oldestUri).catch(() => {});
  }
}

async function deleteCachedRoastAudio(uri: string): Promise<void> {
  if (uri.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(uri);
    } catch {
      /* already revoked */
    }
    return;
  }
  await FileSystemLegacy.deleteAsync(uri, { idempotent: true });
}

function base64ToBytes(base64: string): Uint8Array {
  const bin = typeof atob === 'function' ? atob(base64) : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * Persist one roast utterance for instant replay: a cache file on native,
 * an in-memory Blob URL on web (no cache directory there). Returns the
 * playable URI, or null when the platform can't store it.
 */
async function storeRoastAudio(key: string, audioBase64: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      const blob = new Blob([base64ToBytes(audioBase64) as any], { type: 'audio/mpeg' });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }
  const dir = FileSystemLegacy.cacheDirectory;
  if (!dir) return null;
  const path = `${dir}${ROAST_AUDIO_FILE_PREFIX}${key}.mp3`;
  await FileSystemLegacy.writeAsStringAsync(path, audioBase64, {
    encoding: FileSystemLegacy.EncodingType.Base64,
  });
  return path;
}

async function fetchRoastAudio(spokenLine: string, tier?: number): Promise<string | null> {
  const headers = await authHeaders();
  const res = await fetch(`${BACKEND_URL}/voice/speak`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: spokenLine,
      preset: 'roast',
      prosody: ROAST_SPEAK_OPTIONS.prosody,
      ...(tier !== undefined ? { tier } : {}),
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as SpeakResponse;
  if (data.audioUrl) return data.audioUrl;
  if (!data.audioBase64) return null;
  try {
    return await storeRoastAudio(roastAudioKey(spokenLine), data.audioBase64);
  } catch {
    return null;
  }
}

/**
 * Prefetch TTS for roast lines that may be served (one per plausible wrong
 * pick). Fire-and-forget: resolves when the cache is warm, never throws,
 * dedupes in-flight and already-cached lines. The tier is per-question (one
 * meter read), so a single value covers every candidate line.
 */
export async function prefetchRoastAudio(spokenLines: string[], tier?: number): Promise<void> {
  void sweepStaleRoastAudio().catch(() => {});
  const lines = [...new Set((spokenLines || []).map((l) => (l || '').trim()).filter(Boolean))];
  await Promise.all(
    lines.map((line) => {
      const key = roastAudioKey(line);
      if (roastAudioCache.has(key)) return Promise.resolve();
      const inflight = roastAudioInflight.get(key);
      if (inflight) return inflight.then(() => {});
      const run = fetchRoastAudio(line, tier)
        .then((uri) => {
          roastAudioInflight.delete(key);
          if (uri) touchRoastCache(key, uri);
          return uri;
        })
        .catch(() => {
          roastAudioInflight.delete(key);
          return null;
        });
      roastAudioInflight.set(key, run);
      return run.then(() => {});
    }),
  );
}

/**
 * Synchronous cache lookup for the submit path (LRU touch on hit).
 * Returns null on miss — the caller falls back to an on-demand fetch.
 */
export function takeRoastAudioUri(spokenLine: string): string | null {
  const key = roastAudioKey((spokenLine || '').trim());
  const uri = roastAudioCache.get(key);
  if (!uri) return null;
  touchRoastCache(key, uri);
  return uri;
}

/** Test helper: clear cache entries (also deletes their files/URLs). */
export async function _clearRoastAudioForTest(): Promise<void> {
  roastSweepDone = false;
  roastAudioInflight.clear();
  const uris = [...roastAudioCache.values()];
  roastAudioCache.clear();
  await Promise.all(uris.map((uri) => deleteCachedRoastAudio(uri).catch(() => {})));
}

export async function stopVoicePlayback(): Promise<void> {
  if (activeSound) {
    try {
      await activeSound.stopAsync();
    } catch {}
    try {
      await activeSound.unloadAsync();
    } catch {}
    activeSound = null;
  }
}

/** Plays a voice URI, stopping any previous playback first. */
export async function playVoiceUri(uri: string, onDone?: () => void): Promise<void> {
  await stopVoicePlayback();
  if (Platform.OS !== 'web') {
    // Audibility gate, set on every play: without playsInSilentModeIOS an
    // iPhone on silent hears nothing, and without playThroughEarpieceAndroid
    // a device stuck on the earpiece route whispers. Recording paths set
    // their own mode when they start, so this never fights the mic.
    await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, playThroughEarpieceAndroid: false });
  }
  const { sound, status: loadStatus } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true });
  if (loadStatus && !loadStatus.isLoaded) {
    throw new Error('Voice audio failed to load.');
  }
  activeSound = sound;
  // Explicit start: shouldPlay:true normally suffices, but a redundant
  // playAsync is harmless and removes all doubt the sound was started.
  await sound.playAsync();
  sound.setOnPlaybackStatusUpdate((status: any) => {
    if (status?.didJustFinish) {
      if (activeSound === sound) activeSound = null;
      sound.unloadAsync().catch(() => {});
      onDone?.();
    }
  });
}

export interface NativeRecorder {
  stop: () => Promise<VoiceAsset>;
}

/**
 * Records on native via expo-av (m4a/AAC). Request microphone permission
 * first — the OS prompt only appears on a real device action.
 */
export async function startNativeRecording(): Promise<NativeRecorder> {
  const perm = await Audio.requestPermissionsAsync();
  if (perm.status !== 'granted') {
    throw new Error('Microphone permission denied. Enable it in Settings to use voice input.');
  }
  await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
  const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
  return {
    stop: async () => {
      await recording.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
      const uri = recording.getURI();
      if (!uri) throw new Error('Recording failed — please try again.');
      return { uri, name: `voice_${Date.now()}.m4a`, mimeType: 'audio/mp4', file: null };
    },
  };
}

export interface WebRecorder {
  stop: () => Promise<VoiceAsset>;
}

/**
 * WebM (what browsers record) → 16kHz mono WAV (what Azure STT accepts).
 * Azure's short-audio endpoint rejects audio/webm outright, so without this
 * every web voice note fails. Falls back to the original blob if the browser
 * can't decode — no worse than today.
 */
export async function webmToWav16k(blob: Blob): Promise<Blob> {
  try {
    const AC =
      (globalThis as any)?.AudioContext || (globalThis as any)?.webkitAudioContext;
    if (!AC || typeof OfflineAudioContext === 'undefined') return blob;
    const raw = await blob.arrayBuffer();
    const decodeCtx = new AC() as AudioContext;
    let decoded: AudioBuffer;
    try {
      decoded = await decodeCtx.decodeAudioData(raw.slice(0));
    } finally {
      try { await decodeCtx.close(); } catch { /* noop */ }
    }
    if (!decoded || decoded.duration <= 0 || decoded.duration > 120) return blob;
    const targetRate = 16000;
    const offline = new OfflineAudioContext(
      1,
      Math.max(1, Math.ceil(decoded.duration * targetRate)),
      targetRate
    );
    const src = offline.createBufferSource();
    src.buffer = decoded; // multi-channel auto-downmixs to mono
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const pcm = rendered.getChannelData(0);
    const wav = new ArrayBuffer(44 + pcm.length * 2);
    const v = new DataView(wav);
    const writeStr = (off: number, s: string) => {
      for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    v.setUint32(4, 36 + pcm.length * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, targetRate, true);
    v.setUint32(28, targetRate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    writeStr(36, 'data');
    v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) {
      const s = Math.max(-1, Math.min(1, pcm[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([wav], { type: 'audio/wav' });
  } catch {
    return blob;
  }
}

/** Records on web via MediaRecorder (webm/opus). Browser-only. */
export async function startWebRecording(): Promise<WebRecorder> {
  const nav = (globalThis as any)?.navigator;
  const MR = (globalThis as any)?.MediaRecorder;
  if (!nav?.mediaDevices?.getUserMedia || !MR) {
    throw new Error('Voice recording is not supported in this browser.');
  }
  const stream = await nav.mediaDevices.getUserMedia({ audio: true });
  const rec = new MR(stream);
  const chunks: any[] = [];
  rec.ondataavailable = (e: any) => {
    if (e?.data?.size) chunks.push(e.data);
  };
  const started = new Promise<void>((resolve) => {
    rec.onstart = () => resolve();
  });
  rec.start();
  await started;
  return {
    stop: () =>
      new Promise<VoiceAsset>((resolve, reject) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t: any) => t.stop());
          (async () => {
            try {
              const webm = new Blob(chunks, { type: 'audio/webm' });
              // Convert to WAV here: Azure STT rejects webm outright.
              const wav = await webmToWav16k(webm);
              const isWav = wav.type === 'audio/wav';
              resolve({
                uri: URL.createObjectURL(wav),
                name: `voice_${Date.now()}.${isWav ? 'wav' : 'webm'}`,
                mimeType: isWav ? 'audio/wav' : 'audio/webm',
                file: wav,
              });
            } catch (e: any) {
              reject(new Error(e?.message || 'Recording failed — please try again.'));
            }
          })();
        };
        rec.onerror = () => reject(new Error('Recording failed — please try again.'));
        rec.stop();
      }),
  };
}

export const VoiceService = {
  async transcribe(asset: VoiceAsset): Promise<string> {
    const headers = await authHeaders();
    const url = `${BACKEND_URL}/voice/transcribe`;
    if (Platform.OS === 'web') {
      if (!asset.file) throw new Error('Browser did not provide audio data. Please record again.');
      const form = new FormData();
      form.append('audio', asset.file, asset.name);
      const res = await fetch(url, { method: 'POST', headers, body: form });
      if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not transcribe'));
      const data = (await res.json()) as { text: string };
      return data.text;
    }
    const res = await FileSystemLegacy.uploadAsync(url, asset.uri, {
      httpMethod: 'POST',
      uploadType: UPLOAD_TYPE_MULTIPART as any,
      fieldName: 'audio',
      headers,
    } as any);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(apiMessage(String(res.body ?? ''), res.status, 'Could not transcribe'));
    }
    return (JSON.parse(res.body) as { text: string }).text;
  },

  /**
   * Reads text aloud. Returns a playable URI: remote URL when the Gemini
   * voice served it, otherwise a cache file written from inline base64.
   *
   * Optional delivery presets (backend honours them):
   *  - default (no opts) = calm tutor read-aloud (Gemini warm, unchanged).
   *  - ROAST_SPEAK_OPTIONS = frustrated peer for practice roasts only.
   *    Backend routes roast straight to Azure SSML prosody (see
   *    voice.service.ts isRoastSpeak) so pitch-down is deterministic
   *    rather than hoping Gemini's fixed warm prompt sounds dry.
   */
  async speakToUri(text: string, opts?: SpeakOptions): Promise<string> {
    const headers = await authHeaders();
    const body: Record<string, unknown> = { text };
    if (opts?.preset) body.preset = opts.preset;
    if (opts?.prosody) body.prosody = opts.prosody;
    if (opts?.tier !== undefined) body.tier = opts.tier;
    const res = await fetch(`${BACKEND_URL}/voice/speak`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Read-aloud failed'));
    const data = (await res.json()) as SpeakResponse;
    if (data.audioUrl) return data.audioUrl;
    if (!data.audioBase64) throw new Error('Read-aloud came back empty.');
    // Keep one cache file: delete the previous reply before writing the new one.
    if (lastVoicePath) {
      FileSystemLegacy.deleteAsync(lastVoicePath, { idempotent: true }).catch(() => {});
      lastVoicePath = null;
    }
    const path = `${FileSystemLegacy.cacheDirectory}voice_${Date.now()}.mp3`;
    await FileSystemLegacy.writeAsStringAsync(path, data.audioBase64, {
      encoding: FileSystemLegacy.EncodingType.Base64,
    });
    lastVoicePath = path;
    return path;
  },
};

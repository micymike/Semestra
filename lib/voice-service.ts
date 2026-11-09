import { Platform } from 'react-native';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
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
  const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true });
  activeSound = sound;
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
          try {
            const blob = new Blob(chunks, { type: 'audio/webm' });
            resolve({
              uri: URL.createObjectURL(blob),
              name: `voice_${Date.now()}.webm`,
              mimeType: 'audio/webm',
              file: blob,
            });
          } catch (e: any) {
            reject(new Error(e?.message || 'Recording failed — please try again.'));
          }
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
    const res = await FileSystem.uploadAsync(url, asset.uri, {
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
   */
  async speakToUri(text: string): Promise<string> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/voice/speak`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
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

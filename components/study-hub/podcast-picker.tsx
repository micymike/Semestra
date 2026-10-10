import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Audio } from 'expo-av';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { useAuth } from '@/contexts/auth-context';
import { apiErrorMessage } from '@/lib/api-error';

// TESTING ONLY — beta points at a local backend. Flip to BACKEND_URL before release.
const AUDIO_BASE_URL = 'http://localhost:3001';

const MAX_CHARS = 12000;

interface PodcastPickerProps {
  visible: boolean;
  onClose: () => void;
}

type Phase = 'input' | 'cooking' | 'ready';

export function PodcastPicker({ visible, onClose }: PodcastPickerProps) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('input');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);
  const [statusLine, setStatusLine] = useState('');

  useEffect(() => {
    return () => {
      sound?.unloadAsync().catch(() => {});
    };
  }, [sound]);

  const close = () => {
    sound?.unloadAsync().catch(() => {});
    setSound(null);
    setPlaying(false);
    setPhase('input');
    setAudioUrl(null);
    setStatusLine('');
    onClose();
  };

  const generate = async () => {
    if (!user) {
      Alert.alert('Sign in required', 'Podcast beta needs an account (one podcast at a time per user).', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ]);
      return;
    }
    const source = text.trim();
    if (source.length < 200) {
      Alert.alert('Too short', 'Paste at least a few paragraphs of notes (200+ characters) for a good episode.', [
        { text: 'OK' },
      ]);
      return;
    }
    setPhase('cooking');
    setStatusLine('Drafting script… (up to a minute)');
    try {
      const res = await fetch(`${AUDIO_BASE_URL}/audio/podcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, text: source.slice(0, MAX_CHARS) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        if (res.status === 409) {
          Alert.alert('Still cooking', 'Your podcast is already being made — one at a time in beta.', [
            { text: 'OK' },
          ]);
        } else {
          Alert.alert(
            'Podcast failed',
            apiErrorMessage(JSON.stringify(json), res.status, 'Could not cook your podcast. Try again.'),
            [{ text: 'OK' }],
          );
        }
        setPhase('input');
        return;
      }
      const url: string = json.data.audioUrl;
      setAudioUrl(url);
      setSeconds(json.data.seconds ?? 0);
      setPhase('ready');
    } catch (e) {
      Alert.alert('Network error', 'Is the local backend running on :3001?', [{ text: 'OK' }]);
      setPhase('input');
    }
  };

  const togglePlay = async () => {
    try {
      if (sound && playing) {
        await sound.pauseAsync();
        setPlaying(false);
        return;
      }
      if (sound && !playing) {
        await sound.playAsync();
        setPlaying(true);
        return;
      }
      if (!audioUrl) return;
      setStatusLine('Loading audio…');
      const { sound: s } = await Audio.Sound.createAsync({ uri: audioUrl });
      setSound(s);
      setStatusLine('');
      s.setOnPlaybackStatusUpdate((st: any) => {
        if (st?.didJustFinish) setPlaying(false);
      });
      await s.playAsync();
      setPlaying(true);
    } catch {
      Alert.alert('Playback failed', 'Could not play this episode. Check the URL and try again.', [{ text: 'OK' }]);
    }
  };

  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.head}>
            <View>
              <Text style={styles.eyebrow}>🎙️ BETA • 1 AT A TIME • ~10 MIN MAX</Text>
              <Text style={styles.title}>Study Podcast</Text>
            </View>
            <TouchableOpacity onPress={close} hitSlop={10} style={styles.x}>
              <Text style={styles.xText}>✕</Text>
            </TouchableOpacity>
          </View>

          {phase === 'input' && (
            <>
              <Text style={styles.hint}>Paste your notes — Host + Tutor turn them into a natural episode.</Text>
              <TextInput
                style={styles.input}
                multiline
                placeholder="Paste notes here (200+ characters)…"
                placeholderTextColor="#4b5563"
                value={text}
                onChangeText={setText}
                maxLength={MAX_CHARS}
                textAlignVertical="top"
              />
              <Text style={styles.count}>{text.length} / {MAX_CHARS}</Text>
              <TouchableOpacity style={styles.go} onPress={generate} activeOpacity={0.85}>
                <Text style={styles.goText}>🎙️ Cook my episode</Text>
              </TouchableOpacity>
              <Text style={styles.fine}>Testing build → localhost:3001. Takes ~1–3 min.</Text>
            </>
          )}

          {phase === 'cooking' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#10b981" />
              <Text style={styles.cookTitle}>Cooking your episode…</Text>
              <Text style={styles.cookHint}>{statusLine}</Text>
              <Text style={styles.cookHint}>Script → two voices → mix. Keep this open.</Text>
            </View>
          )}

          {phase === 'ready' && (
            <View style={styles.center}>
              <Text style={styles.readyGlyph}>🎧</Text>
              <Text style={styles.cookTitle}>Your episode is ready</Text>
              <Text style={styles.cookHint}>~{mins}:{String(secs).padStart(2, '0')} • Host + Tutor</Text>
              <TouchableOpacity style={styles.go} onPress={togglePlay} activeOpacity={0.85}>
                <Text style={styles.goText}>{playing ? '⏸ Pause' : '▶ Play episode'}</Text>
              </TouchableOpacity>
              {!!statusLine && <Text style={styles.cookHint}>{statusLine}</Text>}
              <TouchableOpacity
                style={styles.ghost}
                onPress={() => {
                  setPhase('input');
                  setAudioUrl(null);
                  sound?.unloadAsync().catch(() => {});
                  setSound(null);
                  setPlaying(false);
                }}
              >
                <Text style={styles.ghostText}>Make another</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#0a0f0d',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.25)',
    padding: 20,
    maxHeight: '88%',
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  eyebrow: { fontSize: 9, color: '#f59e0b', letterSpacing: 1.6, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '800', color: '#fff', marginTop: 2 },
  x: { padding: 8 },
  xText: { color: '#6b7280', fontSize: 16 },
  hint: { color: '#9ca3af', fontSize: 13, marginBottom: 10 },
  input: {
    minHeight: 150,
    maxHeight: 260,
    borderWidth: 1,
    borderColor: '#1b2b25',
    borderRadius: 10,
    backgroundColor: '#080b09',
    color: '#e5e7eb',
    padding: 12,
    fontSize: 14,
  },
  count: { color: '#4b5563', fontSize: 11, textAlign: 'right', marginTop: 4 },
  go: { backgroundColor: '#10b981', borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 12 },
  goText: { color: '#04110b', fontWeight: '800', fontSize: 15 },
  fine: { color: '#4b5563', fontSize: 11, textAlign: 'center', marginTop: 8 },
  center: { alignItems: 'center', paddingVertical: 24 },
  cookTitle: { color: '#fff', fontSize: 17, fontWeight: '800', marginTop: 12 },
  cookHint: { color: '#6b7280', fontSize: 12, marginTop: 6, textAlign: 'center' },
  readyGlyph: { fontSize: 44 },
  ghost: { marginTop: 12, padding: 10 },
  ghostText: { color: '#10b981', fontWeight: '700', fontSize: 14 },
});

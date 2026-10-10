import { createElement, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { NoteOrganizerService } from '@/lib/note-organizer-service';
import { appendFileToFormData } from '@/lib/form-data-file';
import { apiErrorMessage } from '@/lib/api-error';
import { BACKEND_URL } from '@/lib/api-config';

// Beta talks to the same backend as every other tool (prod-ready).
const AUDIO_BASE_URL = BACKEND_URL;

const MAX_CHARS = 12000;

interface PodcastPickerProps {
  visible: boolean;
  onClose: () => void;
}

interface StudySource {
  id: string;
  title: string;
  content: string;
  meta: string;
  fileUrl?: string;
  /** Semestra vault files go by id — backend pulls extracted_text itself. */
  fileId?: string;
}

type Phase = 'options' | 'list' | 'cooking' | 'ready';

export function PodcastPicker({ visible, onClose }: PodcastPickerProps) {
  const { user } = useAuth();
  const isGuest = !user;
  const [phase, setPhase] = useState<Phase>('options');
  const [sources, setSources] = useState<StudySource[]>([]);
  const [loading, setLoading] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);
  const [statusLine, setStatusLine] = useState('');
  const [playError, setPlayError] = useState('');

  const isWeb = Platform.OS === 'web';

  const promptGuest = () => {
    Alert.alert('Sign in required', 'Podcast beta needs an account (one podcast at a time per user).', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
    ]);
  };

  // ─── Sources (same logic as Notes Summary) ─────────────────────────────

  const loadMyNotes = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setPhase('list');
    try {
      const localNotes = await NoteOrganizerService.getLocalNotes();
      let notes: any[] = localNotes;
      if (notes.length === 0) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.id) {
          const { data, error } = await supabase
            .from('organized_notes')
            .select('id, title, body, folder')
            .eq('user_id', session.user.id)
            .order('created_at', { ascending: false })
            .limit(50);
          if (!error && data) {
            notes = data.map((n: any) => ({
              id: n.id, title: n.title || 'Untitled', body: n.body || '',
              folder: n.folder || 'General',
            }));
          }
        }
      }
      setSources(notes.map((n: any) => ({
        id: n.id, title: n.title, content: n.body || n.title, meta: n.folder || 'Note',
      })));
    } catch {
      Alert.alert('Error', 'Failed to load notes.', [{ text: 'OK' }]);
      setPhase('options');
    } finally {
      setLoading(false);
    }
  };

  const loadSemestraNotes = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setPhase('list');
    try {
      const { data, error } = await supabase
        .from('files')
        .select('id, title, description, file_url, category')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      setSources((data || []).map((item: any) => ({
        id: item.id,
        title: item.title || 'Untitled',
        content: item.description || item.title || '',
        meta: item.category || 'Semestra',
        fileUrl: item.file_url || undefined,
        fileId: item.id,
      })));
    } catch {
      Alert.alert('Error', 'Failed to load notes.', [{ text: 'OK' }]);
      setPhase('options');
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async () => {
    if (isGuest) { promptGuest(); return; }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/markdown'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const fileName = asset.name;
      const isText = fileName.toLowerCase().endsWith('.txt') || fileName.toLowerCase().endsWith('.md');
      setLoading(true);
      let content = '';
      if (isText) {
        content = await FileSystem.readAsStringAsync(asset.uri);
      } else {
        const formData = new FormData();
        await appendFileToFormData(formData, 'file', asset.uri, fileName, asset.mimeType || 'application/pdf');
        const response = await fetch(`${AUDIO_BASE_URL}/file-extraction/extract-text`, {
          method: 'POST',
          body: formData,
        });
        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          throw new Error(apiErrorMessage(errText, response.status, 'Text extraction failed'));
        }
        const data = await response.json();
        content = data.data?.extractedText || '';
      }
      if (!content.trim()) {
        Alert.alert('No content', 'Could not extract text from this file.', [{ text: 'OK' }]);
        return;
      }
      cook({ content, title: fileName });
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to upload file.', [{ text: 'OK' }]);
    } finally {
      setLoading(false);
    }
  };

  // ─── Cook ──────────────────────────────────────────────────────────────

  const handleSelectSource = async (source: StudySource) => {
    // Vault files: backend pulls extracted_text by fileId — no download needed.
    if (source.fileId) {
      cook({ fileId: source.fileId, title: source.title });
      return;
    }
    let content = source.content;
    // Short community blurb + a file behind it? Grab the real text on demand.
    if (source.fileUrl && content.length < 200) {
      setLoading(true);
      try {
        const fileName = source.title.toLowerCase().endsWith('.pdf') ? source.title : `${source.title}.pdf`;
        const downloadRes = await FileSystem.downloadAsync(
          source.fileUrl,
          `${FileSystem.cacheDirectory}${Date.now()}-${fileName}`,
        );
        if (downloadRes.status >= 400) throw new Error(`Download failed (${downloadRes.status})`);
        const formData = new FormData();
        await appendFileToFormData(formData, 'file', downloadRes.uri, fileName, 'application/pdf');
        const response = await fetch(`${AUDIO_BASE_URL}/file-extraction/extract-text`, {
          method: 'POST',
          body: formData,
        });
        if (response.ok) {
          const data = await response.json();
          const extracted = data.data?.extractedText || '';
          if (extracted.trim().length > 200) content = extracted;
        }
      } catch {
        // Fall through with whatever content we have
      } finally {
        setLoading(false);
      }
    }
    if (content.trim().length < 200) {
      Alert.alert('Too short', 'This note has too little text for an episode (need 200+ characters).', [
        { text: 'OK' },
      ]);
      return;
    }
    cook({ content, title: source.title });
  };

  const cook = async (input: { content?: string; fileId?: string; title: string }) => {
    if (!user) { promptGuest(); return; }
    setPhase('cooking');
    setStatusLine(`Drafting “${input.title.slice(0, 40)}”… (up to a minute)`);
    try {
      const res = await fetch(`${AUDIO_BASE_URL}/audio/podcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          text: input.content?.slice(0, MAX_CHARS),
          fileId: input.fileId,
        }),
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
        setPhase('options');
        return;
      }
      setAudioUrl(json.data.audioUrl);
      setSeconds(json.data.seconds ?? 0);
      setPhase('ready');
    } catch {
      Alert.alert('Network error', 'Is the local backend running on :3001?', [{ text: 'OK' }]);
      setPhase('options');
    }
  };

  // ─── Player ────────────────────────────────────────────────────────────

  const togglePlay = async () => {
    // Oct 10: expo-av Sound is flaky on web (large WAVs fail silently) — web
    // uses a native <audio> element instead (see ready phase). This path is
    // native-only, and surfaces the REAL error instead of swallowing it.
    setPlayError('');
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
    } catch (e: any) {
      const real = e?.message || String(e);
      setPlayError(real.slice(0, 160));
      Alert.alert('Playback failed', real.slice(0, 300), [{ text: 'OK' }]);
    }
  };

  const close = () => {
    sound?.unloadAsync().catch(() => {});
    setSound(null);
    setPlaying(false);
    setPhase('options');
    setSources([]);
    setAudioUrl(null);
    setStatusLine('');
    onClose();
  };

  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <View>
              <Text style={styles.eyebrow}>BETA • 1 AT A TIME • ~10 MIN MAX</Text>
              <Text style={styles.title}>Study Podcast</Text>
            </View>
            <TouchableOpacity onPress={close} hitSlop={10} style={styles.x}>
              <Text style={styles.xText}>✕</Text>
            </TouchableOpacity>
          </View>

          {phase === 'options' && (
            <ScrollView showsVerticalScrollIndicator={false}>
              <TouchableOpacity style={styles.optionCard} onPress={loadMyNotes} disabled={loading}>
                <IconSymbol name="doc.text.fill" size={24} color="#10b981" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Import from My Notes</Text>
                  <Text style={styles.optionSub}>Episodes from your Study Hub notes</Text>
                </View>
                <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.optionCard} onPress={loadSemestraNotes} disabled={loading}>
                <IconSymbol name="globe" size={24} color="#3b82f6" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>From Semestra</Text>
                  <Text style={styles.optionSub}>Community notes and past papers</Text>
                </View>
                <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.optionCard} onPress={handleUpload} disabled={loading}>
                <IconSymbol name="square.and.arrow.up" size={24} color="#f59e0b" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Upload file</Text>
                  <Text style={styles.optionSub}>PDF, DOCX or text from your device</Text>
                </View>
                <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
              </TouchableOpacity>
              {loading && <ActivityIndicator size="small" color="#10b981" style={{ marginTop: 12 }} />}
            </ScrollView>
          )}

          {phase === 'list' && (
            <ScrollView showsVerticalScrollIndicator={false}>
              {loading && <ActivityIndicator size="small" color="#10b981" />}
              {!loading && sources.length === 0 && (
                <Text style={styles.hint}>No notes found here yet.</Text>
              )}
              {sources.map((s) => (
                <TouchableOpacity key={s.id} style={styles.sourceCard} onPress={() => handleSelectSource(s)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sourceTitle} numberOfLines={1}>{s.title}</Text>
                    <Text style={styles.sourceMeta}>{s.meta}</Text>
                  </View>
                  <IconSymbol name="mic.fill" size={20} color="#10b981" />
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={styles.ghost} onPress={() => setPhase('options')}>
                <Text style={styles.ghostText}>← Back to sources</Text>
              </TouchableOpacity>
            </ScrollView>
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
              <IconSymbol name="mic.fill" size={44} color="#10b981" />
              <Text style={styles.cookTitle}>Your episode is ready</Text>
              <Text style={styles.cookHint}>~{mins}:{String(secs).padStart(2, '0')} • Host + Tutor</Text>
              {isWeb && !!audioUrl ? (
                // Web: plain <audio> — bulletproof for WAV, sidesteps expo-av.
                <View style={styles.webPlayer}>
                  {createElement('audio', {
                    controls: true,
                    src: audioUrl,
                    style: { width: '100%', marginTop: 12 },
                    preload: 'metadata',
                  } as any)}
                </View>
              ) : (
                <TouchableOpacity style={styles.go} onPress={togglePlay} activeOpacity={0.85}>
                  <Text style={styles.goText}>{playing ? '⏸ Pause' : '▶ Play episode'}</Text>
                </TouchableOpacity>
              )}
              {!!playError && <Text style={styles.errHint}>{playError}</Text>}
              {!!statusLine && <Text style={styles.cookHint}>{statusLine}</Text>}
              <TouchableOpacity style={styles.ghost} onPress={() => setPhase('options')}>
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
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  sheet: {
    backgroundColor: '#0a0f0d',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.25)',
    padding: 20,
    paddingBottom: 30,
    width: '92%',
    maxWidth: 520,
    maxHeight: '88%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#1e2b25', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  eyebrow: { fontSize: 9, color: '#f59e0b', letterSpacing: 1.6, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '800', color: '#fff', marginTop: 2 },
  x: { padding: 8 },
  xText: { color: '#6b7280', fontSize: 16 },
  hint: { color: '#9ca3af', fontSize: 13, marginBottom: 10 },
  optionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#1b2b25',
    backgroundColor: '#080b09', marginBottom: 10,
  },
  optionTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  optionSub: { color: '#6b7280', fontSize: 12, marginTop: 2 },
  sourceCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#1b2b25',
    backgroundColor: '#080b09', marginBottom: 8,
  },
  sourceTitle: { color: '#e5e7eb', fontSize: 14, fontWeight: '600' },
  sourceMeta: { color: '#4b5563', fontSize: 11, marginTop: 2 },
  go: { backgroundColor: '#10b981', borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 12, minWidth: 200 },
  goText: { color: '#04110b', fontWeight: '800', fontSize: 15 },
  center: { alignItems: 'center', paddingVertical: 24 },
  cookTitle: { color: '#fff', fontSize: 17, fontWeight: '800', marginTop: 12 },
  cookHint: { color: '#6b7280', fontSize: 12, marginTop: 6, textAlign: 'center' },
  webPlayer: { width: '100%', marginTop: 4 },
  errHint: { color: '#f87171', fontSize: 11, marginTop: 8, textAlign: 'center' },
  ghost: { marginTop: 12, padding: 10, alignItems: 'center' },
  ghostText: { color: '#10b981', fontWeight: '700', fontSize: 14 },
});

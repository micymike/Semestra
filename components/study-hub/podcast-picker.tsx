import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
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
import { EpisodePlayer } from '@/components/audio/episode-player';

// Beta talks to the same backend as every other tool (prod-ready).
const AUDIO_BASE_URL = BACKEND_URL;

const MAX_CHARS = 200000;
// Study Hub podcast is cooked with Azure TTS (backend audio.service).
// 10-min cap by words: clear talk-podcast speech ≈ 150–160 wpm, so
// 1,600 words at 160 wpm ≈ 10 minutes. Long sources are AUTO-SUMMARIZED
// by the backend (NotebookLM-style) — the picker never rejects for length,
// it just shows an inline notice while the backend condenses to ~10 minutes.
const PODCAST_WORDS_PER_MINUTE = 160;
const PODCAST_MAX_WORDS = 1600;

const countPodcastWords = (text: string): number => {
  const trimmed = (text || '').trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

/** True when over the 10-min budget (backend will summarize it down). */
const isLongSource = (text: string): boolean =>
  countPodcastWords(text) > PODCAST_MAX_WORDS;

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
  // Oct 10: paginated + searchable source lists. Semestra/cloud page on the
  // server (ilike + range); on-device notes filter in memory.
  const [listKind, setListKind] = useState<'mine' | 'semestra' | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [localCache, setLocalCache] = useState<any[]>([]);
  const [localMode, setLocalMode] = useState(false);
  const searchTimer = useRef<any>(null);
  const PAGE_SIZE = 20;
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [statusLine, setStatusLine] = useState('');
  // Long sources: backend summarizes to ~10 min (NotebookLM-style).
  const [longNotice, setLongNotice] = useState(false);
  const [sourceSummary, setSourceSummary] = useState(false);


  const promptGuest = () => {
    Alert.alert('Sign in required', 'Podcast beta needs an account (one podcast at a time per user).', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
    ]);
  };

  // ─── Sources (same logic as Notes Summary) ─────────────────────────────

  const toMineSource = (n: any): StudySource => ({
    id: n.id, title: n.title, content: n.body || n.title, meta: n.folder || 'Note',
  });

  const loadMyNotes = async (opts?: { q?: string; p?: number; append?: boolean }) => {
    if (isGuest) { promptGuest(); return; }
    const q = (opts?.q ?? query).trim();
    const p = opts?.p ?? 0;
    if (!opts?.append) {
      setLoading(true);
      setPhase('list');
      setListKind('mine');
    } else {
      setLoadingMore(true);
    }
    try {
      // On-device notes (once loaded): filter + slice in memory.
      if (localMode && localCache.length > 0) {
        const filtered = localCache.filter((n: any) =>
          !q || (n.title || '').toLowerCase().includes(q.toLowerCase()),
        );
        const next = filtered.slice(0, (p + 1) * PAGE_SIZE).map(toMineSource);
        setSources(next);
        setPage(p);
        setHasMore(filtered.length > next.length);
        return;
      }
      if (p === 0 && !opts?.append) {
        const localNotes = await NoteOrganizerService.getLocalNotes();
        if (localNotes.length > 0) {
          setLocalCache(localNotes);
          setLocalMode(true);
          const filtered = localNotes.filter((n: any) =>
            !q || (n.title || '').toLowerCase().includes(q.toLowerCase()),
          );
          setSources(filtered.slice(0, PAGE_SIZE).map(toMineSource));
          setPage(0);
          setHasMore(filtered.length > PAGE_SIZE);
          return;
        }
        setLocalMode(false);
      }
      // Cloud notes: server search + pages.
      setLocalMode(false);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.id) {
        setSources([]);
        setHasMore(false);
        return;
      }
      let req = supabase
        .from('organized_notes')
        .select('id, title, body, folder')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false });
      if (q) req = req.ilike('title', `%${q}%`);
      const from = p * PAGE_SIZE;
      const { data, error } = await req.range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      const rows = (data || []).map(toMineSource);
      setSources(opts?.append ? [...sources, ...rows] : rows);
      setPage(p);
      setHasMore(rows.length === PAGE_SIZE);
    } catch {
      Alert.alert('Error', 'Failed to load notes.', [{ text: 'OK' }]);
      if (!opts?.append) setPhase('options');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const loadSemestraNotes = async (opts?: { q?: string; p?: number; append?: boolean }) => {
    if (isGuest) { promptGuest(); return; }
    const q = (opts?.q ?? query).trim();
    const p = opts?.p ?? 0;
    if (!opts?.append) {
      setLoading(true);
      setPhase('list');
      setListKind('semestra');
    } else {
      setLoadingMore(true);
    }
    try {
      let req = supabase
        .from('files')
        .select('id, title, description, file_url, category')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false });
      if (q) req = req.ilike('title', `%${q}%`);
      const from = p * PAGE_SIZE;
      const { data, error } = await req.range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      const rows = (data || []).map((item: any) => ({
        id: item.id,
        title: item.title || 'Untitled',
        content: item.description || item.title || '',
        meta: item.category || 'Semestra',
        fileUrl: item.file_url || undefined,
        fileId: item.id,
      }));
      setSources(opts?.append ? [...sources, ...rows] : rows);
      setPage(p);
      setHasMore(rows.length === PAGE_SIZE);
    } catch {
      Alert.alert('Error', 'Failed to load notes.', [{ text: 'OK' }]);
      if (!opts?.append) setPhase('options');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const openList = (kind: 'mine' | 'semestra') => {
    setQuery('');
    setPage(0);
    setSources([]);
    setHasMore(false);
    setLocalCache([]);
    setLocalMode(false);
    if (kind === 'mine') loadMyNotes({ q: '', p: 0 });
    else loadSemestraNotes({ q: '', p: 0 });
  };

  const reloadList = (kind: 'mine' | 'semestra', q: string) => {
    setQuery(q);
    if (kind === 'mine') loadMyNotes({ q, p: 0 });
    else loadSemestraNotes({ q, p: 0 });
  };

  const loadMore = () => {
    if (loadingMore || !hasMore) return;
    const p = page + 1;
    if (listKind === 'mine') loadMyNotes({ p, append: true });
    else if (listKind === 'semestra') loadSemestraNotes({ p, append: true });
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
      setLongNotice(isLongSource(content));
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
    setLongNotice(isLongSource(content));
    cook({ content, title: source.title });
  };

  const cook = async (input: { content?: string; fileId?: string; title: string }) => {
    if (!user) { promptGuest(); return; }
    // Long body text is summarized by the backend (NotebookLM-style) —
    // the picker only flags the inline notice, never rejects for length.
    if (input.content) {
      setLongNotice(isLongSource(input.content));
    } else {
      // fileId length is unknown client-side — the backend flag confirms it.
      setLongNotice(false);
    }
    setPhase('cooking');
    setStatusLine(`Cooking “${input.title.slice(0, 40)}”… (script + voices — give it a few minutes)`);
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
        } else if (res.status === 429) {
          Alert.alert('Daily limit reached', '2 episodes per day in beta — failed cooks never count. Come back tomorrow.', [
            { text: 'OK' },
          ]);
        } else if (res.status === 400) {
          // Only empty/invalid input lands here — long sources never 400.
          Alert.alert(
            'Could not cook your podcast',
            apiErrorMessage(JSON.stringify(json), res.status, 'Could not cook your podcast. Try again.'),
            [{ text: 'OK' }],
          );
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
      setSourceSummary(json.data.sourceSummary === true);
      setPhase('ready');
    } catch {
      Alert.alert('Network error', 'Is the local backend running on :3001?', [{ text: 'OK' }]);
      setPhase('options');
    }
  };

  const close = () => {
    setPhase('options');
    setSources([]);
    setAudioUrl(null);
    setStatusLine('');
    setLongNotice(false);
    setSourceSummary(false);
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
              <Text style={styles.eyebrow}>BETA • 2/DAY • 1 AT A TIME • ~10 MIN MAX</Text>
              <Text style={styles.title}>Study Podcast</Text>
            </View>
            <TouchableOpacity onPress={close} hitSlop={10} style={styles.x}>
              <Text style={styles.xText}>✕</Text>
            </TouchableOpacity>
          </View>

          {phase === 'options' && (
            <ScrollView showsVerticalScrollIndicator={false}>
              <TouchableOpacity style={styles.optionCard} onPress={() => openList('mine')} disabled={loading}>
                <IconSymbol name="doc.text.fill" size={24} color="#0F766E" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Import from My Notes</Text>
                  <Text style={styles.optionSub}>Episodes from your Study Hub notes</Text>
                </View>
                <IconSymbol name="chevron.right" size={16} color="#4B5563" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.optionCard} onPress={() => openList('semestra')} disabled={loading}>
                <IconSymbol name="globe" size={24} color="#3b82f6" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>From Semestra</Text>
                  <Text style={styles.optionSub}>Community notes and past papers</Text>
                </View>
                <IconSymbol name="chevron.right" size={16} color="#4B5563" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.optionCard} onPress={handleUpload} disabled={loading}>
                <IconSymbol name="square.and.arrow.up" size={24} color="#f59e0b" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Upload file</Text>
                  <Text style={styles.optionSub}>PDF, DOCX or text from your device</Text>
                </View>
                <IconSymbol name="chevron.right" size={16} color="#4B5563" />
              </TouchableOpacity>
              {loading && <ActivityIndicator size="small" color="#0F766E" style={{ marginTop: 12 }} />}
            </ScrollView>
          )}

          {phase === 'list' && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.searchRow}>
                <IconSymbol name="magnifyingglass" size={16} color="#4B5563" />
                <TextInput
                  style={styles.searchInput}
                  placeholder={listKind === 'semestra' ? 'Search community notes…' : 'Search your notes…'}
                  placeholderTextColor="#4B5563"
                  value={query}
                  onChangeText={(t) => {
                    setQuery(t);
                    if (listKind) {
                      if (searchTimer.current) clearTimeout(searchTimer.current);
                      const k = listKind;
                      searchTimer.current = setTimeout(() => reloadList(k, t), 450);
                    }
                  }}
                  returnKeyType="search"
                  onSubmitEditing={() => listKind && reloadList(listKind, query)}
                />
                {query.length > 0 && (
                  <TouchableOpacity
                    hitSlop={8}
                    onPress={() => listKind && reloadList(listKind, '')}
                  >
                    <IconSymbol name="xmark.circle.fill" size={16} color="#4B5563" />
                  </TouchableOpacity>
                )}
              </View>
              {loading && <ActivityIndicator size="small" color="#0F766E" />}
              {!loading && sources.length === 0 && (
                <Text style={styles.hint}>
                  {query ? `No matches for “${query}”.` : 'No notes found here yet.'}
                </Text>
              )}
              {sources.map((s) => (
                <TouchableOpacity key={s.id} style={styles.sourceCard} onPress={() => handleSelectSource(s)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sourceTitle} numberOfLines={1}>{s.title}</Text>
                    <Text style={styles.sourceMeta}>{s.meta}</Text>
                  </View>
                  <IconSymbol name="mic.fill" size={20} color="#0F766E" />
                </TouchableOpacity>
              ))}
              {!loading && hasMore && (
                <TouchableOpacity
                  style={styles.moreBtn}
                  onPress={loadMore}
                  disabled={loadingMore}
                  activeOpacity={0.85}
                >
                  {loadingMore ? (
                    <ActivityIndicator size="small" color="#0F766E" />
                  ) : (
                    <Text style={styles.moreText}>Show more</Text>
                  )}
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.ghost} onPress={() => { setQuery(''); setPage(0); setPhase('options'); }}>
                <Text style={styles.ghostText}>← Back to sources</Text>
              </TouchableOpacity>
            </ScrollView>
          )}

          {phase === 'cooking' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#0F766E" />
              <Text style={styles.cookTitle}>Cooking your episode…</Text>
              <Text style={styles.cookHint}>{statusLine}</Text>
              {longNotice && (
                <Text style={styles.longNotice}>We&apos;ll summarize this to ~10 minutes automatically.</Text>
              )}
              <Text style={styles.cookHint}>Script → two voices → mix. Keep this open.</Text>
            </View>
          )}

          {phase === 'ready' && (
            <View style={styles.center}>
              <IconSymbol name="mic.fill" size={44} color="#0F766E" />
              <Text style={styles.cookTitle}>Your episode is ready</Text>
              <Text style={styles.cookHint}>~{mins}:{String(secs).padStart(2, '0')} • Host + Tutor</Text>
              {sourceSummary && (
                <Text style={styles.longNotice}>Summarized your notes to 10 minutes.</Text>
              )}
              {!!audioUrl && <EpisodePlayer url={audioUrl} />}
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
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#99F6E4',
    padding: 20,
    paddingBottom: 30,
    width: '92%',
    maxWidth: 520,
    maxHeight: '88%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#FFFFFF', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  eyebrow: { fontSize: 9, color: '#f59e0b', letterSpacing: 1.6, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '800', color: '#11181C', marginTop: 2 },
  x: { padding: 8 },
  xText: { color: '#4B5563', fontSize: 16 },
  hint: { color: '#4B5563', fontSize: 13, marginBottom: 10 },
  optionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF', marginBottom: 10,
  },
  optionTitle: { color: '#11181C', fontSize: 15, fontWeight: '700' },
  optionSub: { color: '#4B5563', fontSize: 12, marginTop: 2 },
  sourceCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF', marginBottom: 8,
  },
  sourceTitle: { color: '#11181C', fontSize: 14, fontWeight: '600' },
  sourceMeta: { color: '#4B5563', fontSize: 11, marginTop: 2 },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10,
    borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF',
    marginBottom: 10,
  },
  searchInput: { flex: 1, color: '#11181C', fontSize: 14, padding: 0 },
  moreBtn: {
    borderWidth: 1, borderColor: '#99F6E4', borderRadius: 10,
    padding: 12, alignItems: 'center', marginTop: 4, marginBottom: 4,
  },
  moreText: { color: '#0F766E', fontWeight: '800', fontSize: 14 },
  go: { backgroundColor: '#14B8A6', borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 12, minWidth: 200 },
  goText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  center: { alignItems: 'center', paddingVertical: 24 },
  cookTitle: { color: '#11181C', fontSize: 17, fontWeight: '800', marginTop: 12 },
  cookHint: { color: '#4B5563', fontSize: 12, marginTop: 6, textAlign: 'center' },
  longNotice: { color: '#0F766E', fontSize: 12, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  ghost: { marginTop: 12, padding: 10, alignItems: 'center' },
  ghostText: { color: '#0F766E', fontWeight: '700', fontSize: 14 },
});

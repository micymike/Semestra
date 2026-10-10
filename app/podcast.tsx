import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '@/lib/alert';
import { useAuth } from '@/contexts/auth-context';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { PodcastPicker } from '@/components/study-hub/podcast-picker';
import { EpisodePlayer } from '@/components/audio/episode-player';
import { BACKEND_URL } from '@/lib/api-config';

// Beta talks to the same backend as every other tool (prod-ready).
const AUDIO_BASE_URL = BACKEND_URL;

interface Episode {
  id: string;
  title: string;
  source_title?: string;
  audio_url: string;
  duration_seconds: number;
  created_at: string;
}

export default function PodcastScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`${AUDIO_BASE_URL}/audio/podcasts?userId=${user.id}`);
      const json = await res.json().catch(() => ({}));
      if (json?.success) setEpisodes(json.data ?? []);
    } catch {
      // Stay silent on list failures; empty state covers it.
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (ep: Episode) => {
    if (!user) return;
    try {
      await fetch(`${AUDIO_BASE_URL}/audio/podcasts/${ep.id}?userId=${user.id}`, { method: 'DELETE' });
      setEpisodes((prev) => prev.filter((p) => p.id !== ep.id));
    } catch {
      Alert.alert('Delete failed', 'Try again.', [{ text: 'OK' }]);
    }
  };

  const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <ScrollView
      style={[styles.root, { paddingTop: insets.top }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#10b981" />}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={styles.backBtn}>
          <Text style={styles.backGlyph}>‹</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>BETA • 2/DAY • 1 AT A TIME • ~10 MIN MAX</Text>
          <Text style={styles.title}>Study Podcasts</Text>
        </View>
        <TouchableOpacity style={styles.newBtn} onPress={() => setComposerOpen(true)} activeOpacity={0.85}>
          <IconSymbol name="plus" size={15} color="#04110b" />
          <Text style={styles.newText}>New</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#10b981" style={{ marginTop: 40 }} />
      ) : episodes.length === 0 ? (
        <View style={styles.empty}>
          <IconSymbol name="mic.fill" size={52} color="#10b981" />
          <Text style={styles.emptyTitle}>No episodes yet</Text>
          <Text style={styles.emptyHint}>Turn any note into a Host + Tutor episode. Pull to refresh.</Text>
          <TouchableOpacity style={styles.go} onPress={() => setComposerOpen(true)} activeOpacity={0.85}>
            <Text style={styles.goText}>Cook my first episode</Text>
          </TouchableOpacity>
        </View>
      ) : (
        episodes.map((ep) => (
          <View key={ep.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={2}>{ep.title}</Text>
                <Text style={styles.cardMeta}>{fmtDur(ep.duration_seconds)} • {new Date(ep.created_at).toLocaleDateString()}</Text>
              </View>
              <TouchableOpacity onPress={() => remove(ep)} hitSlop={10} style={styles.del}>
                <IconSymbol name="trash" size={17} color="#6b7280" />
              </TouchableOpacity>
            </View>
            <EpisodePlayer url={ep.audio_url} />
          </View>
        ))
      )}

      <PodcastPicker visible={composerOpen} onClose={() => { setComposerOpen(false); load(); }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  content: { padding: 20, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  backBtn: {
    width: 32, height: 32, borderRadius: 8, borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)', backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  backGlyph: { color: '#10b981', fontSize: 20, marginTop: -2 },
  eyebrow: { fontSize: 9, color: '#f59e0b', letterSpacing: 1.6, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '800', color: '#fff' },
  newBtn: { backgroundColor: '#10b981', borderRadius: 9, paddingVertical: 10, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 4 },
  newText: { color: '#04110b', fontWeight: '800', fontSize: 14 },
  empty: { alignItems: 'center', marginTop: 60 },
  emptyTitle: { color: '#fff', fontSize: 18, fontWeight: '800', marginTop: 12 },
  emptyHint: { color: '#6b7280', fontSize: 13, marginTop: 6, textAlign: 'center' },
  go: { backgroundColor: '#10b981', borderRadius: 10, padding: 14, marginTop: 16, minWidth: 220, alignItems: 'center' },
  goText: { color: '#04110b', fontWeight: '800', fontSize: 15 },
  card: {
    borderWidth: 1, borderColor: '#1b2b25', backgroundColor: '#080b09',
    borderRadius: 12, padding: 14, marginBottom: 12,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  cardMeta: { color: '#4b5563', fontSize: 11, marginTop: 3 },
  del: { padding: 6 },
});

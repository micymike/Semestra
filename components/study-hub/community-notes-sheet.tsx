/**
 * CommunityNotesSheet — the returned Community Notes section backend.
 *
 * Lists shared notes + past papers (`files` with ownership_scope =
 * 'community'), searchable, tap to summarize via the same
 * NotesSummaryGenerator the pickers use. Same query shape as the
 * "From Semestra" picker source so both surfaces always agree.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { supabase } from '@/lib/supabase-client';
import { Alert } from '@/lib/alert';
import { NotesSummaryGenerator } from '@/components/summary/notes-summary-generator';

interface CommunityFile {
  id: string;
  title: string;
  content: string;
  category: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

export function CommunityNotesSheet({ visible, onClose }: Props) {
  const { palette, isDark } = useTheme();
  const { user } = useAuth();
  const isGuest = !user;
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<CommunityFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CommunityFile | null>(null);
  const [showSummary, setShowSummary] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setSelected(null);
    setShowSummary(false);
    if (isGuest) return;
    let live = true;
    setLoading(true);
    (async () => {
      try {
        const { data, error } = await supabase
          .from('files')
          .select('id, title, description, category')
          .eq('ownership_scope', 'community')
          .neq('category', 'OTHER')
          .not('category', 'is', null)
          .order('created_at', { ascending: false })
          .limit(50);
        if (!live) return;
        if (error) throw error;
        setFiles((data || []).map((item: any) => ({
          id: String(item.id),
          title: item.title || 'Untitled',
          content: item.description || item.title || '',
          category: item.category || 'Semestra',
        })));
      } catch {
        if (live) Alert.alert('Error', 'Failed to load community notes.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [visible, isGuest]);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? files.filter((f) => f.title.toLowerCase().includes(q) || f.category.toLowerCase().includes(q))
    : files;

  const openFile = (f: CommunityFile) => {
    setSelected(f);
    setShowSummary(true);
  };

  const handleClose = () => {
    setSelected(null);
    setShowSummary(false);
    onClose();
  };

  return (
    <>
      <Modal transparent visible={visible && !showSummary} animationType="fade" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: palette.text }]}>Community Notes</Text>
                <Text style={[styles.subtitle, { color: palette.muted }]}>Shared notes & past papers</Text>
              </View>
              <TouchableOpacity onPress={handleClose} hitSlop={10} accessibilityLabel="Close community notes">
                <IconSymbol name="xmark.circle.fill" size={22} color={palette.muted} />
              </TouchableOpacity>
            </View>

            {isGuest ? (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyTitle, { color: palette.text }]}>Sign in to browse</Text>
                <Text style={[styles.emptySub, { color: palette.muted }]}>Community notes need an account.</Text>
              </View>
            ) : (
              <>
                <View style={[styles.searchRow, { backgroundColor: palette.bg, borderColor: palette.border }]}>
                  <IconSymbol name="magnifyingglass" size={14} color={palette.muted} />
                  <TextInput
                    style={[styles.searchInput, { color: palette.text }]}
                    placeholder="Search community notes…"
                    placeholderTextColor={palette.muted}
                    value={query}
                    onChangeText={setQuery}
                    returnKeyType="search"
                  />
                  {query.length > 0 ? (
                    <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                      <IconSymbol name="xmark.circle.fill" size={14} color={palette.muted} />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {loading ? (
                  <View style={styles.emptyState}>
                    <ActivityIndicator size="large" color="#0F766E" />
                    <Text style={[styles.emptySub, { color: palette.muted }]}>Loading…</Text>
                  </View>
                ) : filtered.length === 0 ? (
                  <View style={styles.emptyState}>
                    <IconSymbol name="doc.text.fill" size={36} color={palette.muted} />
                    <Text style={[styles.emptyTitle, { color: palette.text }]}>No notes found</Text>
                    <Text style={[styles.emptySub, { color: palette.muted }]}>
                      {files.length === 0 ? 'Nothing shared yet — be the first from My Notes.' : 'Try a different search.'}
                    </Text>
                  </View>
                ) : (
                  <FlatList
                    data={filtered}
                    keyExtractor={(f) => f.id}
                    style={{ maxHeight: 420 }}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
                    renderItem={({ item }) => (
                      <TouchableOpacity
                        style={[styles.row, { backgroundColor: palette.bg, borderColor: palette.border }]}
                        onPress={() => openFile(item)}
                        activeOpacity={0.7}
                      >
                        <IconSymbol name="doc.text.fill" size={16} color={isDark ? palette.primary : '#0F766E'} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>{item.title}</Text>
                          <Text style={[styles.rowMeta, { color: palette.muted }]} numberOfLines={1}>{item.category}</Text>
                        </View>
                        <IconSymbol name="chevron.right" size={14} color={palette.muted} />
                      </TouchableOpacity>
                    )}
                  />
                )}
              </>
            )}
          </View>
        </View>
      </Modal>

      {selected ? (
        <NotesSummaryGenerator
          visible={showSummary}
          onClose={() => { setShowSummary(false); setSelected(null); }}
          sourceId={selected.id}
          sourceTitle={selected.title}
          sourceContent={selected.content}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  sheet: { width: '92%', maxHeight: '80%', borderRadius: 16, borderWidth: 1, padding: 16 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '800' },
  subtitle: { fontSize: 12, marginTop: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 12 },
  searchInput: { flex: 1, fontSize: 14 },
  emptyState: { alignItems: 'center', paddingVertical: 28, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowMeta: { fontSize: 11, marginTop: 1 },
});

export default CommunityNotesSheet;

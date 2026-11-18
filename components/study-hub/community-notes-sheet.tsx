/**
 * CommunityNotesSheet — the returned Community Notes section.
 *
 * Lists shared notes & past papers (`files` with ownership_scope =
 * 'community'), searchable. Tapping a note opens its OPTIONS
 * (Summary / Quiz / Mock exam) — never straight into generation.
 * Each option reuses the same generator the pickers use, with the same
 * download + extract-text pipeline for files with no stored text yet.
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
import * as FileSystem from 'expo-file-system/legacy';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { supabase } from '@/lib/supabase-client';
import { Alert } from '@/lib/alert';
import { BACKEND_URL } from '@/lib/api-config';
import { appendFileToFormData } from '@/lib/form-data-file';
import { NotesSummaryGenerator } from '@/components/summary/notes-summary-generator';
import { PracticeSession } from '@/components/practice/practice-session';
import { ExamSimulatorLauncher } from '@/components/exam/exam-simulator';

const MIN_READABLE_DOCUMENT_CHARS = 80;

interface CommunityFile {
  id: string;
  title: string;
  content: string;
  category: string;
  fileUrl?: string;
}

type Tool = 'summary' | 'quiz' | 'exam';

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
  const [preparing, setPreparing] = useState(false);
  const [selected, setSelected] = useState<CommunityFile | null>(null);
  const [activeTool, setActiveTool] = useState<Tool | null>(null);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setSelected(null);
    setActiveTool(null);
    if (isGuest) return;
    let live = true;
    setLoading(true);
    (async () => {
      try {
        const { data, error } = await supabase
          .from('files')
          .select('id, title, description, category, file_url')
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
          fileUrl: item.file_url || undefined,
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

  /** Same pipeline as the pickers: stored text wins, else download + extract. */
  const ensureContent = async (file: CommunityFile): Promise<CommunityFile | null> => {
    if (file.content.trim().length >= MIN_READABLE_DOCUMENT_CHARS) return file;
    if (!file.fileUrl) {
      Alert.alert('Not enough text', 'This note has no readable text yet. Try another one.');
      return null;
    }
    setPreparing(true);
    try {
      const isDocx = file.title.toLowerCase().endsWith('.docx');
      const fileName = file.title.toLowerCase().endsWith('.pdf') || isDocx
        ? file.title
        : `${file.title}.${isDocx ? 'docx' : 'pdf'}`;
      const downloadRes = await FileSystem.downloadAsync(
        file.fileUrl,
        `${FileSystem.cacheDirectory}${Date.now()}-${fileName}`,
      );
      if (downloadRes.status >= 400) throw new Error(`Download failed (${downloadRes.status})`);
      const formData = new FormData();
      await appendFileToFormData(
        formData,
        'file',
        downloadRes.uri,
        fileName,
        isDocx
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf',
      );
      const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, { method: 'POST', body: formData });
      if (!response.ok) throw new Error('Extraction failed');
      const data = await response.json();
      const extracted = data?.data?.extractedText || '';
      if (extracted.trim().length < MIN_READABLE_DOCUMENT_CHARS) throw new Error('Too short');
      return { ...file, content: extracted };
    } catch {
      Alert.alert('Not enough text', 'This note has no readable text yet. Try another one.');
      return null;
    } finally {
      setPreparing(false);
    }
  };

  const openTool = async (tool: Tool) => {
    if (!selected) return;
    if (tool === 'summary') {
      // Summary works with whatever the note has (same as the picker).
      setActiveTool('summary');
      return;
    }
    const ready = await ensureContent(selected);
    if (!ready) return;
    setSelected(ready);
    setActiveTool(tool);
  };

  const closeGenerators = () => {
    setActiveTool(null);
  };

  const handleClose = () => {
    setSelected(null);
    setActiveTool(null);
    onClose();
  };

  const sheetVisible = visible && activeTool === null;

  return (
    <>
      <Modal transparent visible={sheetVisible} animationType="fade" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: palette.text }]}>
                  {selected ? 'Choose what to do' : 'Community Notes'}
                </Text>
                <Text style={[styles.subtitle, { color: palette.muted }]} numberOfLines={1}>
                  {selected ? selected.title : 'Shared notes & past papers'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => (selected ? setSelected(null) : handleClose())}
                hitSlop={10}
                accessibilityLabel={selected ? 'Back to notes' : 'Close community notes'}
              >
                <IconSymbol
                  name={selected ? 'chevron.left.circle.fill' : 'xmark.circle.fill'}
                  size={22}
                  color={palette.muted}
                />
              </TouchableOpacity>
            </View>

            {isGuest ? (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyTitle, { color: palette.text }]}>Sign in to browse</Text>
                <Text style={[styles.emptySub, { color: palette.muted }]}>Community notes need an account.</Text>
              </View>
            ) : !selected ? (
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
                        onPress={() => setSelected(item)}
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
            ) : (
              <View style={{ gap: 8, paddingBottom: 8 }}>
                {(
                  [
                    { key: 'summary', icon: 'doc.text.fill', color: '#0F766E', title: 'Summarize', sub: 'Key points from this note' },
                    { key: 'quiz', icon: 'questionmark.circle.fill', color: '#3b82f6', title: 'Quiz me', sub: 'Practice questions from this note' },
                    { key: 'exam', icon: 'timer', color: '#f59e0b', title: 'Mock exam', sub: 'Timed exam from this note' },
                  ] as const
                ).map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.row, { backgroundColor: palette.bg, borderColor: palette.border }]}
                    onPress={() => openTool(opt.key)}
                    disabled={preparing}
                    activeOpacity={0.7}
                  >
                    <IconSymbol name={opt.icon as any} size={18} color={opt.color} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.text }]}>{opt.title}</Text>
                      <Text style={[styles.rowMeta, { color: palette.muted }]}>{opt.sub}</Text>
                    </View>
                    {preparing ? (
                      <ActivityIndicator size="small" color={opt.color} />
                    ) : (
                      <IconSymbol name="chevron.right" size={14} color={palette.muted} />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>
      </Modal>

      {selected && activeTool === 'summary' ? (
        <NotesSummaryGenerator
          visible
          onClose={closeGenerators}
          sourceId={selected.id}
          sourceTitle={selected.title}
          sourceContent={selected.content}
        />
      ) : null}
      {selected && activeTool === 'quiz' ? (
        <PracticeSession
          visible
          onClose={closeGenerators}
          sourceId={selected.id}
          sourceTitle={selected.title}
          sourceContent={selected.content}
        />
      ) : null}
      {selected && activeTool === 'exam' ? (
        <ExamSimulatorLauncher
          visible
          onClose={closeGenerators}
          sourceId={selected.id}
          sourceTitle={selected.title}
          sourceContent={selected.content}
          mode="notes"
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

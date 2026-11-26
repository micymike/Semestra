/**
 * CiteSheet — NotebookLM-style source viewer.
 *
 * A [N] chip (or Sources-row chip) opens this: numbered source tabs on top,
 * the exact cited text below, scrollable. Sources with full in-memory text
 * render instantly; thin ones (history reloads keep excerpts only) lazy-load
 * their full text by file id via onNeedFullText.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { MathMarkdownText } from '@/components/math-markdown';
import { AIAttachmentService } from '@/lib/ai-attachment-service';
import type { TutorNoteSource } from '@/lib/tutor-note-sources';

/** True when source text carries LaTeX math delimiters worth typesetting. */
function hasMath(text: string): boolean {
  return /\$\$|\\\[|\\\(|\\begin\{/.test(text) || /\$[^$\n]{1,120}\$/.test(text);
}

interface Props {
  visible: boolean;
  sources: TutorNoteSource[];
  initial: number;
  onClose: () => void;
  onNeedFullText?: (source: TutorNoteSource) => Promise<string | null>;
  dark?: boolean;
}

export function CiteSheet({ visible, sources, initial, onClose, onNeedFullText, dark }: Props) {
  const [active, setActive] = useState(initial);
  const [fullTexts, setFullTexts] = useState<Record<number, string>>({});
  const [loadingFull, setLoadingFull] = useState(false);
  const [chunkCtx, setChunkCtx] = useState<{ chunkIndex: number; text: string }[] | null>(null);
  const [loadingChunks, setLoadingChunks] = useState(false);

  React.useEffect(() => {
    if (visible) {
      setActive(Math.min(Math.max(initial, 0), Math.max(sources.length - 1, 0)));
    } else {
      setFullTexts({});
    }
  }, [visible, initial, sources.length]);

  const current = sources[Math.min(active, sources.length - 1)];

  // Lazy full text: thin sources (excerpt only) upgrade on open.
  useEffect(() => {
    if (!visible || !current || current.content?.trim() || !onNeedFullText) return;
    // Attached docs were never stored server-side — nothing to fetch.
    if (current.id.startsWith('attached:')) return;
    let live = true;
    setLoadingFull(true);
    onNeedFullText(current)
      .then((t) => {
        if (!live) return;
        if (t) setFullTexts((prev) => ({ ...prev, [active]: t }));
      })
      .finally(() => { if (live) setLoadingFull(false); });
    return () => { live = false; };
  }, [visible, active, current, onNeedFullText]);

  // In-context view for persistent attachments: fetch the cited chunks plus
  // their neighbors so the student sees what the notes say around the cited
  // passage (NotebookLM-style). Falls back to the plain body on failure.
  useEffect(() => {
    setChunkCtx(null);
    if (!visible || !current?.attachmentId || !current.chunkIndexes?.length) return;
    let live = true;
    setLoadingChunks(true);
    const from = Math.max(0, Math.min(...current.chunkIndexes!) - 1);
    const to = Math.max(...current.chunkIndexes!) + 1;
    AIAttachmentService.chunkContext(current.attachmentId, from, to)
      .then((chunks) => { if (live) setChunkCtx(chunks); })
      .catch(() => {})
      .finally(() => { if (live) setLoadingChunks(false); });
    return () => { live = false; };
  }, [visible, active, current]);

  const c = {
    card: dark ? '#122019' : '#fff',
    text: dark ? '#e6fffa' : '#11181C',
    muted: dark ? '#6b9e94' : '#5f6b6b',
    border: dark ? '#134e4a' : '#ccfbf1',
    bg: dark ? '#0B1512' : '#fff',
  };

  const body = current
    ? (fullTexts[active] || current.content?.trim() || current.excerpt || '')
    : '';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: c.bg }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <View>
            <Text style={[styles.title, { color: c.text }]}>📚 Sources</Text>
            <Text style={[styles.sub, { color: c.muted }]}>
              {sources.length} source{sources.length === 1 ? '' : 's'} behind this answer
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Close sources">
            <Text style={[styles.close, { color: c.muted }]}>✕</Text>
          </TouchableOpacity>
        </View>

        {sources.length > 1 ? (
          <View style={styles.tabs}>
            {sources.map((s, i) => (
              <TouchableOpacity
                key={`${s.id}-${i}`}
                onPress={() => setActive(i)}
                style={[
                  styles.tab,
                  { borderColor: c.border, backgroundColor: i === active ? '#0F766E' : c.card },
                ]}
                accessibilityLabel={`Source ${s.n ?? i + 1}: ${s.title}`}
              >
                <Text style={[styles.tabText, { color: i === active ? '#fff' : c.muted }]}>{s.n ?? i + 1}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {current ? (
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            <View style={styles.sourceHead}>
              <IconSymbol name="doc.text.fill" size={16} color="#0F766E" />
              <Text style={[styles.sourceTitle, { color: c.text }]}>{current.title}</Text>
            </View>
            {loadingChunks && current.attachmentId ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color="#0F766E" />
                <Text style={[styles.loadingText, { color: c.muted }]}>Loading source in context…</Text>
              </View>
            ) : chunkCtx && chunkCtx.length > 0 ? (
              <View style={styles.chunkWrap}>
                {chunkCtx.map((ch) => {
                  const cited = current.chunkIndexes?.includes(ch.chunkIndex) ?? false;
                  return (
                    <View
                      key={ch.chunkIndex}
                      style={[
                        styles.chunk,
                        cited && styles.chunkCited,
                        { borderColor: cited ? '#0F766E' : c.border },
                      ]}
                    >
                      {cited && (
                        <Text style={styles.chunkLabel}>Cited in this answer</Text>
                      )}
                      <Text style={[styles.chunkText, { color: cited ? c.text : c.muted }]} selectable>
                        {ch.text}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : loadingFull && !body ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color="#0F766E" />
                <Text style={[styles.loadingText, { color: c.muted }]}>Loading full text…</Text>
              </View>
            ) : body && hasMath(body) ? (
              <MathMarkdownText text={body} fontSize={13.5} color={c.text} lineHeight={21} fontWeight="400" />
            ) : (
              <Text style={[styles.sourceBody, { color: c.text }]} selectable>{body || 'No source text available.'}</Text>
            )}
          </ScrollView>
        ) : (
          <Text style={[styles.empty, { color: c.muted }]}>No source text available.</Text>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  title: { fontSize: 18, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  close: { fontSize: 20, padding: 6 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  tab: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 14, fontWeight: '800' },
  body: { flex: 1 },
  bodyContent: { padding: 16, gap: 10 },
  sourceHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sourceTitle: { fontSize: 15, fontWeight: '700', flex: 1 },
  sourceBody: { fontSize: 13.5, lineHeight: 21 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  loadingText: { fontSize: 13 },
  chunkWrap: { gap: 8, marginTop: 4 },
  chunk: { borderWidth: 1, borderRadius: 8, padding: 10 },
  chunkCited: { borderLeftWidth: 3, backgroundColor: 'rgba(20,184,166,0.08)' },
  chunkLabel: { fontSize: 10.5, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4, color: '#0F766E' },
  chunkText: { fontSize: 13, lineHeight: 19 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14 },
});

export default CiteSheet;

/**
 * CiteSheet — NotebookLM-style source viewer.
 *
 * A [N] chip in a tutor answer opens this: numbered source tabs on top,
 * the source text below (scrollable). Same look language as the study
 * sheets (card, theme-aware).
 */
import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';

export interface CiteSource {
  title: string;
  content: string;
}

interface Props {
  visible: boolean;
  sources: CiteSource[];
  initial: number;
  onClose: () => void;
  dark?: boolean;
}

export function CiteSheet({ visible, sources, initial, onClose, dark }: Props) {
  const [active, setActive] = useState(initial);

  React.useEffect(() => {
    if (visible) setActive(Math.min(Math.max(initial, 0), Math.max(sources.length - 1, 0)));
  }, [visible, initial, sources.length]);

  const c = {
    card: dark ? '#122019' : '#fff',
    text: dark ? '#e6fffa' : '#11181C',
    muted: dark ? '#6b9e94' : '#5f6b6b',
    border: dark ? '#134e4a' : '#ccfbf1',
    bg: dark ? '#0B1512' : '#fff',
  };

  const current = sources[Math.min(active, sources.length - 1)];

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
                key={i}
                onPress={() => setActive(i)}
                style={[
                  styles.tab,
                  { borderColor: c.border, backgroundColor: i === active ? '#0F766E' : c.card },
                ]}
                accessibilityLabel={`Source ${i + 1}: ${s.title}`}
              >
                <Text style={[styles.tabText, { color: i === active ? '#fff' : c.muted }]}>{i + 1}</Text>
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
            <Text style={[styles.sourceBody, { color: c.text }]} selectable>{current.content}</Text>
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
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14 },
});

export default CiteSheet;

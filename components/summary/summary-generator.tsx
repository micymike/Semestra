import { useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SummaryService, SummaryResult, SummaryStyle } from '@/lib/summary-service';
import { MarkdownText } from '@/components/markdown-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Alert } from '@/lib/alert';
import * as Clipboard from 'expo-clipboard';

interface SummaryGeneratorProps {
  visible: boolean;
  onClose: () => void;
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
}

const STYLE_OPTIONS: { value: SummaryStyle; label: string; icon: string }[] = [
  { value: 'bullet', label: 'Bullet Points', icon: 'list.bullet' },
  { value: 'paragraph', label: 'Paragraph', icon: 'text.alignleft' },
  { value: 'cornell', label: 'Cornell', icon: 'square.grid.2x2' },
  { value: 'key-terms', label: 'Key Terms', icon: 'text.book.closed' },
];

export function SummaryGenerator({ visible, onClose, sourceId, sourceTitle, sourceContent }: SummaryGeneratorProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SummaryResult | null>(null);
  const [style, setStyle] = useState<SummaryStyle>('bullet');
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const summary = await SummaryService.generate(sourceId, sourceContent, sourceTitle, style);
      setResult(summary);
    } catch (e: any) {
      setError(e.message || 'Failed to generate summary');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setResult(null);
    setError('');
    onClose();
  };

  const handleStyleChange = (newStyle: SummaryStyle) => {
    setStyle(newStyle);
    setResult(null);
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>AI Summary</Text>
              <Text style={styles.subtitle} numberOfLines={1}>{sourceTitle}</Text>
            </View>
            <TouchableOpacity onPress={handleClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
            </TouchableOpacity>
          </View>

          {!result && !loading && !error && (
            <>
              <Text style={styles.sectionLabel}>Summary Style</Text>
              <View style={styles.styleGrid}>
                {STYLE_OPTIONS.map(opt => (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.styleBtn, style === opt.value && styles.styleBtnActive]}
                    onPress={() => handleStyleChange(opt.value)}
                  >
                    <IconSymbol name={opt.icon} size={16} color={style === opt.value ? '#10b981' : '#6b7280'} />
                    <Text style={[styles.styleBtnText, style === opt.value && styles.styleBtnTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={styles.generateBtn} onPress={handleGenerate}>
                <IconSymbol name="wand.and.stars" size={16} color="#000000" />
                <Text style={styles.generateBtnText}>Generate Summary</Text>
              </TouchableOpacity>
            </>
          )}

          {loading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#10b981" />
              <Text style={styles.loadingText}>AI is reading and summarizing...</Text>
            </View>
          )}

          {error && (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={handleGenerate}>
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {result && (
            <ScrollView style={styles.resultScroll} showsVerticalScrollIndicator={false}>
              {result.detailedSummary && (
                <>
                  <Text style={styles.sectionLabel}>Detailed Summary</Text>
                  <MarkdownText text={result.detailedSummary} fontSize={13} color="#d1d5db" lineHeight={20} />
                </>
              )}

              <View style={styles.mainIdeaBox}>
                <Text style={styles.mainIdeaLabel}>MAIN IDEA</Text>
                <MarkdownText text={result.mainIdea} fontSize={14} color="#ffffff" lineHeight={20} />
              </View>

              <Text style={styles.sectionLabel}>Key Points</Text>
              {result.keyPoints.map((point, i) => (
                <View key={i} style={styles.keyPointRow}>
                  <View style={styles.keyPointNum}>
                    <Text style={styles.keyPointNumText}>{i + 1}</Text>
                  </View>
                  <MarkdownText text={point} fontSize={13} color="#d1d5db" lineHeight={18} style={{ flex: 1 }} />
                </View>
              ))}

              {Object.keys(result.definitions).length > 0 && (
                <>
                  <Text style={styles.sectionLabel}>Key Terms</Text>
                  {Object.entries(result.definitions).map(([term, def], i) => (
                    <View key={i} style={styles.defRow}>
                      <Text style={styles.defTerm}>{term}</Text>
                      <MarkdownText text={def} fontSize={12} color="#9ca3af" lineHeight={16} />
                    </View>
                  ))}
                </>
              )}

              <View style={styles.resultMeta}>
                <IconSymbol name="clock" size={11} color="#4b5563" />
                <Text style={styles.resultMetaText}>~{result.estimatedReadTime}s read</Text>
                <Text style={styles.resultMetaDot}>•</Text>
                <Text style={styles.resultMetaText}>{result.model}</Text>
              </View>

              <View style={styles.resultActions}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={async () => {
                    try {
                      await Clipboard.setStringAsync(SummaryService.formatSummary(result));
                      Alert.alert('Copied', 'Full summary copied to clipboard');
                    } catch {
                      Alert.alert('Copy failed', 'Could not copy the summary. Please try again.');
                    }
                  }}
                >
                  <IconSymbol name="doc.on.doc" size={14} color="#10b981" />
                  <Text style={styles.actionBtnText}>Copy</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => { setResult(null); }}>
                  <IconSymbol name="arrow.clockwise" size={14} color="#10b981" />
                  <Text style={styles.actionBtnText}>Regenerate</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  sheet: {
    backgroundColor: '#0a0a0a', borderRadius: 20,
    borderWidth: 1, borderColor: '#1b1b1b',
    padding: 20, paddingBottom: 30, width: '92%', maxWidth: 520, maxHeight: '88%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  title: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  subtitle: { fontSize: 11, color: '#4b5563', marginTop: 2 },
  sectionLabel: { fontSize: 11, color: '#4b5563', fontWeight: '700', letterSpacing: 1.2, marginBottom: 10, marginTop: 8 },
  styleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  styleBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10,
    backgroundColor: '#0c0c0c', borderWidth: 1, borderColor: '#1c1c1c',
  },
  styleBtnActive: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.4)' },
  styleBtnText: { fontSize: 12, color: '#6b7280', fontWeight: '600' },
  styleBtnTextActive: { color: '#10b981' },
  generateBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981',
  },
  generateBtnText: { color: '#04130d', fontSize: 14, fontWeight: '900' },
  loadingContainer: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  loadingText: { color: '#6b7280', fontSize: 13 },
  errorContainer: { alignItems: 'center', paddingVertical: 20, gap: 12 },
  errorText: { color: '#ef4444', fontSize: 13, textAlign: 'center' },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  retryBtnText: { color: '#ef4444', fontSize: 13, fontWeight: '700' },
  resultScroll: { maxHeight: 500 },
  mainIdeaBox: {
    backgroundColor: 'rgba(16,185,129,0.06)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.15)',
    borderRadius: 12, padding: 14, marginBottom: 16,
  },
  mainIdeaLabel: { fontSize: 9, color: '#10b981', fontWeight: '700', letterSpacing: 1.5, marginBottom: 8 },
  keyPointRow: { flexDirection: 'row', gap: 10, marginBottom: 10, alignItems: 'flex-start' },
  keyPointNum: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)', alignItems: 'center', justifyContent: 'center',
  },
  keyPointNumText: { fontSize: 11, color: '#10b981', fontWeight: '800' },
  defRow: { marginBottom: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: 'rgba(59,130,246,0.3)' },
  defTerm: { fontSize: 13, color: '#3b82f6', fontWeight: '700', marginBottom: 2 },
  resultMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#1a1a1a' },
  resultMetaText: { fontSize: 10, color: '#4b5563' },
  resultMetaDot: { color: '#2a2a2a' },
  resultActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.08)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)',
  },
  actionBtnText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
});

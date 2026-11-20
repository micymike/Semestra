import { useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SummaryService, SummaryResult, SummaryStyle } from '@/lib/summary-service';
import { MathMarkdownText } from '@/components/math-markdown';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Alert } from '@/lib/alert';
import * as Clipboard from 'expo-clipboard';
import { NoteOrganizerService } from '@/lib/note-organizer-service';
import { supabase } from '@/lib/supabase-client';

interface NotesSummaryGeneratorProps {
  visible: boolean;
  onClose: () => void;
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
}

const PAGE_OPTIONS = [1, 2, 3, 5, 8];

const STYLE_OPTIONS: { value: SummaryStyle; label: string; icon: string }[] = [
  { value: 'bullet', label: 'Bullet', icon: 'list.bullet' },
  { value: 'paragraph', label: 'Paragraph', icon: 'text.alignleft' },
  { value: 'cornell', label: 'Cornell', icon: 'square.grid.2x2' },
  { value: 'key-terms', label: 'Key Terms', icon: 'text.book.closed' },
];

export function NotesSummaryGenerator({ visible, onClose, sourceId, sourceTitle, sourceContent }: NotesSummaryGeneratorProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SummaryResult | null>(null);
  const [style, setStyle] = useState<SummaryStyle>('paragraph');
  const [targetPages, setTargetPages] = useState(2);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    setResult(null);
    setSavedId(null);
    try {
      const summary = await SummaryService.generate(sourceId, sourceContent, sourceTitle, style, targetPages);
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
    setSavedId(null);
    onClose();
  };

  const handleSave = async () => {
    if (!result || saving) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const keyPoints = result.keyPoints.filter(
        p => p.trim() && !(result.detailedSummary && p.trim().toLowerCase() === 'see detailed summary below'),
      );
      const note = {
        id: savedId ?? result.summaryId ?? `summary-${sourceId}-${Date.now()}`,
        title: `Summary: ${sourceTitle}`,
        // Plain-text format — My Notes renders raw text, so markdown
        // markers (**, ##) would show as litter. Same sections, clean text.
        body: SummaryService.formatSummaryForNote(result),
        folder: 'Summaries',
        tags: Object.keys(result.definitions || {}).slice(0, 8),
        label: 'Summary',
        uploadedAt: now,
        source: 'device' as const,
        uploadType: 'text' as const,
      };
      const noteWithMeta = {
        ...note,
        // provenance so a future "view source" can jump back
        fileId: null,
        fileUrl: null,
      };
      await NoteOrganizerService.saveLocalNote(noteWithMeta as any);
      // best-effort cloud sync — local save is the source of truth
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.id) {
          await NoteOrganizerService.syncNoteToCloud(noteWithMeta as any, session.user.id);
        }
      } catch {
        // offline — stays local, merges on next pull
      }
      setSavedId(note.id);
      Alert.alert('Saved', 'Summary saved — find it in My Notes under Summaries.');
    } catch (e: any) {
      Alert.alert('Save failed', e?.message || 'Could not save the summary. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Notes Summary</Text>
              <Text style={styles.subtitle} numberOfLines={1}>{sourceTitle}</Text>
            </View>
            <TouchableOpacity onPress={handleClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <IconSymbol name="xmark.circle.fill" size={22} color="#4B5563" />
            </TouchableOpacity>
          </View>

          {!result && !loading && !error && (
            <>
              <Text style={styles.sectionLabel}>Summary Length (pages)</Text>
              <View style={styles.pageRow}>
                {PAGE_OPTIONS.map(p => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.pageBtn, targetPages === p && styles.pageBtnActive]}
                    onPress={() => setTargetPages(p)}
                  >
                    <Text style={[styles.pageBtnText, targetPages === p && styles.pageBtnTextActive]}>
                      {p}
                    </Text>
                    <Text style={[styles.pageBtnSub, targetPages === p && styles.pageBtnSubActive]}>
                      {p === 1 ? '~500w' : `~${p * 500}w`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.sectionLabel}>Format</Text>
              <View style={styles.styleGrid}>
                {STYLE_OPTIONS.map(opt => (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.styleBtn, style === opt.value && styles.styleBtnActive]}
                    onPress={() => setStyle(opt.value)}
                  >
                    <IconSymbol name={opt.icon} size={14} color={style === opt.value ? '#14B8A6' : '#6b7280'} />
                    <Text style={[styles.styleBtnText, style === opt.value && styles.styleBtnTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.hintBox}>
                <IconSymbol name="lightbulb.fill" size={14} color="#f59e0b" />
                <Text style={styles.hintText}>
                  {targetPages === 1
                    ? 'Quick overview — main points only'
                    : `${targetPages} pages — detailed summary with all key concepts preserved`}
                </Text>
              </View>

              <TouchableOpacity style={styles.generateBtn} onPress={handleGenerate}>
                <IconSymbol name="wand.and.stars" size={16} color="#11181C" />
                <Text style={styles.generateBtnText}>Generate {targetPages}-Page Summary</Text>
              </TouchableOpacity>
            </>
          )}

          {loading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#0F766E" />
              <Text style={styles.loadingText}>Writing {targetPages}-page summary...</Text>
              <Text style={styles.loadingSub}>This may take a moment for longer summaries</Text>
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
                  <MathMarkdownText text={result.detailedSummary} fontSize={13} color="#4B5563" lineHeight={20} />
                </>
              )}

              <View style={styles.mainIdeaBox}>
                <Text style={styles.mainIdeaLabel}>MAIN IDEA</Text>
                <MathMarkdownText text={result.mainIdea} fontSize={14} color="#11181C" lineHeight={20} />
              </View>

              <Text style={styles.sectionLabel}>Key Points</Text>
              {result.keyPoints.map((point, i) => (
                <View key={i} style={styles.keyPointRow}>
                  <View style={styles.keyPointNum}>
                    <Text style={styles.keyPointNumText}>{i + 1}</Text>
                  </View>
                  <MathMarkdownText text={point} fontSize={13} color="#4B5563" lineHeight={18} style={{ flex: 1 }} />
                </View>
              ))}

              {Object.keys(result.definitions).length > 0 && (
                <>
                  <Text style={styles.sectionLabel}>Key Terms</Text>
                  {Object.entries(result.definitions).map(([term, def], i) => (
                    <View key={i} style={styles.defRow}>
                      <Text style={styles.defTerm}>{term}</Text>
                      <MathMarkdownText text={def} fontSize={12} color="#4B5563" lineHeight={16} />
                    </View>
                  ))}
                </>
              )}

              <View style={styles.resultMeta}>
                <IconSymbol name="clock" size={11} color="#4B5563" />
                <Text style={styles.resultMetaText}>~{result.estimatedReadTime}s read</Text>
                <Text style={styles.resultMetaDot}>•</Text>
                <Text style={styles.resultMetaText}>{result.targetPages || 1} page(s)</Text>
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
                  <IconSymbol name="doc.on.doc" size={14} color="#0F766E" />
                  <Text style={styles.actionBtnText}>Copy</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.saveBtn, savedId && styles.saveBtnSaved]}
                  onPress={handleSave}
                  disabled={saving}
                >
                  <IconSymbol name={savedId ? "checkmark.circle.fill" : "square.and.arrow.down"} size={14} color={savedId ? "#0F766E" : "#FFFFFF"} />
                  <Text style={[styles.actionBtnText, !savedId && styles.saveBtnText]}>
                    {saving ? 'Saving...' : savedId ? 'Saved' : 'Save'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => { setResult(null); setSavedId(null); }}>
                  <IconSymbol name="arrow.clockwise" size={14} color="#0F766E" />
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
  overlay: { flex: 1, backgroundColor: '#FFFFFF' },
  sheet: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 20, paddingBottom: 30,
    width: '100%', maxWidth: 900, alignSelf: 'center',
  },
  handle: { width: 36, height: 4, backgroundColor: '#E5E7EB', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  title: { fontSize: 18, fontWeight: '800', color: '#11181C' },
  subtitle: { fontSize: 11, color: '#4B5563', marginTop: 2 },
  sectionLabel: { fontSize: 11, color: '#4B5563', fontWeight: '700', letterSpacing: 1.2, marginBottom: 10, marginTop: 8 },
  pageRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  pageBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 12,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB',
  },
  pageBtnActive: { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#99F6E4' },
  pageBtnText: { fontSize: 18, fontWeight: '800', color: '#4B5563' },
  pageBtnTextActive: { color: '#0F766E' },
  pageBtnSub: { fontSize: 9, color: '#4B5563', marginTop: 2 },
  pageBtnSubActive: { color: '#0F766E' },
  styleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  styleBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB',
  },
  styleBtnActive: { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#99F6E4' },
  styleBtnText: { fontSize: 12, color: '#4B5563', fontWeight: '600' },
  styleBtnTextActive: { color: '#0F766E' },
  hintBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(245,158,11,0.06)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.15)',
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 16,
  },
  hintText: { fontSize: 11, color: '#4B5563', flex: 1 },
  generateBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6',
  },
  generateBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  loadingContainer: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  loadingText: { color: '#4B5563', fontSize: 13 },
  loadingSub: { color: '#4B5563', fontSize: 11 },
  errorContainer: { alignItems: 'center', paddingVertical: 20, gap: 12 },
  errorText: { color: '#ef4444', fontSize: 13, textAlign: 'center' },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  retryBtnText: { color: '#ef4444', fontSize: 13, fontWeight: '700' },
  resultScroll: { flex: 1 },
  mainIdeaBox: {
    backgroundColor: 'rgba(20,184,166,0.06)', borderWidth: 1, borderColor: '#99F6E4',
    borderRadius: 12, padding: 14, marginBottom: 16, marginTop: 8,
  },
  mainIdeaLabel: { fontSize: 9, color: '#0F766E', fontWeight: '700', letterSpacing: 1.5, marginBottom: 8 },
  keyPointRow: { flexDirection: 'row', gap: 10, marginBottom: 10, alignItems: 'flex-start' },
  keyPointNum: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(20,184,166,0.1)',
    borderWidth: 1, borderColor: '#99F6E4', alignItems: 'center', justifyContent: 'center',
  },
  keyPointNumText: { fontSize: 11, color: '#0F766E', fontWeight: '800' },
  defRow: { marginBottom: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: 'rgba(59,130,246,0.3)' },
  defTerm: { fontSize: 13, color: '#3b82f6', fontWeight: '700', marginBottom: 2 },
  resultMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E5E7EB' },
  resultMetaText: { fontSize: 10, color: '#4B5563' },
  resultMetaDot: { color: '#4B5563' },
  resultActions: { flexDirection: 'row', gap: 10, marginTop: 14, paddingBottom: 8 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.08)', borderWidth: 1, borderColor: '#99F6E4',
  },
  actionBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  saveBtn: { backgroundColor: '#14B8A6', borderColor: '#14B8A6' },
  saveBtnText: { color: '#FFFFFF' },
  saveBtnSaved: { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#99F6E4' },
});

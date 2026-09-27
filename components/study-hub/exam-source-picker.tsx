import { useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { appendFileToFormData } from '@/lib/form-data-file';
import { FlashcardService, FlashcardDeck } from '@/lib/flashcard-service';
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { ExamSimulator } from '@/components/exam/exam-simulator';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { useAuth } from '@/contexts/auth-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

type Step = 'options' | 'list';

interface StudySource {
  id: string;
  title: string;
  content: string;
  meta: string;
  fileUrl?: string;
}

interface ExamSourcePickerProps {
  visible: boolean;
  onClose: () => void;
}

export function ExamSourcePicker({ visible, onClose }: ExamSourcePickerProps) {
  const { user } = useAuth();
  const isGuest = !user;
  const [step, setStep] = useState<Step>('options');
  const [sources, setSources] = useState<StudySource[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSource, setSelectedSource] = useState<StudySource | null>(null);
  const [showExam, setShowExam] = useState(false);
  const [debugInfo, setDebugInfo] = useState<string | null>(null);

  const promptGuest = () => {
    Alert.alert(
      'Sign in required',
      'Mock exams need an account to generate AI-powered questions.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ],
    );
  };

  const reset = () => {
    setStep('options');
    setSources([]);
    setLoading(false);
    setSelectedSource(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const loadMyNotes = async () => {
    setLoading(true);
    setStep('list');
    try {
      const localNotes = await NoteOrganizerService.getLocalNotes();
      let notes = localNotes;

      if (notes.length === 0 && user?.id) {
        const { data, error } = await supabase
          .from('organized_notes')
          .select('id, title, body, folder, tags, label, upload_type, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(50);

        if (!error && data) {
          notes = data.map((n: any) => ({
            id: n.id,
            title: n.title || 'Untitled',
            body: n.body || '',
            folder: n.folder || 'General',
            tags: n.tags || [],
            label: n.label || 'Study',
            uploadedAt: n.created_at || '',
            source: 'cloud' as const,
            uploadType: n.upload_type,
          }));
        }
      }

      setSources(notes.map((n: OrganizedNote) => ({
        id: n.id,
        title: n.title,
        content: n.body || n.title,
        meta: n.folder || 'Note',
      })));
    } catch (e: any) {
      console.error('[ExamSourcePicker] Failed to load notes:', e);
      Alert.alert('Error', 'Failed to load notes. Please try again.');
      setStep('options');
    } finally {
      setLoading(false);
    }
  };

  const loadSemestraNotes = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setStep('list');
    setDebugInfo(null);
    try {
      console.log('[ExamSourcePicker] loadSemestraNotes: starting');
      const { data: { session } } = await supabase.auth.getSession();
      console.log('[ExamSourcePicker] loadSemestraNotes: session user =', session?.user?.email ?? 'NONE', '| user id =', session?.user?.id ?? 'NONE');

      console.log('[ExamSourcePicker] loadSemestraNotes: querying Supabase files table');
      const { data, error } = await supabase
        .from('files')
        .select('id, title, description, file_url, category')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false })
        .limit(30);

      console.log('[ExamSourcePicker] loadSemestraNotes: query result =', { error: error?.message ?? null, rowCount: data?.length ?? 0, firstRow: data?.[0] ?? null });

      if (error) {
        console.error('[ExamSourcePicker] loadSemestraNotes: Supabase error:', JSON.stringify(error));
        throw error;
      }

      const count = (data || []).length;
      console.log('[ExamSourcePicker] loadSemestraNotes: got', count, 'rows');
      setDebugInfo(`DEBUG: ${count} rows | session=${session?.user?.email ?? 'NONE'}`);

      const mapped = (data || []).map((item: any) => ({
        id: item.id,
        title: item.title || 'Untitled',
        content: item.description || item.title || '',
        meta: item.category || 'Semestra',
        fileUrl: item.file_url || undefined,
      }));
      console.log('[ExamSourcePicker] loadSemestraNotes: mapped sources =', mapped.length, '| first source =', mapped[0] ?? null);
      setSources(mapped);
    } catch (e: any) {
      console.error('[ExamSourcePicker] loadSemestraNotes: FAILED:', e?.message || String(e), '| stack:', e?.stack);
      const sessionInfo = await supabase.auth.getSession().then(s => s.data.session?.user?.email ?? 'NONE').catch(() => 'ERR');
      console.error('[ExamSourcePicker] loadSemestraNotes: session at error =', sessionInfo);
      setDebugInfo(`DEBUG ERROR: ${e?.message || String(e)} | session=${sessionInfo}`);
      Alert.alert('Error', `Failed to load notes from Semestra.\n${e?.message || 'unknown error'}`);
      setStep('options');
    } finally {
      setLoading(false);
      console.log('[ExamSourcePicker] loadSemestraNotes: done');
    }
  };

  const loadDecks = async () => {
    setLoading(true);
    setStep('list');
    try {
      const decks = await FlashcardService.getDecks();
      setSources(decks.map((d: FlashcardDeck) => ({
        id: d.id,
        title: d.name,
        content: d.cards.map(c => `Q: ${c.front}\nA: ${c.back}`).join('\n\n'),
        meta: `${d.cards.length} cards`,
      })));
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

        const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          console.error('[ExamSourcePicker] Extraction failed:', response.status, errText);
          throw new Error(`Text extraction failed (${response.status})`);
        }
        const data = await response.json();
        content = data.data?.extractedText || '';
      }

      if (!content.trim()) {
        Alert.alert('No content', 'Could not extract text from this file.');
        setStep('options');
        return;
      }

      const source: StudySource = {
        id: `upload-${Date.now()}`,
        title: fileName.replace(/\.(pdf|docx|txt|md)$/i, ''),
        content,
        meta: 'Uploaded',
      };

      setSelectedSource(source);
      setShowExam(true);
    } catch (e: any) {
      const sessionInfo = await supabase.auth.getSession().then(s => s.data.session?.user?.email ?? 'NONE').catch(() => 'ERR');
      setDebugInfo(`UPLOAD DEBUG ERROR: ${e?.message || String(e)} | session=${sessionInfo}`);
      Alert.alert('Error', e.message || 'Failed to upload and extract text.');
      setStep('options');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSource = async (source: StudySource) => {
    if (source.fileUrl && source.content.length < 200) {
      setLoading(true);
      try {
        const fileName = source.title.toLowerCase().endsWith('.pdf')
          ? source.title
          : `${source.title}.pdf`;
        const downloadRes = await FileSystem.downloadAsync(
          source.fileUrl,
          `${FileSystem.cacheDirectory}${Date.now()}-${fileName}`,
        );

        if (downloadRes.status >= 400) {
          throw new Error(`Download failed (${downloadRes.status})`);
        }

        const formData = new FormData();
        await appendFileToFormData(
          formData,
          'file',
          downloadRes.uri,
          fileName,
          downloadRes.headers['content-type'] || 'application/pdf',
        );

        const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
          method: 'POST',
          body: formData,
        });

        if (response.ok) {
          const data = await response.json();
          const extracted = data.data?.extractedText || '';
          if (extracted.trim().length > 200) {
            source = { ...source, content: extracted };
          }
        }
      } catch (e: any) {
        console.warn('[ExamSourcePicker] Could not fetch file content:', e?.message || e);
      } finally {
        setLoading(false);
      }
    }

    setSelectedSource(source);
    setShowExam(true);
  };

  return (
    <>
      <Modal transparent visible={visible && !showExam} animationType="slide" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <Text style={styles.title}>Mock Exam</Text>
              <TouchableOpacity onPress={handleClose}>
                <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
              </TouchableOpacity>
            </View>

            {step === 'options' && (
              <>
                <Text style={styles.subtitle}>Select a source to generate your exam</Text>

                <TouchableOpacity style={styles.optionCard} onPress={loadMyNotes} disabled={loading}>
                  <IconSymbol name="doc.text.fill" size={22} color="#10b981" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>My Notes</Text>
                    <Text style={styles.optionSub}>Use notes from your Study Hub</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={loadSemestraNotes} disabled={loading}>
                  <IconSymbol name="globe" size={22} color="#3b82f6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>From Semestra</Text>
                    <Text style={styles.optionSub}>Community notes and past papers</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={handleUpload} disabled={loading}>
                  <IconSymbol name="arrow.up.doc.fill" size={22} color="#f59e0b" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Upload from Computer</Text>
                    <Text style={styles.optionSub}>PDF, DOCX, or text file</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={loadDecks} disabled={loading}>
                  <IconSymbol name="rectangle.stack.fill" size={22} color="#8b5cf6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Flashcard Decks</Text>
                    <Text style={styles.optionSub}>Generate exam from your cards</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
                </TouchableOpacity>

                {debugInfo && (
                  <Text style={{ color: '#dc2626', fontSize: 11, textAlign: 'center', paddingHorizontal: 8, marginTop: 12 }}>
                    {debugInfo}
                  </Text>
                )}
              </>
            )}

            {step === 'list' && (
              <>
                <View style={styles.listHeader}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => { setStep('options'); setSources([]); }}>
                    <IconSymbol name="chevron.left" size={16} color="#10b981" />
                  </TouchableOpacity>
                  <Text style={styles.listTitle}>Select a source</Text>
                </View>

                {loading ? (
                  <View style={styles.loadingState}>
                    <ActivityIndicator size="large" color="#10b981" />
                    <Text style={styles.loadingText}>Loading...</Text>
                  </View>
                ) : sources.length === 0 ? (
                  <View style={styles.emptyState}>
                    <IconSymbol name="doc.text.fill" size={32} color="#262626" />
                    <Text style={styles.emptyTitle}>No sources found</Text>
                    <Text style={styles.emptySub}>Try a different option</Text>
                    {debugInfo && (
                      <Text style={{ color: '#dc2626', fontSize: 11, textAlign: 'center', paddingHorizontal: 8, marginTop: 8 }}>
                        {debugInfo}
                      </Text>
                    )}
                  </View>
                ) : (
                  <ScrollView style={styles.sourceList} showsVerticalScrollIndicator={false}>
                    {sources.map((source) => (
                      <TouchableOpacity
                        key={source.id}
                        style={styles.sourceCard}
                        onPress={() => handleSelectSource(source)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.sourceHeader}>
                          <IconSymbol name="doc.text.fill" size={14} color="#10b981" />
                          <Text style={styles.sourceTitle} numberOfLines={1}>{source.title}</Text>
                          <Text style={styles.sourceMeta}>{source.meta}</Text>
                        </View>
                        <View style={styles.selectHint}>
                          <Text style={styles.selectHintText}>Tap to start exam →</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>

      {selectedSource && (
        <ExamSimulator
          visible={showExam}
          onClose={() => { setShowExam(false); reset(); }}
          sourceId={selectedSource.id}
          sourceTitle={selectedSource.title}
          sourceContent={selectedSource.content}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0,
    padding: 20, paddingBottom: 40, maxHeight: '85%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  subtitle: { fontSize: 13, color: '#6b7280', marginBottom: 20 },
  optionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616',
    padding: 16, marginBottom: 10,
  },
  optionTitle: { color: '#ffffff', fontSize: 15, fontWeight: '700', marginBottom: 2 },
  optionSub: { color: '#6b7280', fontSize: 12 },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  backBtn: {
    width: 32, height: 32, borderRadius: 8, borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)', backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  listTitle: { fontSize: 16, fontWeight: '800', color: '#ffffff' },
  loadingState: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  loadingText: { color: '#6b7280', fontSize: 13 },
  emptyState: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#ffffff' },
  emptySub: { fontSize: 12, color: '#4a4a4a' },
  sourceList: { maxHeight: 400 },
  sourceCard: {
    backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616',
    padding: 14, marginBottom: 8,
  },
  sourceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  sourceTitle: { flex: 1, color: '#ffffff', fontSize: 14, fontWeight: '700' },
  sourceMeta: { color: '#4a4a4a', fontSize: 11, fontWeight: '600' },
  selectHint: { flexDirection: 'row', justifyContent: 'flex-end' },
  selectHintText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
});
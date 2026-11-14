import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { appendFileToFormData } from '@/lib/form-data-file';
import { FlashcardService, FlashcardDeck } from '@/lib/flashcard-service';
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { CramModeService, CramMode } from '@/lib/cram-mode-service';
import { SummaryGenerator } from '@/components/summary/summary-generator';
import { NotesSummaryGenerator } from '@/components/summary/notes-summary-generator';
import { ExamSimulatorLauncher } from '@/components/exam/exam-simulator';
import { PracticeSession } from '@/components/practice/practice-session';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { apiErrorMessage } from '@/lib/api-error';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

interface StudyToolsPanelProps {
  isGuest: boolean;
}

type SourceMode = 'home' | 'my-notes' | 'semestra' | 'upload' | 'decks';

interface StudySource {
  id: string;
  title: string;
  content: string;
  contentExtracted?: boolean;
  type: 'note' | 'deck' | 'upload';
  meta: string;
  fileUrl?: string;
  fileType?: string;
  // Stored pipeline state (Nov 5): lets us reuse backend text + explain status
  // instead of blindly re-downloading + re-extracting every tap.
  processingStatus?: string;
}

const MIN_READABLE_DOCUMENT_CHARS = 80;

export function StudyToolsPanel({ isGuest }: StudyToolsPanelProps) {
  const { palette, isDark } = useTheme();
  const [mode, setMode] = useState<SourceMode>('home');
  const [sources, setSources] = useState<StudySource[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSource, setSelectedSource] = useState<StudySource | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [showNotesSummary, setShowNotesSummary] = useState(false);
  const [showExam, setShowExam] = useState(false);
  const [showPractice, setShowPractice] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);

  const promptGuest = () => {
    Alert.alert(
      'Sign in required',
      'Study tools need an account to generate AI-powered content.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ],
    );
  };

  const loadMyNotes = async () => {
    setLoading(true);
    setMode('my-notes');
    try {
      const localNotes = await NoteOrganizerService.getLocalNotes();
      let notes = localNotes;

      if (notes.length === 0) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.id) {
          const { data, error } = await supabase
            .from('organized_notes')
            .select('id, title, body, folder, tags, label, upload_type, created_at')
            .eq('user_id', session.user.id)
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
      }

      setSources(notes.map((n: OrganizedNote) => ({
        id: n.id,
        title: n.title,
        content: n.body || n.title,
        type: 'note' as const,
        meta: n.folder || 'Note',
      })));
    } catch (e: any) {
      console.error('[StudyToolsPanel] Failed to load notes:', e);
      Alert.alert('Error', 'Failed to load notes. Please try again.');
      setMode('home');
    } finally {
      setLoading(false);
    }
  };

  const loadSemestraNotes = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setMode('semestra');
    try {
      const { data, error } = await supabase
        .from('files')
        .select('id, title, description, file_url, file_type, category, processing_status, extracted_text')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) throw error;

      setSources((data || []).map((item: any) => {
        const storedText = typeof item.extracted_text === 'string' ? item.extracted_text.trim() : '';
        const ready = storedText.length >= MIN_READABLE_DOCUMENT_CHARS;
        return {
          id: item.id,
          title: item.title || 'Untitled',
          // Prefer stored backend text when the pipeline already finished —
          // no download, no re-extract, no duplicate embedding cost.
          content: ready ? storedText : (item.description || item.title || ''),
          type: 'note' as const,
          meta: item.category || 'Semestra',
          fileUrl: item.file_url || undefined,
          fileType: item.file_type || undefined,
          contentExtracted: ready,
          processingStatus: item.processing_status || undefined,
        };
      }));
    } catch {
      Alert.alert('Error', 'Failed to load notes from Semestra.');
      setMode('home');
    } finally {
      setLoading(false);
    }
  };

  const loadDecks = async () => {
    setLoading(true);
    setMode('decks');
    try {
      const decks = await FlashcardService.getDecks();
      setSources(decks.map((d: FlashcardDeck) => ({
        id: d.id,
        title: d.name,
        content: d.cards.map(c => `Q: ${c.front}\nA: ${c.back}`).join('\n\n'),
        type: 'deck' as const,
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
          console.error('[StudyToolsPanel] Extraction failed:', response.status, errText);
          throw new Error(apiErrorMessage(errText, response.status, 'Text extraction failed'));
        }
        const data = await response.json();
        content = data.data?.extractedText || '';
      }

      if (!content.trim()) {
        Alert.alert('No content', 'Could not extract text from this file.');
        return;
      }

      const newSource: StudySource = {
        id: `upload-${Date.now()}`,
        title: fileName.replace(/\.(pdf|docx|txt|md)$/i, ''),
        content,
        contentExtracted: true,
        type: 'upload',
        meta: 'Uploaded',
      };

      setMode('upload');
      setSources([newSource]);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to upload and extract text.');
    } finally {
      setLoading(false);
    }
  };

  const resolveSourceContent = async (source: StudySource): Promise<StudySource> => {
    if (!source.fileUrl || source.contentExtracted) return source;

    // 1) Ask the pipeline first: the backend may already hold extracted text
    // (uploaded via Vault/notes), so skip the download + re-extract entirely.
    // Ephemeral upload sources (id `upload-*`) and notes have no files row.
    if (!source.id.startsWith('upload-')) {
      try {
        const { data: row } = await supabase
          .from('files')
          .select('processing_status, extracted_text')
          .eq('id', source.id)
          .maybeSingle();
        const stored = typeof (row as any)?.extracted_text === 'string' ? (row as any).extracted_text.trim() : '';
        if (stored.length >= MIN_READABLE_DOCUMENT_CHARS) {
          const resolved = { ...source, content: stored, contentExtracted: true, processingStatus: (row as any)?.processing_status || source.processingStatus };
          setSources(current => current.map(item => item.id === source.id ? resolved : item));
          return resolved;
        }
        const status = String((row as any)?.processing_status || source.processingStatus || '').toLowerCase();
        if (status === 'failed') {
          throw new Error('This file failed processing on the server (often a scanned or image-only PDF). Open it in Vault and tap Retry processing, or re-upload a text-based PDF.');
        }
        if (status === 'pending' || status === 'processing') {
          throw new Error('This file is still being prepared by the server. Give it a minute, then try again — or open it in Vault to watch progress.');
        }
      } catch (e: any) {
        // A status-check failure with a clear message goes straight to the user.
        if (e instanceof Error && /failed processing|still being prepared/.test(e.message)) throw e;
        // Otherwise fall through to the download + extract path below.
      }
    }

    const isDocx = source.fileType?.toLowerCase().includes('docx') === true
      || source.fileType?.toLowerCase().includes('wordprocessingml') === true
      || source.title.toLowerCase().endsWith('.docx');
    const hasExtension = /\.(pdf|docx)$/i.test(source.title);
    const sourceName = hasExtension ? source.title : `${source.title}.${isDocx ? 'docx' : 'pdf'}`;
    const mimeType = isDocx
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';
    const formData = new FormData();
    let localUri: string;
    let temporaryObjectUrl: string | null = null;
    if (Platform.OS === 'web') {
      const fileResponse = await fetch(source.fileUrl);
      if (!fileResponse.ok) throw new Error(`The document could not be downloaded (HTTP ${fileResponse.status}).`);
      temporaryObjectUrl = URL.createObjectURL(await fileResponse.blob());
      localUri = temporaryObjectUrl;
    } else {
      const destination = `${FileSystem.cacheDirectory}${Date.now()}-${sourceName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const download = await FileSystem.downloadAsync(source.fileUrl, destination);
      if (download.status >= 400) throw new Error(`The document could not be downloaded (HTTP ${download.status}).`);
      localUri = download.uri;
    }

    try {
      await appendFileToFormData(formData, 'file', localUri, sourceName, mimeType);
    } finally {
      if (temporaryObjectUrl) URL.revokeObjectURL(temporaryObjectUrl);
    }

    const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
      method: 'POST',
      body: formData,
    });
    const responseText = await response.text();
    if (!response.ok) {
      throw new Error(apiErrorMessage(responseText, response.status, 'Could not extract text from the document'));
    }

    let payload: { success?: boolean; data?: { extractedText?: string } };
    try {
      payload = JSON.parse(responseText) as { success?: boolean; data?: { extractedText?: string } };
    } catch {
      throw new Error('The document reader returned an invalid response. Please try uploading the file again.');
    }
    const extracted = payload.data?.extractedText?.trim() ?? '';
    if (!payload.success || extracted.length < MIN_READABLE_DOCUMENT_CHARS) {
      throw new Error('We could not read enough text from this PDF. Try re-uploading it or use a text-based PDF.');
    }

    const resolved = { ...source, content: extracted, contentExtracted: true };
    setSources(current => current.map(item => item.id === source.id ? resolved : item));
    return resolved;
  };

  const openToolWithSource = async (source: StudySource, setVisible: (visible: boolean) => void) => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    try {
      const resolved = await resolveSourceContent(source);
      if (resolved.content.trim().length < 40) {
        throw new Error('This source does not contain enough readable study text yet. Add or extract the document text, then try again.');
      }
      setSelectedSource(resolved);
      setVisible(true);
    } catch (error: any) {
      Alert.alert('Could not read this file', (error?.message || 'Please re-upload the document and try again.') + ' If it keeps failing, open the file in Vault and tap Retry processing.');
    } finally {
      setLoading(false);
    }
  };

  const handleSummary = (source: StudySource) => { void openToolWithSource(source, setShowSummary); };
  const handleNotesSummary = (source: StudySource) => { void openToolWithSource(source, setShowNotesSummary); };
  const handleExam = (source: StudySource) => { void openToolWithSource(source, setShowExam); };
  const handlePractice = (source: StudySource) => { void openToolWithSource(source, setShowPractice); };
  // Quiz mirrors the flashcards file pipeline and reuses practice.service.ts generate()
  // fed from the same extracted text (resolveSourceContent + file-extraction/extract-text
  // + files.extracted_text reuse). It launches the same PracticeSession component so
  // roast/grading behavior is identical — branded as "Quiz" for the Study Hub entry point.
  const handleQuiz = (source: StudySource) => { void openToolWithSource(source, setShowQuiz); };

  const handleCram = async (source: StudySource, mode: CramMode) => {
    if (isGuest) { promptGuest(); return; }
    const decks = await FlashcardService.getDecks();
    const deck = decks.find(d => d.id === source.id);
    if (!deck) return;
    router.push('/flashcards');
  };

  const modeLabel = () => {
    switch (mode) {
      case 'my-notes': return 'My Notes';
      case 'semestra': return 'From Semestra';
      case 'upload': return 'Uploaded File';
      case 'decks': return 'Flashcard Decks';
      default: return '';
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      {mode === 'home' ? (
        <ScrollView showsVerticalScrollIndicator={false}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Study Tools</Text>
          <Text style={[styles.sectionSub, { color: palette.muted }]}>Choose a source to start studying</Text>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/flashcards')} disabled={loading}>
            <IconSymbol name="rectangle.stack.fill" size={24} color={palette.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Flashcards</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Review due cards and study your decks</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/flashcards?create=1')} disabled={loading}>
            <IconSymbol name="plus.circle.fill" size={24} color={palette.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Create new flashcard set</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Generate from a PDF, notes, or text</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={loadMyNotes} disabled={loading}>
            <IconSymbol name="doc.text.fill" size={24} color={palette.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Import from My Notes</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Use notes saved in your Study Hub</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={loadSemestraNotes} disabled={loading}>
            <IconSymbol name="globe" size={24} color="#3b82f6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>From Semestra</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Browse community notes and past papers</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={handleUpload} disabled={loading}>
            <IconSymbol name="arrow.up.doc.fill" size={24} color="#f59e0b" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Upload from Computer</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Pick a PDF, DOCX, or text file</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => { if (isGuest) { promptGuest(); return; } router.push('/study-documents'); }} disabled={loading}>
            <IconSymbol name="message.fill" size={24} color="#10b981" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Chat with a document</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Upload a textbook once, ask it anything</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => { if (isGuest) { promptGuest(); return; } router.push('/deep-research'); }} disabled={loading}>
            <IconSymbol name="magnifyingglass" size={24} color="#8b5cf6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Deep Research</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Cited web reports on any topic</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => { if (isGuest) { promptGuest(); return; } router.push('/course-visuals'); }} disabled={loading}>
            <IconSymbol name="photo" size={24} color="#f59e0b" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Course Visuals</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Generate diagrams for coursework</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity testID="study-hub-quiz-entry" style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={loadMyNotes} disabled={loading}>
            <IconSymbol name="questionmark.circle.fill" size={24} color="#3b82f6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Quiz</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Quiz from notes, files, or decks — same PDF/DOCX pipeline as flashcards</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => { if (isGuest) { promptGuest(); return; } router.push('/diagnostic'); }} disabled={loading}>
            <IconSymbol name="chart.line.uptrend.xyaxis" size={24} color="#ef4444" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>Diagnostic Quiz</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Find your weak spots, then drill them</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={loadDecks} disabled={loading} >
            <IconSymbol name="rectangle.stack.fill" size={24} color="#8b5cf6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>My Flashcard Decks</Text>
              <Text style={[styles.optionSub, { color: palette.muted }]}>Cram and study existing flashcards</Text>
            </View>
            <IconSymbol name="chevron.right" size={16} color={palette.muted} />
          </TouchableOpacity>
        </ScrollView>
      ) : (
        <View style={styles.listContainer}>
          <View style={styles.listHeader}>
            <TouchableOpacity style={styles.backBtn} onPress={() => { setMode('home'); setSources([]); }}>
              <IconSymbol name="chevron.left" size={18} color="#0F766E" />
            </TouchableOpacity>
            <Text style={styles.listTitle}>{modeLabel()}</Text>
          </View>

          {loading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="large" color="#0F766E" />
              <Text style={styles.loadingText}>Loading...</Text>
            </View>
          ) : sources.length === 0 ? (
            <View style={styles.emptyState}>
              <IconSymbol name="doc.text.fill" size={36} color="#4B5563" />
              <Text style={styles.emptyTitle}>No sources found</Text>
              <Text style={styles.emptySub}>Try a different import option</Text>
            </View>
          ) : (
            <ScrollView style={styles.sourceList} showsVerticalScrollIndicator={false}>
              {sources.map((source) => (
                <View key={source.id} style={styles.sourceCard}>
                  <View style={styles.sourceHeader}>
                    <IconSymbol
                      name={source.type === 'deck' ? 'rectangle.stack.fill' : 'doc.text.fill'}
                      size={16}
                      color={source.type === 'deck' ? '#8b5cf6' : source.type === 'upload' ? '#f59e0b' : '#14B8A6'}
                    />
                    <Text style={styles.sourceTitle} numberOfLines={1}>{source.title}</Text>
                    <Text style={styles.sourceMeta}>{source.meta}</Text>
                  </View>
                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => handleSummary(source)}>
                      <IconSymbol name="doc.text.fill" size={16} color="#0F766E" style={{ marginBottom: 4 }} />
                      <Text style={styles.actionLabel}>Summarize</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => handleNotesSummary(source)}>
                      <IconSymbol name="doc.fill" size={16} color="#0F766E" style={{ marginBottom: 4 }} />
                      <Text style={styles.actionLabel}>Save notes</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => handleExam(source)}>
                      <IconSymbol name="graduationcap.fill" size={16} color="#0F766E" style={{ marginBottom: 4 }} />
                      <Text style={styles.actionLabel}>Mock exam</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => handlePractice(source)}>
                      <IconSymbol name="book.fill" size={16} color="#0F766E" style={{ marginBottom: 4 }} />
                      <Text style={styles.actionLabel}>Practice Qs</Text>
                    </TouchableOpacity>
                    <TouchableOpacity testID="study-hub-quiz-action" style={styles.actionBtn} onPress={() => handleQuiz(source)}>
                      <IconSymbol name="questionmark.circle.fill" size={16} color="#3b82f6" style={{ marginBottom: 4 }} />
                      <Text style={styles.actionLabel}>Quiz</Text>
                    </TouchableOpacity>
                    {source.type === 'deck' && (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.cramBtn]}
                        onPress={() => handleCram(source, 'cram-all')}
                      >
                        <IconSymbol name="flame.fill" size={16} color="#f59e0b" style={{ marginBottom: 4 }} />
                        <Text style={styles.actionLabel}>Cram</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {selectedSource && (
        <>
          <SummaryGenerator
            visible={showSummary}
            onClose={() => setShowSummary(false)}
            sourceId={selectedSource.id}
            sourceTitle={selectedSource.title}
            sourceContent={selectedSource.content}
          />
          <NotesSummaryGenerator
            visible={showNotesSummary}
            onClose={() => setShowNotesSummary(false)}
            sourceId={selectedSource.id}
            sourceTitle={selectedSource.title}
            sourceContent={selectedSource.content}
          />
          <ExamSimulatorLauncher
            visible={showExam}
            onClose={() => { setShowExam(false); setSelectedSource(null); }}
            sourceId={selectedSource.id}
            sourceTitle={selectedSource.title}
            sourceContent={selectedSource.content}
          />
          <PracticeSession
            visible={showPractice}
            onClose={() => setShowPractice(false)}
            sourceId={selectedSource.id}
            sourceTitle={selectedSource.title}
            sourceContent={selectedSource.content}
          />
          <PracticeSession
            visible={showQuiz}
            onClose={() => setShowQuiz(false)}
            sourceId={selectedSource.id}
            sourceTitle={selectedSource.title}
            sourceContent={selectedSource.content}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#11181C', marginBottom: 4 },
  sectionSub: { fontSize: 12, color: '#4B5563', marginBottom: 16 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    marginBottom: 10,
  },
  optionTitle: { color: '#11181C', fontSize: 15, fontWeight: '700', marginBottom: 2 },
  optionSub: { color: '#4B5563', fontSize: 12 },
  listContainer: { flex: 1 },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listTitle: { fontSize: 18, fontWeight: '800', color: '#11181C' },
  loadingState: { alignItems: 'center', paddingVertical: 48, gap: 12 },
  loadingText: { color: '#4B5563', fontSize: 13 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#11181C' },
  emptySub: { fontSize: 12, color: '#4B5563', textAlign: 'center' },
  sourceList: { flex: 1 },
  sourceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    marginBottom: 10,
  },
  sourceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sourceTitle: { flex: 1, color: '#11181C', fontSize: 14, fontWeight: '700' },
  sourceMeta: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 6 },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(20,184,166,0.06)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  cramBtn: {
    backgroundColor: 'rgba(245,158,11,0.06)',
    borderColor: 'rgba(245,158,11,0.15)',
  },
  actionEmoji: { fontSize: 16, marginBottom: 4 },
  actionLabel: { color: '#4B5563', fontSize: 10, fontWeight: '700' },
});

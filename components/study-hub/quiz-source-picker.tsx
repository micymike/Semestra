import { useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { appendFileToFormData } from '@/lib/form-data-file';
import { FlashcardService, FlashcardDeck } from '@/lib/flashcard-service';
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { PracticeSession } from '@/components/practice/practice-session';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { apiErrorMessage } from '@/lib/api-error';
import { useAuth } from '@/contexts/auth-context';
import { usePhotoNotes, MAX_PHOTO_NOTES } from '@/lib/use-photo-notes';
import { PhotoSourcePanel } from '@/components/flashcard/photo-source-panel';
import { TutorCameraModal } from '@/components/ai/tutor-camera-modal';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

type Step = 'options' | 'list' | 'photos';

interface StudySource {
  id: string;
  title: string;
  content: string;
  meta: string;
  fileUrl?: string;
  fileType?: string;
  contentExtracted?: boolean;
}

interface QuizSourcePickerProps {
  visible: boolean;
  onClose: () => void;
}

const MIN_READABLE_DOCUMENT_CHARS = 80;

/**
 * Quiz source picker — mirrors the flashcards file pipeline exactly:
 *  - My Notes (local + supabase organized_notes)
 *  - From Semestra (supabase files, reuses files.extracted_text / embedding pipeline)
 *  - Upload PDF/DOCX/TXT/MD via POST /file-extraction/extract-text (same call flashcard.service uses)
 *  - Flashcard Decks (content = Q/A pairs from local decks)
 * Generation itself reuses backend/src/practice/practice.service.ts generate()
 * via PracticeService.generate() (POST /practice/generate) fed from the same
 * extracted text. No new uploader, no new extraction path.
 */
export function QuizSourcePicker({ visible, onClose }: QuizSourcePickerProps) {
  const { user } = useAuth();
  const isGuest = !user;
  const [step, setStep] = useState<Step>('options');
  const [sources, setSources] = useState<StudySource[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSource, setSelectedSource] = useState<StudySource | null>(null);
  const [showQuiz, setShowQuiz] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const {
    photoSelection,
    showCameraModal,
    setShowCameraModal,
    appendPhotos,
    handleTakePhoto,
    handlePickLibraryPhotos,
    handleRemovePhoto,
    resetPhotos,
    extractTextFromPhotos,
  } = usePhotoNotes();

  const promptGuest = () => {
    Alert.alert(
      'Sign in required',
      'Quiz needs an account to generate AI-powered questions.',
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
    setShowQuiz(false);
    setExtracting(false);
    resetPhotos();
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const loadMyNotes = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setStep('list');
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
        meta: n.folder || 'Note',
      })));
    } catch (e: any) {
      console.error('[QuizSourcePicker] Failed to load notes:', e);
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
          content: ready ? storedText : (item.description || item.title || ''),
          meta: item.category || 'Semestra',
          fileUrl: item.file_url || undefined,
          fileType: item.file_type || undefined,
          contentExtracted: ready,
        };
      }));
    } catch {
      Alert.alert('Error', 'Failed to load notes from Semestra.');
      setStep('options');
    } finally {
      setLoading(false);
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
        content: d.cards.map((c) => `Q: ${c.front}\nA: ${c.back}`).join('\n\n'),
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
          throw new Error(apiErrorMessage(errText, response.status, 'Text extraction failed'));
        }
        const data = await response.json();
        content = data.data?.extractedText || '';
      }

      if (!content.trim()) {
        Alert.alert('No content', 'Could not extract text from this file.');
        return;
      }

      setStep('list');
      setSources([{
        id: `upload-${Date.now()}`,
        title: fileName.replace(/\.(pdf|docx|txt|md)$/i, ''),
        content,
        meta: 'Uploaded',
        contentExtracted: true,
      }]);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to upload file.');
    } finally {
      setLoading(false);
    }
  };

  const handleContinueFromPhotos = async () => {
    if (photoSelection.length === 0) {
      Alert.alert('Error', 'Add at least one photo first.');
      return;
    }
    setExtracting(true);
    try {
      const { text, skippedCount } = await extractTextFromPhotos();
      const shortDate = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      setSelectedSource({
        id: `photo-notes-${Date.now()}`,
        title: `Photo Notes — ${shortDate}`,
        content: text,
        meta: 'Photos',
      });
      setStep('options');
      resetPhotos();
      if (skippedCount > 0) {
        Alert.alert('Heads up', `${skippedCount} photo${skippedCount === 1 ? ' was' : 's were'} skipped — we couldn't read them.`, [{ text: 'OK' }]);
      }
      setShowQuiz(true);
    } catch (e: any) {
      const message = String(e?.message || '');
      const friendly = message.includes("couldn't read any notes")
        ? "We couldn't read any notes in these photos. Try clearer, well-lit images."
        : message.includes('IMAGE_TOO_LARGE')
          ? 'This photo is too large / not supported. Try a different image.'
          : e?.message || 'Failed to read your photos. Check your connection and try again.';
      Alert.alert('Error', friendly, [{ text: 'OK' }]);
    } finally {
      setExtracting(false);
    }
  };

  const handleSelectSource = async (source: StudySource) => {
    if (isGuest) { promptGuest(); return; }
    // Reuse the flashcards pipeline: if this is a Semestra file with no stored text yet,
    // download + extract via the same /file-extraction/extract-text endpoint.
    if (source.fileUrl && !source.contentExtracted && source.content.length < MIN_READABLE_DOCUMENT_CHARS) {
      setLoading(true);
      try {
        const isDocx = source.fileType?.toLowerCase().includes('docx') || source.title.toLowerCase().endsWith('.docx');
        const fileName = source.title.toLowerCase().endsWith('.pdf') || source.title.toLowerCase().endsWith('.docx')
          ? source.title
          : `${source.title}.${isDocx ? 'docx' : 'pdf'}`;
        const mimeType = isDocx
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf';
        const downloadRes = await FileSystem.downloadAsync(
          source.fileUrl,
          `${FileSystem.cacheDirectory}${Date.now()}-${fileName}`,
        );
        if (downloadRes.status >= 400) throw new Error(`Download failed (${downloadRes.status})`);
        const formData = new FormData();
        await appendFileToFormData(formData, 'file', downloadRes.uri, fileName, mimeType);
        const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
          method: 'POST',
          body: formData,
        });
        if (response.ok) {
          const data = await response.json();
          const extracted = data.data?.extractedText || '';
          if (extracted.trim().length >= MIN_READABLE_DOCUMENT_CHARS) {
            source = { ...source, content: extracted, contentExtracted: true };
          }
        }
      } catch {
        // fall through with whatever content we have
      } finally {
        setLoading(false);
      }
    }
    if (source.content.trim().length < 40) {
      Alert.alert('Not enough text', 'This source does not have enough readable text yet. Try another source or re-upload a text-based PDF.');
      return;
    }
    setSelectedSource(source);
    setShowQuiz(true);
  };

  return (
    <>
      <Modal transparent visible={visible && !showQuiz} animationType="fade" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <Text style={styles.title}>Quiz</Text>
              <TouchableOpacity onPress={handleClose}>
                <IconSymbol name="xmark.circle.fill" size={22} color="#4B5563" />
              </TouchableOpacity>
            </View>
            <Text style={styles.subtitle}>Pick a source — same file pipeline as flashcards (PDF/DOCX, notes, decks). Quiz generation reuses /practice/generate.</Text>

            {step === 'options' && (
              loading ? (
                <View style={styles.loadingState}>
                  <ActivityIndicator size="large" color="#0F766E" />
                  <Text style={styles.loadingText}>Extracting text from your document...</Text>
                </View>
              ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                <TouchableOpacity testID="quiz-source-my-notes" style={styles.optionCard} onPress={loadMyNotes} disabled={loading}>
                  <IconSymbol name="doc.text.fill" size={22} color="#3b82f6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>My Notes</Text>
                    <Text style={styles.optionSub}>Use notes from your Study Hub</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity testID="quiz-source-semestra" style={styles.optionCard} onPress={loadSemestraNotes} disabled={loading}>
                  <IconSymbol name="globe" size={22} color="#3b82f6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>From Semestra</Text>
                    <Text style={styles.optionSub}>Community notes and past papers</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity testID="quiz-source-upload" style={styles.optionCard} onPress={handleUpload} disabled={loading}>
                  <IconSymbol name="arrow.up.doc.fill" size={22} color="#f59e0b" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Upload PDF / DOCX</Text>
                    <Text style={styles.optionSub}>Same extraction as flashcards</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity testID="quiz-source-photos" style={styles.optionCard} onPress={() => { if (isGuest) { promptGuest(); return; } setStep('photos'); }} disabled={loading}>
                  <IconSymbol name="camera.fill" size={22} color="#0F766E" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Photos</Text>
                    <Text style={styles.optionSub}>Snap notes — same photo pipeline as flashcards</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity testID="quiz-source-decks" style={styles.optionCard} onPress={loadDecks} disabled={loading}>
                  <IconSymbol name="rectangle.stack.fill" size={22} color="#8b5cf6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Flashcard Decks</Text>
                    <Text style={styles.optionSub}>Quiz from your cards</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>
              </ScrollView>
              )
            )}

            {step === 'photos' && (
              <View>
                <View style={styles.listHeader}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => { setStep('options'); resetPhotos(); }}>
                    <IconSymbol name="chevron.left" size={16} color="#0F766E" />
                  </TouchableOpacity>
                  <Text style={styles.listTitle}>Photo notes</Text>
                </View>
                <Text style={styles.photoStepSub}>Take or choose up to {MAX_PHOTO_NOTES} photos of your notes — we read them with the same vision OCR as flashcards.</Text>
                <PhotoSourcePanel
                  selectedPhotos={photoSelection}
                  maxPhotos={MAX_PHOTO_NOTES}
                  generating={extracting}
                  onTakePhoto={handleTakePhoto}
                  onPickFromLibrary={handlePickLibraryPhotos}
                  onRemovePhoto={handleRemovePhoto}
                />
                <TouchableOpacity
                  style={[styles.continueBtn, (extracting || photoSelection.length === 0) && { opacity: 0.5 }]}
                  onPress={handleContinueFromPhotos}
                  disabled={extracting || photoSelection.length === 0}
                  activeOpacity={0.8}
                >
                  {extracting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.continueBtnText}>Read photos & start quiz</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {step === 'list' && (
              <View>
                <View style={styles.listHeader}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => { setStep('options'); setSources([]); }}>
                    <IconSymbol name="chevron.left" size={16} color="#0F766E" />
                  </TouchableOpacity>
                  <Text style={styles.listTitle}>Select a source</Text>
                </View>
                {loading ? (
                  <View style={styles.loadingState}>
                    <ActivityIndicator size="large" color="#0F766E" />
                    <Text style={styles.loadingText}>Loading...</Text>
                  </View>
                ) : sources.length === 0 ? (
                  <View style={styles.emptyState}>
                    <IconSymbol name="doc.text.fill" size={32} color="#4B5563" />
                    <Text style={styles.emptyTitle}>No sources found</Text>
                    <Text style={styles.emptySub}>Try a different option</Text>
                  </View>
                ) : (
                  <ScrollView style={styles.sourceList} showsVerticalScrollIndicator={false}>
                    {sources.map((source) => (
                      <TouchableOpacity key={source.id} testID={`quiz-source-${source.id}`} style={styles.sourceCard} onPress={() => handleSelectSource(source)} activeOpacity={0.7}>
                        <View style={styles.sourceHeader}>
                          <IconSymbol name="doc.text.fill" size={14} color="#0F766E" />
                          <Text style={styles.sourceTitle} numberOfLines={1}>{source.title}</Text>
                          <Text style={styles.sourceMeta}>{source.meta}</Text>
                        </View>
                        <Text style={styles.selectHintText}>Tap to start quiz →</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </View>
            )}
          </View>
        </View>
      </Modal>

      {Platform.OS !== 'web' && (
        <TutorCameraModal
          visible={showCameraModal}
          onClose={() => setShowCameraModal(false)}
          onCapture={(photo) => {
            setShowCameraModal(false);
            if (photo?.uri) {
              appendPhotos([{ ...photo, source: 'camera' }]);
            }
          }}
        />
      )}

      {selectedSource && (
        <PracticeSession
          visible={showQuiz}
          onClose={() => { setShowQuiz(false); setSelectedSource(null); onClose(); }}
          sourceId={selectedSource.id}
          sourceTitle={selectedSource.title}
          sourceContent={selectedSource.content}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  sheet: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E5E7EB', padding: 20, paddingBottom: 30, width: '92%', maxWidth: 520, maxHeight: '88%' },
  handle: { width: 36, height: 4, backgroundColor: '#FFFFFF', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: '#11181C' },
  subtitle: { fontSize: 13, color: '#4B5563', marginBottom: 20 },
  optionCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', padding: 16, marginBottom: 10 },
  optionTitle: { color: '#11181C', fontSize: 15, fontWeight: '700', marginBottom: 2 },
  optionSub: { color: '#4B5563', fontSize: 12 },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  backBtn: { width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.06)', alignItems: 'center', justifyContent: 'center' },
  listTitle: { fontSize: 16, fontWeight: '800', color: '#11181C' },
  loadingState: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  loadingText: { color: '#4B5563', fontSize: 13 },
  emptyState: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#11181C' },
  emptySub: { fontSize: 12, color: '#4B5563' },
  sourceList: { maxHeight: 400 },
  sourceCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', padding: 14, marginBottom: 8 },
  sourceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  sourceTitle: { flex: 1, color: '#11181C', fontSize: 14, fontWeight: '700' },
  sourceMeta: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  selectHintText: { color: '#0F766E', fontSize: 12, fontWeight: '700', textAlign: 'right' },
  photoStepSub: { fontSize: 12, color: '#4B5563', marginBottom: 14, lineHeight: 17 },
  continueBtn: { backgroundColor: '#0F766E', borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 6 },
  continueBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});

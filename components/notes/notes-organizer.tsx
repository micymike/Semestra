import { extractTextFromFile } from '@/lib/extract-text';
import { pickVaultFile, VAULT_ALL_TYPES } from '@/lib/vault-file-picker';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { useEntitlements } from '@/hooks/use-entitlements';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { storage, safeParseJSON } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { queryVaultAI } from '@/lib/vault-ai-service-streaming';
import { getMemoryContext } from '@/lib/ai-memory-import';
import { VaultAIChatModal } from '@/components/tabs/vault-ai-chat-modal';
import { DocumentPreview } from '@/components/documents/document-preview';
import { DocumentThumbnail } from '@/components/documents/document-thumbnail';
import { renderLatex } from '@/lib/latex-renderer';
import { MarkdownText } from '@/components/markdown-text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlashcardService, ReviewRating } from '@/lib/flashcard-service';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View , Linking } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { Alert } from '@/lib/alert';
import { SummaryGenerator } from '@/components/summary/summary-generator';
import { ExamSimulatorLauncher } from '@/components/exam/exam-simulator';
import { PracticeSession } from '@/components/practice/practice-session';
import { useQuizGamification } from '@/lib/use-quiz-gamification';
import { AnimatedProgressBar } from '@/components/ui/animated-progress-bar';
import { FeedbackToast } from '@/components/ui/feedback-toast';
import { GoalTrackerService } from '@/lib/goal-tracker-service';
interface SectionProps {
  isGuest: boolean;

}

const FOLDERS = ['General', 'Lecture Notes', 'Revision', 'Assignments', 'Past Papers', 'Reference'];
const LABELS = ['Study', 'Important', 'Review Later', 'Archived'];
const UPLOAD_TYPES = ['pdf', 'docx', 'image', 'audio', 'text'] as const;
const SCREEN_WIDTH = Dimensions.get('window').width;
const CARD_GAP = 10;
const CARD_WIDTH = (SCREEN_WIDTH - 40 - CARD_GAP) / 2;

function FadeIn({ delay = 0, style, children }: { delay?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 400, delay, useNativeDriver: true }).start();
  }, []);
  return <Animated.View style={[{ opacity }, style]}>{children}</Animated.View>;
}

export function NotesOrganizer({ isGuest }: SectionProps) {
  const { user } = useAuth();
  const { palette, isDark } = useTheme();
  const entitlements = useEntitlements(user?.id);
  const studySessionStart = useRef<number | null>(null);
  const [notes, setNotes] = useState<OrganizedNote[]>([]);
  const [filteredNotes, setFilteredNotes] = useState<OrganizedNote[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFolder, setActiveFolder] = useState('All');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [folder, setFolder] = useState('General');
  const [label, setLabel] = useState('Study');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extractionProgress, setExtractionProgress] = useState('');
  const [selectedNote, setSelectedNote] = useState<OrganizedNote | null>(null);
  const [openingFile, setOpeningFile] = useState(false);
  const [studyMode, setStudyMode] = useState<'flashcards' | 'quiz' | null>(null);
  const [studyData, setStudyData] = useState<any[]>([]);
  const [studyLoading, setStudyLoading] = useState(false);
  const [studyError, setStudyError] = useState('');
  const [studyCurrent, setStudyCurrent] = useState(0);
  const [studyRevealed, setStudyRevealed] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [quizAnswered, setQuizAnswered] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState(-1);
  const [aiChatVisible, setAiChatVisible] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [modalFileId, setModalFileId] = useState('');
  const [modalPdfUrl, setModalPdfUrl] = useState('');
  const [modalPdfTitle, setModalPdfTitle] = useState('');
  const [modalNoteBody, setModalNoteBody] = useState('');
  const [quizHistory, setQuizHistory] = useState<{ noteId: string; score: number; total: number; date: string }[]>([]);
  const [studyDeckId, setStudyDeckId] = useState<string | null>(null);
  const [mcqSelected, setMcqSelected] = useState(-1);
  const [mcqLocked, setMcqLocked] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [showSummary, setShowSummary] = useState(false);
  const [showExam, setShowExam] = useState(false);
  const [showPractice, setShowPractice] = useState(false);
  const gamification = useQuizGamification();

  const isCloud = entitlements.isPro;

  useEffect(() => {
    loadNotes();
  }, []);

  useEffect(() => {
    let result = notes;
    if (activeFolder !== 'All') {
      result = result.filter((n) => n.folder === activeFolder);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    setFilteredNotes(result);
  }, [notes, activeFolder, searchQuery]);

  const loadNotes = async () => {
    if (user?.id && entitlements.isPro) {
      const synced = await NoteOrganizerService.pullFromCloud(user.id);
      setNotes(synced);
      setFilteredNotes(synced);
    } else {
      const localNotes = await NoteOrganizerService.getLocalNotes();
      setNotes(localNotes);
      setFilteredNotes(localNotes);
    }
  };

  const handleCreateTextNote = async () => {
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    try {
      const note = NoteOrganizerService.organizeFromText({
        title: title.trim(),
        body: body.trim(),
        folder: folder,
        label: label,
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
        source: isCloud ? 'cloud' : 'device',
        uploadType: 'text',
      });
      const next = await NoteOrganizerService.saveLocalNote(note);
      setNotes(next);
      setTitle('');
      setBody('');
      setTags('');
      setShowCreateModal(false);

      if (user?.id && entitlements.isPro) {
        await NoteOrganizerService.syncNoteToCloud(note, user.id);
      }
    } finally {
      setSaving(false);
    }
  };

  /**
   * Extract text from a document via the backend extraction service.
   * Streams via FileSystem.uploadAsync on native (reliable for content://
   * URIs + big files), plain multipart fetch on web. See lib/extract-text.
   */
  const extractDocumentContent = async (fileUri: string, fileName: string, mimeType: string, webFile?: File | Blob | null): Promise<string> => {
    try {
      setExtractionProgress('Extracting text from document...');

      const { text: extractedText } = await extractTextFromFile(fileUri, fileName, mimeType, { webFile });

      if (extractedText && extractedText.length > 100) {
        setExtractionProgress(`Extracted ${extractedText.length} characters`);
        console.log('[NotesOrganizer] Successfully extracted', extractedText.length, 'chars from', fileName);
        return extractedText;
      }

      return '';
    } catch (error) {
      // Backend rejections (password-protected, scanned image, too big) carry
      // the specific reason — rethrow so the upload aborts instead of saving
      // a placeholder note. Only transport failures degrade to empty text.
      const msg = typeof (error as any)?.message === 'string' ? (error as any).message : '';
      if (/network request failed|timed out|timeout|abort|fetch|connection/i.test(msg)) {
        console.warn('[NotesOrganizer] Extraction error:', error);
        setExtractionProgress('');
        return '';
      }
      setExtractionProgress('');
      throw error;
    }
  };

  const handleUploadFile = async () => {
    try {
      // Same shared picker as the AI tutor (lib/vault-file-picker) — one
      // module, one behavior across upload surfaces.
      const asset = await pickVaultFile(VAULT_ALL_TYPES);
      if (!asset) return;

      setUploading(true);

      // Try to extract actual text content from the document
      let documentBody = `[File: ${asset.name}]\nType: ${asset.mimeType || 'unknown'}\nSize: ${(asset.size || 0) / 1024}KB`;

      const isExtractableDoc = asset.mimeType?.includes('pdf') || 
        asset.mimeType?.includes('openxmlformats') ||
        asset.mimeType?.includes('document');

      let extractedBody: string | null = null;
      if (isExtractableDoc && asset.uri) {
        const extractedText = await extractDocumentContent(asset.uri, asset.name || 'document', asset.mimeType || 'application/pdf', asset.file);
        if (extractedText) {
          documentBody = extractedText;
          extractedBody = extractedText;
        }
      }

      const note = NoteOrganizerService.organizeFromText({
        title: asset.name || 'Uploaded File',
        body: documentBody,
        folder: folder,
        label: 'Study',
        tags: ['uploaded', asset.mimeType?.split('/')[0] || 'file'].filter(Boolean),
        source: 'device',
        uploadType: asset.mimeType?.includes('pdf') ? 'pdf' : asset.mimeType?.includes('image') ? 'image' : 'text',
      });

      // Upload the actual file to R2 so users can open it later
      let uploadedFileId: string | null = null;
      let uploadedFileUrl: string | null = null;
      try {
        const { data: unitsData } = await supabase
          .from('units')
          .select('id')
          .limit(1);

        if (unitsData && unitsData.length > 0) {
          const uploadResult = await r2FileUploadService.uploadFile(
            Platform.OS === 'web' ? asset.file : asset.uri,
            {
              unitId: unitsData[0].id,
              fileName: asset.name || 'document',
              contentType: asset.mimeType || 'application/octet-stream',
              category: 'NOTES',
              description: note.title,
            }
          );
          uploadedFileId = uploadResult.fileId;
          uploadedFileUrl = uploadResult.fileUrl || uploadResult.publicUrl || null;
        }
      } catch (uploadErr) {
        console.warn('[NotesOrganizer] R2 upload failed, note saved with extracted text only:', uploadErr);
      }

      // Persist the text we just extracted into files.extracted_text.
      // The AI chat loads that column (not the local note body), so without
      // this every new upload looks EMPTY to the model until an on-demand
      // rebuild happens to run — this is the "extraction succeeded but the
      // AI can't read it" bug.
      if (uploadedFileId && extractedBody) {
        try {
          const { error: persistErr } = await supabase
            .from('files')
            .update({
              extracted_text: extractedBody,
              extraction_status: 'completed',
              extraction_method: 'client_upload',
              extracted_char_count: extractedBody.length,
            })
            .eq('id', uploadedFileId);
          if (persistErr) {
            console.warn('[NotesOrganizer] Could not persist extracted text:', persistErr.message);
          }
        } catch (persistErr) {
          console.warn('[NotesOrganizer] Persist extracted text failed:', persistErr);
        }
      }

      const noteWithFile: OrganizedNote = { ...note, fileId: uploadedFileId, fileUrl: uploadedFileUrl };
      const next = await NoteOrganizerService.saveLocalNote(noteWithFile);
      setNotes(next);
      if (user?.id && entitlements.isPro) {
        await NoteOrganizerService.syncNoteToCloud(noteWithFile, user.id);
      }
      setExtractionProgress('');
      // Honest success messaging: a missing units row (or a failed R2 upload)
      // means the original file was never stored — the note is text-only and
      // will never render a file preview. Saying "Uploaded" here hides that.
      if (uploadedFileId) {
        Alert.alert('Uploaded', `"${asset.name}" saved to your notes.`);
      } else {
        Alert.alert(
          'Saved as text only',
          `"${asset.name}" was saved with its extracted text, but the original file could not be stored, so it can't be previewed or downloaded. Check your connection and re-upload to attach the actual file.`,
        );
      }
    } catch (e) {
      console.error('[NotesOrganizer] Upload failed:', e);
      Alert.alert(
        'Upload failed',
        e instanceof Error && e.message ? e.message : 'Failed to upload file.',
      );
    } finally {
      setUploading(false);
      setExtractionProgress('');
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const next = await NoteOrganizerService.deleteLocalNote(noteId);
    setNotes(next);
    if (user?.id) {
      await NoteOrganizerService.deleteNoteFromCloud(noteId);
    }
  };

  const loadQuizHistory = async () => {
    try {
      const raw = await AsyncStorage.getItem('@semestra_quiz_scores');
      if (!raw) return;
      const parsed = await safeParseJSON<unknown>(raw, 'data:@semestra_quiz_scores');
      if (Array.isArray(parsed)) setQuizHistory(parsed as typeof quizHistory);
    } catch {}
  };

  useEffect(() => { loadQuizHistory(); }, []);

  const saveQuizScore = async (noteId: string, score: number, total: number) => {
    const entry = { noteId, score, total, date: new Date().toISOString() };
    const updated = [entry, ...quizHistory].slice(0, 50);
    setQuizHistory(updated);
    try { await AsyncStorage.setItem('@semestra_quiz_scores', JSON.stringify(updated)); } catch {}
  };

  const handleGradeCard = async (rating: ReviewRating) => {
    if (rating >= 2) setQuizScore(s => s + 1);
    const card = studyData[studyCurrent];
    if (studyDeckId && card?.id) {
      try {
        await FlashcardService.reviewCard(studyDeckId, card.id, rating);
        await GoalTrackerService.onCardStudied(studyDeckId || selectedNote.id, rating);
      } catch {}
    }
    if (studyCurrent < studyData.length - 1) {
      setStudyCurrent(p => p + 1);
      setStudyRevealed(false);
      setMcqSelected(-1);
      setMcqLocked(false);
      setTypedAnswer('');
    } else {
      const finalCorrect = quizScore + (rating >= 2 ? 1 : 0);
      Alert.alert('Session Complete!', `Score: ${Math.round((finalCorrect / studyData.length) * 100)}%\n${finalCorrect}/${studyData.length} correct`);
      if (studySessionStart.current) {
        const minutes = Math.max(1, Math.round((Date.now() - studySessionStart.current) / 60000));
        GoalTrackerService.onMinutesStudied(minutes, selectedNote.id).catch(() => {});
        studySessionStart.current = null;
      }
      setStudyMode(null);
      setStudyDeckId(null);
    }
  };

  const handleGenerateStudy = async (mode: 'flashcards' | 'quiz') => {
    if (!selectedNote) return;
    setStudyMode(mode);
    studySessionStart.current = Date.now();
    setStudyLoading(true);
    setStudyError('');
    setStudyData([]);
    setStudyCurrent(0);
    setStudyRevealed(false);
    setQuizScore(0);
    setQuizAnswered(false);
    setSelectedAnswer(-1);
    setMcqSelected(-1);
    setMcqLocked(false);
    setTypedAnswer('');
    gamification.reset();
    try {
      const prompt = mode === 'flashcards'
        ? `Generate 5 flashcards from this note using VARIED card types. Output ONLY a JSON array.

Schema:
[
  {"cardType":"basic","front":"Question?","back":"Answer."},
  {"cardType":"cloze","front":"Fill in the blank","clozeText":"The {{c1::answer}} is important.","back":"answer"},
  {"cardType":"mcq","front":"Which is correct?","options":["A","B","C","D"],"correctIndex":2},
  {"cardType":"type","front":"What is X?","back":"concise answer"}
]

Mix: 40% basic, 20% cloze, 25% mcq, 15% type. No markdown, no code fences.`
        : `Generate 5 multiple-choice quiz questions from this note. Format each as:\nQ: [question]\nA) [option]\nB) [option]\nC) [option]\nD) [option]\nCorrect: [letter A/B/C/D]\n\nSeparate each question with a blank line.`;
      const ctx = { title: selectedNote.title, content: selectedNote.body || 'No content available.', type: 'document' as 'document' };
      const memCtx = await getMemoryContext();
      const response = await queryVaultAI(prompt, ctx, [], selectedNote.id, {
        persona: memCtx.persona,
        memory: memCtx.memory,
        customInstructions: memCtx.customInstructions,
      });
      if (mode === 'flashcards') {
        let cards: any[] = [];
        try {
          const jsonMatch = response.match(/\[[\s\S]*\]/);
          if (jsonMatch) cards = JSON.parse(jsonMatch[0]);
        } catch {}
        if (cards.length === 0) {
          const qaRegex = /(?:Q|Question)\s*\d*\s*:\s*([\s\S]*?)\s*(?:A|Answer)\s*\d*\s*:\s*([\s\S]*?)(?=\s*(?:-{2,}\s*)?(?:Q|Question)\s*\d*\s*:|$)/gi;
          cards = Array.from(response.matchAll(qaRegex))
            .map((m) => ({ cardType: 'basic', front: m[1].trim(), back: m[2].trim() }))
            .filter((c) => c.front && c.back);
        }
        if (cards.length === 0) throw new Error('Could not parse flashcards from response');

        const deckCards = cards.map((c: any) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          front: c.front || 'Question',
          back: c.back || 'Answer',
          cardType: c.cardType || 'basic',
          options: c.options || undefined,
          correctIndex: c.correctIndex ?? undefined,
          clozeText: c.clozeText || undefined,
          difficulty: 'medium' as const,
          reviewCount: 0,
          correctCount: 0,
          ease: 2.5,
          interval: 0,
          repetitions: 0,
          createdAt: new Date().toISOString(),
          tags: [selectedNote.title],
        }));
        const deck = {
          id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: `${selectedNote.title} - Study`,
          description: `Generated from: ${selectedNote.title}`,
          cards: deckCards,
          createdAt: new Date().toISOString(),
          totalReviews: 0,
          averageScore: 0,
        };
        await FlashcardService.saveDeck(deck);
        setStudyDeckId(deck.id);
        setStudyData(deckCards);
      } else {
        const quizRegex = /(?:Q|Question)\s*\d*\s*:\s*([\s\S]*?)\s*A\)\s*([\s\S]*?)\s*B\)\s*([\s\S]*?)\s*C\)\s*([\s\S]*?)\s*D\)\s*([\s\S]*?)\s*Correct\s*:\s*([A-D])/gi;
        const questions = Array.from(response.matchAll(quizRegex))
          .map((m) => ({
            q: m[1].trim(),
            options: [m[2], m[3], m[4], m[5]].map((o) => o.trim()),
            correct: 'ABCD'.indexOf(m[6].toUpperCase()),
          }))
          .filter((question) => question.q && question.options.every(Boolean) && question.correct >= 0);
        if (questions.length === 0) throw new Error('Could not parse quiz from response');
        setStudyData(questions);
      }
    } catch (err: any) {
      setStudyError(err.message || 'Failed to generate study content');
    } finally {
      setStudyLoading(false);
    }
  };

  const handleOpenFile = async (note: OrganizedNote) => {
    if (!note.fileId) {
      Alert.alert('No File', 'This note was saved as text only — no original file to open.');
      return;
    }
    setOpeningFile(true);
    try {
      const downloadResult = await r2FileUploadService.getDownloadUrl(note.fileId);
      const url = downloadResult.downloadUrl;
      if (!url) {
        Alert.alert('Error', 'Could not get file URL.');
        return;
      }
      if (Platform.OS === 'web') {
        window.open(url, '_blank');
      } else {
        await Linking.openURL(url);
      }
    } catch (error) {
      console.error('[NotesOrganizer] Failed to open file:', error);
      Alert.alert('Error', 'Could not open file. It may have been moved or deleted.');
    } finally {
      setOpeningFile(false);
    }
  };

  const folderCounts: Record<string, number> = {};
  notes.forEach((n) => {
    folderCounts[n.folder] = (folderCounts[n.folder] || 0) + 1;
  });
  // Oct 10 declutter: empty library gets one hero block — search, chips and
  // the header upload button only render once notes exist. Two upload CTAs
  // competing on one screen was the core of the crowded feel.
  const hasNotes = notes.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerTextCol}>
          <Text style={[styles.headerTitle, { color: palette.text }]}>Study My Docs</Text>
          {hasNotes ? (
            <View style={styles.privateRow}>
              <IconSymbol name="lock.fill" size={10} color={palette.primary} />
              <Text style={[styles.headerSub, { color: palette.muted }]}>
                {notes.length} doc{notes.length === 1 ? '' : 's'} • Private to you
              </Text>
            </View>
          ) : (
            <View style={styles.privateRow}>
              <IconSymbol name="lock.fill" size={10} color={palette.primary} />
              <Text style={[styles.headerSub, { color: palette.muted }]}>Private — only you can see these</Text>
            </View>
          )}
        </View>
        {hasNotes && (
          <TouchableOpacity style={styles.uploadBtn} onPress={handleUploadFile} disabled={uploading}>
            {uploading ? (
              <ActivityIndicator size="small" color="#0F766E" />
            ) : (
              <>
                <IconSymbol name="arrow.up" size={14} color="#0F766E" />
                <Text style={styles.uploadBtnText}>Upload</Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* Extraction progress */}
      {uploading && extractionProgress ? (
        <View style={styles.extractionBanner}>
          <ActivityIndicator size="small" color="#0F766E" />
          <Text style={styles.extractionText}>{extractionProgress}</Text>
        </View>
      ) : null}

      {/* Search — only when there's something to search */}
      {hasNotes && (
        <View style={[styles.searchRow, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <IconSymbol name="magnifyingglass" size={16} color={palette.muted} />
          <TextInput
            style={[styles.searchInput, { color: palette.text }]}
            placeholder="Search docs..."
            placeholderTextColor={palette.muted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Text style={{ color: palette.muted, fontSize: 16 }}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Folder tabs — only when there's something to filter */}
      {hasNotes && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderScroll}>
          <View style={styles.folderRow}>
            {['All', ...FOLDERS].map((f) => {
              const count = f === 'All' ? notes.length : folderCounts[f] || 0;
              const active = activeFolder === f;
              return (
                <TouchableOpacity
                  key={f}
                  style={[styles.folderChip, active && styles.folderChipActive]}
                  onPress={() => setActiveFolder(f)}
                >
                  <Text style={[styles.folderChipText, active && styles.folderChipTextActive]}>{f}</Text>
                  <Text style={[styles.folderChipCount, active && styles.folderChipCountActive]}>{count}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      {/* Notes List */}
      <ScrollView style={styles.notesList} showsVerticalScrollIndicator={false}>
        {filteredNotes.length === 0 ? (
          hasNotes ? (
            <View style={styles.emptyState}>
              <IconSymbol name="magnifyingglass" size={32} color="#4B5563" />
              <Text style={styles.emptyTitle}>
                {searchQuery ? `No matches for “${searchQuery}”` : 'Nothing in this folder yet'}
              </Text>
              <Text style={styles.emptySub}>
                {searchQuery ? 'Try different words, or browse another folder.' : 'Upload a doc to get this shelf started.'}
              </Text>
              {searchQuery ? (
                <TouchableOpacity style={styles.emptyBtn} onPress={() => { setSearchQuery(''); setActiveFolder('All'); }}>
                  <Text style={styles.emptyBtnText}>Clear search</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.emptyBtn} onPress={handleUploadFile}>
                  <Text style={styles.emptyBtnText}>Upload a doc</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={styles.emptyState}>
              <IconSymbol name="doc.text" size={36} color={palette.muted} />
              <Text style={[styles.emptyTitle, { color: palette.text }]}>Your study shelf is empty</Text>
              <View style={[styles.privatePill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                <IconSymbol name="lock.fill" size={11} color={palette.primary} />
                <Text style={[styles.privatePillText, { color: isDark ? palette.primary : '#0F766E' }]}>Private — only you can see these</Text>
              </View>
              <Text style={[styles.emptySub, { color: palette.muted }]}>Upload a PDF, DOCX, or photo of your notes. They stay in your account — never shared system-wide. AI will read them so you can chat, summarize, and quiz from them.</Text>
              <TouchableOpacity style={styles.emptyBtn} onPress={handleUploadFile}>
                <Text style={styles.emptyBtnText}>Upload your first doc</Text>
              </TouchableOpacity>
            </View>
          )
          ) : (
            <View style={styles.notesGrid}>
              {filteredNotes.map((note, index) => (
                <FadeIn key={note.id} style={{ width: CARD_WIDTH, marginLeft: index % 2 === 0 ? 0 : CARD_GAP }}>
                  <TouchableOpacity
                    style={[styles.noteCard, { backgroundColor: palette.card, borderColor: palette.border }]}
                    activeOpacity={0.7}
                    onPress={() => {
                      if (note.fileId) {
                        setModalFileId(note.fileId);
                        setModalPdfUrl(note.fileUrl || '');
                        setModalPdfTitle(note.title);
                        setModalNoteBody(note.body || '');
                        setViewerVisible(true);
                      } else {
                        setSelectedNote(note);
                      }
                    }}
                    onLongPress={() => setSelectedNote(note)}
                  >
                    <View style={styles.notePreview}>
                      <DocumentThumbnail fileId={note.fileId} url={note.fileUrl} title={note.title} uploadType={note.uploadType} textPreview={note.body} />
                      <View style={styles.notePreviewActions}>
                        <TouchableOpacity style={styles.notePreviewActionBtn} onPress={() => setSelectedNote(note)} hitSlop={8}>
                          <Text style={styles.noteDeleteText}>⋯</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.notePreviewActionBtn} onPress={() => handleDeleteNote(note.id)} hitSlop={8}>
                          <Text style={styles.noteDeleteText}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    <View style={styles.noteCardBody}>
                      <View style={styles.noteFolder}>
                        <Text style={styles.noteFolderText}>{note.folder}</Text>
                        <View style={[styles.sourceDot, { backgroundColor: note.source === 'cloud' ? '#14B8A6' : '#6b7280' }]} />
                      </View>
                      <Text style={[styles.noteTitle, { color: palette.text }]} numberOfLines={2}>{note.title}</Text>
                      <Text style={styles.noteMeta}>
                        {note.label} • {new Date(note.uploadedAt).toLocaleDateString()}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </FadeIn>
              ))}
            </View>
          )}
      </ScrollView>

      {/* Import Files Modal */}

      <Modal transparent visible={showCreateModal} animationType="slide" onRequestClose={() => setShowCreateModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Import Files</Text>
            <Text style={styles.emptySub}>Tap “Upload notes” to pick PDFs, DOCX, or images from your device.</Text>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreateModal(false)}>
                <Text style={styles.cancelBtnText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={() => {
                  setShowCreateModal(false);
                  handleUploadFile();
                }}
              >
                <Text style={styles.saveBtnText}>{uploading ? 'Uploading...' : 'Pick File'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Note Detail Modal */}
      <Modal transparent visible={!!selectedNote} animationType="slide" onRequestClose={() => { setSelectedNote(null); setStudyMode(null); }}>
        <View style={styles.modalOverlay}>
          <View style={styles.detailCard}>
            <View style={styles.modalHandle} />
            {selectedNote && (
              <>
                <View style={styles.detailHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.detailFolderRow}>
                      <Text style={styles.noteFolderText}>{selectedNote.folder}</Text>
                      <View style={[styles.sourceDot, { backgroundColor: selectedNote.source === 'cloud' ? '#14B8A6' : '#6b7280' }]} />
                      <Text style={styles.detailMeta}>{selectedNote.uploadType?.toUpperCase() || 'TEXT'}</Text>
                    </View>
                    <Text style={styles.detailTitle}>{selectedNote.title}</Text>
                  </View>
                  <TouchableOpacity onPress={() => { setSelectedNote(null); setStudyMode(null); }} style={styles.detailCloseBtn}>
                    <Text style={styles.detailCloseText}>✕</Text>
                  </TouchableOpacity>
                </View>

                {selectedNote.tags.length > 0 && (
                  <View style={styles.noteTags}>
                    {selectedNote.tags.map((tag) => (
                      <View key={tag} style={styles.tag}>
                        <Text style={styles.tagText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {!studyMode ? (
                  <>
                    {selectedNote.fileId ? (
                      <View style={styles.detailPreview}>
                        <DocumentPreview
                          fileId={selectedNote.fileId}
                          url={selectedNote.fileUrl || undefined}
                          title={selectedNote.title}
                          fallbackContent={selectedNote.body}
                        />
                      </View>
                    ) : (
                      <ScrollView style={styles.detailScroll} showsVerticalScrollIndicator={false}>
                        <Text style={styles.detailBody}>
                          {renderLatex(selectedNote.body || 'No content available yet.')}
                        </Text>
                      </ScrollView>
                    )}

                    {quizHistory.filter(h => h.noteId === selectedNote.id).length > 0 && (
                      <View style={{ marginBottom: 8 }}>
                        <Text style={{ color: '#4B5563', fontSize: 10, fontWeight: '700', marginBottom: 4 }}>PAST QUIZ SCORES</Text>
                        {quizHistory.filter(h => h.noteId === selectedNote.id).slice(0, 3).map((h, i) => (
                          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                            <Text style={{ color: '#4B5563', fontSize: 11 }}>{new Date(h.date).toLocaleDateString()}</Text>
                            <Text style={{ color: h.score / h.total >= 0.7 ? '#14B8A6' : '#f59e0b', fontSize: 11, fontWeight: '700' }}>{h.score}/{h.total} ({Math.round(h.score / h.total * 100)}%)</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                      <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => setShowSummary(true)}>
                        <IconSymbol name="doc.text.fill" size={16} color="#0F766E" />
                        <Text style={styles.detailActionText}>Summary</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => setShowExam(true)}>
                        <IconSymbol name="graduationcap.fill" size={16} color="#0F766E" />
                        <Text style={styles.detailActionText}>Exam</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => setShowPractice(true)}>
                        <IconSymbol name="book.fill" size={16} color="#0F766E" />
                        <Text style={styles.detailActionText}>Practice</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                      <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => handleGenerateStudy('flashcards')}>
                        <IconSymbol name="rectangle.stack.fill" size={16} color="#0F766E" />
                        <Text style={styles.detailActionText}>Flashcards</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => handleGenerateStudy('quiz')}>
                        <IconSymbol name="checklist" size={16} color="#0F766E" />
                        <Text style={styles.detailActionText}>Quiz</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                      {selectedNote.fileId && (
                        <TouchableOpacity
                          style={[styles.detailActionBtn, { flex: 1 }]}
                          onPress={() => {
                            setModalFileId(selectedNote.fileId || '');
                            setModalPdfUrl(selectedNote.fileUrl || '');
                            setModalPdfTitle(selectedNote.title);
                            setModalNoteBody(selectedNote.body || '');
                            setSelectedNote(null);
                            setViewerVisible(true);
                          }}
                        >
                          <IconSymbol name="doc.fill" size={16} color="#0F766E" />
                          <Text style={styles.detailActionText}>Open File</Text>
                        </TouchableOpacity>
                      )}

                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TouchableOpacity
                        style={[styles.detailActionBtn, { flex: 1 }]}
                        onPress={() => {
                          setModalFileId(selectedNote.fileId || '');
                          setModalPdfUrl(selectedNote.fileUrl || '');
                          setModalPdfTitle(selectedNote.title);
                          setModalNoteBody(selectedNote.body || '');
                          setSelectedNote(null);
                          setAiChatVisible(true);
                        }}
                      >
                        <IconSymbol name="sparkles" size={16} color="#0F766E" />
                        <Text style={styles.detailActionText}>AI Chat</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.detailActionBtn, { flex: 1, borderColor: 'rgba(239,68,68,0.2)', backgroundColor: 'rgba(239,68,68,0.06)' }]}
                        onPress={() => {
                          handleDeleteNote(selectedNote.id);
                          setSelectedNote(null);
                        }}
                      >
                        <IconSymbol name="trash" size={16} color="#ef4444" />
                        <Text style={[styles.detailActionText, { color: '#ef4444' }]}>Delete</Text>
                      </TouchableOpacity>

                    </View>
                  </>
                ) : studyLoading ? (
                  <View style={{ alignItems: 'center', paddingVertical: 24, gap: 10 }}>
                    <ActivityIndicator color="#0F766E" size="large" />
                    <Text style={{ color: '#4B5563', fontSize: 13 }}>Generating {studyMode}...</Text>
                  </View>
                ) : studyError ? (
                  <View style={{ alignItems: 'center', paddingVertical: 16, gap: 8 }}>
                    <Text style={{ color: '#ef4444', fontSize: 13 }}>{studyError}</Text>
                    <TouchableOpacity onPress={() => setStudyMode(null)}>
                      <Text style={{ color: '#0F766E', fontSize: 13 }}>Go back</Text>
                    </TouchableOpacity>
                  </View>
                ) : studyMode === 'flashcards' ? (
                  <View>
                    <ScrollView style={{ maxHeight: 200 }}>
                      <MarkdownText text={renderLatex(studyData[studyCurrent]?.front || '')} fontSize={14} color="#4B5563" />
                    </ScrollView>

                    {studyData[studyCurrent]?.cardType === 'mcq' && studyData[studyCurrent]?.options && (
                      <View style={{ marginTop: 12, gap: 8 }}>
                        {studyData[studyCurrent].options.map((opt: string, i: number) => {
                          const isCorrect = i === studyData[studyCurrent].correctIndex;
                          const isSelected = i === mcqSelected;
                          return (
                            <TouchableOpacity
                              key={i}
                              style={[styles.quizOption, mcqLocked && isCorrect && { borderColor: '#14B8A6', backgroundColor: 'rgba(20,184,166,0.1)' }, mcqLocked && isSelected && !isCorrect && { borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)' }]}
                              onPress={() => { if (!mcqLocked) { setMcqSelected(i); setMcqLocked(true); setStudyRevealed(true); } }}
                            >
                              <Text style={[{ color: '#4B5563', fontSize: 13 }, mcqLocked && isCorrect && { color: '#0F766E' }, mcqLocked && isSelected && !isCorrect && { color: '#ef4444' }]}>{String.fromCharCode(65 + i)}) {renderLatex(opt.replace(/^[A-Za-z][).]\s*/, ''))}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}

                    {studyData[studyCurrent]?.cardType === 'cloze' && studyData[studyCurrent]?.clozeText && (
                      <View style={{ marginTop: 12 }}>
                        <Text style={{ color: '#4B5563', fontSize: 14, lineHeight: 22 }}>
                          {studyRevealed
                            ? studyData[studyCurrent].clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '$1')
                            : studyData[studyCurrent].clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '_____')}
                        </Text>
                      </View>
                    )}

                    {studyData[studyCurrent]?.cardType === 'type' && !studyRevealed && (
                      <View style={{ marginTop: 12, gap: 8 }}>
                        <TextInput
                          style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#11181C' }}
                          placeholder="Type your answer..."
                          placeholderTextColor="#4B5563"
                          value={typedAnswer}
                          onChangeText={setTypedAnswer}
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                        <TouchableOpacity
                          style={[styles.detailActionBtn, !typedAnswer.trim() && { opacity: 0.5 }]}
                          onPress={() => { if (typedAnswer.trim()) setStudyRevealed(true); }}
                          disabled={!typedAnswer.trim()}
                        >
                          <Text style={styles.detailActionText}>Submit Answer</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {studyRevealed && (!studyData[studyCurrent]?.cardType || ['basic', 'cloze', 'type'].includes(studyData[studyCurrent]?.cardType)) && (
                      <View style={{ backgroundColor: 'rgba(20,184,166,0.08)', borderRadius: 8, padding: 12, marginTop: 10 }}>
                        <Text style={{ color: '#0F766E', fontSize: 11, fontWeight: '700', marginBottom: 4 }}>Answer</Text>
                        <MarkdownText text={renderLatex(studyData[studyCurrent]?.back || '')} fontSize={13} color="#4B5563" />
                      </View>
                    )}

                    {studyRevealed ? (() => {
                      const card = studyData[studyCurrent];
                      const fmt = (r: number) => r < 1 ? '<1m' : r === 1 ? '~1d' : `~${r}d`;
                      const s0 = card ? FlashcardService.sm2(card, 0) : null;
                      const s1 = card ? FlashcardService.sm2(card, 1) : null;
                      const s2 = card ? FlashcardService.sm2(card, 2) : null;
                      const s3 = card ? FlashcardService.sm2(card, 3) : null;
                      return (
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1, borderColor: 'rgba(239,68,68,0.3)', backgroundColor: 'rgba(239,68,68,0.12)' }]} onPress={() => handleGradeCard(0)}>
                            <Text style={[styles.detailActionText, { color: '#ef4444' }]}>Again</Text>
                            <Text style={{ color: '#4B5563', fontSize: 9 }}>{s0 ? fmt(s0.interval) : ''}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1, borderColor: 'rgba(245,158,11,0.3)', backgroundColor: 'rgba(245,158,11,0.12)' }]} onPress={() => handleGradeCard(1)}>
                            <Text style={[styles.detailActionText, { color: '#f59e0b' }]}>Hard</Text>
                            <Text style={{ color: '#4B5563', fontSize: 9 }}>{s1 ? fmt(s1.interval) : ''}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => handleGradeCard(2)}>
                            <Text style={styles.detailActionText}>Good</Text>
                            <Text style={{ color: '#4B5563', fontSize: 9 }}>{s2 ? fmt(s2.interval) : ''}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1, borderColor: 'rgba(59,130,246,0.3)', backgroundColor: 'rgba(59,130,246,0.12)' }]} onPress={() => handleGradeCard(3)}>
                            <Text style={[styles.detailActionText, { color: '#3b82f6' }]}>Easy</Text>
                            <Text style={{ color: '#4B5563', fontSize: 9 }}>{s3 ? fmt(s3.interval) : ''}</Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })() : (!studyData[studyCurrent]?.cardType || ['basic', 'cloze'].includes(studyData[studyCurrent]?.cardType)) && (
                      <TouchableOpacity style={[styles.detailActionBtn, { marginTop: 12 }]} onPress={() => setStudyRevealed(true)}>
                        <Text style={styles.detailActionText}>Reveal Answer</Text>
                      </TouchableOpacity>
                    )}
                    <Text style={{ color: '#4B5563', fontSize: 11, textAlign: 'center', marginTop: 8 }}>{studyCurrent + 1} / {studyData.length}</Text>
                  </View>
                ) : (
                  <View>
                    <AnimatedProgressBar progress={(studyCurrent + (quizAnswered ? 1 : 0)) / studyData.length} />
                    <ScrollView style={{ maxHeight: 200 }}>
                      <MarkdownText text={renderLatex(studyData[studyCurrent]?.q || '')} fontSize={14} color="#4B5563" />
                    </ScrollView>
                    {studyData[studyCurrent]?.options?.map((opt: string, i: number) => (
                      <TouchableOpacity
                        key={i}
                        style={[styles.quizOption, quizAnswered && i === studyData[studyCurrent].correct && { backgroundColor: 'rgba(20,184,166,0.1)', borderColor: '#14B8A6' }, quizAnswered && i === selectedAnswer && i !== studyData[studyCurrent].correct && { backgroundColor: 'rgba(239,68,68,0.1)', borderColor: '#ef4444' }]}
                        onPress={() => { if (!quizAnswered) { setSelectedAnswer(i); setQuizAnswered(true); const correct = i === studyData[studyCurrent].correct; if (correct) setQuizScore(s => s + 1); gamification.handleAnswer(correct); GoalTrackerService.onCardStudied(selectedNote.id, correct ? 3 : 0); } }}
                      >
                        <Text style={[{ color: '#4B5563', fontSize: 13, paddingVertical: 8 }, quizAnswered && i === studyData[studyCurrent].correct && { color: '#0F766E' }, quizAnswered && i === selectedAnswer && i !== studyData[studyCurrent].correct && { color: '#ef4444' }]}>{String.fromCharCode(65 + i)}) {renderLatex(opt.replace(/^[A-Za-z][).]\s*/, ''))}</Text>
                      </TouchableOpacity>
                    ))}
                    <FeedbackToast message={gamification.feedback} correct={gamification.feedbackCorrect} visible={quizAnswered} />
                    {quizAnswered && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                        {studyCurrent < studyData.length - 1 ? (
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => { setStudyCurrent(p => p + 1); setQuizAnswered(false); setSelectedAnswer(-1); gamification.clearFeedback(); }}>
                            <Text style={styles.detailActionText}>Next</Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={{ flex: 1, alignItems: 'center' }}>
                            <Text style={{ color: '#0F766E', fontSize: 16, fontWeight: '800' }}>Score: {quizScore}/{studyData.length}</Text>
                            <Text style={{ color: '#f59e0b', fontSize: 13, fontWeight: '700' }}>{gamification.points} pts • 🔥 {gamification.bestStreak}</Text>
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                              <TouchableOpacity onPress={() => { saveQuizScore(selectedNote.id, quizScore, studyData.length); if (studySessionStart.current) { const m = Math.max(1, Math.round((Date.now() - studySessionStart.current) / 60000)); GoalTrackerService.onMinutesStudied(m, selectedNote.id).catch(() => {}); studySessionStart.current = null; } setStudyMode(null); }}>
                                <Text style={{ color: '#0F766E', fontSize: 13 }}>Save & Close</Text>
                              </TouchableOpacity>
                              <TouchableOpacity onPress={() => { setStudyCurrent(0); setQuizScore(0); setQuizAnswered(false); setSelectedAnswer(-1); gamification.reset(); }}>
                                <Text style={{ color: '#4B5563', fontSize: 13 }}>Retry</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        )}
                      </View>
                    )}
                    <Text style={{ color: '#4B5563', fontSize: 11, textAlign: 'center', marginTop: 8 }}>{studyCurrent + 1} / {studyData.length}{gamification.streak >= 2 ? ` • 🔥${gamification.streak}` : ''}</Text>
                  </View>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>

      <VaultAIChatModal
        visible={aiChatVisible}
        onClose={() => setAiChatVisible(false)}
        fileId={modalFileId}
        pdfUrl={modalPdfUrl}
        pdfTitle={modalPdfTitle}
        fallbackContent={modalNoteBody}
      />
      <VaultAIChatModal
        visible={viewerVisible}
        onClose={() => setViewerVisible(false)}
        fileId={modalFileId}
        pdfUrl={modalPdfUrl}
        pdfTitle={modalPdfTitle}
        fallbackContent={modalNoteBody}
        viewerOnly
      />

      {selectedNote && (
        <>
          <SummaryGenerator
            visible={showSummary}
            onClose={() => setShowSummary(false)}
            sourceId={selectedNote.id}
            sourceTitle={selectedNote.title}
            sourceContent={selectedNote.body || selectedNote.title}
          />
          <ExamSimulatorLauncher
            visible={showExam}
            onClose={() => { setShowExam(false); setSelectedNote(null); }}
            sourceId={selectedNote.id}
            sourceTitle={selectedNote.title}
            sourceContent={selectedNote.body || selectedNote.title}
          />
          <PracticeSession
            visible={showPractice}
            onClose={() => setShowPractice(false)}
            sourceId={selectedNote.id}
            sourceTitle={selectedNote.title}
            sourceContent={selectedNote.body || selectedNote.title}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10 },
  headerTextCol: { flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#11181C' },
  headerSub: { fontSize: 11, color: '#4B5563', lineHeight: 15, fontWeight: '600' },
  privateRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  privatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(20,184,166,0.08)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    marginTop: 10,
    marginBottom: 2,
  },
  privatePillText: { fontSize: 11.5, color: '#0F766E', fontWeight: '800' },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(20,184,166,0.15)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  uploadBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '800' },
  extractionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDFA',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  extractionText: {
    color: '#0F766E',
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', paddingHorizontal: 12, marginBottom: 12, gap: 8 },
  searchInput: { flex: 1, paddingVertical: 11, color: '#11181C', fontSize: 13 },
  folderScroll: { height: 46, maxHeight: 46, marginBottom: 14, marginHorizontal: -20, paddingHorizontal: 20 },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  folderChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF' },
  folderChipActive: { backgroundColor: 'rgba(20,184,166,0.12)', borderColor: '#99F6E4' },
  folderChipText: { color: '#4B5563', fontSize: 11, fontWeight: '700' },
  folderChipTextActive: { color: '#0F766E' },
  folderChipCount: { color: '#4B5563', fontSize: 10, fontWeight: '600' },
  folderChipCountActive: { color: '#0F766E' },
  notesList: { flex: 1, marginBottom: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#11181C' },
  emptySub: { fontSize: 12, color: '#4B5563', textAlign: 'center' },
  emptyBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.12)', borderWidth: 1, borderColor: '#99F6E4' },
  emptyBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  notesGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  noteCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', overflow: 'hidden', marginBottom: 12 },
  notePreview: { position: 'relative' },
  notePreviewActions: { position: 'absolute', top: 6, right: 6, flexDirection: 'row', gap: 6 },
  notePreviewActionBtn: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(17,24,28,0.55)', alignItems: 'center', justifyContent: 'center' },
  noteDeleteText: { color: '#FFFFFF', fontSize: 11 },
  noteCardBody: { padding: 10 },
  noteFolder: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  noteFolderText: { color: '#0F766E', fontSize: 10, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  sourceDot: { width: 6, height: 6, borderRadius: 3 },
  noteTitle: { color: '#11181C', fontSize: 13, lineHeight: 18, fontWeight: '700', marginBottom: 4 },
  noteTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 },
  tag: { backgroundColor: 'rgba(20,184,166,0.1)', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  tagText: { color: '#0F766E', fontSize: 9, fontWeight: '600' },
  noteMeta: { color: '#4B5563', fontSize: 10 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E5E7EB', padding: 24, paddingBottom: 30, width: '92%', maxWidth: 520, maxHeight: '88%' },
  modalHandle: { width: 36, height: 4, backgroundColor: '#FFFFFF', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#11181C', marginBottom: 16 },
  modalInput: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#11181C', marginBottom: 12 },
  modalBodyInput: { minHeight: 100, textAlignVertical: 'top' },
  modalRow: { marginBottom: 16 },
  modalPicker: { gap: 8 },
  pickerLabel: { fontSize: 10, color: '#0F766E', fontWeight: '700', letterSpacing: 1, marginBottom: 4 },
  pickerChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF', marginRight: 6 },
  pickerChipActive: { borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.1)' },
  pickerChipText: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  pickerChipTextActive: { color: '#0F766E' },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', borderWidth: 1, borderColor: '#E5E7EB' },
  cancelBtnText: { color: '#4B5563', fontSize: 13, fontWeight: '700' },
  saveBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  detailCard: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E5E7EB', padding: 24, paddingBottom: 30, width: '92%', maxWidth: 520, maxHeight: '88%' },
  detailHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  detailFolderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  detailMeta: { color: '#4B5563', fontSize: 10, fontWeight: '600' },
  detailTitle: { color: '#11181C', fontSize: 18, fontWeight: '800' },
  detailCloseBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  detailCloseText: { color: '#4B5563', fontSize: 14 },
  detailScroll: { flex: 1, marginBottom: 16 },
  detailPreview: { height: 320, borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', overflow: 'hidden', marginBottom: 16 },
  detailBody: { color: '#4B5563', fontSize: 14, lineHeight: 22 },
  detailFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E5E7EB' },
  detailDeleteBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  detailDeleteText: { color: '#ef4444', fontSize: 12, fontWeight: '700' },
  detailActionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.08)', borderWidth: 1, borderColor: '#99F6E4' },
  detailActionText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  quizOption: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF', marginTop: 6 },
});

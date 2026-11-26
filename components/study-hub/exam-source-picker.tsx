import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { appendFileToFormData } from '@/lib/form-data-file';
import { FlashcardService, FlashcardDeck } from '@/lib/flashcard-service';
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { ExamSimulatorLauncher } from '@/components/exam/exam-simulator';
import { ExamSimulatorService, type ExamResult } from '@/lib/exam-simulator-service';
import type { ExamSourceMode } from '@/lib/exam-source-stash';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { useAuth } from '@/contexts/auth-context';
import { usePhotoNotes, MAX_PHOTO_NOTES } from '@/lib/use-photo-notes';
import { PhotoSourcePanel } from '@/components/flashcard/photo-source-panel';
import { TutorCameraModal } from '@/components/ai/tutor-camera-modal';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

type Step = 'options' | 'list' | 'describe' | 'photos';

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
  const [examMode, setExamMode] = useState<ExamSourceMode>('notes');
  const [topicText, setTopicText] = useState('');
  // Previous exams: local history list (read-only review). 'sources' is the
  // normal note/file/deck list; 'history' replaces it with past results.
  const [listMode, setListMode] = useState<'sources' | 'history'>('sources');
  const [history, setHistory] = useState<ExamResult[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Semestra (community) list: server search + pages, same pattern as
  // the podcast picker (20/page, debounced). My Notes stays a single
  // in-memory load (capped at 50) — small enough to scroll.
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listKind, setListKind] = useState<'mine' | 'semestra' | null>(null);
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
  const searchTimer = useRef<any>(null);
  const PAGE_SIZE = 20;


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
    setListMode('sources');
    setHistory([]);
    setExpandedId(null);
    setSources([]);
    setLoading(false);
    setQuery('');
    setPage(0);
    setHasMore(false);
    setLoadingMore(false);
    setListKind(null);
    setSelectedSource(null);
    setExamMode('notes');
    setTopicText('');
    setExtracting(false);
    resetPhotos();
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const loadHistory = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setStep('list');
    setListMode('history');
    setExpandedId(null);
    try {
      const rows = await ExamSimulatorService.getExamHistory();
      setHistory(rows);
    } catch {
      Alert.alert('Error', 'Failed to load previous exams.');
      setStep('options');
    } finally {
      setLoading(false);
    }
  };

  const loadMyNotes = async () => {
    setListKind('mine');
    setQuery('');
    setPage(0);
    setHasMore(false);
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

  const loadSemestraNotes = async (opts?: { q?: string; p?: number; append?: boolean }) => {
    if (isGuest) { promptGuest(); return; }
    const q = (opts?.q ?? query).trim();
    const pg = opts?.p ?? 0;
    if (!opts?.append) {
      setLoading(true);
      setStep('list');
      setListKind('semestra');
    } else {
      setLoadingMore(true);
    }
    try {
      let req = supabase
        .from('files')
        .select('id, title, description, file_url, category')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false });
      if (q) req = req.ilike('title', `%${q}%`);
      const from = pg * PAGE_SIZE;
      const { data, error } = await req.range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      const mapped = (data || []).map((item: any) => ({
        id: item.id,
        title: item.title || 'Untitled',
        content: item.description || item.title || '',
        meta: item.category || 'Semestra',
        fileUrl: item.file_url || undefined,
      }));
      setSources(opts?.append ? [...sources, ...mapped] : mapped);
      setPage(pg);
      setHasMore(mapped.length === PAGE_SIZE);
    } catch (e: any) {
      Alert.alert('Error', 'Failed to load notes from Semestra.');
      if (!opts?.append) setStep('options');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const reloadSemestraList = (q: string) => {
    setQuery(q);
    loadSemestraNotes({ q, p: 0 });
  };

  const loadMoreSemestra = () => {
    if (loadingMore || !hasMore) return;
    loadSemestraNotes({ p: page + 1, append: true });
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
      setExamMode('notes');
      setShowExam(true);
    } catch (e: any) {

      Alert.alert('Error', e.message || 'Failed to upload and extract text.');
      setStep('options');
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
      setExamMode('notes');
      resetPhotos();
      if (skippedCount > 0) {
        Alert.alert('Heads up', `${skippedCount} photo${skippedCount === 1 ? ' was' : 's were'} skipped — we couldn't read them.`, [{ text: 'OK' }]);
      }
      setShowExam(true);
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

  const handleGenerateFromTopic = () => {
    if (isGuest) { promptGuest(); return; }
    const brief = topicText.trim();
    if (brief.length < 10) {
      Alert.alert('Describe a little more', 'Tell us the topic in a few words (at least 10 characters).');
      return;
    }
    const firstLine = brief.split('\n')[0].trim();
    setSelectedSource({
      id: `topic-${Date.now()}`,
      title: firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine || 'Custom topic',
      content: brief,
      meta: 'Custom',
    });
    setExamMode('topic');
    setShowExam(true);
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
    setExamMode('notes');
    setShowExam(true);
  };

  return (
    <>
      <Modal transparent visible={visible && !showExam} animationType="fade" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <Text style={styles.title}>Mock Exam</Text>
              <TouchableOpacity onPress={handleClose}>
                <IconSymbol name="xmark.circle.fill" size={22} color="#4B5563" />
              </TouchableOpacity>
            </View>

            {step === 'options' && (
              <>
                <Text style={styles.subtitle}>Select a source to generate your exam</Text>

                <TouchableOpacity style={styles.optionCard} onPress={loadMyNotes} disabled={loading}>
                  <IconSymbol name="doc.text.fill" size={22} color="#0F766E" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>My Notes</Text>
                    <Text style={styles.optionSub}>Use notes from your Study Hub</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={() => loadSemestraNotes()} disabled={loading}>
                  <IconSymbol name="globe" size={22} color="#3b82f6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>From Semestra</Text>
                    <Text style={styles.optionSub}>Community notes and past papers</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={handleUpload} disabled={loading}>
                  <IconSymbol name="arrow.up.doc.fill" size={22} color="#f59e0b" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Upload from Computer</Text>
                    <Text style={styles.optionSub}>PDF, DOCX, or text file</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={() => { if (isGuest) { promptGuest(); return; } setStep('photos'); }} disabled={loading}>
                  <IconSymbol name="camera.fill" size={22} color="#0F766E" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Photos</Text>
                    <Text style={styles.optionSub}>Snap notes — same photo pipeline as flashcards</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={loadDecks} disabled={loading}>
                  <IconSymbol name="rectangle.stack.fill" size={22} color="#8b5cf6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Flashcard Decks</Text>
                    <Text style={styles.optionSub}>Generate exam from your cards</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={() => { if (isGuest) { promptGuest(); return; } setStep('describe'); }} disabled={loading}>
                  <IconSymbol name="pencil" size={22} color="#14B8A6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Describe what you want</Text>
                    <Text style={styles.optionSub}>No notes needed — just type the topic</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={loadHistory} disabled={loading}>
                  <IconSymbol name="clock.arrow.circlepath" size={22} color="#64748b" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Previous exams</Text>
                    <Text style={styles.optionSub}>Review your past results</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4B5563" />
                </TouchableOpacity>

              </>
            )}

            {step === 'describe' && (
              <>
                <View style={styles.listHeader}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => setStep('options')}>
                    <IconSymbol name="chevron.left" size={16} color="#0F766E" />
                  </TouchableOpacity>
                  <Text style={styles.listTitle}>Describe your exam</Text>
                </View>
                <Text style={styles.describeHint}>
                  Type the topic, unit, or what you want to be tested on. No notes needed.
                </Text>
                <TextInput
                  style={styles.describeInput}
                  value={topicText}
                  onChangeText={setTopicText}
                  placeholder="E.g. Newton-Raphson method: theory plus two worked examples, exam style"
                  placeholderTextColor="#9CA3AF"
                  multiline
                  numberOfLines={5}
                  textAlignVertical="top"
                  maxLength={2000}
                />
                <Text style={styles.describeCount}>{topicText.trim().length}/10 characters minimum</Text>
                <TouchableOpacity
                  style={[styles.generateBtn, topicText.trim().length < 10 && styles.generateBtnOff]}
                  onPress={handleGenerateFromTopic}
                  disabled={topicText.trim().length < 10}
                  activeOpacity={0.8}
                >
                  <Text style={styles.generateBtnText}>Generate mock exam</Text>
                </TouchableOpacity>
              </>
            )}

            {step === 'photos' && (
              <>
                <View style={styles.listHeader}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => { setStep('options'); resetPhotos(); }}>
                    <IconSymbol name="chevron.left" size={16} color="#0F766E" />
                  </TouchableOpacity>
                  <Text style={styles.listTitle}>Photo notes</Text>
                </View>
                <Text style={styles.describeHint}>
                  Take or choose up to {MAX_PHOTO_NOTES} photos of your notes — we read them with the same vision OCR as flashcards.
                </Text>
                <PhotoSourcePanel
                  selectedPhotos={photoSelection}
                  maxPhotos={MAX_PHOTO_NOTES}
                  generating={extracting}
                  onTakePhoto={handleTakePhoto}
                  onPickFromLibrary={handlePickLibraryPhotos}
                  onRemovePhoto={handleRemovePhoto}
                />
                <TouchableOpacity
                  style={[styles.generateBtn, (extracting || photoSelection.length === 0) && styles.generateBtnOff]}
                  onPress={handleContinueFromPhotos}
                  disabled={extracting || photoSelection.length === 0}
                  activeOpacity={0.8}
                >
                  {extracting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.generateBtnText}>Read photos & start exam</Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            {step === 'list' && (
              <>
                <View style={styles.listHeader}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => { setStep('options'); setSources([]); setQuery(''); setPage(0); setHasMore(false); setListKind(null); setListMode('sources'); setHistory([]); setExpandedId(null); }}>
                    <IconSymbol name="chevron.left" size={16} color="#0F766E" />
                  </TouchableOpacity>
                  <Text style={styles.listTitle}>{listMode === 'history' ? 'Previous exams' : 'Select a source'}</Text>
                </View>

                {listKind === 'semestra' && (
                  <View style={styles.searchRow}>
                    <IconSymbol name="magnifyingglass" size={14} color="#4B5563" />
                    <TextInput
                      style={styles.searchInput}
                      placeholder="Search community notes…"
                      placeholderTextColor="#9CA3AF"
                      value={query}
                      onChangeText={(t) => {
                        if (searchTimer.current) clearTimeout(searchTimer.current);
                        setQuery(t);
                        searchTimer.current = setTimeout(() => reloadSemestraList(t), 450);
                      }}
                      returnKeyType="search"
                      onSubmitEditing={(e) => reloadSemestraList(e.nativeEvent.text)}
                    />
                    {query.length > 0 ? (
                      <TouchableOpacity onPress={() => reloadSemestraList('')} hitSlop={8}>
                        <IconSymbol name="xmark.circle.fill" size={14} color="#4B5563" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}

                {loading ? (
                  <View style={styles.loadingState}>
                    <ActivityIndicator size="large" color="#0F766E" />
                    <Text style={styles.loadingText}>Loading...</Text>
                  </View>
                ) : listMode === 'history' ? (
                  history.length === 0 ? (
                    <View style={styles.emptyState}>
                      <IconSymbol name="doc.text.fill" size={32} color="#4B5563" />
                      <Text style={styles.emptyTitle}>No exams yet</Text>
                      <Text style={styles.emptySub}>Finish a mock exam and it will show up here</Text>
                    </View>
                  ) : (
                    <ScrollView style={styles.sourceList} showsVerticalScrollIndicator={false}>
                      {history.map((h) => {
                        const open = expandedId === h.examId;
                        const when = h.completedAt ? new Date(h.completedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
                        const pct = Math.round(h.scorePercentage || 0);
                        return (
                          <View key={h.examId} style={styles.sourceCard}>
                            <TouchableOpacity
                              onPress={() => setExpandedId(open ? null : h.examId)}
                              activeOpacity={0.7}
                            >
                              <View style={styles.sourceHeader}>
                                <IconSymbol name="doc.text.fill" size={14} color="#0F766E" />
                                <Text style={[styles.sourceTitle, { flex: 1 }]} numberOfLines={1}>{h.title || 'Mock exam'}</Text>
                                <Text style={[styles.historyScore, pct >= 70 ? styles.historyScoreGood : pct >= 40 ? styles.historyScoreMid : styles.historyScoreLow]}>{pct}%</Text>
                              </View>
                              <Text style={styles.historyMeta} numberOfLines={1}>
                                {[when, `${h.correctCount}/${h.totalQuestions} correct`].filter(Boolean).join('  •  ')}
                              </Text>
                              <View style={styles.selectHint}>
                                <Text style={styles.selectHintText}>{open ? 'Hide review ↑' : 'Tap to review ↓'}</Text>
                              </View>
                            </TouchableOpacity>
                            {open ? (
                              <View style={styles.reviewWrap}>
                                {(h.breakdown || []).map((b, bi) => (
                                  <View key={`${h.examId}-q${bi}`} style={styles.reviewRow}>
                                    <Text style={[styles.reviewMark, b.correct ? styles.reviewGood : styles.reviewBad]}>
                                      {b.correct ? '✓' : '✗'}
                                    </Text>
                                    <View style={{ flex: 1 }}>
                                      <Text style={styles.reviewQ} numberOfLines={2}>{b.question}</Text>
                                      <Text style={styles.reviewA} numberOfLines={2}>
                                        You: {String(b.userAnswer ?? '—')}  •  Answer: {String(b.correctAnswer ?? '—')}
                                      </Text>
                                    </View>
                                  </View>
                                ))}
                              </View>
                            ) : null}
                          </View>
                        );
                      })}
                    </ScrollView>
                  )
                ) : sources.length === 0 ? (
                  <View style={styles.emptyState}>
                    <IconSymbol name="doc.text.fill" size={32} color="#4B5563" />
                    <Text style={styles.emptyTitle}>No sources found</Text>
                    <Text style={styles.emptySub}>Try a different option</Text>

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
                          <IconSymbol name="doc.text.fill" size={14} color="#0F766E" />
                          <Text style={styles.sourceTitle} numberOfLines={1}>{source.title}</Text>
                          <Text style={styles.sourceMeta}>{source.meta}</Text>
                        </View>
                        <View style={styles.selectHint}>
                          <Text style={styles.selectHintText}>Tap to start exam →</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                    {listKind === 'semestra' && hasMore ? (
                      <TouchableOpacity style={styles.loadMoreBtn} onPress={loadMoreSemestra} disabled={loadingMore} activeOpacity={0.7}>
                        {loadingMore ? (
                          <ActivityIndicator size="small" color="#0F766E" />
                        ) : (
                          <Text style={styles.loadMoreText}>Load more notes</Text>
                        )}
                      </TouchableOpacity>
                    ) : null}
                  </ScrollView>
                )}
              </>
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
        <ExamSimulatorLauncher
          visible={showExam}
          onClose={handleClose}
          sourceId={selectedSource.id}
          sourceTitle={selectedSource.title}
          sourceContent={selectedSource.content}
          mode={examMode}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  sheet: {
    backgroundColor: '#FFFFFF', borderRadius: 20,
    borderWidth: 1, borderColor: '#E5E7EB',
    padding: 20, paddingBottom: 30, width: '92%', maxWidth: 520, maxHeight: '88%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#FFFFFF', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: '#11181C' },
  subtitle: { fontSize: 13, color: '#4B5563', marginBottom: 20 },
  optionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB',
    padding: 16, marginBottom: 10,
  },
  optionTitle: { color: '#11181C', fontSize: 15, fontWeight: '700', marginBottom: 2 },
  optionSub: { color: '#4B5563', fontSize: 12 },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  backBtn: {
    width: 32, height: 32, borderRadius: 8, borderWidth: 1,
    borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  listTitle: { fontSize: 16, fontWeight: '800', color: '#11181C' },
  loadingState: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 12 },
  searchInput: { flex: 1, color: '#11181C', fontSize: 14, padding: 0 },
  loadMoreBtn: { alignItems: 'center', paddingVertical: 12, marginTop: 4, borderWidth: 1, borderColor: '#99F6E4', borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.06)' },
  loadMoreText: { color: '#0F766E', fontSize: 13, fontWeight: '700' },
  loadingText: { color: '#4B5563', fontSize: 13 },
  emptyState: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#11181C' },
  emptySub: { fontSize: 12, color: '#4B5563' },
  sourceList: { maxHeight: 400 },
  sourceCard: {
    backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB',
    padding: 14, marginBottom: 8,
  },
  sourceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  sourceTitle: { flex: 1, color: '#11181C', fontSize: 14, fontWeight: '700' },
  sourceMeta: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  selectHint: { flexDirection: 'row', justifyContent: 'flex-end' },
  selectHintText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  describeHint: { color: '#4B5563', fontSize: 13, lineHeight: 19, marginBottom: 12 },
  describeInput: {
    borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 12,
    paddingHorizontal: 13, paddingVertical: 11, fontSize: 14, color: '#11181C',
    minHeight: 120, marginBottom: 6,
  },
  describeCount: { color: '#4B5563', fontSize: 11, marginBottom: 14 },
  generateBtn: {
    backgroundColor: '#14B8A6', borderRadius: 12,
    paddingVertical: 13, alignItems: 'center',
  },
  generateBtnOff: { opacity: 0.45 },
  generateBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  historyScore: { fontSize: 15, fontWeight: '800', marginLeft: 8 },
  historyScoreGood: { color: '#0F766E' },
  historyScoreMid: { color: '#d97706' },
  historyScoreLow: { color: '#ef4444' },
  historyMeta: { color: '#4B5563', fontSize: 11, marginTop: 2, fontWeight: '600' },
  reviewWrap: { marginTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 10 },
  reviewRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  reviewMark: { fontSize: 13, fontWeight: '800', width: 16, textAlign: 'center' },
  reviewGood: { color: '#0F766E' },
  reviewBad: { color: '#ef4444' },
  reviewQ: { fontSize: 12.5, color: '#11181C', fontWeight: '600' },
  reviewA: { fontSize: 12, color: '#4B5563', marginTop: 2 },
});
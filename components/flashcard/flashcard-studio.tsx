import { FlashcardApi } from '@/api/flashcard-api';
import { FlashcardService, FlashcardDeck, StudySession, ReviewRating, Flashcard } from '@/lib/flashcard-service';
import { CramModeService, CramMode, CramSession } from '@/lib/cram-mode-service';
import { StudyFilterService, StudyFilter, SessionHistoryEntry, DEFAULT_PRESETS } from '@/lib/study-filter-service';
import { GoalTrackerService } from '@/lib/goal-tracker-service';
import { GradeButtons, type GradeAward } from '@/components/flashcard/GradeButtons';
import { SessionCelebration } from '@/components/flashcard/SessionCelebration';
import { GamificationService, gradeCard, levelProgress, type SessionAward } from '@/lib/gamification';
import * as Haptics from 'expo-haptics';
import { SummaryGenerator } from '@/components/summary/summary-generator';
import { supabase } from '@/lib/supabase-client';
import { NoteOrganizerService } from '@/lib/note-organizer-service';
import { ExamSimulatorLauncher } from '@/components/exam/exam-simulator';
import { PracticeSession } from '@/components/practice/practice-session';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { renderLatex } from '@/lib/latex-renderer';
import { MarkdownText } from '@/components/markdown-text';

import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { PhotoSourcePanel } from '@/components/flashcard/photo-source-panel';
import { TutorCameraModal } from '@/components/ai/tutor-camera-modal';
import { takePhotoWithCamera } from '@/lib/take-photo';
import { markPickerLaunch } from '@/lib/boot-diagnostics';
import { pickLibraryPhotos, preparePhotoForUpload, type PhotoNoteAsset } from '@/lib/study-photo-picker';

interface SectionProps {
  isGuest: boolean;
  openCreateOnMount?: boolean;
}

function FadeIn({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 400, delay, useNativeDriver: true }).start();
  }, []);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

const DEFAULT_COUNT_OPTIONS = [5, 10, 20, 40];
const DEFAULT_MAX = 40;

export function FlashcardStudio({ isGuest, openCreateOnMount }: SectionProps) {
  const { palette, isDark } = useTheme();
  const countConfig = { max: DEFAULT_MAX, options: DEFAULT_COUNT_OPTIONS, label: 'Max: 40' };
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<FlashcardDeck | null>(null);
  const [studyMode, setStudyMode] = useState(false);
  const [currentCard, setCurrentCard] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionCards, setSessionCards] = useState<any[]>([]);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [mcqSelected, setMcqSelected] = useState(-1);
  const [mcqLocked, setMcqLocked] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [createModal, setCreateModal] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [cardCount, setCardCount] = useState(10);
  const [showCountAdvanced, setShowCountAdvanced] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [showStudyOptions, setShowStudyOptions] = useState(false);
  const [deckForOptions, setDeckForOptions] = useState<FlashcardDeck | null>(null);
  const [activeCram, setActiveCram] = useState<CramSession | null>(null);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [activeFilter, setActiveFilter] = useState<StudyFilter | null>(null);
  const [filterMatchCount, setFilterMatchCount] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [showExam, setShowExam] = useState(false);
  const [showPractice, setShowPractice] = useState(false);
  const [studySource, setStudySource] = useState<{ id: string; title: string; content: string } | null>(null);
  const [sessionStartTime, setSessionStartTime] = useState<number>(0);
  const [sessionResults, setSessionResults] = useState<Record<string, { cardId: string; rating: ReviewRating; correct: boolean }>>({});
  // gamification
  const [sessionXp, setSessionXp] = useState(0);
  const [combo, setCombo] = useState(0);
  const [popAward, setPopAward] = useState<GradeAward | null>(null);
  const [sessionAward, setSessionAward] = useState<SessionAward | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationMeta, setCelebrationMeta] = useState<{ correct: number; total: number }>({ correct: 0, total: 0 });
  const [showGradeHint, setShowGradeHint] = useState(false);
  // Oct 10: global queue (cross-deck due) + match race state.
  const [createTab, setCreateTab] = useState<'file' | 'text' | 'notes' | 'photos'>('file');
  const [pastedText, setPastedText] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  // Photo notes source — session-scoped selection, survives picker cycles.
  const MAX_PHOTOS = 5;
  const [photoSelection, setPhotoSelection] = useState<PhotoNoteAsset[]>([]);
  const [photoDeckTitle, setPhotoDeckTitle] = useState('');
  const [showCameraModal, setShowCameraModal] = useState(false);
  // Oct 10: notes selector (same 3-source logic as podcast/notes-summary).
  const [noteKind, setNoteKind] = useState<'mine' | 'semestra'>('mine');
  const [noteQuery, setNoteQuery] = useState('');
  const [noteSources, setNoteSources] = useState<{ id: string; title: string; meta: string; body?: string; fileId?: string }[]>([]);
  const [notePage, setNotePage] = useState(0);
  const [noteHasMore, setNoteHasMore] = useState(false);
  const [noteLoading, setNoteLoading] = useState(false);
  const noteTimer = useRef<any>(null);
  const [moreCount, setMoreCount] = useState(10);
  const [addingMore, setAddingMore] = useState(false);
  const NOTE_PAGE = 20;
  const sessionXpRef = useRef(0);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const hintSeenRef = useRef(false);

  useEffect(() => {
    GamificationService.wasHintSeen()
      .then((seen) => {
        hintSeenRef.current = seen;
        setShowGradeHint(!seen);
      })
      .catch(() => {});
  }, []);

  const promptGuestSignIn = () => {
    Alert.alert(
      'Turn notes into memory',
      'Flashcard generation unlocks after login so Semestra can save your decks, track reviews, and protect your daily AI credits.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ],
    );
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (openCreateOnMount && !isGuest) {
      handleOpenCreateModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateOnMount]);

  const loadData = async () => {
    const d = await FlashcardService.getDecks();
    setDecks(d);
    const s = await FlashcardService.getStudySessions();
    setSessions(s);
  };

  const handleOpenCreateModal = () => {
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    setSelectedFile(null);
    setPastedText('');
    setPastedTitle('');
    setPhotoSelection([]);
    setPhotoDeckTitle('');
    setCreateTab('notes');
    setNoteKind('mine');
    setNoteQuery('');
    setNoteSources([]);
    setNotePage(0);
    setNoteHasMore(false);
    setCardCount(Math.min(10, countConfig.max));
    setCreateModal(true);
  };

  const loadNoteSources = async (kind: 'mine' | 'semestra', q: string, p: number, append = false) => {
    setNoteLoading(true);
    try {
      if (kind === 'mine') {
        const localNotes = await NoteOrganizerService.getLocalNotes();
        if (localNotes.length > 0) {
          const qq = q.trim().toLowerCase();
          const filtered = localNotes.filter((n: any) => !qq || (n.title || '').toLowerCase().includes(qq));
          const next = filtered.slice(0, (p + 1) * NOTE_PAGE);
          setNoteSources(append
            ? [...noteSources, ...next.slice(p * NOTE_PAGE).map((n: any) => ({ id: n.id, title: n.title, meta: n.folder || 'Note', body: n.body || '' }))]
            : next.map((n: any) => ({ id: n.id, title: n.title, meta: n.folder || 'Note', body: n.body || '' })));
          setNotePage(p);
          setNoteHasMore(filtered.length > next.length);
          return;
        }
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user?.id) {
          setNoteSources([]);
          setNoteHasMore(false);
          return;
        }
        let req = supabase
          .from('organized_notes')
          .select('id, title, body, folder')
          .eq('user_id', session.user.id)
          .order('created_at', { ascending: false });
        if (q.trim()) req = req.ilike('title', `%${q.trim()}%`);
        const from = p * NOTE_PAGE;
        const { data, error } = await req.range(from, from + NOTE_PAGE - 1);
        if (error) throw error;
        const rows = (data || []).map((n: any) => ({ id: n.id, title: n.title || 'Untitled', meta: n.folder || 'Note', body: n.body || '' }));
        setNoteSources(append ? [...noteSources, ...rows] : rows);
        setNotePage(p);
        setNoteHasMore(rows.length === NOTE_PAGE);
        return;
      }
      let req = supabase
        .from('files')
        .select('id, title, category')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false });
      if (q.trim()) req = req.ilike('title', `%${q.trim()}%`);
      const from = p * NOTE_PAGE;
      const { data, error } = await req.range(from, from + NOTE_PAGE - 1);
      if (error) throw error;
      const rows = (data || []).map((f: any) => ({ id: f.id, title: f.title || 'Untitled', meta: f.category || 'Semestra', fileId: f.id }));
      setNoteSources(append ? [...noteSources, ...rows] : rows);
      setNotePage(p);
      setNoteHasMore(rows.length === NOTE_PAGE);
    } catch {
      Alert.alert('Error', 'Failed to load notes.', [{ text: 'OK' }]);
    } finally {
      setNoteLoading(false);
    }
  };

  const handleGenerateFromNoteSource = async (s: { id: string; title: string; body?: string; fileId?: string }) => {
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    setGenerating(true);
    try {
      const safeCardCount = Math.min(cardCount, countConfig.max);
      let raw: any[];
      let deckName: string;
      if (s.fileId) {
        const res = await FlashcardApi.generateFromVault(s.fileId, safeCardCount);
        raw = res.flashcards;
        deckName = `${res.title.replace(/\.(pdf|docx)$/i, '')} - Flashcards`;
      } else {
        if (!s.body || s.body.trim().length < 200) {
          Alert.alert('Too short', 'This note has too little text for good cards (need 200+ characters).', [{ text: 'OK' }]);
          return;
        }
        raw = await FlashcardApi.generateFromCloud(s.body, safeCardCount, s.title);
        deckName = `${s.title} - Flashcards`;
      }
      const tag = s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const cards = toDeckCards(raw, tag);
      const deck: FlashcardDeck = {
        id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: deckName,
        description: `Generated from: ${s.title}`,
        cards,
        createdAt: new Date().toISOString(),
        totalReviews: 0,
        averageScore: 0,
      };
      await FlashcardService.saveDeck(deck);
      await FlashcardService.incrementTodayDeckCount();
      setDecks((prev) => [...prev, deck]);
      setCreateModal(false);
      // Open immediately — the student just made these to study NOW.
      await handleStartStudy(deck);
    } catch (e: any) {
      console.error('[FlashcardStudio] Note generation failed:', e);
      Alert.alert('Error', e?.message || 'Failed to generate flashcards.', [{ text: 'OK' }]);
    } finally {
      setGenerating(false);
    }
  };

  // Oct 10: paste-notes → deck. Same AI as file generation, zero upload.
  const handleGenerateFromText = async () => {
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    const content = pastedText.trim();
    if (content.length < 200) {
      Alert.alert('Too short', 'Paste at least a few paragraphs (200+ characters) for good cards.', [
        { text: 'OK' },
      ]);
      return;
    }
    const title = pastedTitle.trim() || content.split('\n').find((l) => l.trim().length > 3)?.trim().slice(0, 60) || 'Quick deck';
    setGenerating(true);
    try {
      const deck = await FlashcardService.createDeckFromNote(title, content, Math.min(cardCount, countConfig.max));
      setDecks((prev) => [...prev, deck]);
      setCreateModal(false);
      setPastedText('');
      setPastedTitle('');
      await handleStartStudy(deck);
    } catch (e) {
      console.error('[FlashcardStudio] Text generation failed:', e);
      Alert.alert('Error', 'Failed to generate flashcards. Check your connection and try again.', [{ text: 'OK' }]);
    } finally {
      setGenerating(false);
    }
  };

  const handlePickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      setSelectedFile({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType || 'application/pdf',
      });
    } catch (e) {
      console.error('[FlashcardStudio] File pick error:', e);
      Alert.alert('Error', 'Failed to pick file.');
    }
  };

  const handleGenerate = async () => {
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    if (!selectedFile) {
      Alert.alert('Error', 'Please select a file first.');
      return;
    }

    setGenerating(true);
    try {
      const safeCardCount = Math.min(cardCount, countConfig.max);
      const aiCards = await FlashcardApi.generateFromFile(
        selectedFile.uri,
        selectedFile.name,
        selectedFile.mimeType,
        safeCardCount,
      );

      const tag = selectedFile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const cards = toDeckCards(aiCards, tag);

      const deck: FlashcardDeck = {
        id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: selectedFile.name.replace(/\.(pdf|docx)$/i, '') + ' - Flashcards',
        description: `Generated from: ${selectedFile.name}`,
        cards,
        createdAt: new Date().toISOString(),
        totalReviews: 0,
        averageScore: 0,
      };

      await FlashcardService.saveDeck(deck);
      await FlashcardService.incrementTodayDeckCount();

      setDecks((prev) => [...prev, deck]);
      setCreateModal(false);
      setSelectedFile(null);
      await handleStartStudy(deck);
    } catch (e) {
      console.error('[FlashcardStudio] Generation failed:', e);
      Alert.alert('Error', 'Failed to generate flashcards. Check your connection and try again.');
    } finally {
      setGenerating(false);
    }
  };

  const appendPhotos = (photos: PhotoNoteAsset[]) => {
    setPhotoSelection((prev) => [...prev, ...photos].slice(0, MAX_PHOTOS));
  };

  const handleTakePhoto = async () => {
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    if (photoSelection.length >= MAX_PHOTOS) return;
    if (Platform.OS !== 'web') {
      setShowCameraModal(true);
      return;
    }
    void markPickerLaunch();
    try {
      const photo = await takePhotoWithCamera();
      if (photo?.uri) {
        appendPhotos([{ ...photo, source: 'camera' }]);
      }
    } catch (e) {
      console.error('[FlashcardPhotos] takePhoto failed:', e);
      Alert.alert('Error', "Couldn't open the camera. Please try again.", [{ text: 'OK' }]);
    }
  };

  const handlePickLibraryPhotos = async () => {
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    const remaining = MAX_PHOTOS - photoSelection.length;
    if (remaining <= 0) return;
    try {
      const photos = await pickLibraryPhotos(remaining);
      if (photos) appendPhotos(photos);
    } catch (e) {
      console.error('[FlashcardPhotos] library pick failed:', e);
      Alert.alert('Error', "Couldn't open your photo library. Please try again.", [{ text: 'OK' }]);
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotoSelection((prev) => prev.filter((_, i) => i !== index));
  };

  const handleGenerateFromPhotos = async () => {
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    if (photoSelection.length === 0) {
      Alert.alert('Error', 'Add at least one photo first.');
      return;
    }

    setGenerating(true);
    try {
      const safeCardCount = Math.min(cardCount, countConfig.max);
      const payloads = [];
      for (const photo of photoSelection) {
        try {
          payloads.push(await preparePhotoForUpload(photo));
        } catch (e) {
          console.error('[FlashcardPhotos] prepare failed:', e);
          Alert.alert(
            'Unsupported photo',
            'This photo is too large / not supported. Try a different image.',
            [{ text: 'OK' }],
          );
          return;
        }
      }

      const { flashcards: aiCards, skippedCount } = await FlashcardApi.generateFromPhotos(
        payloads,
        safeCardCount,
        photoDeckTitle.trim() || undefined,
      );

      const shortDate = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const deck: FlashcardDeck = {
        id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: photoDeckTitle.trim() || `Photo Notes — ${shortDate}`,
        description: `Generated from photo notes (${photoSelection.length} photo${photoSelection.length === 1 ? '' : 's'})`,
        cards: toDeckCards(aiCards, 'photo-notes'),
        createdAt: new Date().toISOString(),
        totalReviews: 0,
        averageScore: 0,
      };

      await FlashcardService.saveDeck(deck);
      await FlashcardService.incrementTodayDeckCount();

      setDecks((prev) => [...prev, deck]);
      setCreateModal(false);
      setPhotoSelection([]);
      setPhotoDeckTitle('');
      if (skippedCount > 0) {
        Alert.alert('Heads up', `${skippedCount} photo${skippedCount === 1 ? ' was' : 's were'} skipped — we couldn't read them.`, [{ text: 'OK' }]);
      }
      await handleStartStudy(deck);
    } catch (e: any) {
      console.error('[FlashcardPhotos] Generation failed:', e);
      const message = String(e?.message || '');
      const friendly = message.includes("couldn't read any notes")
        ? "We couldn't read any notes in these photos. Try clearer, well-lit images."
        : message.includes('IMAGE_TOO_LARGE') || message.includes('extraction') || message.includes('read')
          ? "We couldn't read your photos. Please try again."
          : e?.message || 'Failed to generate flashcards. Check your connection and try again.';
      Alert.alert('Error', friendly, [{ text: 'OK' }]);
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteDeck = async (deckId: string) => {
    await FlashcardService.deleteDeck(deckId);
    setDecks((prev) => prev.filter((d) => d.id !== deckId));
  };

  // Oct 10: grow an existing deck — new cards seeded from current ones so
  // they stay on-topic without needing the original source.
  const handleAddMore = async () => {
    if (!deckForOptions) return;
    if (isGuest) {
      promptGuestSignIn();
      return;
    }
    setAddingMore(true);
    try {
      const seed = deckForOptions.cards
        .map((c) => `Q: ${String(c.front || '').slice(0, 200)}\nA: ${String(c.back || '').slice(0, 200)}`)
        .join('\n\n')
        .slice(0, 6000);
      const context =
        `Study material so far (create NEW cards on the same topics — do NOT repeat these, go deeper or cover gaps):\n\n${seed}`;
      const raw = await FlashcardApi.generateFromCloud(context, moreCount, deckForOptions.name);
      const tag = deckForOptions.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const fresh = await FlashcardService.getDecks();
      const live = fresh.find((d) => d.id === deckForOptions.id);
      if (!live) throw new Error('Deck no longer exists');
      const additions = toDeckCards(raw, tag).filter(
        (c) => !live.cards.some((e: any) => e.front === c.front),
      );
      const updated: FlashcardDeck = { ...live, cards: [...live.cards, ...additions] };
      await FlashcardService.saveDeck(updated);
      setDecks((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setDeckForOptions(updated);
      Alert.alert('Added', `${additions.length} new cards added to “${live.name}”.`, [{ text: 'OK' }]);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not add cards.', [{ text: 'OK' }]);
    } finally {
      setAddingMore(false);
    }
  };

  // Oct 10: single mapper so file/paste/notes/more flows build identical cards.
  const toDeckCards = (raw: any[], tag: string) =>
    raw.map((c) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      front: c.front,
      back: c.back,
      cardType: (c.cardType === 'cloze' || c.cardType === 'mcq' || c.cardType === 'type') ? c.cardType : 'basic',
      options: c.options || undefined,
      correctIndex: c.correctIndex ?? undefined,
      clozeText: c.clozeText || undefined,
      difficulty: (c.difficulty === 'easy' || c.difficulty === 'medium' || c.difficulty === 'hard')
        ? c.difficulty as 'easy' | 'medium' | 'hard'
        : 'medium',
      reviewCount: 0,
      correctCount: 0,
      ease: 2.5,
      interval: 0,
      repetitions: 0,
      createdAt: new Date().toISOString(),
      tags: [tag],
    }));

  const handleStartStudy = async (deck: FlashcardDeck, cramMode?: CramMode, filter?: StudyFilter | null) => {
    setSelectedDeck(deck);
    let cards: Flashcard[];

    if (cramMode) {
      const { session, cards: cramCards } = await CramModeService.startCram(deck, cramMode);
      setActiveCram(session);
      cards = cramCards;
    } else if (filter) {
      const lastSession = await StudyFilterService.getLastSessionForDeck(deck.id);
      const lastCram = await StudyFilterService.getLastCramForDeck(deck.id);
      cards = StudyFilterService.applyFilter(deck, filter, lastSession, lastCram);
    } else {
      const due = deck.cards.filter(
        (c) => !c.nextReview || new Date(c.nextReview) <= new Date()
      );
      cards = due.length > 0 ? due : deck.cards;
    }

    if (cards.length === 0) {
      Alert.alert('No cards', 'No cards match the selected criteria. Try different filters.');
      return;
    }

    setSessionCards(cards.map((c) => ({ ...c })).sort(() => Math.random() - 0.5));
    setCurrentCard(0);
    setRevealed(false);
    setSessionCorrect(0);
    setSessionTotal(cards.length);
    setSessionStartTime(Date.now());
    setSessionResults({});
    setSessionXp(0);
    setCombo(0);
    setSessionAward(null);
    setShowCelebration(false);
    setPopAward(null);
    sessionXpRef.current = 0;
    comboRef.current = 0;
    bestComboRef.current = 0;
    setStudyMode(true);
    setShowStudyOptions(false);
  };

  const handleStartCram = (mode: CramMode) => {
    if (!deckForOptions) return;
    handleStartStudy(deckForOptions, mode, null);
  };

  // Oct 10: ONE entry point — every due card across every deck, due-first,
  // capped so a lapsed month doesn't bury the student. Cards carry deckId so
  // grades land on the right deck (see handleAnswer).
  const totalDue = decks.reduce(
    (s, d) => s + d.cards.filter((c) => !c.nextReview || new Date(c.nextReview) <= new Date()).length,
    0,
  );

  const handleReviewAllDue = () => {
    const queue: Flashcard[] = [];
    const ordered = [...decks].sort(
      (a, b) =>
        b.cards.filter((c) => !c.nextReview || new Date(c.nextReview) <= new Date()).length -
        a.cards.filter((c) => !c.nextReview || new Date(c.nextReview) <= new Date()).length,
    );
    for (const deck of ordered) {
      const due = deck.cards.filter((c) => !c.nextReview || new Date(c.nextReview) <= new Date());
      for (const c of due) {
        if (queue.length >= 30) break;
        queue.push({ ...c, deckId: deck.id } as Flashcard);
      }
      if (queue.length >= 30) break;
    }
    if (queue.length === 0) return;
    const firstDeck = decks.find((d) => d.id === (queue[0] as any).deckId) ?? decks[0];
    setSelectedDeck(firstDeck);
    setActiveCram(null);
    setSessionCards(queue.sort(() => Math.random() - 0.5));
    setCurrentCard(0);
    setRevealed(false);
    setSessionCorrect(0);
    setSessionTotal(queue.length);
    setSessionStartTime(Date.now());
    setSessionResults({});
    setSessionXp(0);
    setCombo(0);
    setSessionAward(null);
    setShowCelebration(false);
    setPopAward(null);
    sessionXpRef.current = 0;
    comboRef.current = 0;
    bestComboRef.current = 0;
    setStudyMode(true);
    setShowStudyOptions(false);
  };


  const handleStartFiltered = () => {
    if (!deckForOptions) return;
    handleStartStudy(deckForOptions, undefined, activeFilter);
    setShowFilterModal(false);
  };

  const handleApplyFilter = (filter: StudyFilter) => {
    setActiveFilter(filter);
    if (deckForOptions) {
      Promise.all([
        StudyFilterService.getLastSessionForDeck(deckForOptions.id),
        StudyFilterService.getLastCramForDeck(deckForOptions.id),
      ]).then(([s, c]) => {
        setFilterMatchCount(StudyFilterService.countMatching(deckForOptions, filter, s, c));
      });
    }
  };

  const handleEndSession = async () => {
    if (activeCram) {
      await CramModeService.endCram(false);
      setActiveCram(null);
    }
    setStudyMode(false);
    setSelectedDeck(null);
  };

  const handleAnswer = async (rating: ReviewRating) => {
    if (!selectedDeck) return;
    const card = sessionCards[currentCard];
    const isCorrect = rating >= 2;

    // Gamification: XP + combo bookkeeping (refs are the source of truth for
    // the final award — state updates are async).
    const graded = gradeCard(rating, comboRef.current);
    comboRef.current = graded.newCombo;
    bestComboRef.current = Math.max(bestComboRef.current, graded.newCombo);
    sessionXpRef.current += graded.xp;
    setCombo(graded.newCombo);
    setSessionXp(sessionXpRef.current);
    setPopAward({ xp: graded.xp, multiplier: graded.multiplier, nonce: Date.now() });
    if (graded.multiplier > 1) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    if (!hintSeenRef.current) {
      hintSeenRef.current = true;
      setShowGradeHint(false);
      GamificationService.markHintSeen().catch(() => {});
    }

    if (isCorrect) setSessionCorrect((p) => p + 1);
    setSessionResults((prev) => ({
      ...prev,
      [card.id]: { cardId: card.id, rating, correct: isCorrect },
    }));

    if (activeCram) {
      await CramModeService.gradeCard(activeCram.id, card.id, rating);
    } else {
      // Global queue cards carry their own deckId; single-deck sessions fall
      // back to the selected deck (unchanged behavior).
      await FlashcardService.reviewCard((card as any).deckId ?? selectedDeck.id, card.id, rating);
    }

    try {
      await GoalTrackerService.onCardStudied((card as any).deckId ?? selectedDeck.id, rating);
    } catch (e) {
      console.error('[FlashcardStudio] Goal tracking error:', e);
    }

    if (currentCard < sessionCards.length - 1) {
      setCurrentCard((p) => p + 1);
      setRevealed(false);
      setMcqSelected(-1);
      setMcqLocked(false);
      setTypedAnswer('');
    } else {
      const finalCorrect = sessionCorrect + (isCorrect ? 1 : 0);
      const minutesStudied = Math.max(1, Math.round((Date.now() - sessionStartTime) / 60000));
      // Mixed (cross-deck) sessions record under 'mixed' and skip per-deck
      // filter history — grades themselves already landed per deck above.
      const mixed = sessionCards.some((c: any) => c.deckId && selectedDeck && c.deckId !== selectedDeck.id);

      const session: StudySession = {
        id: `session-${Date.now()}`,
        deckId: mixed ? 'mixed' : selectedDeck.id,
        startTime: new Date(sessionStartTime).toISOString(),
        endTime: new Date().toISOString(),
        cardsStudied: sessionCards.length,
        correctAnswers: finalCorrect,
        score: (finalCorrect / sessionCards.length) * 100,
      };
      await FlashcardService.saveStudySession(session);

      if (!mixed) {
        try {
          await StudyFilterService.saveSessionHistory({
            sessionId: session.id,
            deckId: selectedDeck.id,
            timestamp: new Date().toISOString(),
            results: sessionResults,
          });
        } catch (e) {
          console.error('[FlashcardStudio] Session history error:', e);
        }
      }

      try {
        await GoalTrackerService.onMinutesStudied(minutesStudied, selectedDeck.id);
      } catch (e) {
        console.error('[FlashcardStudio] Minutes tracking error:', e);
      }

      await loadData();

      if (activeCram) {
        const cramSession = activeCram;
        setActiveCram(null);
        setStudyMode(false);
        setSelectedDeck(null);
        Alert.alert(
          'Cram Session Complete!',
          `Score: ${Math.round(session.score)}%\n${finalCorrect}/${sessionCards.length} correct`,
          [
            { text: 'Discard', style: 'cancel' },
            {
              text: 'Apply to SM-2',
              onPress: async () => {
                await CramModeService.endCram(true);
                Alert.alert('Applied', 'Your cram grades have been applied to SM-2 scheduling.');
              },
            },
          ]
        );
      } else {
        // Regular session: full-screen celebration (XP, level, stats) instead
        // of a plain alert. Deck stays selected so "Study Again" can restart.
        try {
          const award = await GamificationService.awardSession(
            sessionXpRef.current,
            bestComboRef.current,
          );
          setSessionAward(award);
        } catch (e) {
          console.error('[FlashcardStudio] XP award failed:', e);
          // Fallback so the celebration still renders (never strand the session).
          setSessionAward({
            xpEarned: sessionXpRef.current,
            totalXp: 0,
            ...levelProgress(0),
            leveledUp: false,
            newBestCombo: false,
            bestCombo: bestComboRef.current,
          });
        }
        setCelebrationMeta({ correct: finalCorrect, total: sessionCards.length });
        setShowCelebration(true);
      }
    }
  };

  const handleCelebrationAgain = () => {
    setShowCelebration(false);
    setSessionAward(null);
    setCurrentCard(0);
    setRevealed(false);
    setSessionCorrect(0);
    setSessionResults({});
    setSessionXp(0);
    setCombo(0);
    setPopAward(null);
    setMcqSelected(-1);
    setMcqLocked(false);
    setTypedAnswer('');
    sessionXpRef.current = 0;
    comboRef.current = 0;
    bestComboRef.current = 0;
    setSessionStartTime(Date.now());
  };

  const handleCelebrationDone = async () => {
    setShowCelebration(false);
    setSessionAward(null);
    setStudyMode(false);
    setSelectedDeck(null);
    await loadData();
  };

  const totalReviews = decks.reduce((s, d) => s + d.totalReviews, 0);
  const avgScore = sessions.length > 0
    ? Math.round(sessions.reduce((s, sess) => s + sess.score, 0) / sessions.length)
    : 0;

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      {/* ONE entry point — total due + big review button. Stats collapse into
          a single meta line so there's one clear next action. Parent already
          renders <StreakDisplay />, so don't duplicate it here. */}
      {decks.length > 0 && totalDue > 0 && (
        <View style={[styles.heroCard, { backgroundColor: isDark ? palette.tintCard : '#0F766E', borderColor: palette.tintBorder }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.heroNum, { color: isDark ? palette.primary : '#FFFFFF' }]}>{totalDue} due</Text>
            <Text style={[styles.heroSub, { color: isDark ? palette.muted : 'rgba(255,255,255,0.85)' }]}>
              {decks.length} deck{decks.length === 1 ? '' : 's'} • {totalReviews} reviews • {avgScore}% avg
            </Text>
          </View>
          <View style={styles.heroBtns}>
            <TouchableOpacity style={[styles.heroGo, { backgroundColor: isDark ? palette.primary : '#FFFFFF' }]} onPress={handleReviewAllDue} activeOpacity={0.85}>
              <Text style={[styles.heroGoText, { color: isDark ? '#060D0C' : '#0F766E' }]}>Review</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {decks.length > 0 && totalDue === 0 && (
        <View style={[styles.heroClear, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <IconSymbol name="checkmark.circle.fill" size={22} color={palette.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.heroClearTitle, { color: palette.text }]}>All clear</Text>
            <Text style={[styles.heroClearSub, { color: palette.muted }]}>Nothing due — come back tomorrow or cram ahead.</Text>
          </View>
        </View>
      )}

      {/* Header — deck count lives here, single create action */}
      <View style={styles.headerRow}>
        <Text style={[styles.headerTitle, { color: palette.text }]}>
          Flashcard Decks{decks.length > 0 ? ` (${decks.length})` : ''}
        </Text>
        {decks.length > 0 && (
          <TouchableOpacity style={[styles.createBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]} onPress={handleOpenCreateModal} hitSlop={8}>
            <IconSymbol name="plus" size={16} color={palette.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Deck List */}
      <ScrollView style={styles.deckList} showsVerticalScrollIndicator={false}>
        {decks.length === 0 ? (
          <View style={styles.emptyState}>
            <IconSymbol name="rectangle.stack.fill" size={36} color="#4B5563" />
            <Text style={styles.emptyTitle}>No flashcard decks</Text>
            <Text style={styles.emptySub}>Upload a PDF or DOCX to generate flashcards</Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={handleOpenCreateModal}>
              <Text style={styles.emptyBtnText}>Upload a document</Text>
            </TouchableOpacity>
          </View>
        ) : (
          decks.map((deck) => {
            const dueCount = deck.cards.filter(
              (c) => !c.nextReview || new Date(c.nextReview) <= new Date()
            ).length;
            return (
              <FadeIn key={deck.id}>
                <View style={[styles.deckCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <View style={styles.deckTop}>
                    <Text style={[styles.deckName, { color: palette.text }]} numberOfLines={2}>{deck.name}</Text>
                    <TouchableOpacity onPress={() => handleDeleteDeck(deck.id)} hitSlop={8}>
                      <Text style={{ color: palette.muted, fontSize: 14 }}>✕</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={[styles.deckMeta, { color: palette.muted }]} numberOfLines={1}>
                    {deck.cards.length} cards{'\u00A0'}•{'\u00A0'}
                    <Text style={dueCount > 0 ? [styles.deckMetaDue, { color: palette.primary }] : [styles.deckMeta, { color: palette.muted }]}>
                      {dueCount} due
                    </Text>
                    {'\u00A0'}•{'\u00A0'}{Math.round(deck.averageScore * 100)}%
                  </Text>
                  <TouchableOpacity style={styles.studyBtn} onPress={() => { setDeckForOptions(deck); setShowStudyOptions(true); }}>
                    <Text style={styles.studyBtnText}>
                      {dueCount > 0 ? `Study now — ${dueCount} due →` : 'Study →'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </FadeIn>
            );
          })
        )}
      </ScrollView>

      {/* Study Modal */}
      <Modal transparent visible={studyMode} animationType="fade" onRequestClose={handleEndSession}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={[styles.modalHandle, { backgroundColor: palette.border }]} />
            {sessionCards.length > 0 ? (
              <>
                <Text style={[styles.studyProgress, { color: palette.primary }]}>
                  {activeCram ? 'CRAM • ' : ''}{currentCard + 1} / {sessionCards.length} • {Math.round((sessionCorrect / Math.max(1, currentCard)) * 100) || 0}%
                  {sessionXp > 0 ? ` • ${sessionXp} XP` : ''}{combo >= 2 ? ` • x${combo} combo` : ''}
                </Text>
                <View style={[styles.cardArea, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <MarkdownText
                    text={renderLatex(sessionCards[currentCard]?.front || '')}
                    fontSize={15}
                    color={palette.text}
                    lineHeight={22}
                    style={styles.cardQuestion}
                  />

                  {/* MCQ Card */}
                  {sessionCards[currentCard]?.cardType === 'mcq' && sessionCards[currentCard]?.options && (
                    <View style={{ marginTop: 12, gap: 8 }}>
                      {sessionCards[currentCard].options.map((opt: string, i: number) => {
                        const isCorrect = i === sessionCards[currentCard].correctIndex;
                        const isSelected = i === mcqSelected;
                        return (
                          <TouchableOpacity
                            key={i}
                            style={[
                              styles.mcqOption,
                              mcqLocked && isCorrect && { borderColor: '#14B8A6', backgroundColor: 'rgba(20,184,166,0.1)' },
                              mcqLocked && isSelected && !isCorrect && { borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)' },
                            ]}
                            onPress={() => { if (!mcqLocked) { setMcqSelected(i); setMcqLocked(true); setRevealed(true); } }}
                          >
                            <Text style={[{ color: palette.muted, fontSize: 13 }, mcqLocked && isCorrect && { color: palette.primary }, mcqLocked && isSelected && !isCorrect && { color: '#ef4444' }]}>
                              {String.fromCharCode(65 + i)}) {renderLatex(opt.replace(/^[A-Za-z][).]\s*/, ''))}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}

                  {/* Cloze Card */}
                  {sessionCards[currentCard]?.cardType === 'cloze' && sessionCards[currentCard]?.clozeText && (
                    <View style={{ marginTop: 12 }}>
                      <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 22 }}>
                        {revealed
                          ? renderLatex(sessionCards[currentCard].clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '**$1**'))
                          : renderLatex(sessionCards[currentCard].clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '_____'))}
                      </Text>
                    </View>
                  )}

                  {/* Type-the-Answer Card */}
                  {sessionCards[currentCard]?.cardType === 'type' && !revealed && (
                    <View style={{ marginTop: 12, gap: 8 }}>
                      <TextInput
                        style={[styles.typeInput, { backgroundColor: palette.input, borderColor: palette.border, color: palette.text }]}
                        placeholder="Type your answer..."
                        placeholderTextColor={palette.muted}
                        value={typedAnswer}
                        onChangeText={setTypedAnswer}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <TouchableOpacity
                        style={[styles.revealBtn, !typedAnswer.trim() && { opacity: 0.5 }]}
                        onPress={() => { if (typedAnswer.trim()) setRevealed(true); }}
                        disabled={!typedAnswer.trim()}
                      >
                        <Text style={styles.revealBtnText}>Submit Answer</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Basic card — reveal answer */}
                  {(!sessionCards[currentCard]?.cardType || sessionCards[currentCard]?.cardType === 'basic') && revealed && (
                    <View style={styles.cardAnswer}>
                      <Text style={styles.cardAnswerLabel}>Answer:</Text>
                      <MarkdownText
                        text={renderLatex(sessionCards[currentCard]?.back || '')}
                        fontSize={14}
                        color="#99F6E4"
                        lineHeight={20}
                        style={styles.cardAnswerText}
                      />
                    </View>
                  )}

                  {/* Show answer for cloze/type/mcq after reveal */}
                  {sessionCards[currentCard]?.cardType !== 'basic' && sessionCards[currentCard]?.cardType !== 'mcq' && revealed && (
                    <View style={styles.cardAnswer}>
                      <Text style={styles.cardAnswerLabel}>Answer:</Text>
                      <MarkdownText
                        text={renderLatex(sessionCards[currentCard]?.back || '')}
                        fontSize={14}
                        color="#99F6E4"
                        lineHeight={20}
                        style={styles.cardAnswerText}
                      />
                    </View>
                  )}
                </View>

                {/* Graded Review Buttons — friendly labels + XP feedback */}
                {revealed ? (
                  <GradeButtons
                    onGrade={handleAnswer}
                    award={popAward}
                    showHint={showGradeHint && currentCard === 0}
                  />
                ) : (!sessionCards[currentCard]?.cardType || sessionCards[currentCard]?.cardType === 'basic') ? (
                  <TouchableOpacity style={styles.revealBtn} onPress={() => setRevealed(true)}>
                    <Text style={styles.revealBtnText}>Reveal Answer</Text>
                  </TouchableOpacity>
                ) : sessionCards[currentCard]?.cardType === 'cloze' && !revealed ? (
                  <TouchableOpacity style={styles.revealBtn} onPress={() => setRevealed(true)}>
                    <Text style={styles.revealBtnText}>Reveal Answer</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity style={styles.quitBtn} onPress={handleEndSession}>
                  <Text style={styles.quitBtnText}>End Session</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={styles.emptyStudy}>
                <IconSymbol name="checkmark.circle.fill" size={36} color="#0F766E" />
                <Text style={styles.emptyTitle}>All caught up!</Text>
                <Text style={styles.emptySub}>No cards due for review. Come back later.</Text>
                <TouchableOpacity style={styles.quitBtn} onPress={handleEndSession}>
                  <Text style={styles.quitBtnText}>Close</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Create Deck Modal - Upload File Directly */}
      <Modal transparent visible={createModal} animationType="fade" onRequestClose={() => setCreateModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={[styles.modalHandle, { backgroundColor: palette.border }]} />
            <Text style={[styles.modalTitle, { color: palette.text }]}>Make flashcards</Text>
            <Text style={[styles.modalSub, { color: palette.muted }]}>1 Pick material  →  2 Generate  →  3 Study opens right away</Text>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Source tabs — plain words, notes first (1-tap path) */}
            <View style={styles.srcTabs}>
              {(['notes', 'file', 'text', 'photos'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.srcTab, { backgroundColor: palette.card, borderColor: palette.border }, createTab === t && { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                  onPress={() => {
                    setCreateTab(t);
                    if (t === 'notes' && noteSources.length === 0 && !noteLoading) {
                      loadNoteSources(noteKind, noteQuery, 0);
                    }
                  }}
                >
                  <Text style={[styles.srcTabText, { color: palette.muted }, createTab === t && { color: palette.primary }]}>
                    {t === 'file' ? 'Upload file' : t === 'text' ? 'Paste text' : t === 'photos' ? 'Photos' : 'My notes'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Card count — tucked away; default 10 is right for most decks */}
            <TouchableOpacity
              style={[styles.countRow, { borderColor: palette.border }]}
              onPress={() => setShowCountAdvanced((v) => !v)}
              activeOpacity={0.8}
            >
              <Text style={[styles.countRowLabel, { color: palette.muted }]}>Cards per deck: <Text style={{ color: palette.text, fontWeight: '800' }}>{cardCount}</Text></Text>
              <Text style={[styles.countRowChevron, { color: palette.primary }]}>{showCountAdvanced ? '▴' : '▾'}</Text>
            </TouchableOpacity>
            {showCountAdvanced && (
            <View style={[styles.cardCountSection, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <View style={styles.cardCountHeader}>
                <Text style={[styles.cardCountLabel, { color: palette.muted }]}>Number of questions</Text>
                <Text style={[styles.cardCountValue, { color: palette.primary }]}>{cardCount}</Text>
              </View>
              <View style={styles.cardCountRow}>
                {countConfig.options.map((n) => (
                  <TouchableOpacity
                    key={n}
                    style={[styles.cardCountBtn, cardCount === n && styles.cardCountBtnActive]}
                    onPress={() => setCardCount(n)}
                  >
                    <Text style={[styles.cardCountBtnText, cardCount === n && styles.cardCountBtnTextActive]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.cardCountInputRow}>
                <TextInput
                  style={styles.cardCountInput}
                  placeholder="Custom"
                  placeholderTextColor="#4B5563"
                  keyboardType="number-pad"
                  value={!countConfig.options.includes(cardCount) ? String(cardCount) : ''}
                  onChangeText={(val) => {
                    const num = parseInt(val, 10);
                    if (!isNaN(num) && num > 0 && num <= countConfig.max) {
                      setCardCount(num);
                    }
                  }}
                />
                <Text style={styles.cardCountHint}>{countConfig.label}</Text>
              </View>
            </View>
            )}

            {/* File Picker */}
            {createTab === 'file' && (
              <TouchableOpacity style={styles.filePickerBtn} onPress={handlePickFile}>
                <IconSymbol name="doc.text" size={20} color="#4B5563" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.filePickerText}>
                    {selectedFile ? selectedFile.name : 'Tap to select PDF or DOCX'}
                  </Text>
                  {selectedFile && (
                    <Text style={styles.filePickerSub}>Tap to change file</Text>
                  )}
                </View>
              </TouchableOpacity>
            )}

            {/* Photo notes: take pics or pick from library, then generate */}
            {createTab === 'photos' && (
              <>
                <TextInput
                  style={styles.pasteTitle}
                  placeholder="Deck title (optional)"
                  placeholderTextColor="#4B5563"
                  value={photoDeckTitle}
                  onChangeText={setPhotoDeckTitle}
                  maxLength={80}
                />
                <PhotoSourcePanel
                  selectedPhotos={photoSelection}
                  maxPhotos={MAX_PHOTOS}
                  generating={generating}
                  onTakePhoto={handleTakePhoto}
                  onPickFromLibrary={handlePickLibraryPhotos}
                  onRemovePhoto={handleRemovePhoto}
                />
              </>
            )}

            {/* Paste notes */}
            {createTab === 'text' && (
              <>
                <TextInput
                  style={styles.pasteTitle}
                  placeholder="Deck title (optional)"
                  placeholderTextColor="#4B5563"
                  value={pastedTitle}
                  onChangeText={setPastedTitle}
                  maxLength={80}
                />
                <TextInput
                  style={styles.pasteBox}
                  placeholder="Paste your notes here (200+ characters)…"
                  placeholderTextColor="#4B5563"
                  value={pastedText}
                  onChangeText={setPastedText}
                  multiline
                  textAlignVertical="top"
                  maxLength={12000}
                />
                <Text style={styles.pasteCount}>{pastedText.length} / 12000</Text>
              </>
            )}

            {/* From notes: tap a note to generate (uses card count above) */}
            {createTab === 'notes' && (
              <>
                <View style={styles.srcTabs}>
                  {(['mine', 'semestra'] as const).map((k) => (
                    <TouchableOpacity
                      key={k}
                      style={[styles.srcTab, noteKind === k && styles.srcTabActive]}
                      onPress={() => {
                        setNoteKind(k);
                        setNoteQuery('');
                        setNotePage(0);
                        loadNoteSources(k, '', 0);
                      }}
                    >
                      <Text style={[styles.srcTabText, noteKind === k && styles.srcTabTextActive]}>
                        {k === 'mine' ? 'Mine' : 'Library'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.noteSearchRow}>
                  <IconSymbol name="magnifyingglass" size={14} color="#4B5563" />
                  <TextInput
                    style={styles.noteSearchInput}
                    placeholder="Search titles…"
                    placeholderTextColor="#4B5563"
                    value={noteQuery}
                    onChangeText={(t) => {
                      setNoteQuery(t);
                      if (noteTimer.current) clearTimeout(noteTimer.current);
                      const k = noteKind;
                      noteTimer.current = setTimeout(() => loadNoteSources(k, t, 0), 450);
                    }}
                  />
                </View>
                {noteLoading && noteSources.length === 0 ? (
                  <ActivityIndicator size="small" color="#0F766E" style={{ marginVertical: 12 }} />
                ) : noteSources.length === 0 ? (
                  <View style={styles.noteEmptyBox}>
                    <Text style={styles.noteEmpty}>No notes here yet.</Text>
                    <View style={styles.noteEmptyRow}>
                      <TouchableOpacity style={styles.noteEmptyBtn} onPress={() => setCreateTab('file')} activeOpacity={0.8}>
                        <Text style={styles.noteEmptyBtnText}>Upload a file</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.noteEmptyBtn} onPress={() => setCreateTab('text')} activeOpacity={0.8}>
                        <Text style={styles.noteEmptyBtnText}>Paste text</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false}>
                    {noteSources.map((s) => (
                      <TouchableOpacity
                        key={s.id}
                        style={styles.noteRow}
                        onPress={() => handleGenerateFromNoteSource(s)}
                        disabled={generating}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.noteRowTitle} numberOfLines={1}>{s.title}</Text>
                          <Text style={styles.noteRowMeta}>{s.meta}</Text>
                        </View>
                        <Text style={styles.noteRowGo}>Make cards</Text>
                      </TouchableOpacity>
                    ))}
                    {noteHasMore && (
                      <TouchableOpacity
                        style={styles.noteMore}
                        onPress={() => loadNoteSources(noteKind, noteQuery, notePage + 1, true)}
                        disabled={noteLoading}
                      >
                        {noteLoading ? (
                          <ActivityIndicator size="small" color="#0F766E" />
                        ) : (
                          <Text style={styles.noteMoreText}>Show more</Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </ScrollView>
                )}
                {generating && <Text style={styles.noteBusy}>AI is building your deck…</Text>}
              </>
            )}
            </ScrollView>

            <TouchableOpacity
              style={[styles.generateBtn, (generating || (createTab === 'file' && !selectedFile) || (createTab === 'text' && pastedText.trim().length < 200) || (createTab === 'photos' && photoSelection.length === 0) || createTab === 'notes') && { opacity: 0.5 }]}
              onPress={createTab === 'file' ? handleGenerate : createTab === 'photos' ? handleGenerateFromPhotos : handleGenerateFromText}
              disabled={generating || (createTab === 'file' && !selectedFile) || (createTab === 'text' && pastedText.trim().length < 200) || (createTab === 'photos' && photoSelection.length === 0) || createTab === 'notes'}
            >
              {generating ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color="#0F766E" />
                  <Text style={styles.generateBtnText}>AI is reading & generating...</Text>
                </View>
              ) : (
                <Text style={styles.generateBtnText}>Generate {Math.min(cardCount, countConfig.max)} Flashcards</Text>
              )}
            </TouchableOpacity>


            <TouchableOpacity style={styles.cancelBtn} onPress={() => setCreateModal(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Native camera for the Photos tab — same capture flow as the AI Tutor */}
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

      {/* Study Options Modal */}
      <Modal transparent visible={showStudyOptions} animationType="fade" onRequestClose={() => setShowStudyOptions(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Study Options</Text>
            <Text style={styles.modalSub} numberOfLines={1}>{deckForOptions?.name}</Text>

            <TouchableOpacity style={styles.optionBtn} onPress={() => deckForOptions && handleStartStudy(deckForOptions)}>
              <IconSymbol name="book.fill" size={18} color="#0F766E" />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionBtnText}>Study Due Cards</Text>
                <Text style={styles.optionBtnSub}>SM-2 scheduled review</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.optionBtn} onPress={() => handleStartCram('cram-all')}>
              <IconSymbol name="rectangle.stack.fill" size={18} color="#f59e0b" />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionBtnText}>Cram All Cards</Text>
                <Text style={styles.optionBtnSub}>Every card, ignores schedule</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.optionBtn} onPress={() => handleStartCram('cram-forgotten')}>
              <IconSymbol name="exclamationmark.triangle.fill" size={18} color="#ef4444" />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionBtnText}>Cram Forgotten</Text>
                <Text style={styles.optionBtnSub}>Cards you struggle with</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.optionBtn} onPress={() => { setShowStudyOptions(false); setShowFilterModal(true); }}>
              <IconSymbol name="line.3.horizontal.decrease" size={18} color="#3b82f6" />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionBtnText}>Filter & Study</Text>
                <Text style={styles.optionBtnSub}>Custom filters and presets</Text>
              </View>
            </TouchableOpacity>

            {/* Oct 10: grow the deck — N new cards seeded from existing ones. */}
            <View style={styles.moreBox}>
              <View style={styles.moreHead}>
                <IconSymbol name="plus" size={16} color="#0F766E" />
                <Text style={styles.moreTitle}>Add more cards</Text>
              </View>
              <View style={styles.moreRow}>
                {[5, 10, 20].map((n) => (
                  <TouchableOpacity
                    key={n}
                    style={[styles.moreChip, moreCount === n && styles.moreChipActive]}
                    onPress={() => setMoreCount(n)}
                  >
                    <Text style={[styles.moreChipText, moreCount === n && styles.moreChipTextActive]}>{n}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  style={[styles.moreGo, addingMore && { opacity: 0.5 }]}
                  onPress={handleAddMore}
                  disabled={addingMore}
                >
                  {addingMore ? (
                    <ActivityIndicator size="small" color="#0F766E" />
                  ) : (
                    <Text style={styles.moreGoText}>Add {moreCount}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.optionDivider} />

            <TouchableOpacity
              style={styles.optionBtn}
              onPress={() => {
                if (!deckForOptions) return;
                const content = deckForOptions.cards.map(c => `Q: ${c.front}\nA: ${c.back}`).join('\n\n');
                setStudySource({ id: deckForOptions.id, title: deckForOptions.name, content });
                setShowStudyOptions(false);
                setShowSummary(true);
              }}
            >
              <IconSymbol name="doc.text.magnifyingglass" size={18} color="#8b5cf6" />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionBtnText}>AI Summary</Text>
                <Text style={styles.optionBtnSub}>Condense deck into key points</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionBtn}
              onPress={() => {
                if (!deckForOptions) return;
                const content = deckForOptions.cards.map(c => `Q: ${c.front}\nA: ${c.back}`).join('\n\n');
                setStudySource({ id: deckForOptions.id, title: deckForOptions.name, content });
                setShowStudyOptions(false);
                setShowExam(true);
              }}
            >
              <IconSymbol name="graduationcap.fill" size={18} color="#f97316" />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionBtnText}>Exam Simulator</Text>
                <Text style={styles.optionBtnSub}>Timed test, no hints</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionBtn}
              onPress={() => {
                if (!deckForOptions) return;
                const content = deckForOptions.cards.map(c => `Q: ${c.front}\nA: ${c.back}`).join('\n\n');
                setStudySource({ id: deckForOptions.id, title: deckForOptions.name, content });
                setShowStudyOptions(false);
                setShowPractice(true);
              }}
            >
              <IconSymbol name="questionmark.circle.fill" size={18} color="#06b6d4" />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionBtnText}>Practice Problems</Text>
                <Text style={styles.optionBtnSub}>Adaptive difficulty, unlimited</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowStudyOptions(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Filter Modal */}
      <Modal transparent visible={showFilterModal} animationType="fade" onRequestClose={() => setShowFilterModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Filter & Study</Text>
            <Text style={styles.modalSub} numberOfLines={1}>{deckForOptions?.name}</Text>

            <Text style={styles.filterSectionLabel}>Presets</Text>
            <View style={styles.presetRow}>
              {DEFAULT_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset.id}
                  style={styles.presetBtn}
                  onPress={() => handleApplyFilter(preset.filter)}
                >
                  <IconSymbol name={preset.icon} size={14} color="#0F766E" />
                  <Text style={styles.presetBtnText}>{preset.name}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.filterSectionLabel}>Difficulty</Text>
            <View style={styles.filterToggleRow}>
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <TouchableOpacity
                  key={d}
                  style={[
                    styles.filterToggle,
                    activeFilter?.difficulty?.includes(d) && styles.filterToggleActive,
                  ]}
                  onPress={() => {
                    const current = activeFilter?.difficulty ?? [];
                    const next = current.includes(d) ? current.filter(x => x !== d) : [...current, d];
                    handleApplyFilter({ ...activeFilter, difficulty: next.length > 0 ? next : undefined });
                  }}
                >
                  <Text style={[styles.filterToggleText, activeFilter?.difficulty?.includes(d) && styles.filterToggleTextActive]}>
                    {d}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.filterSectionLabel}>Card Type</Text>
            <View style={styles.filterToggleRow}>
              {(['basic', 'cloze', 'mcq', 'type'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[
                    styles.filterToggle,
                    activeFilter?.cardTypes?.includes(t) && styles.filterToggleActive,
                  ]}
                  onPress={() => {
                    const current = activeFilter?.cardTypes ?? [];
                    const next = current.includes(t) ? current.filter(x => x !== t) : [...current, t];
                    handleApplyFilter({ ...activeFilter, cardTypes: next.length > 0 ? next : undefined });
                  }}
                >
                  <Text style={[styles.filterToggleText, activeFilter?.cardTypes?.includes(t) && styles.filterToggleTextActive]}>
                    {t}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.filterSectionLabel}>Options</Text>
            <TouchableOpacity
              style={styles.filterSwitchRow}
              onPress={() => handleApplyFilter({ ...activeFilter, dueOnly: !activeFilter?.dueOnly })}
            >
              <Text style={styles.filterSwitchText}>Due cards only</Text>
              <View style={[styles.switchIndicator, activeFilter?.dueOnly && styles.switchIndicatorActive]} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.filterSwitchRow}
              onPress={() => handleApplyFilter({ ...activeFilter, onlyWrongLastSession: !activeFilter?.onlyWrongLastSession })}
            >
              <Text style={styles.filterSwitchText}>Wrong from last session</Text>
              <View style={[styles.switchIndicator, activeFilter?.onlyWrongLastSession && styles.switchIndicatorActive]} />
            </TouchableOpacity>

            <Text style={styles.filterSectionLabel}>Sort</Text>
            <View style={styles.filterToggleRow}>
              {([
                { v: 'random', l: 'Random' },
                { v: 'difficulty-desc', l: 'Hard first' },
                { v: 'worst-first', l: 'Worst first' },
                { v: 'due-first', l: 'Due first' },
              ] as const).map((s) => (
                <TouchableOpacity
                  key={s.v}
                  style={[
                    styles.filterToggle,
                    (activeFilter?.sortBy ?? 'random') === s.v && styles.filterToggleActive,
                  ]}
                  onPress={() => handleApplyFilter({ ...activeFilter, sortBy: s.v })}
                >
                  <Text style={[styles.filterToggleText, (activeFilter?.sortBy ?? 'random') === s.v && styles.filterToggleTextActive]}>
                    {s.l}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {filterMatchCount > 0 && (
              <Text style={styles.filterMatchCount}>{filterMatchCount} cards match</Text>
            )}

            <TouchableOpacity
              style={[styles.generateBtn, filterMatchCount === 0 && { opacity: 0.5 }]}
              onPress={handleStartFiltered}
              disabled={filterMatchCount === 0}
            >
              <Text style={styles.generateBtnText}>Start Studying{filterMatchCount > 0 ? ` (${filterMatchCount})` : ''}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => { setShowFilterModal(false); setActiveFilter(null); }}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Summary Generator */}
      {studySource && (
        <SummaryGenerator
          visible={showSummary}
          onClose={() => setShowSummary(false)}
          sourceId={studySource.id}
          sourceTitle={studySource.title}
          sourceContent={studySource.content}
        />
      )}

      {/* Exam Simulator */}
      {studySource && (
        <ExamSimulatorLauncher
          visible={showExam}
          onClose={() => setShowExam(false)}
          sourceId={studySource.id}
          sourceTitle={studySource.title}
          sourceContent={studySource.content}
        />
      )}

      {/* Practice Session */}
      {studySource && (
        <PracticeSession
          visible={showPractice}
          onClose={() => setShowPractice(false)}
          sourceId={studySource.id}
          sourceTitle={studySource.title}
          sourceContent={studySource.content}
        />
      )}

      {/* Session celebration — XP, level, stats (own Modal, stacks correctly) */}
      <SessionCelebration
        visible={showCelebration}
        award={sessionAward}
        correct={celebrationMeta.correct}
        total={celebrationMeta.total}
        sessionCombo={bestComboRef.current}
        onStudyAgain={handleCelebrationAgain}
        onDone={() => {
          handleCelebrationDone().catch((e) =>
            console.error('[FlashcardStudio] cleanup after session failed:', e),
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  statsRow: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', marginBottom: 8, overflow: 'hidden' },
  statBlock: { flex: 1, alignItems: 'center', paddingVertical: 16 },
  statNum: { fontSize: 22, fontWeight: '900', color: '#11181C' },
  statLabel: { fontSize: 9, color: '#4B5563', letterSpacing: 1.5, fontWeight: '600', textTransform: 'uppercase', marginTop: 2 },
  statDivider: { width: 1, backgroundColor: '#FFFFFF', marginVertical: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, marginTop: 4 },
  heroCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#0F766E', borderWidth: 1, borderColor: '#0F766E',
    borderRadius: 16, padding: 18, marginBottom: 16,
  },
  heroNum: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '600', marginTop: 4 },
  heroBtns: { flexDirection: 'row', gap: 8 },
  heroGo: { backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 13, paddingHorizontal: 24 },
  heroGoText: { color: '#0F766E', fontWeight: '900', fontSize: 15 },
  heroClear: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB',
    borderRadius: 14, padding: 14, marginBottom: 16,
  },
  heroClearTitle: { color: '#11181C', fontSize: 15, fontWeight: '800' },
  heroClearSub: { color: '#4B5563', fontSize: 11, marginTop: 2 },
  srcTabs: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  srcTab: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center' },
  srcTabActive: { borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.08)' },
  srcTabText: { color: '#4B5563', fontSize: 13, fontWeight: '700' },
  srcTabTextActive: { color: '#0F766E' },
  pasteTitle: {
    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, backgroundColor: '#FFFFFF',
    color: '#11181C', padding: 12, fontSize: 14, marginBottom: 8,
  },
  pasteBox: {
    minHeight: 130, maxHeight: 220, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10,
    backgroundColor: '#FFFFFF', color: '#11181C', padding: 12, fontSize: 14,
  },
  pasteCount: { color: '#4B5563', fontSize: 11, textAlign: 'right', marginTop: 4, marginBottom: 8 },
  moreBox: {
    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, backgroundColor: '#FFFFFF',
    padding: 12, marginTop: 4, marginBottom: 8,
  },
  moreHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  moreTitle: { color: '#11181C', fontSize: 14, fontWeight: '800' },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  moreChip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 9,
    borderWidth: 1, borderColor: '#E5E7EB',
  },
  moreChipActive: { borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.08)' },
  moreChipText: { color: '#4B5563', fontSize: 13, fontWeight: '700' },
  moreChipTextActive: { color: '#0F766E' },
  moreGo: { flex: 1, backgroundColor: '#14B8A6', borderRadius: 9, paddingVertical: 9, alignItems: 'center' },
  moreGoText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
  noteSearchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10,
    borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF', marginBottom: 8,
  },
  noteSearchInput: { flex: 1, color: '#11181C', fontSize: 13, padding: 0 },
  noteEmpty: { color: '#4B5563', fontSize: 12, textAlign: 'center', marginVertical: 12 },
  noteRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    padding: 11, borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF', marginBottom: 6,
  },
  noteRowTitle: { color: '#11181C', fontSize: 13, fontWeight: '600' },
  noteRowMeta: { color: '#4B5563', fontSize: 10, marginTop: 2 },
  noteRowGo: { color: '#0F766E', fontSize: 12, fontWeight: '800' },
  noteMore: { borderWidth: 1, borderColor: '#99F6E4', borderRadius: 10, padding: 10, alignItems: 'center', marginBottom: 6 },
  noteMoreText: { color: '#0F766E', fontWeight: '800', fontSize: 13 },
  noteBusy: { color: '#0F766E', fontSize: 12, textAlign: 'center', marginTop: 8 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#11181C' },
  createBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.12)', borderWidth: 1, borderColor: '#99F6E4', alignItems: 'center', justifyContent: 'center' },
  deckList: { flex: 1, marginBottom: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#11181C' },
  emptySub: { fontSize: 12, color: '#4B5563', textAlign: 'center' },
  emptyBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.12)', borderWidth: 1, borderColor: '#99F6E4' },
  emptyBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  deckCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', padding: 16, marginBottom: 12 },
  deckTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6, gap: 12 },
  deckName: { color: '#11181C', fontSize: 16, fontWeight: '800', flex: 1, lineHeight: 22 },
  deckMeta: { color: '#4B5563', fontSize: 12.5, fontWeight: '600', marginBottom: 12 },
  deckMetaDue: { color: '#0F766E', fontWeight: '800' },
  deckStat: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  deckStatDue: { color: '#0F766E', fontSize: 11, fontWeight: '600' },
  studyBtn: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center' },
  studyBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E5E7EB', padding: 24, paddingBottom: 30, width: '92%', maxWidth: 520, maxHeight: '88%' },
  modalHandle: { width: 36, height: 4, backgroundColor: '#FFFFFF', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#11181C', marginBottom: 6 },
  modalSub: { fontSize: 12, color: '#4B5563', marginBottom: 16, lineHeight: 17 },
  modalBody: { flexShrink: 1, marginBottom: 8 },
  cardCountSection: {
    backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', padding: 12, marginBottom: 12,
  },
  cardCountHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardCountLabel: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  cardCountValue: { color: '#0F766E', fontSize: 16, fontWeight: '800' },
  cardCountRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  cardCountBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  cardCountBtnActive: { backgroundColor: 'rgba(20,184,166,0.12)', borderColor: '#99F6E4' },
  cardCountBtnText: { color: '#4B5563', fontSize: 12, fontWeight: '700' },
  cardCountBtnTextActive: { color: '#0F766E' },
  cardCountInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardCountInput: { flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, color: '#11181C', fontSize: 12 },
  cardCountHint: { color: '#4B5563', fontSize: 10, fontWeight: '600' },
  filePickerBtn: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', padding: 16, gap: 12, marginBottom: 12,
  },
  filePickerIcon: { fontSize: 20 },
  filePickerText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  filePickerSub: { color: '#4B5563', fontSize: 10, marginTop: 2 },
  countRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderWidth: 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14,
    marginBottom: 10,
  },
  countRowLabel: { fontSize: 13, fontWeight: '600' },
  countRowChevron: { fontSize: 14, fontWeight: '800' },
  noteEmptyBox: { alignItems: 'center', paddingVertical: 10, gap: 10 },
  noteEmptyRow: { flexDirection: 'row', gap: 8 },
  noteEmptyBtn: {
    borderWidth: 1, borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.08)',
    borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14,
  },
  noteEmptyBtnText: { color: '#0F766E', fontSize: 13, fontWeight: '800' },
  generateBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center', marginBottom: 10 },
  generateBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  cancelBtn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtnText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  studyProgress: { textAlign: 'center', color: '#0F766E', fontSize: 12, fontWeight: '700', marginBottom: 16, letterSpacing: 1 },
  cardArea: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E5E7EB', padding: 24, minHeight: 200, justifyContent: 'center', marginBottom: 16 },
  cardQuestion: { color: '#11181C', fontSize: 18, fontWeight: '700', textAlign: 'center', lineHeight: 26 },
  cardAnswer: { marginTop: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#E5E7EB' },
  cardAnswerLabel: { color: '#0F766E', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 8, textTransform: 'uppercase' },
  cardAnswerText: { color: '#99F6E4', fontSize: 16, fontWeight: '600', textAlign: 'center', lineHeight: 24 },
  revealBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center', marginBottom: 10 },
  revealBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  answerRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  wrongBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)', alignItems: 'center' },
  wrongBtnText: { color: '#ef4444', fontSize: 12, fontWeight: '700' },
  correctBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: 'rgba(20,184,166,0.15)', borderWidth: 1, borderColor: '#99F6E4', alignItems: 'center' },
  correctBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  gradeRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  againBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.12)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)', alignItems: 'center' },
  againBtnText: { color: '#ef4444', fontSize: 12, fontWeight: '800' },
  hardBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(245,158,11,0.12)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)', alignItems: 'center' },
  hardBtnText: { color: '#f59e0b', fontSize: 12, fontWeight: '800' },
  goodBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.12)', borderWidth: 1, borderColor: '#99F6E4', alignItems: 'center' },
  goodBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '800' },
  easyBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(59,130,246,0.12)', borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)', alignItems: 'center' },
  easyBtnText: { color: '#3b82f6', fontSize: 12, fontWeight: '800' },
  gradeSubText: { color: '#4B5563', fontSize: 9, marginTop: 2 },
  mcqOption: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF' },
  typeInput: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#11181C' },
  quitBtn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  quitBtnText: { color: '#4B5563', fontSize: 12, fontWeight: '600' },
  emptyStudy: { alignItems: 'center', paddingVertical: 32, gap: 8 },
  optionBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', marginBottom: 8 },
  optionBtnText: { color: '#11181C', fontSize: 14, fontWeight: '700' },
  optionBtnSub: { color: '#4B5563', fontSize: 11, marginTop: 2 },
  optionDivider: { height: 1, backgroundColor: '#FFFFFF', marginVertical: 8 },
  filterSectionLabel: { fontSize: 10, color: '#4B5563', fontWeight: '700', letterSpacing: 1.2, marginBottom: 8, marginTop: 12 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.08)', borderWidth: 1, borderColor: '#99F6E4' },
  presetBtnText: { color: '#0F766E', fontSize: 11, fontWeight: '700' },
  filterToggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterToggle: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  filterToggleActive: { backgroundColor: 'rgba(20,184,166,0.12)', borderColor: '#99F6E4' },
  filterToggleText: { color: '#4B5563', fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  filterToggleTextActive: { color: '#0F766E' },
  filterSwitchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 },
  filterSwitchText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  switchIndicator: { width: 36, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
  switchIndicatorActive: { backgroundColor: '#14B8A6' },
  filterMatchCount: { fontSize: 12, color: '#0F766E', fontWeight: '700', textAlign: 'center', marginVertical: 8 },
});

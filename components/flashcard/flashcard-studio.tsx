import { FlashcardApi } from '@/api/flashcard-api';
import { FlashcardService, FlashcardDeck, StudySession, getTierLimits } from '@/lib/flashcard-service';
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

interface SectionProps {
  subscriptionTier: string;
  isGuest: boolean;
}

function FadeIn({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 400, delay, useNativeDriver: true }).start();
  }, []);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

export function FlashcardStudio({ subscriptionTier, isGuest }: SectionProps) {
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<FlashcardDeck | null>(null);
  const [studyMode, setStudyMode] = useState(false);
  const [currentCard, setCurrentCard] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionCards, setSessionCards] = useState<any[]>([]);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [createModal, setCreateModal] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [cardCount, setCardCount] = useState(10);
  const [selectedFile, setSelectedFile] = useState<{ uri: string; name: string; mimeType: string } | null>(null);

  const isFree = subscriptionTier === 'free';
  const tierLimits = getTierLimits(subscriptionTier);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const d = await FlashcardService.getDecks();
    setDecks(d);
    const s = await FlashcardService.getStudySessions();
    setSessions(s);
  };

  const handleOpenCreateModal = () => {
    setSelectedFile(null);
    setCardCount(Math.min(10, tierLimits.maxCardsPerDeck));
    setCreateModal(true);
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
    if (!selectedFile) {
      Alert.alert('Error', 'Please select a file first.');
      return;
    }

    const limitCheck = await FlashcardService.checkDailyDeckLimit(subscriptionTier);
    if (!limitCheck.allowed) {
      Alert.alert('Daily Limit Reached', limitCheck.message || 'Upgrade to create more decks today.');
      return;
    }

    setGenerating(true);
    try {
      const aiCards = await FlashcardApi.generateFromFile(
        selectedFile.uri,
        selectedFile.name,
        selectedFile.mimeType,
        cardCount,
      );

      const tag = selectedFile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const cards = aiCards.map(c => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        front: c.front,
        back: c.back,
        difficulty: (c.difficulty === 'easy' || c.difficulty === 'medium' || c.difficulty === 'hard')
          ? c.difficulty as 'easy' | 'medium' | 'hard'
          : 'medium',
        reviewCount: 0,
        correctCount: 0,
        createdAt: new Date().toISOString(),
        tags: [tag],
      }));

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
    } catch (e) {
      console.error('[FlashcardStudio] Generation failed:', e);
      Alert.alert('Error', 'Failed to generate flashcards. Check your connection and try again.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteDeck = async (deckId: string) => {
    await FlashcardService.deleteDeck(deckId);
    setDecks((prev) => prev.filter((d) => d.id !== deckId));
  };

  const handleStartStudy = (deck: FlashcardDeck) => {
    setSelectedDeck(deck);
    const due = deck.cards.filter(
      (c) => !c.nextReview || new Date(c.nextReview) <= new Date()
    );
    const cards = due.length > 0 ? due : deck.cards;
    setSessionCards(
      cards.map((c) => ({ ...c })).sort(() => Math.random() - 0.5)
    );
    setCurrentCard(0);
    setRevealed(false);
    setSessionCorrect(0);
    setSessionTotal(cards.length);
    setStudyMode(true);
  };

  const handleAnswer = async (correct: boolean) => {
    if (!selectedDeck) return;
    const card = sessionCards[currentCard];
    await FlashcardService.reviewCard(selectedDeck.id, card.id, correct);
    if (correct) setSessionCorrect((p) => p + 1);

    if (currentCard < sessionCards.length - 1) {
      setCurrentCard((p) => p + 1);
      setRevealed(false);
    } else {
      const session: StudySession = {
        id: `session-${Date.now()}`,
        deckId: selectedDeck.id,
        startTime: new Date(Date.now() - 60000).toISOString(),
        endTime: new Date().toISOString(),
        cardsStudied: sessionCards.length,
        correctAnswers: sessionCorrect + (correct ? 1 : 0),
        score: ((sessionCorrect + (correct ? 1 : 0)) / sessionCards.length) * 100,
      };
      await FlashcardService.saveStudySession(session);
      await loadData();
      setStudyMode(false);
      setSelectedDeck(null);
      Alert.alert(
        'Session Complete!',
        `Score: ${Math.round(session.score)}%\n${session.correctAnswers}/${session.cardsStudied} correct`
      );
    }
  };

  const totalReviews = decks.reduce((s, d) => s + d.totalReviews, 0);
  const avgScore = sessions.length > 0
    ? Math.round(sessions.reduce((s, sess) => s + sess.score, 0) / sessions.length)
    : 0;

  return (
    <View style={styles.container}>
      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statBlock}>
          <Text style={styles.statNum}>{decks.length}</Text>
          <Text style={styles.statLabel}>Decks</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBlock}>
          <Text style={styles.statNum}>{totalReviews}</Text>
          <Text style={styles.statLabel}>Reviews</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBlock}>
          <Text style={styles.statNum}>{avgScore}%</Text>
          <Text style={styles.statLabel}>Avg Score</Text>
        </View>
      </View>

      {/* Premium upsell for free users */}
      {isFree && (
        <View style={styles.heroCard}>
          <Text style={styles.heroIcon}>🃏</Text>
          <Text style={styles.heroTitle}>AI Flashcard Generator</Text>
          <Text style={styles.heroText}>
            Upload PDFs and generate AI flashcards from your study materials. Upgrade to GO or Premium for more decks per day and larger card sets.
          </Text>
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>DAILY LIMIT: {tierLimits.maxDecksPerDay} DECKS • {tierLimits.maxCardsPerDeck} CARDS</Text>
          </View>
        </View>
      )}

      {/* Header + Create */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Flashcard Decks</Text>
        {!isFree && (
          <TouchableOpacity style={styles.createBtn} onPress={handleOpenCreateModal}>
            <Text style={styles.createBtnText}>+ New Deck</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Deck List */}
      <ScrollView style={styles.deckList} showsVerticalScrollIndicator={false}>
        {decks.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>🃏</Text>
            <Text style={styles.emptyTitle}>No flashcard decks</Text>
            <Text style={styles.emptySub}>
              {isFree ? 'Upgrade to GO or Premium to generate AI flashcards from your documents' : 'Upload a PDF or DOCX to generate flashcards'}
            </Text>
            {!isFree && (
              <TouchableOpacity style={styles.emptyBtn} onPress={handleOpenCreateModal}>
                <Text style={styles.emptyBtnText}>Upload a document</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          decks.map((deck) => {
            const dueCount = deck.cards.filter(
              (c) => !c.nextReview || new Date(c.nextReview) <= new Date()
            ).length;
            return (
              <FadeIn key={deck.id}>
                <View style={styles.deckCard}>
                  <View style={styles.deckTop}>
                    <Text style={styles.deckName}>{deck.name}</Text>
                    <TouchableOpacity onPress={() => handleDeleteDeck(deck.id)}>
                      <Text style={{ color: '#4a4a4a', fontSize: 14 }}>✕</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.deckDesc}>{deck.description}</Text>
                  <View style={styles.deckStats}>
                    <Text style={styles.deckStat}>{deck.cards.length} cards</Text>
                    <Text style={styles.deckStatDue}>{dueCount} due</Text>
                    <Text style={styles.deckStat}>Score: {Math.round(deck.averageScore * 100)}%</Text>
                  </View>
                  <TouchableOpacity style={styles.studyBtn} onPress={() => handleStartStudy(deck)}>
                    <Text style={styles.studyBtnText}>Study Now →</Text>
                  </TouchableOpacity>
                </View>
              </FadeIn>
            );
          })
        )}
      </ScrollView>

      {/* Study Modal */}
      <Modal transparent visible={studyMode} animationType="slide" onRequestClose={() => setStudyMode(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            {sessionCards.length > 0 ? (
              <>
                <Text style={styles.studyProgress}>
                  {currentCard + 1} / {sessionCards.length} • {Math.round((sessionCorrect / Math.max(1, currentCard)) * 100) || 0}%
                </Text>
                <View style={styles.cardArea}>
                  <Text style={styles.cardQuestion}>{sessionCards[currentCard]?.front}</Text>
                  {revealed && (
                    <View style={styles.cardAnswer}>
                      <Text style={styles.cardAnswerLabel}>Answer:</Text>
                      <Text style={styles.cardAnswerText}>{sessionCards[currentCard]?.back}</Text>
                    </View>
                  )}
                </View>
                {!revealed ? (
                  <TouchableOpacity style={styles.revealBtn} onPress={() => setRevealed(true)}>
                    <Text style={styles.revealBtnText}>Reveal Answer</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={styles.answerRow}>
                    <TouchableOpacity style={styles.wrongBtn} onPress={() => handleAnswer(false)}>
                      <Text style={styles.wrongBtnText}>✕ Still Learning</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.correctBtn} onPress={() => handleAnswer(true)}>
                      <Text style={styles.correctBtnText}>✓ Got It</Text>
                    </TouchableOpacity>
                  </View>
                )}
                <TouchableOpacity style={styles.quitBtn} onPress={() => setStudyMode(false)}>
                  <Text style={styles.quitBtnText}>End Session</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={styles.emptyStudy}>
                <Text style={styles.emptyIcon}>🎉</Text>
                <Text style={styles.emptyTitle}>All caught up!</Text>
                <Text style={styles.emptySub}>No cards due for review. Come back later.</Text>
                <TouchableOpacity style={styles.quitBtn} onPress={() => setStudyMode(false)}>
                  <Text style={styles.quitBtnText}>Close</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Create Deck Modal - Upload File Directly */}
      <Modal transparent visible={createModal} animationType="slide" onRequestClose={() => setCreateModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Generate Flashcards</Text>
            <Text style={styles.modalSub}>Upload a PDF or DOCX — AI extracts the content and creates flashcards</Text>

            {/* Card Count Selector */}
            <View style={styles.cardCountSection}>
              <View style={styles.cardCountHeader}>
                <Text style={styles.cardCountLabel}>Number of questions</Text>
                <Text style={styles.cardCountValue}>{cardCount}</Text>
              </View>
              <View style={styles.cardCountRow}>
                {[5, 10, 15, 20, 30, 40].filter(n => n <= tierLimits.maxCardsPerDeck).map((n) => (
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
                  placeholderTextColor="#4a4a4a"
                  keyboardType="number-pad"
                  value={cardCount > 40 ? String(cardCount) : ''}
                  onChangeText={(val) => {
                    const num = parseInt(val, 10);
                    if (!isNaN(num) && num > 0 && num <= tierLimits.maxCardsPerDeck) {
                      setCardCount(num);
                    }
                  }}
                />
                <Text style={styles.cardCountHint}>Max: {tierLimits.maxCardsPerDeck}</Text>
              </View>
            </View>

            {/* File Picker */}
            <TouchableOpacity style={styles.filePickerBtn} onPress={handlePickFile}>
              <Text style={styles.filePickerIcon}>📄</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.filePickerText}>
                  {selectedFile ? selectedFile.name : 'Tap to select PDF or DOCX'}
                </Text>
                {selectedFile && (
                  <Text style={styles.filePickerSub}>Tap to change file</Text>
                )}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.generateBtn, (!selectedFile || generating) && { opacity: 0.5 }]}
              onPress={handleGenerate}
              disabled={!selectedFile || generating}
            >
              {generating ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color="#04130d" />
                  <Text style={styles.generateBtnText}>AI is reading & generating...</Text>
                </View>
              ) : (
                <Text style={styles.generateBtnText}>Generate {cardCount} Flashcards</Text>
              )}
            </TouchableOpacity>

            <Text style={{ color: '#4a4a4a', fontSize: 9, textAlign: 'center', marginBottom: 10 }}>
              Document is processed server-side — no local extraction libraries needed
            </Text>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setCreateModal(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heroCard: { backgroundColor: '#0a0a0a', borderRadius: 18, borderWidth: 1, borderColor: '#1a1a1a', padding: 18, marginBottom: 16, alignItems: 'center' },
  heroIcon: { fontSize: 32, marginBottom: 12 },
  heroTitle: { fontSize: 18, fontWeight: '800', color: '#ffffff', marginBottom: 8 },
  heroText: { fontSize: 13, color: '#9ca3af', lineHeight: 19, textAlign: 'center', marginBottom: 12 },
  heroBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)' },
  heroBadgeText: { color: '#10b981', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  statsRow: { flexDirection: 'row', backgroundColor: '#090909', borderRadius: 14, borderWidth: 1, borderColor: '#161616', marginBottom: 8, overflow: 'hidden' },
  statBlock: { flex: 1, alignItems: 'center', paddingVertical: 16 },
  statNum: { fontSize: 22, fontWeight: '900', color: '#ffffff' },
  statLabel: { fontSize: 9, color: '#4a4a4a', letterSpacing: 1.5, fontWeight: '600', textTransform: 'uppercase', marginTop: 2 },
  statDivider: { width: 1, backgroundColor: '#161616', marginVertical: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#ffffff' },
  createBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  createBtnText: { color: '#10b981', fontSize: 11, fontWeight: '800' },
  deckList: { flex: 1, marginBottom: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
  emptySub: { fontSize: 12, color: '#4a4a4a', textAlign: 'center' },
  emptyBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  emptyBtnText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  deckCard: { backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616', padding: 16, marginBottom: 10 },
  deckTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  deckName: { color: '#ffffff', fontSize: 15, fontWeight: '700', flex: 1 },
  deckDesc: { color: '#6b7280', fontSize: 12, marginBottom: 10 },
  deckStats: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  deckStat: { color: '#4a4a4a', fontSize: 11, fontWeight: '600' },
  deckStatDue: { color: '#10b981', fontSize: 11, fontWeight: '600' },
  studyBtn: { paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)', alignItems: 'center' },
  studyBtnText: { color: '#10b981', fontSize: 12, fontWeight: '800' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0, padding: 24, paddingBottom: 40, maxHeight: '85%' },
  modalHandle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 6 },
  modalSub: { fontSize: 12, color: '#6b7280', marginBottom: 16, lineHeight: 17 },
  cardCountSection: {
    backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#161616', padding: 12, marginBottom: 12,
  },
  cardCountHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardCountLabel: { color: '#9ca3af', fontSize: 11, fontWeight: '600' },
  cardCountValue: { color: '#10b981', fontSize: 16, fontWeight: '800' },
  cardCountRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  cardCountBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f' },
  cardCountBtnActive: { backgroundColor: 'rgba(16,185,129,0.12)', borderColor: 'rgba(16,185,129,0.4)' },
  cardCountBtnText: { color: '#6b7280', fontSize: 12, fontWeight: '700' },
  cardCountBtnTextActive: { color: '#10b981' },
  cardCountInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardCountInput: { flex: 1, backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, color: '#ffffff', fontSize: 12 },
  cardCountHint: { color: '#4b5563', fontSize: 10, fontWeight: '600' },
  filePickerBtn: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#161616', padding: 16, gap: 12, marginBottom: 12,
  },
  filePickerIcon: { fontSize: 20 },
  filePickerText: { color: '#9ca3af', fontSize: 13, fontWeight: '600' },
  filePickerSub: { color: '#4a4a4a', fontSize: 10, marginTop: 2 },
  generateBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', marginBottom: 10 },
  generateBtnText: { color: '#04130d', fontSize: 13, fontWeight: '900' },
  cancelBtn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtnText: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  studyProgress: { textAlign: 'center', color: '#10b981', fontSize: 12, fontWeight: '700', marginBottom: 16, letterSpacing: 1 },
  cardArea: { backgroundColor: '#080808', borderRadius: 18, borderWidth: 1, borderColor: '#1a1a1a', padding: 24, minHeight: 200, justifyContent: 'center', marginBottom: 16 },
  cardQuestion: { color: '#ffffff', fontSize: 18, fontWeight: '700', textAlign: 'center', lineHeight: 26 },
  cardAnswer: { marginTop: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#1a1a1a' },
  cardAnswerLabel: { color: '#10b981', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 8, textTransform: 'uppercase' },
  cardAnswerText: { color: '#d1fae5', fontSize: 16, fontWeight: '600', textAlign: 'center', lineHeight: 24 },
  revealBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', marginBottom: 10 },
  revealBtnText: { color: '#000000', fontSize: 14, fontWeight: '800' },
  answerRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  wrongBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)', alignItems: 'center' },
  wrongBtnText: { color: '#ef4444', fontSize: 12, fontWeight: '700' },
  correctBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: 'rgba(16,185,129,0.15)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)', alignItems: 'center' },
  correctBtnText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  quitBtn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  quitBtnText: { color: '#6b7280', fontSize: 12, fontWeight: '600' },
  emptyStudy: { alignItems: 'center', paddingVertical: 32, gap: 8 },
});

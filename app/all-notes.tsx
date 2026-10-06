import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
  Modal,
  Platform,
  StyleSheet,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase-client';
import { queryVaultAI } from '@/lib/vault-ai-service-streaming';
import { getMemoryContext } from '@/lib/ai-memory-import';
import { VaultAIChatModal } from '@/components/tabs/vault-ai-chat-modal';
import { renderLatex } from '@/lib/latex-renderer';
import { MarkdownText } from '@/components/markdown-text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlashcardService, ReviewRating } from '@/lib/flashcard-service';
import { Alert } from '@/lib/alert';
import { SummaryGenerator } from '@/components/summary/summary-generator';
import { ExamSimulator } from '@/components/exam/exam-simulator';
import { PracticeSession } from '@/components/practice/practice-session';
import * as FileSystem from 'expo-file-system/legacy';
import { BACKEND_URL } from '@/lib/api-config';
import { appendFileToFormData } from '@/lib/form-data-file';

const SCREEN_WIDTH = Dimensions.get('window').width;
const CARD_GAP = 10;
const CARD_WIDTH = (SCREEN_WIDTH - 40 - CARD_GAP) / 2;

const CATEGORY_COLORS: Record<string, string> = {
  NOTES: '#10b981',
  CATS: '#f59e0b',
  PAST_PAPERS: '#3b82f6',
  ASSIGNMENTS: '#8b5cf6',
  REFERENCES: '#6b7280',
};

const CATEGORY_TABS = ['All', 'Notes', 'CATs', 'Past Papers', 'Assignments'];

export default function AllNotesScreen() {
  const router = useRouter();
  const [notes, setNotes] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [selectedNote, setSelectedNote] = useState<any | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [studyMode, setStudyMode] = useState<'flashcards' | 'quiz' | null>(null);
  const [studyData, setStudyData] = useState<any[]>([]);
  const [studyLoading, setStudyLoading] = useState(false);
  const [studyError, setStudyError] = useState('');
  const [studyCurrent, setStudyCurrent] = useState(0);
  const [studyRevealed, setStudyRevealed] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [quizAnswered, setQuizAnswered] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState(-1);
  const [mcqSelected, setMcqSelected] = useState(-1);
  const [mcqLocked, setMcqLocked] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [studyDeckId, setStudyDeckId] = useState<string | null>(null);
  const [aiChatVisible, setAiChatVisible] = useState(false);
  const [aiChatFileId, setAiChatFileId] = useState('');
  const [aiChatPdfUrl, setAiChatPdfUrl] = useState('');
  const [aiChatPdfTitle, setAiChatPdfTitle] = useState('');
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerFileId, setViewerFileId] = useState('');
  const [viewerPdfUrl, setViewerPdfUrl] = useState('');
  const [viewerPdfTitle, setViewerPdfTitle] = useState('');
  const loadingRef = useRef(false);
  const [showSummary, setShowSummary] = useState(false);
  const [showExam, setShowExam] = useState(false);
  const [showPractice, setShowPractice] = useState(false);
  const [summaryContent, setSummaryContent] = useState('');
  const [resolvingContent, setResolvingContent] = useState(false);

  useEffect(() => {
    const loadLiked = async () => {
      try {
        const raw = await AsyncStorage.getItem('@guest_liked_notes');
        if (raw) setLikedIds(new Set(JSON.parse(raw)));
      } catch {}
    };
    loadLiked();
  }, []);

  const fetchNotes = useCallback(async (pageNum: number, replace = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const from = (pageNum - 1) * 20;
      const to = from + 19;
      const { data: fileRows, error } = await supabase
        .from('files')
        .select('id, title, description, extracted_text, created_at, unit_id, class_id, course_id, ownership_scope, category, file_url, tags')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false })
        .range(from, to);
      if (error) throw error;

      const unitIds = Array.from(new Set((fileRows || []).map((item: any) => item.unit_id).filter(Boolean)));
      const classIds = Array.from(new Set((fileRows || []).map((item: any) => item.class_id).filter(Boolean)));
      const courseIds = Array.from(new Set((fileRows || []).map((item: any) => item.course_id).filter(Boolean)));

      const [unitsResult, classesResult, coursesResult] = await Promise.all([
        unitIds.length
          ? supabase.from('units').select('id, name, code, period_id').in('id', unitIds)
          : Promise.resolve({ data: [] as any[], error: null }),
        classIds.length
          ? supabase.from('classes').select('id, name, course_name').in('id', classIds)
          : Promise.resolve({ data: [] as any[], error: null }),
        courseIds.length
          ? supabase.from('courses').select('id, name').in('id', courseIds)
          : Promise.resolve({ data: [] as any[], error: null }),
      ]);

      const unitMap = new Map((unitsResult.data || []).map((u: any) => [u.id, u]));
      const periodIds = Array.from(new Set((unitsResult.data || []).map((u: any) => u.period_id).filter(Boolean)));
      const periodsResult = periodIds.length
        ? await supabase.from('academic_periods').select('id, name, joining_year, semester').in('id', periodIds)
        : { data: [] as any[], error: null };
      const periodMap = new Map((periodsResult.data || []).map((p: any) => [p.id, p]));
      const classMap = new Map((classesResult.data || []).map((c: any) => [c.id, c]));
      const courseMap = new Map((coursesResult.data || []).map((c: any) => [c.id, c]));

      const mapped = (fileRows || []).map((item: any) => ({
        id: item.id,
        title: item.title,
        description: item.description || '',
        extractedText: item.extracted_text || '',
        downloadUrl: item.file_url || '',
        tags: Array.isArray(item.tags) ? item.tags.filter(Boolean) : [],
        category: item.category || 'NOTES',
        courseName: classMap.get(item.class_id)?.course_name
          || classMap.get(item.class_id)?.name
          || courseMap.get(item.course_id)?.name
          || 'General Studies',
        unitName: unitMap.get(item.unit_id)?.name || 'General Studies',
        unitCode: unitMap.get(item.unit_id)?.code || '',
        year: periodMap.get(unitMap.get(item.unit_id)?.period_id)?.joining_year
          ? `Year ${periodMap.get(unitMap.get(item.unit_id)?.period_id)?.joining_year}`
          : 'All years',
        period: periodMap.get(unitMap.get(item.unit_id)?.period_id)?.semester
          || periodMap.get(unitMap.get(item.unit_id)?.period_id)?.name
          || 'All periods',
      }));

      setNotes(prev => {
        if (replace) return mapped;
        const existingIds = new Set(prev.map(n => n.id));
        const unique = mapped.filter((n: any) => !existingIds.has(n.id));
        return [...prev, ...unique];
      });
      setHasMore((fileRows || []).length === 20);
    } catch (error) {
      console.error('[AllNotes] Load failed:', error);
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, []);

  useEffect(() => {
    fetchNotes(1, true);
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    setPage(1);
    setHasMore(true);
    await fetchNotes(1, true);
    setRefreshing(false);
  };

  const resolveNoteContent = async (note: any): Promise<string> => {
    if (note.extractedText && note.extractedText.trim().length >= 200) {
      return note.extractedText;
    }
    if (!note.downloadUrl) {
      Alert.alert('Cannot read file', 'This note has no downloadable file attached. Try opening it from the Study Hub instead.');
      return note.description || note.title || '';
    }
    setResolvingContent(true);
    try {
      const fileName = note.title.toLowerCase().endsWith('.pdf') ? note.title : `${note.title}.pdf`;
      const formData = new FormData();

      if (Platform.OS === 'web') {
        const fileRes = await fetch(note.downloadUrl);
        if (!fileRes.ok) {
          Alert.alert('Download failed', `Could not download the file (status ${fileRes.status}). The file URL may be private or blocked by CORS.`);
          return note.description || note.title || '';
        }
        const blob = await fileRes.blob();
        formData.append('file', blob, fileName);
      } else {
        const downloadRes = await FileSystem.downloadAsync(
          note.downloadUrl,
          `${FileSystem.cacheDirectory}${Date.now()}-${fileName}`,
        );
        if (downloadRes.status >= 400) {
          Alert.alert('Download failed', `Could not download the file (status ${downloadRes.status}).`);
          return note.description || note.title || '';
        }
        await appendFileToFormData(
          formData, 'file', downloadRes.uri, fileName,
          downloadRes.headers['content-type'] || 'application/pdf',
        );
      }

      const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) {
        let errMsg = `Extraction failed (status ${response.status})`;
        try { const errBody = await response.json(); errMsg = errBody?.error?.message || errBody?.message || errMsg; } catch {}
        Alert.alert('Could not read PDF', errMsg);
        return note.description || note.title || '';
      }
      const data = await response.json();
      const extracted = data.data?.extractedText || '';
      if (extracted.trim().length >= 200) return extracted;
      Alert.alert('No readable text', 'The PDF appears to contain no extractable text (it may be a scanned image). Text-based PDFs work best.');
      return note.description || note.title || '';
    } catch (e: any) {
      Alert.alert('Error reading file', e?.message || 'Could not extract text from the file.');
      return note.description || note.title || '';
    } finally {
      setResolvingContent(false);
    }
  };

  const handleStudyAction = async (mode: 'summary' | 'exam' | 'practice') => {
    if (!selectedNote) return;
    const content = await resolveNoteContent(selectedNote);
    setSummaryContent(content);
    if (mode === 'summary') setShowSummary(true);
    else if (mode === 'exam') setShowExam(true);
    else setShowPractice(true);
  };

  const handleLoadMore = () => {
    if (!hasMore || loading) return;
    const next = page + 1;
    setPage(next);
    fetchNotes(next);
  };

  const toggleLike = async (noteId: string) => {
    const next = new Set(likedIds);
    if (next.has(noteId)) next.delete(noteId);
    else next.add(noteId);
    setLikedIds(next);
    await AsyncStorage.setItem('@guest_liked_notes', JSON.stringify([...next]));
  };

  const [quizHistory, setQuizHistory] = useState<{ noteId: string; score: number; total: number; date: string }[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('@semestra_quiz_scores');
        if (raw) setQuizHistory(JSON.parse(raw));
      } catch {}
    })();
  }, []);

  const saveQuizScore = async (noteId: string, score: number, total: number) => {
    const entry = { noteId, score, total, date: new Date().toISOString() };
    const updated = [entry, ...quizHistory].slice(0, 50);
    setQuizHistory(updated);
    try { await AsyncStorage.setItem('@semestra_quiz_scores', JSON.stringify(updated)); } catch {}
  };

  const handleGradeCard = async (rating: ReviewRating) => {
    if (rating >= 2) setQuizScore(s => s + 1);

    // Use SM-2 algorithm via FlashcardService (same as Study Hub)
    const card = studyData[studyCurrent];
    if (studyDeckId && card?.id) {
      try {
        await FlashcardService.reviewCard(studyDeckId, card.id, rating);
      } catch (e) {
        console.warn('[AllNotes] SM-2 review failed:', e);
      }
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
      setStudyMode(null);
      setStudyDeckId(null);
    }
  };

  const handleGenerateStudy = async (mode: 'flashcards' | 'quiz') => {
    if (!selectedNote) return;
    setStudyMode(mode);
    setStudyLoading(true);
    setStudyError('');
    setStudyData([]);
    setStudyCurrent(0);
    setStudyRevealed(false);
    setQuizScore(0);
    setQuizAnswered(false);
    setMcqSelected(-1);
    setMcqLocked(false);
    setTypedAnswer('');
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
      const ctx = { title: selectedNote.title, content: selectedNote.description || 'No content available.', type: 'document' as 'document' };
      const memCtx = await getMemoryContext();
      const response = await queryVaultAI(prompt, ctx, [], selectedNote.id, {
        persona: memCtx.persona,
        memory: memCtx.memory,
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

        // Create a deck with SM-2 fields (same as Study Hub)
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

  const filteredNotes = notes.filter((note) => {
    const matchCategory = categoryFilter === 'all' || note.category === categoryFilter;
    const matchSearch = !searchQuery.trim() ||
      note.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      note.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCategory && matchSearch;
  });

  const renderCard = (note: any, index: number) => {
    const isLeft = index % 2 === 0;
    return (
      <TouchableOpacity
        key={`${note.id}_${index}`}
        style={[styles.gridCard, { width: CARD_WIDTH, marginLeft: isLeft ? 0 : CARD_GAP }]}
        activeOpacity={0.7}
        onPress={() => { setSelectedNote(note); setShowDetail(true); }}
      >
        <View style={[styles.gridAccent, { backgroundColor: CATEGORY_COLORS[note.category] || '#10b981' }]} />
        <View style={styles.gridCardBody}>
          <Text style={styles.gridUnitCode}>{note.unitCode || note.unitName}</Text>
          <Text style={styles.gridTitle} numberOfLines={3}>{note.title}</Text>
          {note.description ? (
            <Text style={styles.gridDesc} numberOfLines={2}>{note.description}</Text>
          ) : null}
          <View style={styles.gridFooter}>
            <View style={[styles.gridBadge, { backgroundColor: (CATEGORY_COLORS[note.category] || '#10b981') + '18' }]}>
              <Text style={[styles.gridBadgeText, { color: CATEGORY_COLORS[note.category] || '#10b981' }]}>{note.category}</Text>
            </View>
            <TouchableOpacity onPress={(e) => { e.stopPropagation(); toggleLike(note.id); }}>
              <Text style={[styles.gridHeart, likedIds.has(note.id) && styles.gridHeartActive]}>
                {likedIds.has(note.id) ? '♥' : '♡'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>All Notes</Text>
        <View style={{ width: 60 }} />
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search notes..."
          placeholderTextColor="#4a4a4a"
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {/* Category tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsRow} contentContainerStyle={styles.tabsContent}>
        {CATEGORY_TABS.map(tab => {
          const key = tab === 'All' ? 'all' : tab.toUpperCase().replace(' ', '_');
          const active = categoryFilter === key;
          return (
            <TouchableOpacity key={tab} style={[styles.tab, active && styles.tabActive]} onPress={() => setCategoryFilter(key)}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Grid */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.gridContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#10b981" colors={["#10b981"]} />}
        onScrollEndDrag={() => {
          if (hasMore && !loading) handleLoadMore();
        }}
      >
        <View style={styles.grid}>
          {filteredNotes.map((note, idx) => renderCard(note, idx))}
        </View>
        {loading && <ActivityIndicator size="small" color="#10b981" style={{ marginVertical: 20 }} />}
        {!hasMore && filteredNotes.length > 0 && (
          <Text style={styles.endText}>All caught up</Text>
        )}
        {filteredNotes.length === 0 && !loading && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No notes found</Text>
            <Text style={styles.emptyMeta}>
              {searchQuery.trim() ? 'Try different keywords.' : 'No public notes available yet.'}
            </Text>
          </View>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Note Detail Modal */}
      <Modal visible={showDetail} transparent animationType="slide" onRequestClose={() => { setShowDetail(false); setSelectedNote(null); setStudyMode(null); }}>
        <TouchableOpacity style={styles.detailOverlay} activeOpacity={1} onPress={() => { setShowDetail(false); setSelectedNote(null); setStudyMode(null); }}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={styles.detailCard}>
            <View style={styles.detailHandle} />
            {selectedNote && (
              <>
                <Text style={styles.detailCourse}>{selectedNote.courseName}</Text>
                <Text style={styles.detailTitle}>{selectedNote.title}</Text>
                <Text style={styles.detailMeta}>{selectedNote.unitName} • {selectedNote.year} • {selectedNote.period}</Text>
                {selectedNote.tags?.length > 0 && (
                  <View style={styles.detailTags}>
                    {selectedNote.tags.map((tag: string) => (
                      <View key={tag} style={styles.detailTag}>
                        <Text style={styles.detailTagText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {!studyMode ? (
                  <>
                    {selectedNote.description ? (
                      <ScrollView style={{ maxHeight: 240 }}>
                        <Text style={styles.detailDesc}>{selectedNote.description}</Text>
                      </ScrollView>
                    ) : (
                      <Text style={styles.detailDesc}>No description available for this note.</Text>
                    )}
                    {quizHistory.filter(h => h.noteId === selectedNote.id).length > 0 && (
                      <View style={{ marginBottom: 8 }}>
                        <Text style={{ color: '#6b7280', fontSize: 10, fontWeight: '700', marginBottom: 4 }}>PAST SCORES</Text>
                        {quizHistory.filter(h => h.noteId === selectedNote.id).slice(0, 3).map((h, i) => (
                          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                            <Text style={{ color: '#9ca3af', fontSize: 11 }}>{new Date(h.date).toLocaleDateString()}</Text>
                            <Text style={{ color: h.score / h.total >= 0.7 ? '#10b981' : '#f59e0b', fontSize: 11, fontWeight: '700' }}>{h.score}/{h.total} ({Math.round(h.score / h.total * 100)}%)</Text>
                          </View>
                        ))}
                      </View>
                    )}
                    <View style={styles.detailActions}>
                      <TouchableOpacity style={styles.detailActionBtn} onPress={() => handleStudyAction('summary')} disabled={resolvingContent}>
                        <Text style={{ fontSize: 16 }}>{resolvingContent ? '⏳' : '📝'}</Text>
                        <Text style={styles.detailActionText}>Summary</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.detailActionBtn} onPress={() => handleStudyAction('exam')} disabled={resolvingContent}>
                        <Text style={{ fontSize: 16 }}>🎓</Text>
                        <Text style={styles.detailActionText}>Exam</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.detailActionBtn} onPress={() => handleStudyAction('practice')} disabled={resolvingContent}>
                        <Text style={{ fontSize: 16 }}>🔢</Text>
                        <Text style={styles.detailActionText}>Practice</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.detailActions}>
                      <TouchableOpacity style={styles.detailActionBtn} onPress={() => handleGenerateStudy('flashcards')}>
                        <Text style={{ fontSize: 16 }}>🃏</Text>
                        <Text style={styles.detailActionText}>Flashcards</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.detailActionBtn} onPress={() => handleGenerateStudy('quiz')}>
                        <Text style={{ fontSize: 16 }}>✍️</Text>
                        <Text style={styles.detailActionText}>Quiz</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.detailActionBtn} onPress={() => {
                        setShowDetail(false);
                        setViewerFileId(selectedNote.id);
                        setViewerPdfUrl(selectedNote.downloadUrl);
                        setViewerPdfTitle(selectedNote.title);
                        setViewerVisible(true);
                      }}>
                        <Text style={{ fontSize: 16 }}>📄</Text>
                        <Text style={styles.detailActionText}>Open Notes</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                      <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => {
                        setShowDetail(false);
                        setAiChatFileId(selectedNote.id);
                        setAiChatPdfUrl(selectedNote.downloadUrl);
                        setAiChatPdfTitle(selectedNote.title);
                        setAiChatVisible(true);
                      }}>
                        <Text style={{ fontSize: 14 }}>✦</Text>
                        <Text style={styles.detailActionText}>AI Chat</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : studyLoading ? (
                  <View style={{ alignItems: 'center', paddingVertical: 24, gap: 10 }}>
                    <ActivityIndicator color="#10b981" size="large" />
                    <Text style={{ color: '#6b7280', fontSize: 13 }}>Generating {studyMode}...</Text>
                  </View>
                ) : studyError ? (
                  <View style={{ alignItems: 'center', paddingVertical: 16, gap: 8 }}>
                    <Text style={{ color: '#ef4444', fontSize: 13 }}>{studyError}</Text>
                    <TouchableOpacity onPress={() => setStudyMode(null)}>
                      <Text style={{ color: '#10b981', fontSize: 13 }}>Go back</Text>
                    </TouchableOpacity>
                  </View>
                ) : studyMode === 'flashcards' ? (
                  <View>
                    <ScrollView style={{ maxHeight: 200 }}>
                      <MarkdownText text={renderLatex(studyData[studyCurrent]?.front || '')} fontSize={14} color="#d1d5db" />
                    </ScrollView>

                    {/* MCQ Card */}
                    {studyData[studyCurrent]?.cardType === 'mcq' && studyData[studyCurrent]?.options && (
                      <View style={{ marginTop: 12, gap: 8 }}>
                        {studyData[studyCurrent].options.map((opt: string, i: number) => {
                          const isCorrect = i === studyData[studyCurrent].correctIndex;
                          const isSelected = i === mcqSelected;
                          return (
                            <TouchableOpacity
                              key={i}
                              style={[styles.quizOption, mcqLocked && isCorrect && { borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.1)' }, mcqLocked && isSelected && !isCorrect && { borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)' }]}
                              onPress={() => { if (!mcqLocked) { setMcqSelected(i); setMcqLocked(true); setStudyRevealed(true); } }}
                            >
                              <Text style={[styles.quizOptionText, mcqLocked && isCorrect && { color: '#10b981' }, mcqLocked && isSelected && !isCorrect && { color: '#ef4444' }]}>{String.fromCharCode(65 + i)}) {opt}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}

                    {/* Cloze Card */}
                    {studyData[studyCurrent]?.cardType === 'cloze' && studyData[studyCurrent]?.clozeText && (
                      <View style={{ marginTop: 12 }}>
                        <Text style={{ color: '#d1d5db', fontSize: 14, lineHeight: 22 }}>
                          {studyRevealed
                            ? studyData[studyCurrent].clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '$1')
                            : studyData[studyCurrent].clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '_____')}
                        </Text>
                      </View>
                    )}

                    {/* Type-the-Answer Card */}
                    {studyData[studyCurrent]?.cardType === 'type' && !studyRevealed && (
                      <View style={{ marginTop: 12, gap: 8 }}>
                        <TextInput
                          style={{ backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#ffffff' }}
                          placeholder="Type your answer..."
                          placeholderTextColor="#4a4a4a"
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

                    {/* Reveal answer for basic/cloze cards */}
                    {studyRevealed && (!studyData[studyCurrent]?.cardType || studyData[studyCurrent]?.cardType === 'basic' || studyData[studyCurrent]?.cardType === 'cloze' || studyData[studyCurrent]?.cardType === 'type') && (
                      <View style={{ backgroundColor: 'rgba(16,185,129,0.08)', borderRadius: 8, padding: 12, marginTop: 10 }}>
                        <Text style={{ color: '#10b981', fontSize: 11, fontWeight: '700', marginBottom: 4 }}>Answer</Text>
                        <MarkdownText text={renderLatex(studyData[studyCurrent]?.back || '')} fontSize={13} color="#c0c0c0" />
                      </View>
                    )}

                    {/* Graded Review Buttons (SM-2 intervals) */}
                    {studyRevealed ? (() => {
                      const card = studyData[studyCurrent];
                      const sm2 = card ? FlashcardService.sm2(card, 0) : null;
                      const sm2Hard = card ? FlashcardService.sm2(card, 1) : null;
                      const sm2Good = card ? FlashcardService.sm2(card, 2) : null;
                      const sm2Easy = card ? FlashcardService.sm2(card, 3) : null;
                      const fmt = (r: any) => r ? (r.interval < 1 ? '<1m' : r.interval === 1 ? '~1d' : `~${r.interval}d`) : '';
                      return (
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1, borderColor: 'rgba(239,68,68,0.3)', backgroundColor: 'rgba(239,68,68,0.12)' }]} onPress={() => handleGradeCard(0)}>
                            <Text style={[styles.detailActionText, { color: '#ef4444' }]}>Again</Text>
                            <Text style={{ color: '#4a4a4a', fontSize: 9 }}>{fmt(sm2)}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1, borderColor: 'rgba(245,158,11,0.3)', backgroundColor: 'rgba(245,158,11,0.12)' }]} onPress={() => handleGradeCard(1)}>
                            <Text style={[styles.detailActionText, { color: '#f59e0b' }]}>Hard</Text>
                            <Text style={{ color: '#4a4a4a', fontSize: 9 }}>{fmt(sm2Hard)}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => handleGradeCard(2)}>
                            <Text style={styles.detailActionText}>Good</Text>
                            <Text style={{ color: '#4a4a4a', fontSize: 9 }}>{fmt(sm2Good)}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1, borderColor: 'rgba(59,130,246,0.3)', backgroundColor: 'rgba(59,130,246,0.12)' }]} onPress={() => handleGradeCard(3)}>
                            <Text style={[styles.detailActionText, { color: '#3b82f6' }]}>Easy</Text>
                            <Text style={{ color: '#4a4a4a', fontSize: 9 }}>{fmt(sm2Easy)}</Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })() : (!studyData[studyCurrent]?.cardType || studyData[studyCurrent]?.cardType === 'basic' || studyData[studyCurrent]?.cardType === 'cloze') && (
                      <TouchableOpacity style={[styles.detailActionBtn, { marginTop: 12 }]} onPress={() => setStudyRevealed(true)}>
                        <Text style={styles.detailActionText}>Reveal Answer</Text>
                      </TouchableOpacity>
                    )}
                    <Text style={{ color: '#4a4a4a', fontSize: 11, textAlign: 'center', marginTop: 8 }}>{studyCurrent + 1} / {studyData.length}</Text>
                  </View>
                ) : (
                  <View>
                    <ScrollView style={{ maxHeight: 200 }}>
                      <MarkdownText text={renderLatex(studyData[studyCurrent]?.q || '')} fontSize={14} color="#d1d5db" />
                    </ScrollView>
                    {studyData[studyCurrent]?.options?.map((opt: string, i: number) => (
                      <TouchableOpacity
                        key={i}
                        style={[styles.quizOption, quizAnswered && i === studyData[studyCurrent].correct && styles.quizOptionCorrect, quizAnswered && i === selectedAnswer && i !== studyData[studyCurrent].correct && styles.quizOptionWrong]}
                        onPress={() => { if (!quizAnswered) { setSelectedAnswer(i); setQuizAnswered(true); if (i === studyData[studyCurrent].correct) setQuizScore(s => s + 1); } }}
                      >
                        <Text style={[styles.quizOptionText, quizAnswered && i === studyData[studyCurrent].correct && { color: '#10b981' }, quizAnswered && i === selectedAnswer && i !== studyData[studyCurrent].correct && { color: '#ef4444' }]}>{String.fromCharCode(65 + i)}) {renderLatex(opt)}</Text>
                      </TouchableOpacity>
                    ))}
                    {quizAnswered && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                        {studyCurrent < studyData.length - 1 ? (
                          <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => { setStudyCurrent(p => p + 1); setQuizAnswered(false); setSelectedAnswer(-1); }}>
                            <Text style={styles.detailActionText}>Next</Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={{ flex: 1, alignItems: 'center' }}>
                            <Text style={{ color: '#10b981', fontSize: 16, fontWeight: '800' }}>Score: {quizScore}/{studyData.length}</Text>
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                              <TouchableOpacity onPress={() => { saveQuizScore(selectedNote.id, quizScore, studyData.length); setStudyMode(null); }}>
                                <Text style={{ color: '#10b981', fontSize: 13 }}>Save & Close</Text>
                              </TouchableOpacity>
                              <TouchableOpacity onPress={() => { setStudyCurrent(0); setQuizScore(0); setQuizAnswered(false); setSelectedAnswer(-1); }}>
                                <Text style={{ color: '#6b7280', fontSize: 13 }}>Retry</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        )}
                      </View>
                    )}
                    <Text style={{ color: '#4a4a4a', fontSize: 11, textAlign: 'center', marginTop: 8 }}>{studyCurrent + 1} / {studyData.length}</Text>
                  </View>
                )}
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <VaultAIChatModal
        visible={aiChatVisible}
        onClose={() => setAiChatVisible(false)}
        fileId={aiChatFileId}
        pdfUrl={aiChatPdfUrl}
        pdfTitle={aiChatPdfTitle}
      />
      <VaultAIChatModal
        visible={viewerVisible}
        onClose={() => setViewerVisible(false)}
        fileId={viewerFileId}
        pdfUrl={viewerPdfUrl}
        pdfTitle={viewerPdfTitle}
        viewerOnly
      />

      {selectedNote && (
        <>
          <SummaryGenerator
            visible={showSummary}
            onClose={() => setShowSummary(false)}
            sourceId={selectedNote.id}
            sourceTitle={selectedNote.title}
            sourceContent={summaryContent}
          />
          <ExamSimulator
            visible={showExam}
            onClose={() => setShowExam(false)}
            sourceId={selectedNote.id}
            sourceTitle={selectedNote.title}
            sourceContent={summaryContent}
          />
          <PracticeSession
            visible={showPractice}
            onClose={() => setShowPractice(false)}
            sourceId={selectedNote.id}
            sourceTitle={selectedNote.title}
            sourceContent={summaryContent}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 50,
    paddingBottom: 12,
  },
  backBtn: { width: 60 },
  backText: { color: '#10b981', fontSize: 14, fontWeight: '600' },
  headerTitle: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  searchRow: { paddingHorizontal: 20, marginBottom: 10 },
  searchInput: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 13,
  },
  tabsRow: { marginBottom: 12, maxHeight: 44 },
  tabsContent: { paddingHorizontal: 20, gap: 8 },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  tabActive: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.35)',
  },
  tabText: { color: '#6a6a6a', fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#10b981' },
  scrollView: { flex: 1 },
  gridContainer: { paddingHorizontal: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  gridCard: {
    backgroundColor: '#080808',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1a1a1a',
    overflow: 'hidden',
    marginBottom: 10,
  },
  gridAccent: { height: 3, width: '100%' },
  gridCardBody: { padding: 10, minHeight: 130 },
  gridUnitCode: { color: '#4a4a4a', fontSize: 9, fontWeight: '700', letterSpacing: 0.5, marginBottom: 4 },
  gridTitle: { color: '#ffffff', fontSize: 12, fontWeight: '700', lineHeight: 17 },
  gridDesc: { color: '#6a6a6a', fontSize: 10, lineHeight: 14, marginTop: 4 },
  gridFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  gridBadge: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  gridBadgeText: { fontSize: 8, fontWeight: '700' },
  gridHeart: { fontSize: 14, color: '#4a4a4a' },
  gridHeartActive: { color: '#ef4444' },
  endText: { color: '#4a4a4a', fontSize: 12, textAlign: 'center', marginVertical: 20 },
  emptyState: { alignItems: 'center', marginTop: 60 },
  emptyTitle: { color: '#ffffff', fontSize: 16, fontWeight: '700', marginBottom: 6 },
  emptyMeta: { color: '#6a6a6a', fontSize: 13 },
  detailOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  detailCard: {
    backgroundColor: '#080808',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: '#1b1b1b',
    borderBottomWidth: 0,
    padding: 24,
    paddingBottom: 40,
    maxHeight: '80%',
  },
  detailHandle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  detailCourse: { color: '#10b981', fontSize: 10, fontWeight: '800', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 6 },
  detailTitle: { color: '#ffffff', fontSize: 20, fontWeight: '800', marginBottom: 6 },
  detailMeta: { color: '#6a6a6a', fontSize: 12, marginBottom: 16 },
  detailDesc: { color: '#c0c0c0', fontSize: 14, lineHeight: 22, marginBottom: 16 },
  detailTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  detailTag: { backgroundColor: 'rgba(16,185,129,0.1)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  detailTagText: { color: '#10b981', fontSize: 11, fontWeight: '600' },
  detailActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  detailActionBtn: {
    flex: 1,
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    paddingVertical: 14,
    alignItems: 'center',
  },
  detailActionText: { color: '#10b981', fontSize: 13, fontWeight: '700' },
  quizOption: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 8,
  },
  quizOptionCorrect: {
    borderColor: 'rgba(16,185,129,0.5)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  quizOptionWrong: {
    borderColor: 'rgba(239,68,68,0.5)',
    backgroundColor: 'rgba(239,68,68,0.08)',
  },
  quizOptionText: { color: '#c0c0c0', fontSize: 13, lineHeight: 18 },
});

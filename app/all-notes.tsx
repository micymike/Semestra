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
  const [aiChatVisible, setAiChatVisible] = useState(false);
  const [aiChatFileId, setAiChatFileId] = useState('');
  const [aiChatPdfUrl, setAiChatPdfUrl] = useState('');
  const [aiChatPdfTitle, setAiChatPdfTitle] = useState('');
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerFileId, setViewerFileId] = useState('');
  const [viewerPdfUrl, setViewerPdfUrl] = useState('');
  const [viewerPdfTitle, setViewerPdfTitle] = useState('');
  const loadingRef = useRef(false);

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
        .select('id, title, description, created_at, unit_id, class_id, course_id, ownership_scope, category, file_url, tags')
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
    try {
      const prompt = mode === 'flashcards'
        ? `Generate 5 flashcards from this note. Format each flashcard as:\nQ: [question]\nA: [answer]\n\nSeparate each flashcard with a blank line. Keep questions clear and answers concise.`
        : `Generate 5 multiple-choice quiz questions from this note. Format each as:\nQ: [question]\nA) [option]\nB) [option]\nC) [option]\nD) [option]\nCorrect: [letter A/B/C/D]\n\nSeparate each question with a blank line.`;
      const ctx = { title: selectedNote.title, content: selectedNote.description || 'No content available.', type: 'document' as 'document' };
      const memCtx = await getMemoryContext();
      const response = await queryVaultAI(prompt, ctx, [], selectedNote.id, {
        persona: memCtx.persona,
        memory: memCtx.memory,
      });
      if (mode === 'flashcards') {
        const qaRegex = /(?:Q|Question)\s*\d*\s*:\s*([\s\S]*?)\s*(?:A|Answer)\s*\d*\s*:\s*([\s\S]*?)(?=\s*(?:-{2,}\s*)?(?:Q|Question)\s*\d*\s*:|$)/gi;
        const cards = Array.from(response.matchAll(qaRegex))
          .map((m) => ({ q: m[1].trim(), a: m[2].trim() }))
          .filter((c) => c.q && c.a);
        if (cards.length === 0) throw new Error('Could not parse flashcards from response');
        setStudyData(cards);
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
                      <MarkdownText text={renderLatex(studyData[studyCurrent]?.q || '')} fontSize={14} color="#d1d5db" />
                    </ScrollView>
                    {studyRevealed ? (
                      <View>
                        <View style={{ backgroundColor: 'rgba(16,185,129,0.08)', borderRadius: 8, padding: 12, marginTop: 10 }}>
                          <Text style={{ color: '#10b981', fontSize: 11, fontWeight: '700', marginBottom: 4 }}>Answer</Text>
                          <MarkdownText text={renderLatex(studyData[studyCurrent]?.a || '')} fontSize={13} color="#c0c0c0" />
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                          {studyCurrent < studyData.length - 1 ? (
                            <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => { setStudyCurrent(p => p + 1); setStudyRevealed(false); }}>
                              <Text style={styles.detailActionText}>Next</Text>
                            </TouchableOpacity>
                          ) : (
                            <TouchableOpacity style={[styles.detailActionBtn, { flex: 1 }]} onPress={() => setStudyMode(null)}>
                              <Text style={styles.detailActionText}>Done</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    ) : (
                      <TouchableOpacity style={[styles.detailActionBtn, { marginTop: 12 }]} onPress={() => setStudyRevealed(true)}>
                        <Text style={styles.detailActionText}>Reveal</Text>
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
                            <TouchableOpacity onPress={() => setStudyMode(null)} style={{ marginTop: 8 }}>
                              <Text style={{ color: '#10b981', fontSize: 13 }}>Done</Text>
                            </TouchableOpacity>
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

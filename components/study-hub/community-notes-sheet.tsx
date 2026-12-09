/**
 * CommunityNotesSheet — the returned Community Notes section.
 *
 * Mirrors the My Notes detail exactly: tapping a note opens its detail with
 * Summary / Exam / Practice / Flashcards / Quiz / Open Notes / AI Chat —
 * same generators, same engine, same order. (No Delete: it isn't their note.)
 * Files with no stored text go through the pickers' download + extract-text
 * pipeline first, just like everywhere else.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { supabase } from '@/lib/supabase-client';
import { Alert } from '@/lib/alert';
import { BACKEND_URL } from '@/lib/api-config';
import { appendFileToFormData } from '@/lib/form-data-file';
import { queryVaultAI } from '@/lib/vault-ai-service-streaming';
import { getMemoryContext } from '@/lib/ai-memory-import';
import { FlashcardService } from '@/lib/flashcard-service';
import { MarkdownText } from '@/components/markdown-text';
import { SummaryGenerator } from '@/components/summary/summary-generator';
import { PracticeSession } from '@/components/practice/practice-session';
import { ExamSimulatorLauncher } from '@/components/exam/exam-simulator';
import { VaultAIChatModal } from '@/components/tabs/vault-ai-chat-modal';

const MIN_READABLE_DOCUMENT_CHARS = 80;

interface CommunityFile {
  id: string;
  title: string;
  content: string;
  category: string;
  fileUrl?: string;
}

interface QuizQ {
  q: string;
  options: string[];
  correct: number;
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

export function CommunityNotesSheet({ visible, onClose }: Props) {
  const { palette, isDark } = useTheme();
  const { user } = useAuth();
  const isGuest = !user;
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<CommunityFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [selected, setSelected] = useState<CommunityFile | null>(null);

  // Generator visibility (mirrors notes-organizer).
  const [showSummary, setShowSummary] = useState(false);
  const [showExam, setShowExam] = useState(false);
  const [showPractice, setShowPractice] = useState(false);
  const [aiChatVisible, setAiChatVisible] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);

  // Inline flashcards/quiz engine state (same prompts + parsers as My Notes).
  const [studyLoading, setStudyLoading] = useState(false);
  const [studyError, setStudyError] = useState('');
  const [quizQs, setQuizQs] = useState<QuizQ[] | null>(null);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizPicked, setQuizPicked] = useState(-1);
  const [quizLocked, setQuizLocked] = useState(false);
  const [quizScore, setQuizScore] = useState(0);

  useEffect(() => {
    if (!visible) { resetDetail(); return; }
    resetDetail();
    setQuery('');
    if (isGuest) return;
    let live = true;
    setLoading(true);
    (async () => {
      try {
        const { data, error } = await supabase
          .from('files')
          .select('id, title, description, category, file_url')
          .eq('ownership_scope', 'community')
          .neq('category', 'OTHER')
          .not('category', 'is', null)
          .order('created_at', { ascending: false })
          .limit(50);
        if (!live) return;
        if (error) throw error;
        setFiles((data || []).map((item: any) => ({
          id: String(item.id),
          title: item.title || 'Untitled',
          content: item.description || item.title || '',
          category: item.category || 'Semestra',
          fileUrl: item.file_url || undefined,
        })));
      } catch {
        if (live) Alert.alert('Error', 'Failed to load community notes.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [visible, isGuest]);

  const resetDetail = () => {
    setSelected(null);
    setShowSummary(false);
    setShowExam(false);
    setShowPractice(false);
    setAiChatVisible(false);
    setViewerVisible(false);
    setStudyLoading(false);
    setStudyError('');
    setQuizQs(null);
    setQuizIdx(0);
    setQuizPicked(-1);
    setQuizLocked(false);
    setQuizScore(0);
  };

  const q = query.trim().toLowerCase();
  const filtered = q
    ? files.filter((f) => f.title.toLowerCase().includes(q) || f.category.toLowerCase().includes(q))
    : files;

  /** Same pipeline as the pickers: stored text wins, else download + extract. */
  const ensureContent = async (file: CommunityFile): Promise<CommunityFile | null> => {
    if (file.content.trim().length >= MIN_READABLE_DOCUMENT_CHARS) return file;
    if (!file.fileUrl) {
      Alert.alert('Not enough text', 'This note has no readable text yet. Try another one.');
      return null;
    }
    setPreparing(true);
    try {
      const isDocx = file.title.toLowerCase().endsWith('.docx');
      const fileName = file.title.toLowerCase().endsWith('.pdf') || isDocx
        ? file.title
        : `${file.title}.${isDocx ? 'docx' : 'pdf'}`;
      const downloadRes = await (FileSystem as any).downloadAsync(
        file.fileUrl,
        `${(FileSystem as any).cacheDirectory}${Date.now()}-${fileName}`,
      );
      if (downloadRes.status >= 400) throw new Error(`Download failed (${downloadRes.status})`);
      const formData = new FormData();
      await appendFileToFormData(
        formData,
        'file',
        downloadRes.uri,
        fileName,
        isDocx
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf',
      );
      const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, { method: 'POST', body: formData });
      if (!response.ok) throw new Error('Extraction failed');
      const data = await response.json();
      const extracted = data?.data?.extractedText || '';
      if (extracted.trim().length < MIN_READABLE_DOCUMENT_CHARS) throw new Error('Too short');
      return { ...file, content: extracted };
    } catch {
      Alert.alert('Not enough text', 'This note has no readable text yet. Try another one.');
      return null;
    } finally {
      setPreparing(false);
    }
  };

  /** Inline study engine — same prompts + parsers as notes-organizer. */
  const handleGenerateStudy = async (mode: 'flashcards' | 'quiz', file: CommunityFile) => {
    const ready = await ensureContent(file);
    if (!ready) return;
    setSelected(ready);
    setStudyLoading(true);
    setStudyError('');
    setQuizQs(null);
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
      const memCtx = await getMemoryContext();
      const response = await queryVaultAI(
        prompt,
        { title: ready.title, content: ready.content, type: 'document' as 'document' },
        [],
        ready.id,
        {
          persona: memCtx.persona,
          memory: memCtx.memory,
          customInstructions: memCtx.customInstructions,
        },
      );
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
          tags: [ready.title],
        }));
        await FlashcardService.saveDeck({
          id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: `${ready.title} - Study`,
          description: `Generated from: ${ready.title}`,
          cards: deckCards,
          createdAt: new Date().toISOString(),
          totalReviews: 0,
          averageScore: 0,
        });
        handleClose();
        router.push('/flashcards');
      } else {
        const quizRegex = /(?:Q|Question)\s*\d*\s*:\s*([\s\S]*?)\s*A\)\s*([\s\S]*?)\s*B\)\s*([\s\S]*?)\s*C\)\s*([\s\S]*?)\s*D\)\s*([\s\S]*?)\s*Correct\s*:\s*([A-D])/gi;
        const questions: QuizQ[] = Array.from(response.matchAll(quizRegex))
          .map((m) => ({
            q: m[1].trim(),
            options: [m[2], m[3], m[4], m[5]].map((o) => o.trim()),
            correct: 'ABCD'.indexOf(m[6].toUpperCase()),
          }))
          .filter((question) => question.q && question.options.every(Boolean) && question.correct >= 0);
        if (questions.length === 0) throw new Error('Could not parse quiz from response');
        setQuizQs(questions);
        setQuizIdx(0);
        setQuizPicked(-1);
        setQuizLocked(false);
        setQuizScore(0);
      }
    } catch (err: any) {
      setStudyError(err?.message || 'Failed to generate study content');
    } finally {
      setStudyLoading(false);
    }
  };

  const openFile = () => {
    if (selected) setViewerVisible(true);
  };

  const handleClose = () => {
    resetDetail();
    onClose();
  };

  const generatorsOpen = showSummary || showExam || showPractice || aiChatVisible || viewerVisible;
  const sheetVisible = visible && !generatorsOpen;
  const busy = preparing || studyLoading;
  const detailBtn = [styles.detailActionBtn, { borderColor: palette.border, backgroundColor: palette.bg }];

  return (
    <>
      <Modal transparent visible={sheetVisible} animationType="fade" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: palette.text }]}>
                  {!selected ? 'Community Notes' : quizQs ? 'Quiz' : 'Community Note'}
                </Text>
                <Text style={[styles.subtitle, { color: palette.muted }]} numberOfLines={2}>
                  {!selected ? 'Shared notes & past papers' : selected.title}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  if (quizQs) { setQuizQs(null); return; }
                  if (selected) { setSelected(null); return; }
                  handleClose();
                }}
                hitSlop={10}
                accessibilityLabel={selected ? 'Back' : 'Close community notes'}
              >
                <IconSymbol
                  name={selected ? 'chevron.left.circle.fill' : 'xmark.circle.fill'}
                  size={22}
                  color={palette.muted}
                />
              </TouchableOpacity>
            </View>

            {isGuest ? (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyTitle, { color: palette.text }]}>Sign in to browse</Text>
                <Text style={[styles.emptySub, { color: palette.muted }]}>Community notes need an account.</Text>
              </View>
            ) : !selected ? (
              <>
                <View style={[styles.searchRow, { backgroundColor: palette.bg, borderColor: palette.border }]}>
                  <IconSymbol name="magnifyingglass" size={14} color={palette.muted} />
                  <TextInput
                    style={[styles.searchInput, { color: palette.text }]}
                    placeholder="Search community notes…"
                    placeholderTextColor={palette.muted}
                    value={query}
                    onChangeText={setQuery}
                    returnKeyType="search"
                  />
                  {query.length > 0 ? (
                    <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                      <IconSymbol name="xmark.circle.fill" size={14} color={palette.muted} />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {loading ? (
                  <View style={styles.emptyState}>
                    <ActivityIndicator size="large" color="#0F766E" />
                    <Text style={[styles.emptySub, { color: palette.muted }]}>Loading…</Text>
                  </View>
                ) : filtered.length === 0 ? (
                  <View style={styles.emptyState}>
                    <IconSymbol name="doc.text.fill" size={36} color={palette.muted} />
                    <Text style={[styles.emptyTitle, { color: palette.text }]}>No notes found</Text>
                    <Text style={[styles.emptySub, { color: palette.muted }]}>
                      {files.length === 0 ? 'Nothing shared yet — be the first from My Notes.' : 'Try a different search.'}
                    </Text>
                  </View>
                ) : (
                  <FlatList
                    data={filtered}
                    keyExtractor={(f) => f.id}
                    style={{ maxHeight: 420 }}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
                    renderItem={({ item }) => (
                      <TouchableOpacity
                        style={[styles.row, { backgroundColor: palette.bg, borderColor: palette.border }]}
                        onPress={() => setSelected(item)}
                        activeOpacity={0.7}
                      >
                        <IconSymbol name="doc.text.fill" size={16} color={isDark ? palette.primary : '#0F766E'} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>{item.title}</Text>
                          <Text style={[styles.rowMeta, { color: palette.muted }]} numberOfLines={1}>{item.category}</Text>
                        </View>
                        <IconSymbol name="chevron.right" size={14} color={palette.muted} />
                      </TouchableOpacity>
                    )}
                  />
                )}
              </>
            ) : studyLoading ? (
              <View style={styles.emptyState}>
                <ActivityIndicator color="#0F766E" size="large" />
                <Text style={[styles.emptySub, { color: palette.muted }]}>Generating…</Text>
              </View>
            ) : studyError ? (
              <View style={styles.emptyState}>
                <Text style={{ color: '#ef4444', fontSize: 13 }}>{studyError}</Text>
                <TouchableOpacity onPress={() => { setStudyError(''); }}>
                  <Text style={{ color: '#0F766E', fontSize: 13 }}>Go back</Text>
                </TouchableOpacity>
              </View>
            ) : quizQs ? (
              <QuizPlayer
                qs={quizQs}
                idx={quizIdx}
                picked={quizPicked}
                locked={quizLocked}
                score={quizScore}
                palette={palette}
                onPick={(i) => {
                  if (quizLocked) return;
                  setQuizPicked(i);
                  setQuizLocked(true);
                  if (i === quizQs[quizIdx].correct) setQuizScore((s) => s + 1);
                }}
                onNext={() => {
                  if (quizIdx + 1 >= quizQs.length) {
                    setQuizQs(null);
                    return;
                  }
                  setQuizIdx((v) => v + 1);
                  setQuizPicked(-1);
                  setQuizLocked(false);
                }}
                onExit={() => setQuizQs(null)}
              />
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity style={[detailBtn, { flex: 1 }]} onPress={() => setShowSummary(true)} disabled={busy}>
                    <IconSymbol name="doc.text.fill" size={16} color="#0F766E" />
                    <Text style={styles.detailActionText}>Summary</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[detailBtn, { flex: 1 }]} onPress={() => setShowExam(true)} disabled={busy}>
                    <IconSymbol name="graduationcap.fill" size={16} color="#0F766E" />
                    <Text style={styles.detailActionText}>Exam</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[detailBtn, { flex: 1 }]} onPress={() => setShowPractice(true)} disabled={busy}>
                    <IconSymbol name="book.fill" size={16} color="#0F766E" />
                    <Text style={styles.detailActionText}>Practice</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity style={[detailBtn, { flex: 1 }]} onPress={() => selected && handleGenerateStudy('flashcards', selected)} disabled={busy}>
                    <IconSymbol name="rectangle.stack.fill" size={16} color="#0F766E" />
                    <Text style={styles.detailActionText}>Flashcards</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[detailBtn, { flex: 1 }]} onPress={() => selected && handleGenerateStudy('quiz', selected)} disabled={busy}>
                    <IconSymbol name="checklist" size={16} color="#0F766E" />
                    <Text style={styles.detailActionText}>Quiz</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open community note" style={[detailBtn, { flex: 1 }]} onPress={openFile} disabled={busy}>
                    <IconSymbol name="doc.fill" size={16} color="#0F766E" />
                    <Text style={styles.detailActionText}>Open Notes</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity style={[detailBtn, { flex: 1 }]} onPress={() => setAiChatVisible(true)} disabled={busy}>
                    <IconSymbol name="sparkles" size={16} color="#0F766E" />
                    <Text style={styles.detailActionText}>AI Chat</Text>
                  </TouchableOpacity>
                </View>
                {busy ? (
                  <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                    <ActivityIndicator size="small" color="#0F766E" />
                  </View>
                ) : null}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {selected && (
        <>
          <SummaryGenerator
            visible={showSummary}
            onClose={() => setShowSummary(false)}
            sourceId={selected.id}
            sourceTitle={selected.title}
            sourceContent={selected.content}
          />
          <ExamSimulatorLauncher
            visible={showExam}
            onClose={() => { setShowExam(false); }}
            sourceId={selected.id}
            sourceTitle={selected.title}
            sourceContent={selected.content}
          />
          <PracticeSession
            visible={showPractice}
            onClose={() => setShowPractice(false)}
            sourceId={selected.id}
            sourceTitle={selected.title}
            sourceContent={selected.content}
          />
          <VaultAIChatModal
            visible={visible && aiChatVisible}
            onClose={() => setAiChatVisible(false)}
            fileId={selected.id}
            pdfUrl={selected.fileUrl}
            pdfTitle={selected.title}
            fallbackContent={selected.content}
          />
          <VaultAIChatModal
            visible={visible && viewerVisible}
            onClose={() => setViewerVisible(false)}
            fileId={selected.id}
            pdfUrl={selected.fileUrl}
            pdfTitle={selected.title}
            fallbackContent={selected.content}
            viewerOnly
          />
        </>
      )}
    </>
  );
}

/** Compact scored MCQ player for community Quiz (same shape as My Notes). */
function QuizPlayer({ qs, idx, picked, locked, score, palette, onPick, onNext, onExit }: {
  qs: QuizQ[];
  idx: number;
  picked: number;
  locked: boolean;
  score: number;
  palette: any;
  onPick: (i: number) => void;
  onNext: () => void;
  onExit: () => void;
}) {
  const done = idx >= qs.length;
  const current = qs[Math.min(idx, qs.length - 1)];
  return (
    <View style={{ gap: 10, paddingBottom: 8 }}>
      {!done ? (
        <>
          <Text style={{ color: palette.muted, fontSize: 11, textAlign: 'center' }}>
            {idx + 1} / {qs.length} • Score {score}
          </Text>
          <MarkdownText text={current.q} fontSize={14} color={palette.text} />
          <View style={{ gap: 8, marginTop: 4 }}>
            {current.options.map((opt, i) => {
              const isCorrect = i === current.correct;
              const isSelected = i === picked;
              return (
                <TouchableOpacity
                  key={i}
                  style={[styles.quizOption,
                    { borderColor: palette.border, backgroundColor: palette.bg },
                    locked && isCorrect && { borderColor: '#14B8A6', backgroundColor: 'rgba(20,184,166,0.1)' },
                    locked && isSelected && !isCorrect && { borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)' },
                  ]}
                  onPress={() => onPick(i)}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: palette.text, fontSize: 13 }}>
                    {String.fromCharCode(65 + i)}) {opt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {locked ? (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <TouchableOpacity
                style={[styles.detailActionBtn, { flex: 1, borderColor: palette.border, backgroundColor: palette.bg }]}
                onPress={onExit}
              >
                <Text style={styles.detailActionText}>Exit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.detailActionBtn, { flex: 1, borderColor: palette.tintBorder }]}
                onPress={onNext}
              >
                <Text style={styles.detailActionText}>{idx + 1 >= qs.length ? 'Finish' : 'Next'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  sheet: { width: '92%', maxHeight: '80%', borderRadius: 16, borderWidth: 1, padding: 16 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '800' },
  subtitle: { fontSize: 12, marginTop: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 12 },
  searchInput: { flex: 1, fontSize: 14 },
  emptyState: { alignItems: 'center', paddingVertical: 28, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowMeta: { fontSize: 11, marginTop: 1 },
  detailActionBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 8,
  },
  detailActionText: { fontSize: 12.5, fontWeight: '700', color: '#0F766E' },
  quizOption: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
});

export default CommunityNotesSheet;

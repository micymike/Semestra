import { useAuth } from '@/contexts/auth-context';
import { QuizGeneratorService, Quiz, QuizQuestion, QuizAttempt } from '@/lib/quiz-generator-service';
import { queryVaultAI } from '@/lib/vault-ai-service-streaming';
import { LinearGradient } from 'expo-linear-gradient';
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

export function QuizStudio({ subscriptionTier, isGuest }: SectionProps) {
  const canGenerate = subscriptionTier === 'go' || subscriptionTier === 'premium';
  const { user } = useAuth();

  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [createModal, setCreateModal] = useState(false);
  const [quizTitle, setQuizTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [generating, setGenerating] = useState(false);

  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizResult, setQuizResult] = useState<any>(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [showResults, setShowResults] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const q = await QuizGeneratorService.getQuizzes();
    setQuizzes(q);
    const a = await QuizGeneratorService.getAttempts();
    setAttempts(a);
  };

  const handleGenerate = async () => {
    if (!quizTitle.trim() || !noteContent.trim()) return;
    if (!canGenerate) {
      Alert.alert('Upgrade Required', 'Quiz generation is available for GO and Premium users.');
      return;
    }
    setGenerating(true);
    try {
      const ctx = {
        title: quizTitle,
        content: noteContent,
        type: 'document' as const,
      };
      const prompt = `Generate 20 exam-quality questions from this study material. Include a mix of:
1. Multiple choice questions (4 options each, A/B/C/D)
2. Short answer questions
3. True/false questions

Format each question as:
TYPE: [multiple_choice|short_answer|true_false]
Q: [question text]
${'A) [option1]\nB) [option2]\nC) [option3]\nD) [option4]'}
Correct: [answer]

Separate each question with "---"`;

      const response = await queryVaultAI(prompt, ctx, [], 'quiz-gen');
      const questions = parseAIResponse(response);

      if (questions.length < 5) {
        const fallback = await QuizGeneratorService.generateFromText(noteContent, quizTitle, 'medium', 20);
        const quiz = await QuizGeneratorService.createQuizFromNote(quizTitle, noteContent);
        setQuizzes((prev) => [...prev, quiz]);
        Alert.alert('Quiz Created', `"${quiz.title}" with ${quiz.questions.length} questions.`);
        setCreateModal(false);
        setQuizTitle('');
        setNoteContent('');
        setGenerating(false);
        return;
      }

      const quiz: Quiz = {
        id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: `${quizTitle} - Quiz`,
        description: `AI-generated quiz from: ${quizTitle}`,
        sourceNoteTitle: quizTitle,
        questions,
        totalPoints: questions.reduce((s, q) => s + q.points, 0),
        timeLimit: 30,
        createdAt: new Date().toISOString(),
        difficulty: 'medium',
      };
      await QuizGeneratorService.saveQuiz(quiz);
      setQuizzes((prev) => [...prev, quiz]);
      setCreateModal(false);
      setQuizTitle('');
      setNoteContent('');
      Alert.alert('Quiz Created', `"${quiz.title}" with ${quiz.questions.length} AI-generated questions.`);
    } catch (e) {
      console.error('[QuizStudio] Generate failed:', e);
      try {
        const fallback = await QuizGeneratorService.createQuizFromNote(quizTitle, noteContent);
        setQuizzes((prev) => [...prev, fallback]);
        Alert.alert('Quiz Created (Basic)', `"${fallback.title}" with ${fallback.questions.length} questions (AI unavailable, used text extraction).`);
        setCreateModal(false);
        setQuizTitle('');
        setNoteContent('');
      } catch (f) {
        Alert.alert('Error', 'Failed to generate quiz. Please try again.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const parseAIResponse = (text: string): QuizQuestion[] => {
    const questions: QuizQuestion[] = [];
    const blocks = text.split('---').filter((b) => b.trim());
    for (const block of blocks) {
      try {
        const typeMatch = block.match(/TYPE:\s*(\w+)/i);
        const qMatch = block.match(/Q:\s*(.+)/i);
        const options = Array.from(block.matchAll(/[A-D]\)\s*(.+)/g)).map((m) => m[1].trim());
        const correctMatch = block.match(/Correct:\s*(.+)/i);
        if (!qMatch) continue;

        let type: 'multiple_choice' | 'short_answer' | 'true_false' = 'multiple_choice';
        if (typeMatch) {
          const t = typeMatch[1].toLowerCase();
          if (t.includes('short')) type = 'short_answer';
          else if (t.includes('true') || t.includes('false')) type = 'true_false';
        }

        const correctAnswer = correctMatch ? correctMatch[1].trim() : '';
        const difficulty = block.includes('hard') ? 'hard' : block.includes('easy') ? 'easy' : 'medium';

        questions.push({
          id: `ai-q-${Date.now()}-${questions.length}`,
          question: qMatch[1].trim(),
          type,
          options: options.length > 0 ? options : undefined,
          correctAnswer,
          difficulty,
          points: difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3,
        });
      } catch {}
    }
    return questions;
  };

  const handleStartQuiz = (quiz: Quiz) => {
    setActiveQuiz(quiz);
    setAnswers({});
    setQuizSubmitted(false);
    setQuizResult(null);
    setCurrentQ(0);
    setShowResults(false);
  };

  const handleSubmitAnswer = (questionId: string, answer: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    const result = await QuizGeneratorService.gradeQuiz(activeQuiz, answers);
    setQuizResult(result);
    setQuizSubmitted(true);

    const attempt: QuizAttempt = {
      id: `attempt-${Date.now()}`,
      quizId: activeQuiz.id,
      startTime: new Date(Date.now() - 60000).toISOString(),
      endTime: new Date().toISOString(),
      answers,
      score: result.score,
      totalPoints: result.totalPoints,
      percentage: result.percentage,
      timeSpent: 60,
    };
    await QuizGeneratorService.saveAttempt(attempt);
    await loadData();
  };

  const attemptsForQuiz = (quizId: string) => attempts.filter((a) => a.quizId === quizId);
  const bestScore = (quizId: string) => {
    const a = attemptsForQuiz(quizId);
    return a.length > 0 ? Math.max(...a.map((at) => at.percentage)) : 0;
  };

  return (
    <View style={styles.container}>
      {/* Hero section for non-GO users */}
      {!canGenerate && (
        <View style={styles.heroCard}>
          <Text style={styles.heroIcon}>✍️</Text>
          <Text style={styles.heroTitle}>AI Quiz Generator</Text>
          <Text style={styles.heroText}>
            Generate 20 exam-quality questions from your notes with AI. Available for GO and Premium users.
          </Text>
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>GO & PREMIUM FEATURE</Text>
          </View>
        </View>
      )}

      {canGenerate && (
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Quiz Generator</Text>
            <Text style={styles.headerSub}>{quizzes.length} quizzes created</Text>
          </View>
          <TouchableOpacity style={styles.createBtn} onPress={() => setCreateModal(true)}>
            <Text style={styles.createBtnText}>+ Generate</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView style={styles.quizList} showsVerticalScrollIndicator={false}>
        {quizzes.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>📝</Text>
            <Text style={styles.emptyTitle}>No quizzes yet</Text>
            <Text style={styles.emptySub}>
              {canGenerate
                ? 'Generate a quiz from your notes to test your knowledge'
                : 'Upgrade to GO or Premium to generate AI quizzes'}
            </Text>
            {canGenerate && (
              <TouchableOpacity style={styles.emptyBtn} onPress={() => setCreateModal(true)}>
                <Text style={styles.emptyBtnText}>Generate your first quiz</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          quizzes.map((quiz) => {
            const best = bestScore(quiz.id);
            return (
              <FadeIn key={quiz.id}>
                <View style={styles.quizCard}>
                  <View style={styles.quizTop}>
                    <Text style={styles.quizTitle}>{quiz.title}</Text>
                    <Text style={styles.quizCount}>{quiz.questions.length} Qs</Text>
                  </View>
                  <Text style={styles.quizDesc}>{quiz.description}</Text>
                  <View style={styles.quizMeta}>
                    <Text style={styles.quizMetaText}>{quiz.timeLimit} min</Text>
                    <Text style={styles.quizMetaText}>{quiz.totalPoints} pts</Text>
                    {best > 0 && <Text style={styles.quizBest}>Best: {best}%</Text>}
                    <Text style={styles.quizMetaText}>
                      {attemptsForQuiz(quiz.id).length} attempt{attemptsForQuiz(quiz.id).length !== 1 ? 's' : ''}
                    </Text>
                  </View>
                  <TouchableOpacity style={styles.startBtn} onPress={() => handleStartQuiz(quiz)}>
                    <Text style={styles.startBtnText}>{attemptsForQuiz(quiz.id).length > 0 ? 'Retake Quiz →' : 'Start Quiz →'}</Text>
                  </TouchableOpacity>
                </View>
              </FadeIn>
            );
          })
        )}
      </ScrollView>

      {/* Create/Generate Modal */}
      <Modal transparent visible={createModal} animationType="slide" onRequestClose={() => setCreateModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Generate Quiz</Text>
            <Text style={styles.modalSub}>Paste your notes or study material to generate 20 exam-quality questions using AI</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Quiz title"
              placeholderTextColor="#4a4a4a"
              value={quizTitle}
              onChangeText={setQuizTitle}
            />
            <TextInput
              style={[styles.modalInput, styles.modalBodyInput]}
              placeholder="Paste your study notes here..."
              placeholderTextColor="#4a4a4a"
              value={noteContent}
              onChangeText={setNoteContent}
              multiline
            />
            <TouchableOpacity
              style={[styles.generateBtn, (!quizTitle.trim() || !noteContent.trim() || generating) && { opacity: 0.5 }]}
              onPress={handleGenerate}
              disabled={!quizTitle.trim() || !noteContent.trim() || generating}
            >
              <Text style={styles.generateBtnText}>
                {generating ? 'Generating 20 Questions...' : 'Generate Quiz'}
              </Text>
            </TouchableOpacity>
            {generating && (
              <View style={{ alignItems: 'center', marginTop: 8 }}>
                <ActivityIndicator size="small" color="#10b981" />
              </View>
            )}
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setCreateModal(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Quiz Taking Modal */}
      <Modal transparent visible={!!activeQuiz && !showResults} animationType="slide" onRequestClose={() => setActiveQuiz(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.modalHandle} />
            {activeQuiz && !quizSubmitted && (
              <>
                <View style={styles.quizHeader}>
                  <Text style={styles.quizHeaderTitle}>{activeQuiz.title}</Text>
                  <Text style={styles.quizProgress}>
                    {currentQ + 1} / {activeQuiz.questions.length}
                  </Text>
                </View>
                <ScrollView style={styles.questionArea} showsVerticalScrollIndicator={false}>
                  {(() => {
                    const q = activeQuiz.questions[currentQ];
                    if (!q) return null;
                    return (
                      <View>
                        <Text style={styles.questionText}>{q.question}</Text>
                        {q.type === 'multiple_choice' && q.options && (
                          <View style={styles.optionsList}>
                            {q.options.map((opt, oi) => {
                              const letter = String.fromCharCode(65 + oi);
                              const selected = answers[q.id] === letter;
                              return (
                                <TouchableOpacity
                                  key={oi}
                                  style={[styles.option, selected && styles.optionSelected]}
                                  onPress={() => handleSubmitAnswer(q.id, letter)}
                                >
                                  <View style={[styles.radio, selected && styles.radioSelected]}>
                                    {selected && <View style={styles.radioInner} />}
                                  </View>
                                  <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                                    {letter}) {opt}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}
                        {q.type === 'short_answer' && (
                          <TextInput
                            style={[styles.modalInput, { minHeight: 80, textAlignVertical: 'top' }]}
                            placeholder="Type your answer..."
                            placeholderTextColor="#4a4a4a"
                            value={answers[q.id] || ''}
                            onChangeText={(v) => handleSubmitAnswer(q.id, v)}
                            multiline
                          />
                        )}
                        {q.type === 'true_false' && (
                          <View style={styles.optionsList}>
                            {['True', 'False'].map((opt) => {
                              const selected = answers[q.id] === opt;
                              return (
                                <TouchableOpacity
                                  key={opt}
                                  style={[styles.option, selected && styles.optionSelected]}
                                  onPress={() => handleSubmitAnswer(q.id, opt)}
                                >
                                  <View style={[styles.radio, selected && styles.radioSelected]}>
                                    {selected && <View style={styles.radioInner} />}
                                  </View>
                                  <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{opt}</Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    );
                  })()}
                </ScrollView>
                <View style={styles.quizNav}>
                  <TouchableOpacity
                    style={[styles.navBtn, currentQ === 0 && { opacity: 0.3 }]}
                    disabled={currentQ === 0}
                    onPress={() => setCurrentQ((p) => p - 1)}
                  >
                    <Text style={styles.navBtnText}>← Back</Text>
                  </TouchableOpacity>
                  {currentQ < activeQuiz.questions.length - 1 ? (
                    <TouchableOpacity style={styles.navBtn} onPress={() => setCurrentQ((p) => p + 1)}>
                      <Text style={styles.navBtnText}>Next →</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.submitBtn, Object.keys(answers).length < activeQuiz.questions.length && { opacity: 0.5 }]}
                      disabled={Object.keys(answers).length < activeQuiz.questions.length}
                      onPress={handleSubmitQuiz}
                    >
                      <Text style={styles.submitBtnText}>Submit</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={styles.answeredCount}>
                  {Object.keys(answers).length} of {activeQuiz.questions.length} answered
                </Text>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Results Modal */}
      <Modal transparent visible={showResults} animationType="slide" onRequestClose={() => { setShowResults(false); setActiveQuiz(null); }}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            {quizResult && (
              <>
                <Text style={styles.resultTitle}>Quiz Complete!</Text>
                <View style={styles.scoreCircle}>
                  <Text style={styles.scoreNum}>{quizResult.percentage}%</Text>
                  <Text style={styles.scoreSub}>{quizResult.score} / {quizResult.totalPoints} pts</Text>
                </View>
                <ScrollView style={styles.resultList} showsVerticalScrollIndicator={false}>
                  {quizResult.results.slice(0, 10).map((r, i) => (
                    <View key={r.questionId} style={[styles.resultItem, r.correct ? styles.resultCorrect : styles.resultWrong]}>
                      <Text style={styles.resultIcon}>{r.correct ? '✓' : '✕'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.resultQ} numberOfLines={2}>Question {i + 1}</Text>
                        <Text style={styles.resultA}>Your answer: {r.yourAnswer}</Text>
                        {!r.correct && <Text style={styles.resultCA}>Correct: {r.correctAnswer}</Text>}
                      </View>
                    </View>
                  ))}
                </ScrollView>
                <TouchableOpacity style={styles.doneBtn} onPress={() => { setShowResults(false); setActiveQuiz(null); }}>
                  <Text style={styles.doneBtnText}>Done</Text>
                </TouchableOpacity>
              </>
            )}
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
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#ffffff' },
  headerSub: { fontSize: 11, color: '#4a4a4a', marginTop: 2 },
  createBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  createBtnText: { color: '#10b981', fontSize: 11, fontWeight: '800' },
  quizList: { flex: 1, marginBottom: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
  emptySub: { fontSize: 12, color: '#4a4a4a', textAlign: 'center' },
  emptyBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  emptyBtnText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  quizCard: { backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616', padding: 16, marginBottom: 10 },
  quizTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  quizTitle: { color: '#ffffff', fontSize: 15, fontWeight: '700', flex: 1 },
  quizCount: { color: '#10b981', fontSize: 11, fontWeight: '700' },
  quizDesc: { color: '#6b7280', fontSize: 12, marginBottom: 10 },
  quizMeta: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  quizMetaText: { color: '#4a4a4a', fontSize: 11, fontWeight: '600' },
  quizBest: { color: '#10b981', fontSize: 11, fontWeight: '600' },
  startBtn: { paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)', alignItems: 'center' },
  startBtnText: { color: '#10b981', fontSize: 12, fontWeight: '800' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0, padding: 24, paddingBottom: 40, maxHeight: '85%' },
  modalHandle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 6 },
  modalSub: { fontSize: 12, color: '#6b7280', marginBottom: 16, lineHeight: 17 },
  modalInput: { backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#ffffff', marginBottom: 12 },
  modalBodyInput: { minHeight: 120, textAlignVertical: 'top' },
  generateBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', marginBottom: 10 },
  generateBtnText: { color: '#04130d', fontSize: 13, fontWeight: '900' },
  cancelBtn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtnText: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  quizHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  quizHeaderTitle: { fontSize: 16, fontWeight: '800', color: '#ffffff', flex: 1 },
  quizProgress: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  questionArea: { flex: 1, marginBottom: 16 },
  questionText: { color: '#ffffff', fontSize: 16, fontWeight: '700', lineHeight: 24, marginBottom: 20 },
  optionsList: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: '#1e1e1e', backgroundColor: '#080808' },
  optionSelected: { borderColor: 'rgba(16,185,129,0.4)', backgroundColor: 'rgba(16,185,129,0.08)' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#3a3a3a', alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: '#10b981' },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#10b981' },
  optionText: { color: '#cfcfcf', fontSize: 14, fontWeight: '600', flex: 1 },
  optionTextSelected: { color: '#d1fae5' },
  quizNav: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  navBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: '#080808', borderWidth: 1, borderColor: '#1e1e1e', alignItems: 'center' },
  navBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  submitBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: '#10b981', alignItems: 'center' },
  submitBtnText: { color: '#000000', fontSize: 13, fontWeight: '800' },
  answeredCount: { textAlign: 'center', color: '#4a4a4a', fontSize: 11 },
  resultTitle: { fontSize: 22, fontWeight: '900', color: '#ffffff', textAlign: 'center', marginBottom: 16 },
  scoreCircle: { alignItems: 'center', marginBottom: 20 },
  scoreNum: { fontSize: 48, fontWeight: '900', color: '#10b981' },
  scoreSub: { color: '#6b7280', fontSize: 14, marginTop: 4 },
  resultList: { flex: 1, marginBottom: 16, gap: 8 },
  resultItem: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, borderWidth: 1 },
  resultCorrect: { backgroundColor: 'rgba(16,185,129,0.06)', borderColor: 'rgba(16,185,129,0.2)' },
  resultWrong: { backgroundColor: 'rgba(239,68,68,0.06)', borderColor: 'rgba(239,68,68,0.2)' },
  resultIcon: { fontSize: 18, fontWeight: '700' },
  resultQ: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
  resultA: { color: '#6b7280', fontSize: 11, marginTop: 2 },
  resultCA: { color: '#10b981', fontSize: 11, marginTop: 1 },
  doneBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center' },
  doneBtnText: { color: '#000000', fontSize: 14, fontWeight: '800' },
});

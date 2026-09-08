import { supabase } from '@/lib/supabase-client';
import { QuizGeneratorService, Quiz, QuizQuestion, QuizAttempt } from '@/lib/quiz-generator-service';
import { FILE_EXTRACTION_URL } from '@/lib/api-config';
import { queryVaultAI } from '@/lib/vault-ai-service-streaming';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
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
  isGuest: boolean;
  subscriptionTier: string;
}

function FadeIn({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 400, delay, useNativeDriver: true }).start();
  }, []);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

function isAiAccessError(message: string): boolean {
  const text = message.trim().toLowerCase();
  return (
    text.startsWith('not authenticated') ||
    text.startsWith('upgrade your semestra plan') ||
    text.startsWith('upgrade needed') ||
    text.startsWith('you have reached') ||
    text.startsWith("you've reached") ||
    text.startsWith('forbidden') ||
    text.startsWith('free includes') ||
    text.includes('daily limit')
  );
}

function buildExamReadyQuizPrompt(content: string, mode: 'mcq' | 'written'): string {
  const isMcq = mode === 'mcq';
  return `You are a senior university lecturer, examiner, and instructional designer.

Your task is to create high-quality exam revision quiz questions from lecture notes.

Your goal is NOT to summarize the notes.

Your goal is to identify concepts most likely to appear in university CATs and final examinations.

Generate exactly 20 exam-style questions in ${isMcq ? 'MULTIPLE CHOICE' : 'WRITTEN ANSWER'} format.

Question Rules:

1. Extract ONLY important examinable concepts.

2. Prioritize:
- Frequently tested concepts
- Definitions
- Principles
- Laws
- Processes
- Algorithms
- Formulas
- Classifications
- Comparisons
- Advantages/Disadvantages
- Causes/Effects
- Applications

3. Use Bloom's Taxonomy distribution:
- 20% Remember
- 30% Understand
- 30% Apply
- 20% Analyze

4. Include variety:
- Define...
- Explain why...
- Explain how...
- What happens if...
- Compare...
- Differentiate...
- Give one application...
- Why is ... important?
- Which principle applies...
- Scenario-based questions

5. At least 40% of questions must require reasoning instead of simple memorization.

6. Avoid duplicate concepts.

7. Avoid asking about trivial facts.

8. Ignore references, table of contents, headers, footers, page numbers, copyright text, lecturer names, university names, and repeated text.

9. Questions must be clear, exam-focused, and written like university CAT/final exam questions.

10. Model answers must be complete enough that a student understands the concept without reading the original notes.

11. If formulas exist, test conceptual understanding and application, not only memorization.

Bad:
"What is Newton's Second Law?"

Better:
"Why does doubling force increase acceleration?"

12. If diagrams are described, ask what the diagram demonstrates or how to interpret it.

13. Make every question useful for passing a university examination.

Output format: separate each question with "---".

SECTION: A|B|C
TYPE: ${isMcq ? 'multiple_choice' : 'short_answer|essay'}
MARKS: [number]
Q: [question text]
Hint: [brief hint to guide the student]${isMcq ? `
A) [option]
B) [option]
C) [option]
D) [option]` : ''}
Model: [model answer]

Section guide:
- Section A: Remember/Understand questions, 2-4 marks each.
- Section B: Apply questions, 5-8 marks each.
- Section C: Analyze questions, 10-15 marks each.

Lecture Notes:

${content.substring(0, 12000)}`;
}

export function QuizStudio({ isGuest, subscriptionTier }: SectionProps) {
  const canGenerate = !isGuest;

  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [createModal, setCreateModal] = useState(false);
  const [quizTitle, setQuizTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [generating, setGenerating] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [quizMode, setQuizMode] = useState<'mcq' | 'written'>('mcq');

  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizResult, setQuizResult] = useState<any>(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [lastAnswerResult, setLastAnswerResult] = useState<{ correct: boolean; yourAnswer: string; correctAnswer: string } | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const q = await QuizGeneratorService.getQuizzes();
    setQuizzes(q);
    const a = await QuizGeneratorService.getAttempts();
    setAttempts(a);
  };

  const promptGuestSignIn = () => {
    Alert.alert(
      'Unlock exam practice',
      'AI quiz generation starts after login so Semestra can save your quizzes, track attempts, and manage your daily AI credits fairly.',
      [
        { text: 'Keep browsing', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ],
    );
  };

  const requireAuthForQuiz = () => {
    if (isGuest) {
      promptGuestSignIn();
      return false;
    }
    return true;
  };

  const openCreateModal = () => {
    if (!requireAuthForQuiz()) return;
    setCreateModal(true);
    setSelectedFile(null);
    setNoteContent('');
    setQuizMode('mcq');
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
      console.error('[QuizStudio] File pick error:', e);
      Alert.alert('Error', 'Failed to pick file.');
    }
  };

  const extractTextFromFile = async (fileUri: string, fileName: string, mimeType: string): Promise<string> => {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) throw new Error('Not authenticated');

    const formData = new FormData();
    formData.append('file', { uri: fileUri, name: fileName, type: mimeType } as any);

    const apiBase = FILE_EXTRACTION_URL;
    const response = await fetch(`${apiBase}/file-extraction/extract-text`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Text extraction failed');
    return result.data.extractedText;
  };

  const handleGenerate = async () => {
    if (!requireAuthForQuiz()) return;
    if (!quizTitle.trim()) {
      Alert.alert('Error', 'Please enter a quiz title.');
      return;
    }
    if (!selectedFile && !noteContent.trim()) {
      Alert.alert('Error', 'Please select a file or paste notes.');
      return;
    }
    let content = noteContent;
    setGenerating(true);
    try {
      if (selectedFile) {
        setExtracting(true);
        try {
          content = await extractTextFromFile(selectedFile.uri, selectedFile.name, selectedFile.mimeType);
          if (!quizTitle.trim()) {
            setQuizTitle(selectedFile.name.replace(/\.(pdf|docx)$/i, ''));
          }
        } catch (e) {
          console.error('[QuizStudio] Extract failed:', e);
          Alert.alert('Error', 'Failed to extract text from file. Try pasting notes manually.');
          setGenerating(false);
          setExtracting(false);
          return;
        }
        setExtracting(false);
      }

      const ctx = {
        title: quizTitle,
        content,
        type: 'document' as const,
      };
      const isMcq = quizMode === 'mcq';
      const prompt = `You are a university exam setter. Generate revision questions from the provided study material in ${isMcq ? 'MULTIPLE CHOICE' : 'WRITTEN ANSWER'} format.

Follow this exam structure:
1. Mix direct theory, explanation, application, comparison, and problem-solving questions.
2. Use university exam wording such as:
   - Define...
   - State and explain...
   - Discuss...
   - Differentiate between...
   - Describe...
   - Outline...
   - With examples...
3. Questions should look like real exam questions, not simple trivia.
4. Include marks allocation for each question.
5. Include model answers after the questions.
6. Make the difficulty balanced: 30% easy, 40% medium, 30% hard.
7. Use the same terminology and topics from the notes.

Output format — separate each question with "---":

SECTION: A|B|C
TYPE: ${isMcq ? 'multiple_choice' : 'short_answer|essay'}
MARKS: [number]
Q: [question text]
Hint: [brief hint to guide the student]${isMcq ? `
A) [option]
B) [option]
C) [option]
D) [option]` : ''}
Model: [model answer]

- Section A: Short answer questions (2-4 marks each, easy/medium)
- Section B: Structured questions (5-8 marks each, medium/hard)
- Section C: Long essay / problem-solving questions (10-15 marks each, hard)`;

      const response = await queryVaultAI(buildExamReadyQuizPrompt(content, quizMode), ctx, [], 'quiz-gen', {
        action: 'quiz_generator',
      });
      if (isAiAccessError(response)) {
        throw new Error(response);
      }
      console.log('[QuizStudio] AI raw response:', response.substring(0, 2000));
      const questions = parseAIResponse(response);

      console.log('[QuizStudio] Parsed questions:', questions.length, JSON.stringify(questions.map(q => ({ section: q.section, type: q.type, q: q.question.substring(0, 50) }))));
      if (questions.length < 5) {
        console.log('[QuizStudio] Too few questions from AI, using fallback with content length:', content.length);
        const fallbackQuestions = await QuizGeneratorService.generateFromText(content, quizTitle, 'medium', 20, false);
        const quiz: Quiz = {
          id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: `${quizTitle} - Quiz`,
          description: `AI-generated quiz from: ${quizTitle}`,
          sourceNoteTitle: quizTitle,
          questions: fallbackQuestions,
          totalPoints: fallbackQuestions.reduce((s, q) => s + q.points, 0),
          timeLimit: 30,
          createdAt: new Date().toISOString(),
          difficulty: 'medium',
        };
        await QuizGeneratorService.saveQuiz(quiz);
        setQuizzes((prev) => [...prev, quiz]);
        Alert.alert('Quiz Created', `"${quiz.title}" with ${quiz.questions.length} questions.`);
        setCreateModal(false);
        setQuizTitle('');
        setNoteContent('');
        setSelectedFile(null);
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
      if (e instanceof Error && isAiAccessError(e.message)) {
        Alert.alert('Upgrade needed', e.message);
        return;
      }
      try {
        const fallbackQuestions = await QuizGeneratorService.generateFromText(content, quizTitle, 'medium', 20, false);
        const quiz: Quiz = {
          id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: `${quizTitle} - Quiz`,
          description: `AI-generated quiz from: ${quizTitle}`,
          sourceNoteTitle: quizTitle,
          questions: fallbackQuestions,
          totalPoints: fallbackQuestions.reduce((s, q) => s + q.points, 0),
          timeLimit: 30,
          createdAt: new Date().toISOString(),
          difficulty: 'medium',
        };
        await QuizGeneratorService.saveQuiz(quiz);
        setQuizzes((prev) => [...prev, quiz]);
        Alert.alert('Quiz Created (Basic)', `"${quiz.title}" with ${quiz.questions.length} questions (AI unavailable, used text extraction).`);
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
    const blocks = text.split(/---+/).filter((b) => b.trim());
    console.log('[QuizStudio] Parser blocks count:', blocks.length, 'first 100 chars:', blocks[0]?.substring(0, 100));
    for (const block of blocks) {
      try {
        const lines = block.trim().split('\n');
        let section: 'A' | 'B' | 'C' | undefined;
        let type: 'short_answer' | 'essay' | 'multiple_choice' = 'short_answer';
        let marks: number | undefined;
        let question = '';
        let hint = '';
        let options: string[] = [];
        let modelLines: string[] = [];
        let inModel = false;

        for (const line of lines) {
          const s = line.match(/^SECTION:\s*([A-C])/i);
          if (s) { section = s[1].toUpperCase() as 'A' | 'B' | 'C'; continue; }
          const t = line.match(/^TYPE:\s*(.+)/i);
          if (t) {
            const raw = t[1].trim().toLowerCase();
            type = raw.includes('essay') ? 'essay' : raw.includes('multiple') ? 'multiple_choice' : 'short_answer';
            continue;
          }
          const m = line.match(/^MARKS:\s*(\d+)/i);
          if (m) { marks = parseInt(m[1], 10); continue; }
          const q = line.match(/^Q:\s*(.+)/i);
          if (q) { question = q[1].trim(); continue; }
          const h = line.match(/^Hint:\s*(.+)/i);
          if (h) { hint = h[1].trim(); continue; }
          const opt = line.match(/^([A-D])\)\s*(.+)/i);
          if (opt) { options.push(`${opt[1]}) ${opt[2].trim()}`); continue; }
          const ml = line.match(/^Model:\s*(.+)/i);
          if (ml) { inModel = true; modelLines.push(ml[1]); continue; }
          if (inModel && line.trim()) modelLines.push(line);
        }

        if (!question) continue;

        let correctAnswer = modelLines.join(' ').trim() || 'See model answer';
        if (type === 'multiple_choice' && options.length > 0) {
          const correctLetter = correctAnswer.match(/^([A-D])/i);
          if (correctLetter) {
            const matched = options.find(o => o.startsWith(correctLetter[1].toUpperCase()));
            if (matched) correctAnswer = matched;
          }
        }
        const difficulty = section === 'C' ? 'hard' : section === 'B' ? 'medium' : 'easy';
        console.log('[QuizStudio] Parsed question:', { section, type, q: question.substring(0, 40) });

        questions.push({
          id: `ai-q-${Date.now()}-${questions.length}`,
          question,
          type,
          options: options.length > 0 ? options : undefined,
          correctAnswer,
          hint: hint || undefined,
          difficulty,
          points: marks || (section === 'C' ? 10 : section === 'B' ? 5 : 2),
          section,
          marks,
        });
      } catch {}
    }
    return questions;
  };

  const handleDeleteQuiz = async (quizId: string) => {
    await QuizGeneratorService.deleteQuiz(quizId);
    setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
  };

  const handleStartQuiz = (quiz: Quiz) => {
    setActiveQuiz(quiz);
    setAnswers({});
    setQuizSubmitted(false);
    setQuizResult(null);
    setCurrentQ(0);
    setShowResults(false);
    setRevealedHints({});
  };

  const handleSubmitAnswer = (questionId: string, answer: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
  };

  const gradeAnswer = (q: QuizQuestion, answer: string): { correct: boolean; yourAnswer: string; correctAnswer: string } => {
    const userAns = answer?.trim().toLowerCase() || '';
    let correct = false;

    if (q.type === 'multiple_choice') {
      const correctLetter = q.correctAnswer.match(/^([A-D])/i);
      correct = correctLetter ? userAns === correctLetter[1].toLowerCase() : false;
    } else {
      const correctAns = q.correctAnswer.trim().toLowerCase().replace(/^[a-d]\)\s*/i, '');
      const userWords = userAns.split(' ').filter(w => w.length > 3);
      const correctWords = correctAns.split(' ').filter(w => w.length > 3);
      const matchCount = userWords.filter(uw => correctWords.some(cw => cw.includes(uw) || uw.includes(cw))).length;
      correct = matchCount >= Math.ceil(correctWords.length * 0.3);
    }

    return { correct, yourAnswer: answer, correctAnswer: q.correctAnswer };
  };

  const handleAnswerAndCheck = (questionId: string, answer: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
    const q = activeQuiz?.questions.find(qq => qq.id === questionId);
    if (q) {
      const result = gradeAnswer(q, answer);
      setLastAnswerResult(result);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    const result = await QuizGeneratorService.gradeQuiz(activeQuiz, answers);
    setQuizResult(result);
    setQuizSubmitted(true);
    setShowResults(true);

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

  const handleNextQuestion = () => {
    if (!activeQuiz) return;
    if (currentQ < activeQuiz.questions.length - 1) {
      setCurrentQ((p) => p + 1);
      setLastAnswerResult(null);
    } else {
      handleSubmitQuiz();
    }
  };

  const attemptsForQuiz = (quizId: string) => attempts.filter((a) => a.quizId === quizId);
  const bestScore = (quizId: string) => {
    const a = attemptsForQuiz(quizId);
    return a.length > 0 ? Math.max(...a.map((at) => at.percentage)) : 0;
  };

  return (
    <View style={styles.container}>
      {/* Hero section for users without paid quiz generation */}
      {(!canGenerate || subscriptionTier === 'free') && (
        <View style={styles.heroCard}>
          <Text style={styles.heroIcon}>✍️</Text>
          <Text style={styles.heroTitle}>AI Quiz Generator</Text>
          <Text style={styles.heroText}>
            Generate 20 exam-quality questions from your notes with AI. Available for Pro and Premium users.
          </Text>
          {subscriptionTier === 'free' && !isGuest && (
            <Text style={styles.heroText}>
              Free includes 1 quiz per day. Upgrade for unlimited quiz generation.
            </Text>
          )}
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>PRO & PREMIUM FEATURE</Text>
          </View>
          {isGuest && (
            <TouchableOpacity style={styles.emptyBtn} onPress={promptGuestSignIn}>
              <Text style={styles.emptyBtnText}>Sign in to generate quizzes</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {canGenerate && (
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Quiz Generator</Text>
            <Text style={styles.headerSub}>{quizzes.length} quizzes created</Text>
          </View>
          <TouchableOpacity style={styles.createBtn} onPress={openCreateModal}>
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
                : 'Upgrade to Pro or Premium to generate AI quizzes'}
            </Text>
            {canGenerate && (
              <TouchableOpacity style={styles.emptyBtn} onPress={openCreateModal}>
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
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Text style={styles.quizCount}>{quiz.questions.length} Qs</Text>
                      <TouchableOpacity onPress={() => handleDeleteQuiz(quiz.id)}>
                        <Text style={{ color: '#4a4a4a', fontSize: 14 }}>✕</Text>
                      </TouchableOpacity>
                    </View>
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
            <Text style={styles.modalSub}>Choose the question format and paste your notes or upload a file. AI will create instant-feedback questions.</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Quiz title (optional — auto-filled from file name)"
              placeholderTextColor="#4a4a4a"
              value={quizTitle}
              onChangeText={setQuizTitle}
            />

            <View style={styles.modeToggleRow}>
              <TouchableOpacity
                style={[styles.modeBtn, quizMode === 'mcq' && styles.modeBtnActive]}
                onPress={() => setQuizMode('mcq')}
              >
                <Text style={[styles.modeBtnText, quizMode === 'mcq' && styles.modeBtnTextActive]}>Multiple Choice</Text>
                <Text style={styles.modeBtnSub}>Pick the right option</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, quizMode === 'written' && styles.modeBtnActive]}
                onPress={() => setQuizMode('written')}
              >
                <Text style={[styles.modeBtnText, quizMode === 'written' && styles.modeBtnTextActive]}>Written Answer</Text>
                <Text style={styles.modeBtnSub}>Type your own response</Text>
              </TouchableOpacity>
            </View>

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

            <TextInput
              style={[styles.modalInput, styles.modalBodyInput]}
              placeholder="Or paste your study notes here..."
              placeholderTextColor="#4a4a4a"
              value={noteContent}
              onChangeText={setNoteContent}
              multiline
            />

            <TouchableOpacity
              style={[styles.generateBtn, ((!selectedFile && !noteContent.trim()) || generating || extracting) && { opacity: 0.5 }]}
              onPress={handleGenerate}
              disabled={(!selectedFile && !noteContent.trim()) || generating || extracting}
            >
              {extracting ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color="#04130d" />
                  <Text style={styles.generateBtnText}>Extracting text from file...</Text>
                </View>
              ) : (
                <Text style={styles.generateBtnText}>
                  {generating ? 'Generating Exam Questions...' : 'Generate Exam'}
                </Text>
              )}
            </TouchableOpacity>
            {(generating || extracting) && (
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

      {/* Quiz Taking Full Screen — Instant Feedback */}
      <Modal visible={!!activeQuiz && !showResults} animationType="slide" onRequestClose={() => { setActiveQuiz(null); setShowResults(false); }}>
        <View style={styles.fullscreenQuiz}>
          {activeQuiz && !quizSubmitted && (() => {
            const q = activeQuiz.questions[currentQ];
            const isAnswered = !!answers[q?.id];
            const answeredCount = Object.keys(answers).length;
            return (
              <>
                <View style={styles.fullscreenHeader}>
                  <TouchableOpacity onPress={() => setActiveQuiz(null)}>
                    <Text style={styles.fullscreenClose}>✕</Text>
                  </TouchableOpacity>
                  <View style={{ flex: 1 }} />
                  <Text style={styles.fullscreenProgress}>{currentQ + 1} / {activeQuiz.questions.length}</Text>
                </View>
                <ScrollView style={styles.fullscreenBody} showsVerticalScrollIndicator={false}>
                  {q && (
                    <View>
                      <View style={styles.questionMetaRow}>
                        {q.section && <View style={styles.sectionBadge}><Text style={styles.sectionBadgeText}>Section {q.section}</Text></View>}
                        {q.marks && <Text style={styles.marksText}>{q.marks} marks</Text>}
                      </View>
                      <Text style={styles.questionText}>{q.question}</Text>

                      {q.hint && (
                        <View style={{ marginBottom: 12 }}>
                          {revealedHints[q.id] ? (
                            <View style={styles.hintBox}><Text style={styles.hintLabel}>HINT</Text><Text style={styles.hintText}>{q.hint}</Text></View>
                          ) : (
                            <TouchableOpacity style={styles.hintBtn} onPress={() => setRevealedHints(p => ({ ...p, [q.id]: true }))}>
                              <Text style={styles.hintBtnText}>💡 Need a hint?</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}

                      {/* MCQ options */}
                      {q.type === 'multiple_choice' && q.options && (
                        <View style={styles.optionsList}>
                          {q.options.map((opt, oi) => {
                            const letter = String.fromCharCode(65 + oi);
                            const selected = answers[q.id] === letter;
                            const disabled = isAnswered;
                            const isCorrect = lastAnswerResult?.correct && selected;
                            const isWrong = lastAnswerResult && !lastAnswerResult.correct && selected;
                            return (
                              <TouchableOpacity
                                key={oi}
                                style={[
                                  styles.option,
                                  selected && styles.optionSelected,
                                  isCorrect && styles.optionCorrect,
                                  isWrong && styles.optionWrong,
                                  disabled && !selected && { opacity: 0.5 },
                                ]}
                                disabled={disabled}
                                onPress={() => handleAnswerAndCheck(q.id, letter)}
                              >
                                <View style={[styles.radio, selected && styles.radioSelected]}>
                                  {selected && <View style={styles.radioInner} />}
                                </View>
                                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                                  {letter}) {opt.replace(/^[A-D]\)\s*/, '')}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}

                      {/* Written answer input */}
                      {(q.type === 'short_answer' || q.type === 'essay') && (
                        <TextInput
                          style={[styles.fsInput, q.type === 'essay' ? styles.essayInput : { minHeight: 80, textAlignVertical: 'top' }]}
                          placeholder={q.type === 'essay' ? 'Write your essay answer here...' : 'Type your answer...'}
                          placeholderTextColor="#4a4a4a"
                          value={answers[q.id] || ''}
                          onChangeText={(v) => handleSubmitAnswer(q.id, v)}
                          multiline
                          editable={!isAnswered}
                        />
                      )}

                      {/* Check button for written answers */}
                      {(q.type === 'short_answer' || q.type === 'essay') && !isAnswered && (
                        <TouchableOpacity
                          style={[styles.checkBtn, !answers[q.id]?.trim() && { opacity: 0.4 }]}
                          disabled={!answers[q.id]?.trim()}
                          onPress={() => handleAnswerAndCheck(q.id, answers[q.id])}
                        >
                          <Text style={styles.checkBtnText}>Check Answer</Text>
                        </TouchableOpacity>
                      )}

                      {/* Instant feedback */}
                      {lastAnswerResult && isAnswered && (
                        <View style={[styles.feedbackBox, lastAnswerResult.correct ? styles.feedbackCorrect : styles.feedbackWrong]}>
                          <Text style={styles.feedbackIcon}>{lastAnswerResult.correct ? '✓' : '✕'}</Text>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.feedbackTitle}>
                              {lastAnswerResult.correct ? 'Correct!' : 'Not quite'}
                            </Text>
                            <Text style={styles.feedbackLabel}>Model answer — use this phrasing in exams:</Text>
                            <Text style={styles.feedbackAnswer}>{lastAnswerResult.correctAnswer}</Text>
                          </View>
                        </View>
                      )}
                    </View>
                  )}
                </ScrollView>
                <View style={styles.fullscreenFooter}>
                  <Text style={styles.answeredCount}>{answeredCount} of {activeQuiz.questions.length} answered</Text>
                  <View style={styles.quizNav}>
                    {currentQ > 0 && (
                      <TouchableOpacity style={styles.navBtn} onPress={() => { setCurrentQ(p => p - 1); setLastAnswerResult(null); }}>
                        <Text style={styles.navBtnText}>← Back</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[styles.nextBtn, !isAnswered && { opacity: 0.4 }]}
                      disabled={!isAnswered}
                      onPress={handleNextQuestion}
                    >
                      <Text style={styles.nextBtnText}>
                        {currentQ < activeQuiz.questions.length - 1 ? 'Next →' : 'Finish →'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            );
          })()}
        </View>
      </Modal>

      {/* Results Full Screen */}
      <Modal visible={showResults} animationType="slide" onRequestClose={() => { setShowResults(false); setActiveQuiz(null); }}>
        <View style={styles.fullscreenQuiz}>
          <View style={styles.fullscreenHeader}>
            <TouchableOpacity onPress={() => { setShowResults(false); setActiveQuiz(null); }}>
              <Text style={styles.fullscreenClose}>✕</Text>
            </TouchableOpacity>
            <View style={{ flex: 1 }} />
            <Text style={styles.fullscreenProgress}>Results</Text>
          </View>
          {quizResult && (
            <View style={{ flex: 1 }}>
              <View style={styles.scoreCircle}>
                <Text style={styles.scoreNum}>{quizResult.percentage}%</Text>
                <Text style={styles.scoreSub}>{quizResult.score} / {quizResult.totalPoints} pts</Text>
              </View>
              <ScrollView style={{ flex: 1, paddingHorizontal: 20 }} showsVerticalScrollIndicator={false}>
                {quizResult.results.slice(0, 15).map((r, i) => {
                  const q = activeQuiz?.questions[i];
                  return (
                    <View key={r.questionId} style={[styles.resultItem, r.correct ? styles.resultCorrect : styles.resultWrong]}>
                      <Text style={styles.resultIcon}>{r.correct ? '✓' : '✕'}</Text>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.resultQ} numberOfLines={2}>Question {i + 1}</Text>
                          {q?.section && <Text style={{ color: '#10b981', fontSize: 8, fontWeight: '700' }}>Sec {q.section}</Text>}
                          {q?.marks && <Text style={{ color: '#f59e0b', fontSize: 8, fontWeight: '700' }}>{q.marks}mk</Text>}
                        </View>
                        <Text style={styles.resultA}>Your answer: {r.yourAnswer}</Text>
                        {!r.correct && <Text style={styles.resultCA}>Correct: {r.correctAnswer}</Text>}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
              <View style={styles.fullscreenFooter}>
                <TouchableOpacity style={styles.doneBtn} onPress={() => { setShowResults(false); setActiveQuiz(null); }}>
                  <Text style={styles.doneBtnText}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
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
  modalBodyInput: { minHeight: 80, textAlignVertical: 'top' },
  filePickerBtn: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#161616', padding: 16, gap: 12, marginBottom: 12,
  },
  filePickerIcon: { fontSize: 20 },
  filePickerText: { color: '#9ca3af', fontSize: 13, fontWeight: '600' },
  filePickerSub: { color: '#4a4a4a', fontSize: 10, marginTop: 2 },
  modeToggleRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  modeBtn: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: '#080808', borderWidth: 1, borderColor: '#1a1a1a', alignItems: 'center' },
  modeBtnActive: { borderColor: 'rgba(16,185,129,0.4)', backgroundColor: 'rgba(16,185,129,0.06)' },
  modeBtnText: { color: '#6b7280', fontSize: 12, fontWeight: '700' },
  modeBtnTextActive: { color: '#10b981' },
  modeBtnSub: { color: '#4a4a4a', fontSize: 9, marginTop: 2 },
  generateBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', marginBottom: 10 },
  generateBtnText: { color: '#04130d', fontSize: 13, fontWeight: '900' },
  cancelBtn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtnText: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  fullscreenQuiz: { flex: 1, backgroundColor: '#000000' },
  fullscreenHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12, backgroundColor: '#0a0a0a', borderBottomWidth: 1, borderBottomColor: '#161616' },
  fullscreenClose: { color: '#ffffff', fontSize: 20, fontWeight: '700', padding: 4 },
  fullscreenProgress: { color: '#10b981', fontSize: 14, fontWeight: '800' },
  fullscreenBody: { flex: 1, padding: 20 },
  fullscreenFooter: { paddingHorizontal: 20, paddingBottom: 40, paddingTop: 12, backgroundColor: '#0a0a0a', borderTopWidth: 1, borderTopColor: '#161616' },
  fsInput: { backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#ffffff', marginBottom: 12 },
  checkBtn: { paddingVertical: 12, borderRadius: 10, backgroundColor: '#10b981', alignItems: 'center', marginBottom: 16 },
  checkBtnText: { color: '#000000', fontSize: 13, fontWeight: '800' },
  feedbackBox: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: 12, borderWidth: 1, marginBottom: 16 },
  feedbackCorrect: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.3)' },
  feedbackWrong: { backgroundColor: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.3)' },
  feedbackIcon: { fontSize: 24, marginTop: 2 },
  feedbackTitle: { color: '#ffffff', fontSize: 15, fontWeight: '800', marginBottom: 8 },
  feedbackLabel: { color: '#9ca3af', fontSize: 11, fontWeight: '600', marginBottom: 4 },
  feedbackAnswer: { color: '#d1fae5', fontSize: 13, lineHeight: 18, fontWeight: '500' },
  nextBtn: { flex: 1, paddingVertical: 14, borderRadius: 10, backgroundColor: '#10b981', alignItems: 'center' },
  nextBtnText: { color: '#000000', fontSize: 13, fontWeight: '800' },
  quizHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  quizHeaderTitle: { fontSize: 16, fontWeight: '800', color: '#ffffff', flex: 1 },
  quizProgress: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  questionArea: { flex: 1, marginBottom: 16 },
  questionMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  sectionBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)' },
  sectionBadgeText: { color: '#10b981', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  marksText: { color: '#f59e0b', fontSize: 12, fontWeight: '700' },
  essayInput: { minHeight: 180, textAlignVertical: 'top' },
  hintBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8, backgroundColor: 'rgba(251,191,36,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.25)', alignSelf: 'flex-start' },
  hintBtnText: { color: '#f59e0b', fontSize: 11, fontWeight: '700' },
  hintBox: { backgroundColor: 'rgba(251,191,36,0.06)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.2)', borderRadius: 10, padding: 12 },
  hintLabel: { color: '#f59e0b', fontSize: 9, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
  hintText: { color: '#fbbf24', fontSize: 13, lineHeight: 18 },
  questionText: { color: '#ffffff', fontSize: 16, fontWeight: '700', lineHeight: 24, marginBottom: 20 },
  optionsList: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: '#1e1e1e', backgroundColor: '#080808' },
  optionSelected: { borderColor: 'rgba(16,185,129,0.4)', backgroundColor: 'rgba(16,185,129,0.08)' },
  optionCorrect: { borderColor: 'rgba(16,185,129,0.6)', backgroundColor: 'rgba(16,185,129,0.15)' },
  optionWrong: { borderColor: 'rgba(239,68,68,0.5)', backgroundColor: 'rgba(239,68,68,0.12)' },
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

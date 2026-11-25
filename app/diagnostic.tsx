import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { MathMarkdownText } from '@/components/math-markdown';
import { useTheme } from '@/contexts/theme-context';
import { useAuth } from '@/contexts/auth-context';
import { DiagnosticService, scoreByTopic, weakestTopic, type TopicScore } from '@/lib/diagnostic-service';
import { ExamSimulatorService, type ExamQuestion } from '@/lib/exam-simulator-service';
import { stashExamSource } from '@/lib/exam-source-stash';

type Phase = 'setup' | 'generating' | 'answering' | 'grading' | 'results';

interface DiagnosticQuestion extends ExamQuestion {
  topic: string;
}

const QUESTIONS_PER_TOPIC = 2;
const MIN_TOPICS = 2;
const MAX_TOPICS = 6;

/**
 * Diagnostic Quiz Hub: pick unit topics, answer 2 AI-written questions per
 * topic, get per-topic scores plus a one-tap drill for the weakest topic.
 */
export default function DiagnosticScreen() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const [phase, setPhase] = useState<Phase>('setup');
  const [unitName, setUnitName] = useState('');
  const [suggested, setSuggested] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [customTopic, setCustomTopic] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [genProgress, setGenProgress] = useState('');
  const [questions, setQuestions] = useState<DiagnosticQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [subAnswers, setSubAnswers] = useState<Record<string, string>>({});
  const [scores, setScores] = useState<TopicScore[]>([]);

  const promptGuest = () => {
    Alert.alert('Sign in required', 'Diagnostics need an account to generate and grade questions.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
    ]);
  };

  const handleSuggest = async () => {
    if (!user) {
      promptGuest();
      return;
    }
    if (unitName.trim().length < 2) {
      Alert.alert('Which unit?', 'Type the unit name first.');
      return;
    }
    setSuggesting(true);
    try {
      const topics = await DiagnosticService.suggestTopics(unitName.trim(), MAX_TOPICS);
      setSuggested(topics);
      setSelected(topics.slice(0, 4));
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not suggest topics.');
    } finally {
      setSuggesting(false);
    }
  };

  const toggleTopic = (topic: string) => {
    setSelected((prev) => {
      if (prev.includes(topic)) return prev.filter((t) => t !== topic);
      if (prev.length >= MAX_TOPICS) {
        Alert.alert('Enough topics', `Diagnose up to ${MAX_TOPICS} topics at a time.`);
        return prev;
      }
      return [...prev, topic];
    });
  };

  const addCustomTopic = () => {
    const clean = customTopic.trim().slice(0, 120);
    if (!clean) return;
    if (selected.length >= MAX_TOPICS) {
      Alert.alert('Enough topics', `Diagnose up to ${MAX_TOPICS} topics at a time.`);
      return;
    }
    if (!selected.includes(clean)) setSelected((prev) => [...prev, clean]);
    if (!suggested.includes(clean)) setSuggested((prev) => [...prev, clean]);
    setCustomTopic('');
  };

  const handleStart = async () => {
    if (!user) {
      promptGuest();
      return;
    }
    if (selected.length < MIN_TOPICS) {
      Alert.alert('Pick more topics', `Select at least ${MIN_TOPICS} topics to diagnose.`);
      return;
    }
    setPhase('generating');
    const all: DiagnosticQuestion[] = [];
    try {
      for (let i = 0; i < selected.length; i++) {
        const topic = selected[i];
        setGenProgress(`Writing questions for ${topic} (${i + 1}/${selected.length})…`);
        const session = await ExamSimulatorService.generateExam(
          `diagnostic-${Date.now()}-${i}`,
          `${unitName.trim()} — ${topic}`,
          `Diagnostic check on "${topic}" within the university unit "${unitName.trim()}". Test core understanding a student must have.`,
          QUESTIONS_PER_TOPIC,
          ['short-answer'],
          undefined,
          'topic',
        );
        for (const q of session.questions) all.push({ ...q, topic });
      }
      if (all.length === 0) throw new Error('No questions were generated.');
      setQuestions(all);
      setQIndex(0);
      setAnswers({});
      setPhase('answering');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not build this diagnostic.');
      setPhase('setup');
    }
  };

  const handleSubmit = async () => {
    const isAnswered = (q: DiagnosticQuestion) =>
      q.subParts && q.subParts.length > 0
        ? q.subParts.every((_: any, i: number) => (subAnswers[`${q.id}:${i}`] || '').trim())
        : !!(answers[q.id] || '').trim();
    const unanswered = questions.filter((q) => !isAnswered(q));
    if (unanswered.length > 0) {
      Alert.alert('Unfinished', `Answer all questions first (${unanswered.length} left).`);
      return;
    }
    setPhase('grading');
    try {
      const grades = await ExamSimulatorService.gradeExamViaAI(
        questions.map((q) => ({
          questionId: q.id,
          question:
            q.question +
            (q.subParts && q.subParts.length > 0
              ? '\n' + q.subParts.map((sp: any) => `${sp.label || ''} ${sp.question || ''} [${sp.marks ?? ''} marks]`).join('\n')
              : ''),
          correctAnswer: q.correctAnswer,
          userAnswer:
            q.subParts && q.subParts.length > 0
              ? q.subParts
                  .map((sp: any, i: number) => `${sp.label || `(${String.fromCharCode(97 + i)})`} ${subAnswers[`${q.id}:${i}`] || ''}`.trim())
                  .join('\n')
              : answers[q.id],
          maxMarks: q.marks,
        })),
      );
      setScores(scoreByTopic(questions, grades));
      setPhase('results');
    } catch (e: any) {
      Alert.alert('Grading failed', e?.message || 'Please try again.');
      setPhase('answering');
    }
  };

  const handleDrill = (topic: string) => {
    stashExamSource({
      sourceId: `drill-${Date.now()}`,
      sourceTitle: `${unitName.trim()} — ${topic} drill`,
      sourceContent: `Deep drill on "${topic}" within "${unitName.trim()}": varied exam-style questions from easy to hard with full model answers.`,
      mode: 'topic',
    });
    router.push('/exam-simulator');
  };

  const weak = weakestTopic(scores);
  const overall = scores.length
    ? Math.round((scores.reduce((s, t) => s + t.earned, 0) / Math.max(1, scores.reduce((s, t) => s + t.max, 0))) * 100)
    : 0;
  const current = questions[qIndex];

  const barColor = (pct: number) =>
    pct >= 70 ? '#10b981' : pct >= 40 ? '#f59e0b' : '#ef4444';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backBtn, { borderColor: palette.border, backgroundColor: palette.card }]}
          onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }}
          hitSlop={10}
        >
          <IconSymbol name="chevron.left" size={16} color={palette.text} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: palette.text }]}>Diagnostic</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Find your weak spots</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {phase === 'setup' && (
          <>
            <Text style={[styles.label, { color: palette.text }]}>Unit name</Text>
            <TextInput
              style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
              value={unitName}
              onChangeText={setUnitName}
              placeholder="e.g. Calculus II"
              placeholderTextColor={palette.muted}
            />
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: palette.primary }]}
              onPress={handleSuggest}
              disabled={suggesting}
            >
              {suggesting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.actionText}>Suggest topics</Text>
              )}
            </TouchableOpacity>

            {suggested.length > 0 && (
              <>
                <Text style={[styles.label, { color: palette.text, marginTop: 16 }]}>
                  Topics ({selected.length}/{MAX_TOPICS})
                </Text>
                <View style={styles.chips}>
                  {suggested.map((t) => {
                    const on = selected.includes(t);
                    return (
                      <TouchableOpacity
                        key={t}
                        style={[
                          styles.chip,
                          { borderColor: on ? palette.primary : palette.border, backgroundColor: on ? palette.primarySoft : palette.card },
                        ]}
                        onPress={() => toggleTopic(t)}
                      >
                        <Text style={[styles.chipText, { color: on ? palette.primary : palette.text }]}>{t}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.customRow}>
                  <TextInput
                    style={[styles.customInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
                    value={customTopic}
                    onChangeText={setCustomTopic}
                    placeholder="Add your own topic"
                    placeholderTextColor={palette.muted}
                    onSubmitEditing={addCustomTopic}
                  />
                  <TouchableOpacity
                    style={[styles.addBtn, { backgroundColor: palette.primary }]}
                    onPress={addCustomTopic}
                  >
                    <IconSymbol name="plus" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: palette.primary, marginTop: 16 }]}
                  onPress={handleStart}
                >
                  <Text style={styles.actionText}>
                    Start diagnostic · {selected.length * QUESTIONS_PER_TOPIC} questions
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </>
        )}

        {phase === 'generating' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={palette.primary} />
            <Text style={[styles.progressText, { color: palette.muted }]}>{genProgress}</Text>
          </View>
        )}

        {phase === 'answering' && current && (
          <>
            <View style={styles.progressRow}>
              <Text style={[styles.progressCount, { color: palette.muted }]}>
                {qIndex + 1} / {questions.length}
              </Text>
              <View style={[styles.topicBadge, { backgroundColor: palette.primarySoft }]}>
                <Text style={[styles.topicBadgeText, { color: palette.primary }]}>{current.topic}</Text>
              </View>
            </View>
            <View style={[styles.qCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <MathMarkdownText text={current.question} fontSize={15.5} color={palette.text} lineHeight={24} fontWeight="400" />
              {current.subParts && current.subParts.length > 0 && (
                <View style={styles.subPartsWrap}>
                  {current.subParts.map((sp: any, i: number) => (
                    <View key={i} style={styles.subPartRow}>
                      <Text style={[styles.subPartLabel, { color: palette.primary }]}>{sp.label || `(${String.fromCharCode(97 + i)})`}</Text>
                      <View style={styles.subPartBody}>
                        <MathMarkdownText text={sp.question || ''} fontSize={14} color={palette.text} lineHeight={21} fontWeight="400" />
                        <Text style={[styles.subPartMarks, { color: palette.muted }]}>{sp.marks ?? ''}{sp.marks !== undefined ? ' marks' : ''}</Text>
                        <TextInput
                          style={[styles.subAnswerInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.bg }]}
                          value={subAnswers[`${current.id}:${i}`] || ''}
                          onChangeText={(v) => setSubAnswers((prev) => ({ ...prev, [`${current.id}:${i}`]: v }))}
                          placeholder={`Answer ${sp.label || `(${String.fromCharCode(97 + i)})`}…`}
                          placeholderTextColor={palette.muted}
                          multiline
                        />
                      </View>
                    </View>
                  ))}
                </View>
              )}
              <Text style={[styles.marks, { color: palette.muted }]}>{current.marks} marks</Text>
            </View>
            {!(current.subParts && current.subParts.length > 0) && (
            <TextInput
              style={[styles.answerInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
              value={answers[current.id] || ''}
              onChangeText={(t) => setAnswers((prev) => ({ ...prev, [current.id]: t }))}
                placeholder={current.subParts && current.subParts.length > 0 ? 'Your answer \u2014 cover every part above\u2026' : 'Your answer\u2026'}
              placeholderTextColor={palette.muted}
              multiline
            />
            )}
            <View style={styles.navRow}>
              <TouchableOpacity
                style={[styles.navBtn, { borderColor: palette.border }, qIndex === 0 && styles.navOff]}
                onPress={() => setQIndex((i) => Math.max(0, i - 1))}
                disabled={qIndex === 0}
              >
                <Text style={[styles.navText, { color: palette.text }]}>Back</Text>
              </TouchableOpacity>
              {qIndex < questions.length - 1 ? (
                <TouchableOpacity
                  style={[styles.navBtn, styles.navPrimary, { backgroundColor: palette.primary }]}
                  onPress={() => setQIndex((i) => i + 1)}
                >
                  <Text style={styles.navPrimaryText}>Next</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.navBtn, styles.navPrimary, { backgroundColor: palette.primary }]}
                  onPress={handleSubmit}
                >
                  <Text style={styles.navPrimaryText}>Submit</Text>
                </TouchableOpacity>
              )}
            </View>
          </>
        )}

        {phase === 'grading' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={palette.primary} />
            <Text style={[styles.progressText, { color: palette.muted }]}>Marking your answers…</Text>
          </View>
        )}

        {phase === 'results' && (
          <>
            <View style={[styles.scoreCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text style={[styles.scorePct, { color: barColor(overall) }]}>{overall}%</Text>
              <Text style={[styles.scoreSub, { color: palette.muted }]}>overall · {unitName}</Text>
            </View>
            {scores.map((s) => (
              <View key={s.topic} style={styles.topicRow}>
                <View style={styles.topicHead}>
                  <Text style={[styles.topicName, { color: palette.text }]}>{s.topic}</Text>
                  <Text style={[styles.topicPct, { color: barColor(s.pct) }]}>{s.pct}%</Text>
                </View>
                <View style={[styles.barTrack, { backgroundColor: palette.border }]}>
                  <View style={[styles.barFill, { width: `${s.pct}%`, backgroundColor: barColor(s.pct) }]} />
                </View>
                <Text style={[styles.topicDetail, { color: palette.muted }]}>
                  {s.earned}/{s.max} marks · {s.asked} questions
                </Text>
              </View>
            ))}
            {weak && (
              <View style={[styles.weakCard, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                <Text style={[styles.weakTitle, { color: palette.text }]}>
                  Weakest: {weak.topic} ({weak.pct}%)
                </Text>
                <Text style={[styles.weakSub, { color: palette.muted }]}>
                  Drill it with a focused mock exam.
                </Text>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: palette.primary, marginTop: 10 }]}
                  onPress={() => handleDrill(weak.topic)}
                >
                  <Text style={styles.actionText}>Drill {weak.topic}</Text>
                </TouchableOpacity>
              </View>
            )}
            <TouchableOpacity
              style={[styles.actionBtn, styles.ghostBtn, { borderColor: palette.border }]}
              onPress={() => setPhase('setup')}
            >
              <Text style={[styles.ghostText, { color: palette.text }]}>Run another diagnostic</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 12.5, marginTop: 1 },
  body: { paddingHorizontal: 20, paddingBottom: 32 },
  label: { fontSize: 14, fontWeight: '800', marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  actionBtn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  actionText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  ghostBtn: { borderWidth: 1, backgroundColor: 'transparent', marginTop: 10 },
  ghostText: { fontSize: 14, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 13.5, fontWeight: '700' },
  customRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  customInput: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  addBtn: { width: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', paddingTop: 80, gap: 12 },
  progressText: { fontSize: 13.5, textAlign: 'center' },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  progressCount: { fontSize: 13, fontWeight: '700' },
  topicBadge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  topicBadgeText: { fontSize: 12, fontWeight: '800' },
  qCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  subPartsWrap: { marginTop: 12, gap: 10 },
  subPartRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  subPartLabel: { fontSize: 14, fontWeight: '800', minWidth: 30 },
  subPartBody: { flex: 1 },
  subPartMarks: { fontSize: 12, marginTop: 2 },
  marks: { fontSize: 12 },
  subAnswerInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 64,
    textAlignVertical: 'top',
    marginTop: 8,
  },
  answerInput: {
    borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, minHeight: 110, textAlignVertical: 'top', marginTop: 10,
  },
  navRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  navBtn: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  navOff: { opacity: 0.4 },
  navText: { fontSize: 14.5, fontWeight: '800' },
  navPrimary: { borderWidth: 0 },
  navPrimaryText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  scoreCard: { borderWidth: 1, borderRadius: 16, padding: 18, alignItems: 'center', marginBottom: 14 },
  scorePct: { fontSize: 44, fontWeight: '800', letterSpacing: -1 },
  scoreSub: { fontSize: 13, marginTop: 2 },
  topicRow: { marginBottom: 12 },
  topicHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  topicName: { fontSize: 14.5, fontWeight: '700' },
  topicPct: { fontSize: 14.5, fontWeight: '800' },
  barTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  topicDetail: { fontSize: 12, marginTop: 4 },
  weakCard: { borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 6 },
  weakTitle: { fontSize: 15, fontWeight: '800' },
  weakSub: { fontSize: 12.5, marginTop: 2 },
});

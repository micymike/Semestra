import { useState, useRef } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { PracticeService, PracticeProblem, ProblemType, DifficultyLevel, GenerationConfig } from '@/lib/practice-service';
import { MarkdownText } from '@/components/markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { GoalTrackerService } from '@/lib/goal-tracker-service';
import { AnimatedProgressBar } from '@/components/ui/animated-progress-bar';
import { FeedbackToast } from '@/components/ui/feedback-toast';
import { answerForProblem, isTextEntryProblem } from '@/lib/practice-problem-utils';

interface PracticeSessionProps {
  visible: boolean;
  onClose: () => void;
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
}

export function PracticeSession({ visible, onClose, sourceId, sourceTitle, sourceContent }: PracticeSessionProps) {
  const [phase, setPhase] = useState<'config' | 'generating' | 'study' | 'done'>('config');
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<DifficultyLevel | 0>(0);
  const [types, setTypes] = useState<ProblemType[]>(['mcq', 'fill-blank']);
  const [problems, setProblems] = useState<PracticeProblem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [userAnswer, setUserAnswer] = useState('');
  const [selectedOption, setSelectedOption] = useState(-1);
  const [showSolution, setShowSolution] = useState(false);
  const [showHint, setShowHint] = useState(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [points, setPoints] = useState(0);
  const [quizFeedback, setQuizFeedback] = useState('');
  const sessionStart = useRef<number | null>(null);

  const toggleType = (t: ProblemType) => {
    setTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  };

  const handleGenerate = async () => {
    setPhase('generating');
    setError('');
    try {
      const seenIds = await PracticeService.getSeenProblemIds();
      const config: GenerationConfig = {
        sourceId,
        sourceTitle,
        sourceContent,
        difficulty: difficulty === 0 ? undefined : difficulty,
        problemTypes: types,
        count,
        excludeProblemIds: seenIds.slice(-200),
        adaptiveDifficulty: difficulty === 0,
      };
      const generated = await PracticeService.generate(config);
      if (generated.length === 0) throw new Error('No problems generated. Try different settings.');
      setProblems(generated);
      setCurrentIdx(0);
      setResults({});
      setStreak(0);
      setBestStreak(0);
      setPoints(0);
      setQuizFeedback('');
      sessionStart.current = Date.now();
      setPhase('study');
    } catch (e: any) {
      setError(e.message || 'Failed to generate problems');
      setPhase('config');
    }
  };

  const handleSubmit = async () => {
    const problem = problems[currentIdx];
    const answer = answerForProblem(problem.type, problem.options, selectedOption, userAnswer);
    if (!answer) return;

    setLoading(true);
    const { correct, feedback: fb } = await PracticeService.gradeAnswer(problem, answer);
    setLoading(false);

    setResults(prev => ({ ...prev, [problem.id]: correct }));
    setFeedback(fb);
    setShowSolution(true);
    await GoalTrackerService.onCardStudied(sourceId, correct ? 3 : 0);

    if (correct) {
      const nextStreak = streak + 1;
      const earned = 10 + streak * 2;
      setStreak(nextStreak);
      setBestStreak(b => Math.max(b, nextStreak));
      setPoints(p => p + earned);
      if (nextStreak >= 5) setQuizFeedback(`🔥🔥🔥 On fire! +${earned} pts`);
      else if (nextStreak >= 3) setQuizFeedback(`🔥🔥 ${nextStreak} streak! +${earned} pts`);
      else if (nextStreak === 2) setQuizFeedback(`🔥 2 in a row! +${earned} pts`);
      else setQuizFeedback(`✅ Correct! +${earned} pts`);
    } else {
      if (streak >= 3) setQuizFeedback(`💔 Streak broken at ${streak}`);
      else setQuizFeedback(`😅 Not quite — keep going!`);
      setStreak(0);
    }
  };

  const handleNext = () => {
    if (currentIdx < problems.length - 1) {
      setCurrentIdx(i => i + 1);
      setUserAnswer('');
      setSelectedOption(-1);
      setShowSolution(false);
      setShowHint(0);
      setFeedback('');
      setQuizFeedback('');
    } else {
      setPhase('done');
    }
  };

  const handleClose = () => {
    if (sessionStart.current) {
      const minutes = Math.max(1, Math.round((Date.now() - sessionStart.current) / 60000));
      GoalTrackerService.onMinutesStudied(minutes, sourceId).catch(() => {});
      sessionStart.current = null;
    }
    setPhase('config');
    setProblems([]);
    setCurrentIdx(0);
    setUserAnswer('');
    setSelectedOption(-1);
    setShowSolution(false);
    setResults({});
    setFeedback('');
    setError('');
    onClose();
  };

  if (!visible) return null;

  const correctCount = Object.values(results).filter(r => r).length;

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>

          {phase === 'config' && (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>Practice Problems</Text>
                <TouchableOpacity onPress={handleClose}>
                  <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
                </TouchableOpacity>
              </View>
              <Text style={styles.subtitle} numberOfLines={1}>{sourceTitle}</Text>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <Text style={styles.label}>Number of Problems</Text>
              <View style={styles.countRow}>
                {[5, 10, 15, 20, 30].map(n => (
                  <TouchableOpacity key={n} style={[styles.countBtn, count === n && styles.countBtnActive]} onPress={() => setCount(n)}>
                    <Text style={[styles.countBtnText, count === n && styles.countBtnTextActive]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Difficulty (0 = Adaptive)</Text>
              <View style={styles.countRow}>
                {[0, 1, 2, 3, 4, 5].map(n => (
                  <TouchableOpacity key={n} style={[styles.countBtn, difficulty === n && styles.countBtnActive]} onPress={() => setDifficulty(n as DifficultyLevel | 0)}>
                    <Text style={[styles.countBtnText, difficulty === n && styles.countBtnTextActive]}>
                      {n === 0 ? 'Auto' : n}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Problem Types</Text>
              <View style={styles.typeRow}>
                {([
                  { t: 'mcq' as const, label: 'MCQ' },
                  { t: 'fill-blank' as const, label: 'Fill Blank' },
                  { t: 'short-answer' as const, label: 'Short Answer' },
                  { t: 'proof' as const, label: 'Proof' },
                  { t: 'true-false' as const, label: 'True/False' },
                ]).map(({ t, label }) => (
                  <TouchableOpacity key={t} style={[styles.typeBtn, types.includes(t) && styles.typeBtnActive]} onPress={() => toggleType(t)}>
                    <Text style={[styles.typeBtnText, types.includes(t) && styles.typeBtnTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={styles.startBtn} onPress={handleGenerate} disabled={types.length === 0}>
                <Text style={styles.startBtnText}>Generate {count} Problems</Text>
              </TouchableOpacity>
            </>
          )}

          {phase === 'generating' && (
            <View style={styles.centerContent}>
              <ActivityIndicator size="large" color="#10b981" />
              <Text style={styles.loadingText}>Generating all {count} practice problems...</Text>
              <Text style={[styles.loadingText, { textAlign: 'center' }]}>Large sets are built in smaller batches so questions are not silently cut off.</Text>
            </View>
          )}

          {phase === 'study' && problems[currentIdx] && (
            <PracticeView
              problem={problems[currentIdx]}
              index={currentIdx}
              total={problems.length}
              correctCount={correctCount}
              userAnswer={userAnswer}
              setUserAnswer={setUserAnswer}
              selectedOption={selectedOption}
              setSelectedOption={setSelectedOption}
              showSolution={showSolution}
              showHint={showHint}
              feedback={feedback}
              loading={loading}
              results={results}
              streak={streak}
              points={points}
              quizFeedback={quizFeedback}
              progress={(currentIdx + (showSolution ? 1 : 0)) / problems.length}
              onSubmit={handleSubmit}
              onNext={handleNext}
              onHint={() => setShowHint(h => Math.min(h + 1, problems[currentIdx].hints.length))}
              onClose={handleClose}
            />
          )}

          {phase === 'done' && (
            <View style={styles.centerContent}>
              <IconSymbol name="checkmark.circle.fill" size={48} color="#10b981" />
              <Text style={styles.doneTitle}>Session Complete!</Text>
              <Text style={styles.doneScore}>{correctCount} / {problems.length} correct</Text>
              <Text style={styles.donePct}>{Math.round((correctCount / problems.length) * 100)}%</Text>
              <View style={styles.doneStatsRow}>
                <View style={styles.doneStat}>
                  <Text style={styles.doneStatValue}>{points}</Text>
                  <Text style={styles.doneStatLabel}>Points</Text>
                </View>
                <View style={styles.doneStat}>
                  <Text style={styles.doneStatValue}>🔥 {bestStreak}</Text>
                  <Text style={styles.doneStatLabel}>Best Streak</Text>
                </View>
              </View>
              <Text style={styles.donePerfLabel}>
                {correctCount === problems.length ? '🏆 Perfect score!'
                  : correctCount / problems.length >= 0.8 ? '🔥 Excellent!'
                  : correctCount / problems.length >= 0.6 ? '💪 Great effort!'
                  : '📚 Keep practicing!'}
              </Text>
              <TouchableOpacity style={styles.startBtn} onPress={handleGenerate}>
                <Text style={styles.startBtnText}>Generate More</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.closeBtn} onPress={handleClose}>
                <Text style={styles.closeBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function PracticeView({ problem, index, total, correctCount, userAnswer, setUserAnswer, selectedOption, setSelectedOption, showSolution, showHint, feedback, loading, results, streak, points, quizFeedback, progress, onSubmit, onNext, onHint, onClose }: any) {
  return (
    <View style={styles.practiceRoot}>
      <AnimatedProgressBar progress={progress || 0} />
      <View style={styles.examTopBar}>
        <TouchableOpacity onPress={onClose}>
          <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
        </TouchableOpacity>
        <Text style={styles.counterText}>{index + 1} / {total} • {correctCount} correct{streak >= 2 ? ` • 🔥${streak}` : ''}</Text>
        <View style={[styles.diffBadge, { backgroundColor: PracticeService.getDifficultyColor(problem.difficulty) + '20', borderColor: PracticeService.getDifficultyColor(problem.difficulty) + '40' }]}>
          <Text style={[styles.diffBadgeText, { color: PracticeService.getDifficultyColor(problem.difficulty) }]}>
            {problem.difficulty}
          </Text>
        </View>
      </View>

      <FeedbackToast message={quizFeedback} correct={!!results?.[problem.id]} visible={showSolution} />

      <ScrollView
        style={styles.examScroll}
        contentContainerStyle={styles.examScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.questionBox}>
          <View style={styles.questionBadge}>
            <Text style={styles.questionBadgeText}>{problem.type.toUpperCase()}</Text>
          </View>
          <MarkdownText text={renderLatex(problem.question)} fontSize={15} color="#ffffff" lineHeight={22} />
        </View>

        {problem.type === 'mcq' && problem.options && (
          <View style={styles.optionsContainer}>
            {problem.options.map((opt: string, i: number) => (
              <TouchableOpacity key={i} style={[styles.optionBtn, selectedOption === i && styles.optionBtnSelected]} onPress={() => setSelectedOption(i)} disabled={showSolution}>
                <Text style={[styles.optionText, selectedOption === i && styles.optionTextSelected]}>
                  {String.fromCharCode(65 + i)}) {renderLatex(opt.replace(/^[A-Za-z][).]\s*/, ''))}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {isTextEntryProblem(problem.type) && (
          <TextInput
            style={[styles.textInput, problem.type === 'short-answer' && { minHeight: 60 }, problem.type === 'proof' && { minHeight: 100 }]}
            placeholder="Type your answer..."
            placeholderTextColor="#4a4a4a"
            value={userAnswer}
            onChangeText={setUserAnswer}
            multiline={problem.type !== 'fill-blank'}
            editable={!showSolution}
          />
        )}

        {problem.type === 'true-false' && (
          <View style={styles.optionsContainer}>
            {['True', 'False'].map((opt, i) => (
              <TouchableOpacity key={i} style={[styles.optionBtn, selectedOption === i && styles.optionBtnSelected]} onPress={() => setSelectedOption(i)} disabled={showSolution}>
                <Text style={[styles.optionText, selectedOption === i && styles.optionTextSelected]}>{opt}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {showHint > 0 && problem.hints && (
          <View style={styles.hintBox}>
            <Text style={styles.hintLabel}>💡 Hint {showHint}</Text>
            <Text style={styles.hintText}>{renderLatex(problem.hints[showHint - 1])}</Text>
          </View>
        )}

        {showSolution && (
          <View style={styles.solutionBox}>
            <Text style={[styles.solutionLabel, { color: results?.[problem.id] ? '#10b981' : '#ef4444' }]}>
              {feedback}
            </Text>
            <Text style={styles.solutionTitle}>Worked Solution:</Text>
            <MarkdownText text={renderLatex(problem.workedSolution)} fontSize={12} color="#d1d5db" lineHeight={18} />
          </View>
        )}
      </ScrollView>

      <View style={styles.examActions}>
        {!showSolution ? (
          <>
            {problem.hints?.length > 0 && showHint < problem.hints.length && (
              <TouchableOpacity style={styles.hintBtn} onPress={onHint}>
                <Text style={styles.hintBtnText}>💡 Hint</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.nextBtn, (selectedOption === -1 && !userAnswer) && { opacity: 0.5 }]}
              onPress={onSubmit}
              disabled={loading || (selectedOption === -1 && !userAnswer)}
            >
              {loading ? <ActivityIndicator size="small" color="#04130d" /> : <Text style={styles.nextBtnText}>Submit</Text>}
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity style={styles.nextBtn} onPress={onNext}>
            <Text style={styles.nextBtnText}>{index < total - 1 ? 'Next →' : 'Finish'}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  sheet: {
    backgroundColor: '#0a0a0a',
    borderRadius: 20,
    borderWidth: 1, borderColor: '#1b1b1b',
    padding: 20, paddingBottom: 30,
    width: '92%',
    maxWidth: 520,
    maxHeight: '88%',
    // Mobile-safe: allow the sheet to shrink instead of pushing the
    // ScrollView to zero height on small screens.
    flexGrow: 0,
    flexShrink: 1,
  },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  subtitle: { fontSize: 12, color: '#4b5563', marginBottom: 20 },
  label: { fontSize: 11, color: '#4b5563', fontWeight: '700', letterSpacing: 1.2, marginBottom: 10, marginTop: 8 },
  errorText: { color: '#ef4444', fontSize: 13, marginBottom: 12 },
  countRow: { flexDirection: 'row', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
  countBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: '#0c0c0c', borderWidth: 1, borderColor: '#1c1c1c' },
  countBtnActive: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: '#10b981' },
  countBtnText: { fontSize: 13, color: '#6b7280', fontWeight: '700' },
  countBtnTextActive: { color: '#10b981' },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  typeBtn: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: '#0c0c0c', borderWidth: 1, borderColor: '#1c1c1c' },
  typeBtnActive: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: '#10b981' },
  typeBtnText: { fontSize: 11, color: '#6b7280', fontWeight: '600' },
  typeBtnTextActive: { color: '#10b981' },
  startBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', marginTop: 12 },
  startBtnText: { color: '#04130d', fontSize: 15, fontWeight: '900' },
  centerContent: { alignItems: 'center', paddingVertical: 40, gap: 10 },
  loadingText: { color: '#6b7280', fontSize: 13 },
  doneTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff' },
  doneScore: { fontSize: 16, color: '#10b981', fontWeight: '700', marginTop: 8 },
  donePct: { fontSize: 36, fontWeight: '900', color: '#10b981' },
  closeBtn: { marginTop: 8, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: '#111', borderWidth: 1, borderColor: '#1c1c1c', paddingHorizontal: 30 },
  closeBtnText: { color: '#9ca3af', fontSize: 13, fontWeight: '600' },
  examTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexShrink: 0, width: '100%' },
  counterText: { fontSize: 13, fontWeight: '700', color: '#9ca3af' },
  diffBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
  diffBadgeText: { fontSize: 11, fontWeight: '800' },
  // Mobile fix: NEVER use flex:1 on a ScrollView inside an auto-sized modal
  // sheet — on small phones the parent has no bounded flex height so flex:1
  // collapses to 0 and questions disappear. flexShrink lets it take available
  // space and scroll the rest.
  practiceRoot: { width: '100%', flexGrow: 0, flexShrink: 1 },
  examScroll: { flexGrow: 0, flexShrink: 1, width: '100%', minHeight: 120, maxHeight: 420 },
  examScrollContent: { flexGrow: 0, paddingBottom: 8 },
  questionBox: { backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#1a1a1a', padding: 18, marginBottom: 16 },
  questionBadge: { backgroundColor: 'rgba(16,185,129,0.07)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.15)', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start', marginBottom: 12 },
  questionBadgeText: { fontSize: 9, color: '#10b981', fontWeight: '700', letterSpacing: 1.5 },
  optionsContainer: { gap: 8, marginBottom: 16 },
  optionBtn: { paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#1c1c1c', backgroundColor: '#0c0c0c' },
  optionBtnSelected: { borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.1)' },
  optionText: { color: '#d1d5db', fontSize: 13 },
  optionTextSelected: { color: '#10b981', fontWeight: '700' },
  textInput: { backgroundColor: '#111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: '#fff', fontSize: 14, marginBottom: 16 },
  hintBtn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: 'rgba(251,191,36,0.08)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.2)', marginBottom: 8 },
  hintBtnText: { color: '#fbbf24', fontSize: 13, fontWeight: '700' },
  hintBox: { backgroundColor: 'rgba(251,191,36,0.06)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.15)', borderRadius: 10, padding: 12, marginBottom: 12 },
  hintLabel: { fontSize: 11, color: '#fbbf24', fontWeight: '700', marginBottom: 4 },
  hintText: { fontSize: 12, color: '#d1d5db' },
  solutionBox: { backgroundColor: 'rgba(16,185,129,0.06)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.15)', borderRadius: 10, padding: 14, marginBottom: 12 },
  solutionLabel: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  solutionTitle: { fontSize: 11, color: '#4b5563', fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  examActions: { marginTop: 8, flexShrink: 0, width: '100%' },
  nextBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center' },
  nextBtnText: { color: '#04130d', fontSize: 15, fontWeight: '900' },

  doneStatsRow: { flexDirection: 'row', gap: 24, marginTop: 12 },
  doneStat: { alignItems: 'center' },
  doneStatValue: { fontSize: 20, fontWeight: '900', color: '#ffffff' },
  doneStatLabel: { fontSize: 11, color: '#6b7280', fontWeight: '600', marginTop: 2 },
  donePerfLabel: { fontSize: 15, fontWeight: '700', color: '#10b981', marginTop: 10 },
});

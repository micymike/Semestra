import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ExamSimulatorService, ExamSessionState, ExamResult, ExamQuestionType, ExamQuestion } from '@/lib/exam-simulator-service';
import { MarkdownText } from '@/components/markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { IconSymbol } from '@/components/ui/icon-symbol';

import { GoalTrackerService } from '@/lib/goal-tracker-service';

interface ExamSimulatorProps {
  visible: boolean;
  onClose: () => void;
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
}

export function ExamSimulator({ visible, onClose, sourceId, sourceTitle, sourceContent }: ExamSimulatorProps) {
  const [phase, setPhase] = useState<'config' | 'generating' | 'exam' | 'grading' | 'results'>('config');
  const [questionCount, setQuestionCount] = useState(4);
  const [durationMin, setDurationMin] = useState(120);
  const [questionTypes] = useState<ExamQuestionType[]>(['long-answer']);
  const [examState, setExamState] = useState<ExamSessionState | null>(null);
  const [result, setResult] = useState<ExamResult | null>(null);
  const [error, setError] = useState('');
  const [currentAnswer, setCurrentAnswer] = useState<string | number>('');
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const [savedExam, setSavedExam] = useState<ExamSessionState | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (visible && phase === 'config') {
      ExamSimulatorService.getActiveExam().then((saved) => {
        if (saved && saved.status === 'in-progress') {
          setSavedExam(saved);
          setShowResumePrompt(true);
        }
      });
    }
  }, [visible]);

  useEffect(() => {
    if (phase === 'exam' && examState?.status === 'in-progress') {
      timerRef.current = setInterval(() => {
        setExamState(prev => {
          if (!prev || prev.status !== 'in-progress') return prev;
          const next = ExamSimulatorService.tickTimer(prev, 1000);
          if (next.status === 'auto-submitted') {
            handleAutoSubmit(next);
          }
          return next;
        });
      }, 1000);
      return () => { if (timerRef.current) clearInterval(timerRef.current); };
    }
  }, [phase, examState?.status]);

  const handleAutoSubmit = async (state: ExamSessionState) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setPhase('grading');
    try {
      const r = await ExamSimulatorService.calculateResultWithAIGrading(state);
      setResult(r);
      setPhase('results');
      ExamSimulatorService.saveExamResult(r);
      ExamSimulatorService.clearActiveExam();
    } catch {
      const r = ExamSimulatorService.calculateResult(state);
      setResult(r);
      setPhase('results');
      ExamSimulatorService.saveExamResult(r);
      ExamSimulatorService.clearActiveExam();
    }
  };

  const handleGenerate = async () => {
    setPhase('generating');
    setError('');
    try {
      const state = await ExamSimulatorService.generateExam(
        sourceId, sourceTitle, sourceContent, questionCount, questionTypes, durationMin
      );
      const started = ExamSimulatorService.startExam(state);
      setExamState(started);
      setPhase('exam');
      await ExamSimulatorService.saveActiveExam(started);
    } catch (e: any) {
      setError(e.message || 'Failed to generate exam');
      setPhase('config');
    }
  };

  const handleAnswer = () => {
    if (!examState) return;
    const currentQ = examState.questions[examState.currentQuestionIndex];
    const updated = ExamSimulatorService.answerQuestion(examState, currentQ.id, currentAnswer);
    setExamState(updated);
    setCurrentAnswer('');
    ExamSimulatorService.saveActiveExam(updated);
    return updated;
  };

  const handleNext = () => {
    if (!examState) return;
    const updated = handleAnswer();
    if (!updated) return;
    const next = ExamSimulatorService.nextQuestion(updated);
    if (next.status === 'submitted' || next.status === 'auto-submitted') {
      handleSubmit(next);
    } else {
      setExamState(next);
      setCurrentAnswer('');
      ExamSimulatorService.saveActiveExam(next);
    }
  };

  const handleExit = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (examState) {
      await ExamSimulatorService.saveActiveExam(examState);
    }
    setPhase('config');
    setExamState(null);
    setCurrentAnswer('');
    onClose();
  };

  const handleResume = () => {
    if (!savedExam) return;
    setExamState(savedExam);
    setPhase('exam');
    setShowResumePrompt(false);
    setSavedExam(null);
  };

  const handleDiscard = async () => {
    await ExamSimulatorService.clearActiveExam();
    setShowResumePrompt(false);
    setSavedExam(null);
  };

  const handleSubmit = async (state?: ExamSessionState) => {
    const finalState = state || examState;
    if (!finalState) return;
    if (timerRef.current) clearInterval(timerRef.current);
    const submitted = ExamSimulatorService.submitExam(finalState);
    setPhase('grading');
    let r: ExamResult;
    try {
      r = await ExamSimulatorService.calculateResultWithAIGrading(submitted);
    } catch {
      r = ExamSimulatorService.calculateResult(submitted);
    }
    setResult(r);
    setPhase('results');
    ExamSimulatorService.saveExamResult(r);
    ExamSimulatorService.clearActiveExam();
    for (let i = 0; i < r.totalQuestions; i++) {
      GoalTrackerService.onCardStudied(sourceId, r.breakdown[i]?.correct ? 3 : 0);
    }
  };

  const handleClose = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setPhase('config');
    setExamState(null);
    setResult(null);
    setError('');
    setCurrentAnswer('');
    onClose();
  };

  if (!visible) return null;


  const sectionBQuestions = examState?.questions.filter(q => q.section === 'B') ?? [];
  const instructions = `Answer question ONE${sectionBQuestions.length > 0 ? ` and any other ${Math.min(2, sectionBQuestions.length)} questions` : ''}`;

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          {phase === 'config' && (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>Exam Simulator</Text>
                <TouchableOpacity onPress={handleClose}>
                  <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
                </TouchableOpacity>
              </View>
              <Text style={styles.subtitle} numberOfLines={1}>{sourceTitle}</Text>

              {showResumePrompt && savedExam && (
                <View style={styles.resumeBox}>
                  <Text style={styles.resumeTitle}>Resume Previous Exam?</Text>
                  <Text style={styles.resumeSub}>
                    You have an unfinished exam on &ldquo;{savedExam.sourceTitle}&rdquo; — Q{savedExam.currentQuestionIndex + 1}/{savedExam.questions.length}, {ExamSimulatorService.formatTimeRemaining(savedExam.timeRemainingMs)} remaining
                  </Text>
                  <View style={styles.resumeActions}>
                    <TouchableOpacity style={styles.resumeBtn} onPress={handleResume}>
                      <Text style={styles.resumeBtnText}>Resume</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.discardBtn} onPress={handleDiscard}>
                      <Text style={styles.discardBtnText}>Discard</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <View style={styles.formatInfoBox}>
                <Text style={styles.formatInfoTitle}>Kenyan University Exam Format</Text>
                <Text style={styles.formatInfoText}>Section A: Question ONE (30 marks) — Compulsory</Text>
                <Text style={styles.formatInfoText}>Section B: Questions 2–N (20 marks each) — Choose any 2</Text>
                <Text style={styles.formatInfoText}>Total: 70 marks • No multiple choice</Text>
                <Text style={styles.formatInfoText}>Types: Define, State, Show, Find, Prove, Derive...</Text>
              </View>

              <Text style={styles.label}>Number of Section B Questions</Text>
              <View style={styles.countRow}>
                {[2, 3, 4, 5].map(n => (
                  <TouchableOpacity key={n} style={[styles.countBtn, questionCount === n + 1 && styles.countBtnActive]} onPress={() => setQuestionCount(n + 1)}>
                    <Text style={[styles.countBtnText, questionCount === n + 1 && styles.countBtnTextActive]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Duration (minutes)</Text>
              <View style={styles.countRow}>
                {[60, 90, 120, 150, 180].map(n => (
                  <TouchableOpacity key={n} style={[styles.countBtn, durationMin === n && styles.countBtnActive]} onPress={() => setDurationMin(n)}>
                    <Text style={[styles.countBtnText, durationMin === n && styles.countBtnTextActive]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={styles.startBtn} onPress={handleGenerate}>
                <Text style={styles.startBtnText}>Start Exam</Text>
              </TouchableOpacity>
            </>
          )}

          {phase === 'generating' && (
            <View style={styles.centerContent}>
              <ActivityIndicator size="large" color="#10b981" />
              <Text style={styles.loadingText}>Generating exam questions...</Text>
            </View>
          )}

          {phase === 'grading' && (
            <View style={styles.centerContent}>
              <ActivityIndicator size="large" color="#fbbf24" />
              <Text style={styles.loadingText}>Grading your answers with AI...</Text>
              <Text style={styles.loadingSubtext}>This may take a few seconds</Text>
            </View>
          )}

          {phase === 'exam' && examState && (
            <ExamView
              state={examState}
              instructions={instructions}
              currentAnswer={currentAnswer}
              setCurrentAnswer={setCurrentAnswer}
              onNext={handleNext}
              onSubmit={() => handleSubmit()}
              onExit={handleExit}
              onFlag={() => setExamState(ExamSimulatorService.flagQuestion(examState, examState.questions[examState.currentQuestionIndex].id))}
            />
          )}

          {phase === 'results' && result && examState && (
            <ExamResults
              result={result}
              questions={examState.questions}
              onRetake={() => { setResult(null); setPhase('config'); }}
              onClose={handleClose}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

function ExamView({ state, instructions, currentAnswer, setCurrentAnswer, onNext, onSubmit, onExit, onFlag }: {
  state: ExamSessionState;
  instructions: string;
  currentAnswer: string | number;
  setCurrentAnswer: (v: string | number) => void;
  onNext: () => void;
  onSubmit: () => void;
  onExit: () => void;
  onFlag: () => void;
}) {
  const q = state.questions[state.currentQuestionIndex];
  const timeStr = ExamSimulatorService.formatTimeRemaining(state.timeRemainingMs);
  const isLow = state.timeRemainingMs < 60000;
  const isCritical = state.timeRemainingMs < 300000 && state.timeRemainingMs >= 60000;
  const isFlagged = state.flaggedQuestions.includes(q.id);
  const isLast = state.currentQuestionIndex === state.questions.length - 1;
  const prevQ = state.currentQuestionIndex > 0 ? state.questions[state.currentQuestionIndex - 1] : null;
  const showSectionHeader = !prevQ || prevQ.section !== q.section;

  const hasSubParts = q.subParts && q.subParts.length > 0;
  const [subAnswers, setSubAnswers] = useState<Record<number, string>>({});

  useEffect(() => {
    setSubAnswers({});
  }, [state.currentQuestionIndex]);

  const handleNextOrSubmit = () => {
    if (hasSubParts) {
      const combined = q.subParts!.map((sp, i) => `${sp.label} ${subAnswers[i] || ''}`).join('\n\n');
      setCurrentAnswer(combined);
    }
    if (isLast) onSubmit();
    else onNext();
  };

  const canProceed = hasSubParts
    ? Object.values(subAnswers).some(v => v.trim().length > 0)
    : (currentAnswer as string).trim().length > 0;

  return (
    <>
      <View style={styles.examTopBar}>
        <TouchableOpacity onPress={onExit} style={styles.exitBtn}>
          <IconSymbol name="xmark" size={12} color="#9ca3af" />
          <Text style={styles.exitBtnText}>Exit</Text>
        </TouchableOpacity>
        <Text style={[styles.timerText, isLow && { color: '#ef4444' }, isCritical && { color: '#fbbf24' }]}>
          ⏱ {timeStr}
        </Text>
        <Text style={styles.counterText}>
          Q{state.currentQuestionIndex + 1} / {state.questions.length}
        </Text>
        <TouchableOpacity onPress={onFlag}>
          <IconSymbol name={isFlagged ? 'flag.fill' : 'flag'} size={18} color={isFlagged ? '#fbbf24' : '#6b7280'} />
        </TouchableOpacity>
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((state.currentQuestionIndex + 1) / state.questions.length) * 100}%` }]} />
      </View>

      {state.currentQuestionIndex === 0 && (
        <View style={styles.instructionsBox}>
          <Text style={styles.instructionsLabel}>INSTRUCTIONS</Text>
          <Text style={styles.instructionsText}>{instructions}</Text>
        </View>
      )}

      <ScrollView style={styles.examScroll}>
        {showSectionHeader && (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {q.section === 'A' ? 'SECTION A' : 'SECTION B'}
            </Text>
            <Text style={styles.sectionSub}>
              {q.section === 'A' ? '30 Marks — Compulsory' : '20 Marks Each — Choose Any 2'}
            </Text>
          </View>
        )}

        <View style={styles.questionBox}>
          <View style={styles.questionHeader}>
            <View style={[styles.questionBadge, q.isCompulsory ? styles.compulsoryBadge : styles.sectionBadge]}>
              <Text style={[styles.questionBadgeText, q.isCompulsory ? styles.compulsoryBadgeText : styles.sectionBadgeText]}>
                {q.isCompulsory ? 'COMPULSORY' : `SECTION ${q.section}`}
              </Text>
            </View>
            <Text style={styles.marksText}>[{q.marks} marks]</Text>
          </View>
          <MarkdownText text={renderLatex(q.question)} fontSize={15} color="#ffffff" lineHeight={22} />

          {hasSubParts ? (
            <View style={styles.subPartsContainer}>
              {q.subParts!.map((sp, i) => (
                <View key={i} style={styles.subPartBlock}>
                  <View style={styles.subPartRow}>
                    <Text style={styles.subPartLabel}>{sp.label}</Text>
                    <View style={styles.subPartContent}>
                      <MarkdownText text={renderLatex(sp.question)} fontSize={13} color="#d1d5db" lineHeight={19} />
                    </View>
                    <Text style={styles.subPartMarks}>[{sp.marks}]</Text>
                  </View>
                  <TextInput
                    style={styles.subPartInput}
                    placeholder={`Answer for ${sp.label}...`}
                    placeholderTextColor="#4a4a4a"
                    value={subAnswers[i] || ''}
                    onChangeText={(text) => setSubAnswers(prev => ({ ...prev, [i]: text }))}
                    multiline
                    textAlignVertical="top"
                  />
                </View>
              ))}
            </View>
          ) : (
            <TextInput
              style={[styles.textInput, { minHeight: 120 }]}
              placeholder="Write your answer here..."
              placeholderTextColor="#4a4a4a"
              value={currentAnswer as string}
              onChangeText={setCurrentAnswer}
              multiline
              textAlignVertical="top"
            />
          )}
        </View>
      </ScrollView>

      <View style={styles.examActions}>
        {!isLast ? (
          <TouchableOpacity style={styles.nextBtn} onPress={handleNextOrSubmit} disabled={!canProceed}>
            <Text style={styles.nextBtnText}>Next →</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.submitBtn} onPress={handleNextOrSubmit} disabled={!canProceed}>
            <Text style={styles.submitBtnText}>Submit Exam</Text>
          </TouchableOpacity>
        )}
      </View>
    </>
  );
}

function ExamResults({ result, questions, onRetake, onClose }: {
  result: ExamResult;
  questions: ExamQuestion[];
  onRetake: () => void;
  onClose: () => void;
}) {
  const pct = result.scorePercentage;
  const sectionABreakdown = result.breakdown.filter((_, i) => questions[i]?.section === 'A');
  const sectionBBreakdown = result.breakdown.filter((_, i) => questions[i]?.section === 'B');
  const sectionAEarned = sectionABreakdown.reduce((sum, b) => sum + b.earnedMarks, 0);
  const sectionATotal = sectionABreakdown.reduce((sum, b) => sum + b.marks, 0);
  const sectionBEarned = sectionBBreakdown.reduce((sum, b) => sum + b.earnedMarks, 0);
  const sectionBTotal = sectionBBreakdown.reduce((sum, b) => sum + b.marks, 0);

  return (
    <ScrollView style={styles.resultScroll}>
      <View style={styles.resultHeader}>
        <Text style={styles.resultTitle}>Exam Complete!</Text>
        <Text style={styles.resultScore}>{pct}%</Text>
        <Text style={styles.resultSub}>
          {result.correctCount}/{result.totalQuestions} questions • {result.earnedMarks}/{result.totalMarks} marks
        </Text>
      </View>

      <View style={styles.sectionResultBox}>
        <Text style={styles.sectionResultTitle}>Section A — Compulsory</Text>
        <Text style={styles.sectionResultMarks}>{sectionAEarned}/{sectionATotal} marks</Text>
      </View>

      <View style={styles.sectionResultBox}>
        <Text style={styles.sectionResultTitle}>Section B — Choice</Text>
        <Text style={styles.sectionResultMarks}>{sectionBEarned}/{sectionBTotal} marks</Text>
      </View>

      <View style={styles.resultBreakdown}>
        <Text style={styles.breakdownTitle}>Question Breakdown</Text>
        {result.breakdown.map((b, i) => {
          const q = questions[i];
          return (
            <View key={i} style={[styles.breakdownRow, !b.correct && styles.breakdownRowWrong]}>
              <View style={[styles.breakdownIcon, b.correct ? { backgroundColor: 'rgba(16,185,129,0.15)' } : { backgroundColor: 'rgba(239,68,68,0.15)' }]}>
                <IconSymbol name={b.correct ? 'checkmark' : 'xmark'} size={12} color={b.correct ? '#10b981' : '#ef4444'} />
              </View>
              <View style={styles.breakdownQContainer}>
                <Text style={styles.breakdownQSection}>Section {q?.section} • {b.earnedMarks}/{b.marks} marks</Text>
                <Text style={styles.breakdownQ} numberOfLines={2}>{b.question}</Text>
                {b.feedback ? (
                  <Text style={styles.breakdownFeedback} numberOfLines={4}>{b.feedback}</Text>
                ) : !b.correct ? (
                  <Text style={styles.breakdownAns} numberOfLines={3}>Model: {b.correctAnswer}</Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.resultActions}>
        <TouchableOpacity style={styles.retakeBtn} onPress={onRetake}>
          <IconSymbol name="arrow.clockwise" size={14} color="#10b981" />
          <Text style={styles.retakeBtnText}>Retake</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
          <Text style={styles.doneBtnText}>Done</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0,
    padding: 20, paddingBottom: 40, maxHeight: '90%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  subtitle: { fontSize: 12, color: '#4b5563', marginBottom: 20 },
  label: { fontSize: 11, color: '#4b5563', fontWeight: '700', letterSpacing: 1.2, marginBottom: 10, marginTop: 8 },
  errorText: { color: '#ef4444', fontSize: 13, marginBottom: 12 },
  resumeBox: { backgroundColor: 'rgba(16,185,129,0.06)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)', padding: 14, marginBottom: 16 },
  resumeTitle: { color: '#10b981', fontSize: 14, fontWeight: '800', marginBottom: 4 },
  resumeSub: { color: '#9ca3af', fontSize: 12, marginBottom: 10, lineHeight: 17 },
  resumeActions: { flexDirection: 'row', gap: 8 },
  resumeBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: '#10b981', alignItems: 'center' },
  resumeBtnText: { color: '#04130d', fontSize: 13, fontWeight: '800' },
  discardBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.08)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)', alignItems: 'center' },
  discardBtnText: { color: '#ef4444', fontSize: 13, fontWeight: '700' },
  formatInfoBox: { backgroundColor: '#0c0c0c', borderRadius: 12, borderWidth: 1, borderColor: '#1c1c1c', padding: 14, marginBottom: 16 },
  formatInfoTitle: { fontSize: 12, color: '#10b981', fontWeight: '800', letterSpacing: 0.5, marginBottom: 8 },
  formatInfoText: { fontSize: 12, color: '#9ca3af', lineHeight: 18, marginBottom: 2 },
  countRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  countBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#0c0c0c', borderWidth: 1, borderColor: '#1c1c1c' },
  countBtnActive: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: '#10b981' },
  countBtnText: { fontSize: 14, color: '#6b7280', fontWeight: '700' },
  countBtnTextActive: { color: '#10b981' },
  startBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', marginTop: 12 },
  startBtnText: { color: '#04130d', fontSize: 15, fontWeight: '900' },
  centerContent: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  loadingText: { color: '#6b7280', fontSize: 13 },
  loadingSubtext: { color: '#4b5563', fontSize: 11, marginTop: 4 },
  examTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 },
  exitBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  exitBtnText: { color: '#9ca3af', fontSize: 11, fontWeight: '600' },
  timerText: { fontSize: 18, fontWeight: '900', color: '#10b981' },
  counterText: { fontSize: 14, fontWeight: '700', color: '#9ca3af' },
  progressTrack: { height: 3, backgroundColor: '#111', borderRadius: 2, marginBottom: 16, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: '#10b981', borderRadius: 2 },
  instructionsBox: { backgroundColor: 'rgba(251,191,36,0.06)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(251,191,36,0.2)', padding: 12, marginBottom: 14 },
  instructionsLabel: { fontSize: 9, color: '#fbbf24', fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  instructionsText: { fontSize: 13, color: '#fbbf24', fontWeight: '600' },
  examScroll: { flex: 1, maxHeight: 400 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: 4 },
  sectionTitle: { fontSize: 14, fontWeight: '900', color: '#10b981', letterSpacing: 1 },
  sectionSub: { fontSize: 11, color: '#6b7280', fontWeight: '600' },
  questionBox: { backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#1a1a1a', padding: 18, marginBottom: 16 },
  questionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  questionBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  compulsoryBadge: { backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  sectionBadge: { backgroundColor: 'rgba(16,185,129,0.07)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.15)' },
  questionBadgeText: { fontSize: 9, fontWeight: '700', letterSpacing: 1.5 },
  compulsoryBadgeText: { color: '#ef4444' },
  sectionBadgeText: { color: '#10b981' },
  marksText: { fontSize: 12, color: '#fbbf24', fontWeight: '700' },
  subPartsContainer: { marginTop: 14, gap: 14 },
  subPartBlock: { gap: 6 },
  subPartRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  subPartLabel: { fontSize: 13, color: '#10b981', fontWeight: '800', minWidth: 24 },
  subPartContent: { flex: 1 },
  subPartMarks: { fontSize: 11, color: '#6b7280', fontWeight: '600', marginTop: 2 },
  subPartInput: { backgroundColor: '#111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, color: '#fff', fontSize: 13, minHeight: 60 },
  textInput: { backgroundColor: '#111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: '#fff', fontSize: 14, marginBottom: 16 },
  examActions: { marginTop: 8 },
  nextBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center' },
  nextBtnText: { color: '#04130d', fontSize: 15, fontWeight: '900' },
  submitBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#fbbf24', alignItems: 'center' },
  submitBtnText: { color: '#1a1300', fontSize: 15, fontWeight: '900' },
  resultScroll: { flex: 1 },
  resultHeader: { alignItems: 'center', marginBottom: 20 },
  resultTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 8 },
  resultScore: { fontSize: 48, fontWeight: '900', color: '#10b981' },
  resultSub: { fontSize: 13, color: '#6b7280', marginTop: 4 },
  sectionResultBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#0c0c0c', borderRadius: 10, borderWidth: 1, borderColor: '#1c1c1c', padding: 12, marginBottom: 8 },
  sectionResultTitle: { fontSize: 13, color: '#d1d5db', fontWeight: '700' },
  sectionResultMarks: { fontSize: 14, color: '#10b981', fontWeight: '800' },
  resultBreakdown: { marginBottom: 20, marginTop: 8 },
  breakdownTitle: { fontSize: 12, color: '#4b5563', fontWeight: '700', letterSpacing: 1, marginBottom: 12 },
  breakdownRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#111' },
  breakdownRowWrong: { backgroundColor: 'rgba(239,68,68,0.03)' },
  breakdownIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  breakdownQContainer: { flex: 1 },
  breakdownQSection: { fontSize: 10, color: '#6b7280', fontWeight: '600', marginBottom: 2 },
  breakdownQ: { fontSize: 12, color: '#d1d5db' },
  breakdownAns: { fontSize: 11, color: '#10b981', fontWeight: '600', marginTop: 4 },
  breakdownFeedback: { fontSize: 11, color: '#9ca3af', marginTop: 4, lineHeight: 16 },
  resultActions: { flexDirection: 'row', gap: 10 },
  retakeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.08)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)' },
  retakeBtnText: { color: '#10b981', fontSize: 13, fontWeight: '700' },
  doneBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#111', borderWidth: 1, borderColor: '#1c1c1c' },
  doneBtnText: { color: '#9ca3af', fontSize: 13, fontWeight: '600' },
});

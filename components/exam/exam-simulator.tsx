import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ExamSimulatorService, ExamSessionState, ExamResult, ExamQuestionType, ExamQuestion } from '@/lib/exam-simulator-service';
import { stashExamSource, type ExamSourceMode } from '@/lib/exam-source-stash';
import { MarkdownText } from '@/components/markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { error as logError } from '@/lib/logger';

import { GoalTrackerService } from '@/lib/goal-tracker-service';

interface ExamSimulatorProps {
  visible: boolean;
  onClose: () => void;
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
  mode?: ExamSourceMode;
  /** 'modal' = bottom sheet (legacy), 'page' = full-screen route */
  variant?: 'modal' | 'page';
}

export function ExamSimulator({ visible, onClose, sourceId, sourceTitle, sourceContent, variant = 'modal', mode = 'notes' }: ExamSimulatorProps) {
  const isPage = variant === 'page';
  const [phase, setPhase] = useState<'config' | 'generating' | 'exam' | 'grading' | 'results'>('config');
  const [questionCount, setQuestionCount] = useState(4);
  const [durationMin, setDurationMin] = useState(120);
  const [questionTypes] = useState<ExamQuestionType[]>(['long-answer']);
  const [markingMode, setMarkingMode] = useState<'per-question' | 'full-paper'>('per-question');
  const [examState, setExamState] = useState<ExamSessionState | null>(null);
  const [result, setResult] = useState<ExamResult | null>(null);
  const [error, setError] = useState('');
  const [currentAnswer, setCurrentAnswer] = useState<string | number>('');
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const [savedExam, setSavedExam] = useState<ExamSessionState | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionStart = useRef<number | null>(null);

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
      ExamSimulatorService.saveExamResult({ ...r, title: sourceTitle, completedAt: Date.now() });
      ExamSimulatorService.clearActiveExam();
    } catch {
      const r = ExamSimulatorService.calculateResult(state);
      setResult(r);
      setPhase('results');
      ExamSimulatorService.saveExamResult({ ...r, title: sourceTitle, completedAt: Date.now() });
      ExamSimulatorService.clearActiveExam();
    }
  };

  const handleGenerate = async () => {
    setPhase('generating');
    setError('');
    try {
      const state = await ExamSimulatorService.generateExam(
        sourceId, sourceTitle, sourceContent, questionCount, questionTypes, durationMin, mode
      );
      const started = ExamSimulatorService.startExam(state);
      setExamState(started);
      sessionStart.current = Date.now();
      setPhase('exam');
      await ExamSimulatorService.saveActiveExam(started);
    } catch (e: any) {
      const message = e?.message || 'Failed to generate exam';
      logError('[ExamSimulator] Exam generation failed:', {
        sourceId,
        sourceTitle,
        sourceContentLength: sourceContent?.length ?? 0,
        questionCount,
        questionTypes,
        message,
        stack: e?.stack,
        raw: e,
      });
      setError(message);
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
    ExamSimulatorService.saveExamResult({ ...r, title: sourceTitle, completedAt: Date.now() });
    ExamSimulatorService.clearActiveExam();
    for (let i = 0; i < r.totalQuestions; i++) {
      GoalTrackerService.onCardStudied(sourceId, r.breakdown[i]?.correct ? 3 : 0);
    }
  };

  const handleClose = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (sessionStart.current) {
      const minutes = Math.max(1, Math.round((Date.now() - sessionStart.current) / 60000));
      GoalTrackerService.onMinutesStudied(minutes, sourceId).catch(() => {});
      sessionStart.current = null;
    }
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

  const body = (
    <>
          {phase === 'config' && (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>Exam Simulator</Text>
                <TouchableOpacity onPress={handleClose}>
                  <IconSymbol name="xmark.circle.fill" size={22} color="#4B5563" />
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

              <Text style={styles.label}>Marking Mode</Text>
              <View style={styles.markingModeRow}>
                <TouchableOpacity
                  style={[styles.markingModeBtn, markingMode === 'per-question' && styles.markingModeBtnActive]}
                  onPress={() => setMarkingMode('per-question')}
                >
                  <Text style={[styles.markingModeBtnText, markingMode === 'per-question' && styles.markingModeBtnTextActive]}>Per Question</Text>
                  <Text style={styles.markingModeSubText}>Get AI feedback after each answer</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.markingModeBtn, markingMode === 'full-paper' && styles.markingModeBtnActive]}
                  onPress={() => setMarkingMode('full-paper')}
                >
                  <Text style={[styles.markingModeBtnText, markingMode === 'full-paper' && styles.markingModeBtnTextActive]}>Full Paper</Text>
                  <Text style={styles.markingModeSubText}>Grade everything at the end</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={styles.startBtn} onPress={handleGenerate}>
                <Text style={styles.startBtnText}>Start Exam</Text>
              </TouchableOpacity>
            </>
          )}

          {phase === 'generating' && (
            <View style={styles.centerContent}>
              <ActivityIndicator size="large" color="#0F766E" />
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
              markingMode={markingMode}
              isPage={isPage}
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
              isPage={isPage}
              onRetake={() => { setResult(null); setPhase('config'); }}
              onClose={handleClose}
            />
          )}
    </>
  );

  if (isPage) {
    // config/generating/grading scroll; exam + results manage their own layout
    const scrollable = phase === 'config' || phase === 'generating' || phase === 'grading';
    return (
      <View style={styles.pageRoot}>
        {scrollable ? (
          <ScrollView contentContainerStyle={styles.pageScroll} keyboardShouldPersistTaps="handled">
            {body}
          </ScrollView>
        ) : (
          <View style={styles.pageInner}>{body}</View>
        )}
      </View>
    );
  }

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          {body}
        </View>
      </View>
    </Modal>
  );
}

/**
 * Entry-point shim: drops the source into the in-memory stash and routes to
 * the full-page /exam-simulator screen. Lets existing callers keep their
 * `setShowExam(true)` logic untouched.
 */
export function ExamSimulatorLauncher({ visible, onClose, sourceId, sourceTitle, sourceContent, mode }: ExamSimulatorProps) {
  const router = useRouter();

  useEffect(() => {
    if (!visible) return;
    stashExamSource({ sourceId, sourceTitle, sourceContent, mode });
    router.push('/exam-simulator');
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return null;
}

function ExamView({ state, instructions, currentAnswer, setCurrentAnswer, markingMode, isPage, onNext, onSubmit, onExit, onFlag }: {
  state: ExamSessionState;
  instructions: string;
  currentAnswer: string | number;
  setCurrentAnswer: (v: string | number) => void;
  markingMode: 'per-question' | 'full-paper';
  isPage: boolean;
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
  const [hints, setHints] = useState<Record<number, string>>({});
  const [explanations, setExplanations] = useState<Record<number, string>>({});
  const [showModelAnswer, setShowModelAnswer] = useState(false);
  const [questionFeedback, setQuestionFeedback] = useState<{ earnedMarks: number; feedback: string; correctWording: string; encouragement: string } | null>(null);
  const [subFeedback, setSubFeedback] = useState<Record<number, { earnedMarks: number; feedback: string; correctWording: string; encouragement: string }>>({});
  const [loadingIdx, setLoadingIdx] = useState<number | null>(null);
  const [loadingAction, setLoadingAction] = useState<'grading' | 'hint' | 'explain' | ''>('');

  useEffect(() => {
    setSubAnswers({});
    setHints({});
    setExplanations({});
    setShowModelAnswer(false);
    setQuestionFeedback(null);
    setSubFeedback({});
    setLoadingIdx(null);
    setLoadingAction('');
  }, [state.currentQuestionIndex]);

  const buildFullQuestionText = () => {
    let text = q.question;
    if (q.subParts) {
      text += '\n' + q.subParts.map(sp => `${sp.label} ${sp.question} [${sp.marks} marks]`).join('\n');
    }
    return text;
  };

  const buildStudentAnswer = () => {
    if (hasSubParts) {
      return q.subParts!.map((sp, i) => `${sp.label} ${subAnswers[i] || ''}`).join('\n\n');
    }
    return String(currentAnswer || '');
  };

  const handleGradeQuestion = async () => {
    const answer = buildStudentAnswer();
    if (!answer.trim()) return;
    setLoadingIdx(-1);
    setLoadingAction('grading');
    try {
      const result = await ExamSimulatorService.gradeQuestionViaAI(buildFullQuestionText(), answer, q.correctAnswer, q.marks);
      setQuestionFeedback(result);
    } catch {
      setQuestionFeedback({ earnedMarks: 0, feedback: 'Unable to grade. Try again.', correctWording: '', encouragement: '' });
    } finally {
      setLoadingIdx(null);
      setLoadingAction('');
    }
  };

  // Grade one sub-part (individual question) on its own: uses only that part's
  // question + that part's answer, out of that part's marks.
  const handleGradeSubPart = async (i: number) => {
    const sp = q.subParts![i];
    const answer = (subAnswers[i] || '').trim();
    if (!answer) return;
    setLoadingIdx(i);
    setLoadingAction('grading');
    try {
      const result = await ExamSimulatorService.gradeQuestionViaAI(
        `${sp.label} ${sp.question}`,
        answer,
        q.correctAnswer,
        sp.marks,
      );
      setSubFeedback(prev => ({ ...prev, [i]: result }));
    } catch {
      setSubFeedback(prev => ({ ...prev, [i]: { earnedMarks: 0, feedback: 'Unable to grade. Try again.', correctWording: '', encouragement: '' } }));
    } finally {
      setLoadingIdx(null);
      setLoadingAction('');
    }
  };

  const handleGetHint = async (idx: number, questionText: string) => {
    if (hints[idx]) { setHints(prev => ({ ...prev, [idx]: '' })); return; }
    setLoadingIdx(idx);
    setLoadingAction('hint');
    try {
      const result = await ExamSimulatorService.getHint(questionText);
      setHints(prev => ({ ...prev, [idx]: result.hint }));
    } catch {
      setHints(prev => ({ ...prev, [idx]: 'Unable to generate a hint right now.' }));
    } finally {
      setLoadingIdx(null);
      setLoadingAction('');
    }
  };

  const handleExplain = async (idx: number, questionText: string) => {
    if (explanations[idx]) { setExplanations(prev => ({ ...prev, [idx]: '' })); return; }
    setLoadingIdx(idx);
    setLoadingAction('explain');
    try {
      const result = await ExamSimulatorService.explainQuestion(questionText);
      setExplanations(prev => ({ ...prev, [idx]: result.explanation }));
    } catch {
      setExplanations(prev => ({ ...prev, [idx]: 'Unable to generate an explanation right now.' }));
    } finally {
      setLoadingIdx(null);
      setLoadingAction('');
    }
  };

  const handleNextOrSubmit = () => {
    if (hasSubParts) {
      const combined = buildStudentAnswer();
      setCurrentAnswer(combined);
    }
    if (isLast) onSubmit();
    else onNext();
  };

  const canProceed = hasSubParts
    ? Object.values(subAnswers).some(v => v.trim().length > 0)
    : (currentAnswer as string).trim().length > 0;

  const hasAnswer = canProceed;

  return (
    <>
      <View style={styles.examTopBar}>
        <TouchableOpacity onPress={onExit} style={styles.exitBtn}>
          <IconSymbol name="xmark" size={12} color="#4B5563" />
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

      <ScrollView style={isPage ? styles.examScrollPage : styles.examScroll}>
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
          <MarkdownText text={renderLatex(q.question)} fontSize={15} color="#11181C" lineHeight={22} />

          {hasSubParts ? (
            <View style={styles.subPartsContainer}>
              {q.subParts!.map((sp, i) => (
                <View key={i} style={styles.subPartBlock}>
                  <View style={styles.subPartRow}>
                    <Text style={styles.subPartLabel}>{sp.label}</Text>
                    <View style={styles.subPartContent}>
                      <MarkdownText text={renderLatex(sp.question)} fontSize={13} color="#4B5563" lineHeight={19} />
                    </View>
                    <Text style={styles.subPartMarks}>[{sp.marks}]</Text>
                  </View>
                  <TextInput
                    style={styles.subPartInput}
                    placeholder={`Answer for ${sp.label}...`}
                    placeholderTextColor="#4B5563"
                    value={subAnswers[i] || ''}
                    onChangeText={(text) => setSubAnswers(prev => ({ ...prev, [i]: text }))}
                    multiline
                    textAlignVertical="top"
                  />

                  {/* Per individual-question actions — attached to THIS part,
                      not a shared bar at the end of the whole question */}
                  {markingMode === 'per-question' && (
                    <>
                      <View style={styles.aiActionRow}>
                        <TouchableOpacity
                          style={[styles.aiActionBtn, styles.hintBtn]}
                          onPress={() => handleGetHint(i, `${sp.label} ${sp.question}`)}
                          disabled={loadingIdx !== null}
                        >
                          <Text style={styles.aiActionBtnText}>{hints[i] ? '✕ Hint' : '💡 Hint'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.aiActionBtn, styles.explainBtn]}
                          onPress={() => handleExplain(i, `${sp.label} ${sp.question}`)}
                          disabled={loadingIdx !== null}
                        >
                          <Text style={styles.aiActionBtnText}>{explanations[i] ? '✕ Explain' : '📖 Explain'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.aiActionBtn, styles.submitSubBtn]}
                          onPress={() => handleGradeSubPart(i)}
                          disabled={loadingIdx !== null || !(subAnswers[i] || '').trim()}
                        >
                          <Text style={styles.aiActionBtnText}>
                            {loadingIdx === i && loadingAction === 'grading' ? 'Grading...' : '✓ Submit'}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {loadingIdx === i && loadingAction === 'hint' && (
                        <View style={styles.aiLoadingBox}>
                          <ActivityIndicator size="small" color="#fbbf24" />
                          <Text style={styles.aiLoadingText}>Generating hint...</Text>
                        </View>
                      )}
                      {hints[i] && loadingIdx !== i && (
                        <View style={styles.hintBox}>
                          <Text style={styles.hintLabel}>💡 HINT</Text>
                          <MarkdownText text={renderLatex(hints[i])} fontSize={12} color="#fbbf24" lineHeight={17} />
                        </View>
                      )}
                      {loadingIdx === i && loadingAction === 'explain' && (
                        <View style={styles.aiLoadingBox}>
                          <ActivityIndicator size="small" color="#3b82f6" />
                          <Text style={styles.aiLoadingText}>Explaining...</Text>
                        </View>
                      )}
                      {explanations[i] && loadingIdx !== i && (
                        <View style={styles.explainBox}>
                          <Text style={styles.explainLabel}>📖 EXPLANATION</Text>
                          <MarkdownText text={renderLatex(explanations[i])} fontSize={12} color="#93c5fd" lineHeight={17} />
                        </View>
                      )}

                      {loadingIdx === i && loadingAction === 'grading' && !subFeedback[i] && (
                        <View style={styles.aiLoadingBox}>
                          <ActivityIndicator size="small" color="#0F766E" />
                          <Text style={styles.aiLoadingText}>Grading your answer...</Text>
                        </View>
                      )}
                      {subFeedback[i] && (
                        <View style={styles.questionFeedbackBox}>
                          <View style={styles.feedbackHeader}>
                            <Text style={styles.feedbackMarks}>{subFeedback[i].earnedMarks}/{sp.marks} marks</Text>
                            <Text style={styles.feedbackPct}>{Math.round((subFeedback[i].earnedMarks / sp.marks) * 100)}%</Text>
                          </View>
                          {subFeedback[i].encouragement ? (
                            <Text style={styles.feedbackEncouragement}>{subFeedback[i].encouragement}</Text>
                          ) : null}
                          {subFeedback[i].feedback ? (
                            <View style={styles.feedbackSection}>
                              <Text style={styles.feedbackSectionLabel}>Feedback</Text>
                              <MarkdownText text={renderLatex(subFeedback[i].feedback)} fontSize={12} color="#4B5563" lineHeight={17} />
                            </View>
                          ) : null}
                          {subFeedback[i].correctWording ? (
                            <View style={styles.feedbackSection}>
                              <Text style={styles.feedbackSectionLabel}>Correct Wording</Text>
                              <MarkdownText text={renderLatex(subFeedback[i].correctWording)} fontSize={12} color="#0F766E" lineHeight={17} />
                            </View>
                          ) : null}
                        </View>
                      )}
                    </>
                  )}
                </View>
              ))}
            </View>
          ) : (
            <View>
              <TextInput
                style={[styles.textInput, { minHeight: 120, marginBottom: 0 }]}
                placeholder="Write your answer here..."
                placeholderTextColor="#4B5563"
                value={currentAnswer as string}
                onChangeText={setCurrentAnswer}
                multiline
                textAlignVertical="top"
              />
            </View>
          )}

          {!hasSubParts && markingMode === 'per-question' && (
            <>
              {/* Single-question action bar (no sub-parts → this IS the individual question) */}
              <View style={styles.aiActionRow}>
                <TouchableOpacity
                  style={[styles.aiActionBtn, styles.hintBtn]}
                  onPress={() => handleGetHint(0, buildFullQuestionText())}
                  disabled={loadingIdx !== null}
                >
                  <Text style={styles.aiActionBtnText}>{hints[0] ? '✕ Hint' : '💡 Hint'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.aiActionBtn, styles.explainBtn]}
                  onPress={() => handleExplain(0, buildFullQuestionText())}
                  disabled={loadingIdx !== null}
                >
                  <Text style={styles.aiActionBtnText}>{explanations[0] ? '✕ Explain' : '📖 Explain'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.aiActionBtn, styles.submitSubBtn]}
                  onPress={handleGradeQuestion}
                  disabled={loadingIdx !== null || !hasAnswer}
                >
                  <Text style={styles.aiActionBtnText}>
                    {loadingIdx === -1 && loadingAction === 'grading' ? 'Grading...' : '✓ Submit'}
                  </Text>
                </TouchableOpacity>
              </View>

              {loadingIdx === 0 && loadingAction === 'hint' && (
                <View style={styles.aiLoadingBox}>
                  <ActivityIndicator size="small" color="#fbbf24" />
                  <Text style={styles.aiLoadingText}>Generating hint...</Text>
                </View>
              )}
              {hints[0] && loadingIdx !== 0 && (
                <View style={styles.hintBox}>
                  <Text style={styles.hintLabel}>💡 HINT</Text>
                  <MarkdownText text={renderLatex(hints[0])} fontSize={12} color="#fbbf24" lineHeight={17} />
                </View>
              )}
              {loadingIdx === 0 && loadingAction === 'explain' && (
                <View style={styles.aiLoadingBox}>
                  <ActivityIndicator size="small" color="#3b82f6" />
                  <Text style={styles.aiLoadingText}>Explaining...</Text>
                </View>
              )}
              {explanations[0] && loadingIdx !== 0 && (
                <View style={styles.explainBox}>
                  <Text style={styles.explainLabel}>📖 EXPLANATION</Text>
                  <MarkdownText text={renderLatex(explanations[0])} fontSize={12} color="#93c5fd" lineHeight={17} />
                </View>
              )}

              <TouchableOpacity
                style={styles.modelAnsWide}
                onPress={() => setShowModelAnswer(!showModelAnswer)}
              >
                <Text style={styles.modelAnsWideText}>{showModelAnswer ? '✕ Hide Model Answer' : '✓ Show Model Answer'}</Text>
              </TouchableOpacity>

              {showModelAnswer && (
                <View style={styles.modelAnswerBox}>
                  <Text style={styles.modelAnswerLabel}>✓ MODEL ANSWER</Text>
                  <MarkdownText text={renderLatex(q.correctAnswer)} fontSize={12} color="#0F766E" lineHeight={17} />
                </View>
              )}

              {loadingIdx === -1 && loadingAction === 'grading' && !questionFeedback && (
                <View style={styles.aiLoadingBox}>
                  <ActivityIndicator size="small" color="#0F766E" />
                  <Text style={styles.aiLoadingText}>Grading your answer...</Text>
                </View>
              )}

              {questionFeedback && (
                <View style={styles.questionFeedbackBox}>
                  <View style={styles.feedbackHeader}>
                    <Text style={styles.feedbackMarks}>{questionFeedback.earnedMarks}/{q.marks} marks</Text>
                    <Text style={styles.feedbackPct}>{Math.round((questionFeedback.earnedMarks / q.marks) * 100)}%</Text>
                  </View>
                  {questionFeedback.encouragement ? (
                    <Text style={styles.feedbackEncouragement}>{questionFeedback.encouragement}</Text>
                  ) : null}
                  {questionFeedback.feedback ? (
                    <View style={styles.feedbackSection}>
                      <Text style={styles.feedbackSectionLabel}>Feedback</Text>
                      <MarkdownText text={renderLatex(questionFeedback.feedback)} fontSize={12} color="#4B5563" lineHeight={17} />
                    </View>
                  ) : null}
                  {questionFeedback.correctWording ? (
                    <View style={styles.feedbackSection}>
                      <Text style={styles.feedbackSectionLabel}>Correct Wording</Text>
                      <MarkdownText text={renderLatex(questionFeedback.correctWording)} fontSize={12} color="#0F766E" lineHeight={17} />
                    </View>
                  ) : null}
                </View>
              )}
            </>
          )}

          {/* Whole-question model answer stays at the end for sub-part questions
              (parts share one model answer) — actions themselves are per part */}
          {hasSubParts && markingMode === 'per-question' && (
            <>
              <TouchableOpacity
                style={styles.modelAnsWide}
                onPress={() => setShowModelAnswer(!showModelAnswer)}
              >
                <Text style={styles.modelAnsWideText}>{showModelAnswer ? '✕ Hide Model Answer' : '✓ Show Model Answer'}</Text>
              </TouchableOpacity>

              {showModelAnswer && (
                <View style={styles.modelAnswerBox}>
                  <Text style={styles.modelAnswerLabel}>✓ MODEL ANSWER</Text>
                  <MarkdownText text={renderLatex(q.correctAnswer)} fontSize={12} color="#0F766E" lineHeight={17} />
                </View>
              )}
            </>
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

function ExamResults({ result, questions, isPage, onRetake, onClose }: {
  result: ExamResult;
  questions: ExamQuestion[];
  isPage: boolean;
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
    <ScrollView style={isPage ? styles.resultScrollPage : styles.resultScroll}>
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
              <View style={[styles.breakdownIcon, b.correct ? { backgroundColor: 'rgba(20,184,166,0.15)' } : { backgroundColor: 'rgba(239,68,68,0.15)' }]}>
                <IconSymbol name={b.correct ? 'checkmark' : 'xmark'} size={12} color={b.correct ? '#14B8A6' : '#ef4444'} />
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
          <IconSymbol name="arrow.clockwise" size={14} color="#0F766E" />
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
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  pageRoot: { flex: 1, backgroundColor: '#FFFFFF', paddingTop: 24, paddingHorizontal: 18, paddingBottom: 20 },
  pageInner: { flex: 1 },
  pageScroll: { paddingBottom: 40 },
  sheet: {
    backgroundColor: '#FFFFFF', borderRadius: 20,
    borderWidth: 1, borderColor: '#E5E7EB',
    padding: 20, paddingBottom: 30, width: '92%', maxWidth: 520, maxHeight: '90%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#FFFFFF', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: '#11181C' },
  subtitle: { fontSize: 12, color: '#4B5563', marginBottom: 20 },
  label: { fontSize: 11, color: '#4B5563', fontWeight: '700', letterSpacing: 1.2, marginBottom: 10, marginTop: 8 },
  errorText: { color: '#ef4444', fontSize: 13, marginBottom: 12 },
  resumeBox: { backgroundColor: 'rgba(20,184,166,0.06)', borderRadius: 12, borderWidth: 1, borderColor: '#99F6E4', padding: 14, marginBottom: 16 },
  resumeTitle: { color: '#0F766E', fontSize: 14, fontWeight: '800', marginBottom: 4 },
  resumeSub: { color: '#4B5563', fontSize: 12, marginBottom: 10, lineHeight: 17 },
  resumeActions: { flexDirection: 'row', gap: 8 },
  resumeBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: '#14B8A6', alignItems: 'center' },
  resumeBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  discardBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.08)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)', alignItems: 'center' },
  discardBtnText: { color: '#ef4444', fontSize: 13, fontWeight: '700' },
  formatInfoBox: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', padding: 14, marginBottom: 16 },
  formatInfoTitle: { fontSize: 12, color: '#0F766E', fontWeight: '800', letterSpacing: 0.5, marginBottom: 8 },
  formatInfoText: { fontSize: 12, color: '#4B5563', lineHeight: 18, marginBottom: 2 },
  countRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  countBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  countBtnActive: { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#14B8A6' },
  countBtnText: { fontSize: 14, color: '#4B5563', fontWeight: '700' },
  countBtnTextActive: { color: '#0F766E' },
  startBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center', marginTop: 12 },
  startBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  centerContent: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  loadingText: { color: '#4B5563', fontSize: 13 },
  loadingSubtext: { color: '#4B5563', fontSize: 11, marginTop: 4 },
  examTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 },
  exitBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: '#E5E7EB' },
  exitBtnText: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  timerText: { fontSize: 18, fontWeight: '900', color: '#0F766E' },
  counterText: { fontSize: 14, fontWeight: '700', color: '#4B5563' },
  progressTrack: { height: 3, backgroundColor: '#FFFFFF', borderRadius: 2, marginBottom: 16, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: '#14B8A6', borderRadius: 2 },
  instructionsBox: { backgroundColor: 'rgba(251,191,36,0.06)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(251,191,36,0.2)', padding: 12, marginBottom: 14 },
  instructionsLabel: { fontSize: 9, color: '#fbbf24', fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  instructionsText: { fontSize: 13, color: '#fbbf24', fontWeight: '600' },
  examScroll: { maxHeight: 400 },
  examScrollPage: { flex: 1 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: 4 },
  sectionTitle: { fontSize: 14, fontWeight: '900', color: '#0F766E', letterSpacing: 1 },
  sectionSub: { fontSize: 11, color: '#4B5563', fontWeight: '600' },
  questionBox: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', padding: 18, marginBottom: 16 },
  questionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  questionBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  compulsoryBadge: { backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  sectionBadge: { backgroundColor: 'rgba(20,184,166,0.07)', borderWidth: 1, borderColor: '#99F6E4' },
  questionBadgeText: { fontSize: 9, fontWeight: '700', letterSpacing: 1.5 },
  compulsoryBadgeText: { color: '#ef4444' },
  sectionBadgeText: { color: '#0F766E' },
  marksText: { fontSize: 12, color: '#fbbf24', fontWeight: '700' },
  subPartsContainer: { marginTop: 14, gap: 14 },
  subPartBlock: { gap: 6 },
  subPartRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  subPartLabel: { fontSize: 13, color: '#0F766E', fontWeight: '800', minWidth: 24 },
  subPartContent: { flex: 1 },
  subPartMarks: { fontSize: 11, color: '#4B5563', fontWeight: '600', marginTop: 2 },
  subPartInput: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, color: '#11181C', fontSize: 13, minHeight: 60 },
  textInput: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: '#11181C', fontSize: 14, marginBottom: 16 },
  examActions: { marginTop: 8 },
  nextBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center' },
  nextBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  submitBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#fbbf24', alignItems: 'center' },
  submitBtnText: { color: '#4B5563', fontSize: 15, fontWeight: '900' },
  resultScroll: { maxHeight: 500 },
  resultScrollPage: { flex: 1 },
  resultHeader: { alignItems: 'center', marginBottom: 20 },
  resultTitle: { fontSize: 20, fontWeight: '800', color: '#11181C', marginBottom: 8 },
  resultScore: { fontSize: 48, fontWeight: '900', color: '#0F766E' },
  resultSub: { fontSize: 13, color: '#4B5563', marginTop: 4 },
  sectionResultBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB', padding: 12, marginBottom: 8 },
  sectionResultTitle: { fontSize: 13, color: '#4B5563', fontWeight: '700' },
  sectionResultMarks: { fontSize: 14, color: '#0F766E', fontWeight: '800' },
  resultBreakdown: { marginBottom: 20, marginTop: 8 },
  breakdownTitle: { fontSize: 12, color: '#4B5563', fontWeight: '700', letterSpacing: 1, marginBottom: 12 },
  breakdownRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
  breakdownRowWrong: { backgroundColor: 'rgba(239,68,68,0.03)' },
  breakdownIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  breakdownQContainer: { flex: 1 },
  breakdownQSection: { fontSize: 10, color: '#4B5563', fontWeight: '600', marginBottom: 2 },
  breakdownQ: { fontSize: 12, color: '#4B5563' },
  breakdownAns: { fontSize: 11, color: '#0F766E', fontWeight: '600', marginTop: 4 },
  breakdownFeedback: { fontSize: 11, color: '#4B5563', marginTop: 4, lineHeight: 16 },
  resultActions: { flexDirection: 'row', gap: 10 },
  retakeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(20,184,166,0.08)', borderWidth: 1, borderColor: '#99F6E4' },
  retakeBtnText: { color: '#0F766E', fontSize: 13, fontWeight: '700' },
  doneBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  doneBtnText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  markingModeRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  markingModeBtn: { flex: 1, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center' },
  markingModeBtnActive: { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#14B8A6' },
  markingModeBtnText: { fontSize: 13, color: '#4B5563', fontWeight: '700', marginBottom: 2 },
  markingModeBtnTextActive: { color: '#0F766E' },
  markingModeSubText: { fontSize: 9, color: '#4B5563', textAlign: 'center' },
  aiActionRow: { flexDirection: 'row', gap: 5, marginTop: 6, marginBottom: 2 },
  aiActionBtn: { flex: 1, paddingVertical: 7, borderRadius: 6, alignItems: 'center', borderWidth: 1 },
  hintBtn: { backgroundColor: 'rgba(251,191,36,0.06)', borderColor: 'rgba(251,191,36,0.2)' },
  explainBtn: { backgroundColor: 'rgba(59,130,246,0.06)', borderColor: 'rgba(59,130,246,0.2)' },
  modelAnsWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 8, backgroundColor: 'rgba(20,184,166,0.05)', borderWidth: 1, borderColor: '#99F6E4', marginTop: 8, marginBottom: 2 },
  modelAnsWideText: { color: '#0F766E', fontSize: 11, fontWeight: '700' },
  submitSubBtn: { backgroundColor: 'rgba(251,191,36,0.12)', borderColor: 'rgba(251,191,36,0.4)' },
  aiActionBtnText: { fontSize: 11, color: '#4B5563', fontWeight: '600' },
  aiLoadingBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#F9FAFB', marginTop: 8 },
  aiLoadingText: { fontSize: 12, color: '#4B5563' },
  hintBox: { backgroundColor: 'rgba(251,191,36,0.05)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(251,191,36,0.15)', padding: 12, marginTop: 8 },
  hintLabel: { fontSize: 9, color: '#fbbf24', fontWeight: '800', letterSpacing: 1.5, marginBottom: 6 },
  explainBox: { backgroundColor: 'rgba(59,130,246,0.05)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(59,130,246,0.15)', padding: 12, marginTop: 8 },
  explainLabel: { fontSize: 9, color: '#3b82f6', fontWeight: '800', letterSpacing: 1.5, marginBottom: 6 },
  modelAnswerBox: { backgroundColor: 'rgba(20,184,166,0.05)', borderRadius: 10, borderWidth: 1, borderColor: '#99F6E4', padding: 12, marginTop: 8 },
  modelAnswerLabel: { fontSize: 9, color: '#0F766E', fontWeight: '800', letterSpacing: 1.5, marginBottom: 6 },
  gradeQuestionBtn: { paddingVertical: 12, borderRadius: 10, backgroundColor: '#fbbf24', alignItems: 'center', marginTop: 12 },
  gradeQuestionBtnText: { color: '#4B5563', fontSize: 13, fontWeight: '800' },
  gradeLoadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  questionFeedbackBox: { backgroundColor: 'rgba(20,184,166,0.04)', borderRadius: 12, borderWidth: 1, borderColor: '#99F6E4', padding: 14, marginTop: 12 },
  feedbackHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  feedbackMarks: { fontSize: 18, fontWeight: '900', color: '#0F766E' },
  feedbackPct: { fontSize: 14, fontWeight: '700', color: '#4B5563' },
  feedbackEncouragement: { fontSize: 12, color: '#fbbf24', fontWeight: '600', marginBottom: 10, lineHeight: 17 },
  feedbackSection: { marginTop: 8 },
  feedbackSectionLabel: { fontSize: 9, color: '#4B5563', fontWeight: '800', letterSpacing: 1.2, marginBottom: 4 },
});

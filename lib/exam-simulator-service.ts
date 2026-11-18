import { storage } from './storage';
import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';
import { apiErrorMessage } from './api-error';
import type { ExamSourceMode } from './exam-source-stash';


export type ExamQuestionType = 'short-answer' | 'long-answer';
export type ExamStatus = 'not-started' | 'in-progress' | 'paused' | 'submitted' | 'auto-submitted';

export interface ExamSubPart {
  label: string;
  question: string;
  marks: number;
}

export interface ExamQuestion {
  id: string;
  type: ExamQuestionType;
  question: string;
  subParts?: ExamSubPart[];
  options?: string[];
  correctAnswer: string;
  acceptableAnswers?: string[];
  marks: number;
  section: 'A' | 'B';
  isCompulsory: boolean;
}

export interface ExamConstraints {
  allowHints: boolean;
  allowBacktrack: boolean;
  showImmediateFeedback: boolean;
  allowFlagging: boolean;
}

export interface ExamSessionState {
  examId: string;
  sourceId: string;
  sourceTitle: string;
  questions: ExamQuestion[];
  currentQuestionIndex: number;
  answers: Record<string, string | number>;
  flaggedQuestions: string[];
  timeRemainingMs: number;
  totalDurationMs: number;
  status: ExamStatus;
  startedAt: string | null;
  submittedAt: string | null;
  mode: 'timed' | 'untimed';
  constraints: ExamConstraints;
}

export interface ExamResult {
  examId: string;
  /** Human label shown in history (source title at generation time). */
  title?: string;
  /** ms epoch when the exam was submitted. */
  completedAt?: number;
  totalQuestions: number;
  correctCount: number;
  scorePercentage: number;
  totalMarks: number;
  earnedMarks: number;
  timeUsedMs: number;
  timePerQuestion: Record<string, number>;
  breakdown: {
    questionId: string;
    question: string;
    correct: boolean;
    userAnswer: string | number;
    correctAnswer: string;
    marks: number;
    earnedMarks: number;
    feedback?: string;
  }[];
}

const ACTIVE_EXAM_KEY = '@semestra_active_exam';
const EXAM_HISTORY_KEY = '@semestra_exam_history';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };
}

function suggestDuration(questionCount: number, _types: ExamQuestionType[]): number {
  return Math.max(60, Math.round(questionCount * 15));
}

export const ExamSimulatorService = {
  suggestDuration,

  async generateExam(
    sourceId: string,
    sourceTitle: string,
    sourceContent: string,
    questionCount: number,
    questionTypes: ExamQuestionType[] = ['long-answer'],
    durationMinutes?: number,
    mode: ExamSourceMode = 'notes',
  ): Promise<ExamSessionState> {
    const headers = await getAuthHeaders();
    console.log('[ExamSimulator] generateExam: calling backend', { sourceId, sourceTitle, contentLength: sourceContent.length, questionCount });

    const response = await fetch(`${BACKEND_URL}/exam-simulator/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        sourceId,
        sourceTitle,
        sourceContent: sourceContent.substring(0, 12000),
        questionCount,
        questionTypes,
        durationMinutes: durationMinutes || suggestDuration(questionCount, questionTypes),
        mode,
      }),
    });

    console.log('[ExamSimulator] generateExam: response status =', response.status, response.ok);

    if (!response.ok) {
      // Full body stays in the console for debugging — the thrown message only
      // carries either our API's sanitized `message` or a friendly status
      // sentence, so nginx HTML / stack traces never reach an Alert dialog.
      const errText = await response.text().catch(() => '');
      console.error('[ExamSimulator] generateExam: FAILED:', response.status, errText);
      throw new Error(apiErrorMessage(errText, response.status, 'Exam generation failed'));
    }
    const data = await response.json();
    console.log('[ExamSimulator] generateExam: got', data.questions?.length ?? 0, 'questions');

    const durationMs = (durationMinutes || data.durationMinutes || 30) * 60 * 1000;

    const state: ExamSessionState = {
      examId: `exam-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      sourceId,
      sourceTitle,
      questions: data.questions as ExamQuestion[],
      currentQuestionIndex: 0,
      answers: {},
      flaggedQuestions: [],
      timeRemainingMs: durationMs,
      totalDurationMs: durationMs,
      status: 'not-started',
      startedAt: null,
      submittedAt: null,
      mode: 'timed',
      constraints: {
        allowHints: false,
        allowBacktrack: false,
        showImmediateFeedback: false,
        allowFlagging: true,
      },
    };

    return state;
  },

  async saveActiveExam(state: ExamSessionState): Promise<void> {
    await storage.saveRawData(ACTIVE_EXAM_KEY, state);
  },

  async getActiveExam(): Promise<ExamSessionState | null> {
    return await storage.getRawData<ExamSessionState>(ACTIVE_EXAM_KEY);
  },

  async clearActiveExam(): Promise<void> {
    await storage.saveRawData(ACTIVE_EXAM_KEY, null);
  },

  startExam(state: ExamSessionState): ExamSessionState {
    return {
      ...state,
      status: 'in-progress',
      startedAt: new Date().toISOString(),
    };
  },

  answerQuestion(state: ExamSessionState, questionId: string, answer: string | number): ExamSessionState {
    return {
      ...state,
      answers: { ...state.answers, [questionId]: answer },
    };
  },

  flagQuestion(state: ExamSessionState, questionId: string): ExamSessionState {
    const flagged = state.flaggedQuestions.includes(questionId)
      ? state.flaggedQuestions.filter(id => id !== questionId)
      : [...state.flaggedQuestions, questionId];
    return { ...state, flaggedQuestions: flagged };
  },

  nextQuestion(state: ExamSessionState): ExamSessionState {
    if (!state.constraints.allowBacktrack && state.currentQuestionIndex >= state.questions.length - 1) {
      return this.submitExam(state);
    }
    return {
      ...state,
      currentQuestionIndex: Math.min(state.currentQuestionIndex + 1, state.questions.length - 1),
    };
  },

  previousQuestion(state: ExamSessionState): ExamSessionState {
    if (!state.constraints.allowBacktrack) return state;
    return {
      ...state,
      currentQuestionIndex: Math.max(state.currentQuestionIndex - 1, 0),
    };
  },

  tickTimer(state: ExamSessionState, deltaMs: number): ExamSessionState {
    if (state.status !== 'in-progress' || state.mode === 'untimed') return state;
    const newTime = state.timeRemainingMs - deltaMs;
    if (newTime <= 0) {
      return this.submitExam({ ...state, timeRemainingMs: 0 }, true);
    }
    return { ...state, timeRemainingMs: newTime };
  },

  pauseExam(state: ExamSessionState): ExamSessionState {
    return { ...state, status: 'paused' };
  },

  resumeExam(state: ExamSessionState): ExamSessionState {
    return { ...state, status: 'in-progress' };
  },

  submitExam(state: ExamSessionState, autoSubmitted: boolean = false): ExamSessionState {
    return {
      ...state,
      status: autoSubmitted ? 'auto-submitted' : 'submitted',
      submittedAt: new Date().toISOString(),
    };
  },

  calculateResult(state: ExamSessionState): ExamResult {
    const breakdown: ExamResult['breakdown'] = [];
    let correctCount = 0;
    let earnedMarks = 0;
    let totalMarks = 0;
    const timePerQuestion: Record<string, number> = {};

    const timeUsedMs = state.totalDurationMs - state.timeRemainingMs;
    const perQuestionTime = state.questions.length > 0 ? timeUsedMs / state.questions.length : 0;

    for (const q of state.questions) {
      totalMarks += q.marks;
      timePerQuestion[q.id] = perQuestionTime;
      const userAnswer = state.answers[q.id];
      const correct = this.isCorrect(q, userAnswer);
      const qEarned = correct ? q.marks : 0;
      earnedMarks += qEarned;
      if (correct) correctCount++;

      breakdown.push({
        questionId: q.id,
        question: q.question,
        correct,
        userAnswer: userAnswer ?? '',
        correctAnswer: q.correctAnswer,
        marks: q.marks,
        earnedMarks: qEarned,
      });
    }

    return {
      examId: state.examId,
      totalQuestions: state.questions.length,
      correctCount,
      scorePercentage: totalMarks > 0 ? Math.round((earnedMarks / totalMarks) * 100) : 0,
      totalMarks,
      earnedMarks,
      timeUsedMs,
      timePerQuestion,
      breakdown,
    };
  },

  async calculateResultWithAIGrading(state: ExamSessionState): Promise<ExamResult> {
    const timeUsedMs = state.totalDurationMs - state.timeRemainingMs;
    const perQuestionTime = state.questions.length > 0 ? timeUsedMs / state.questions.length : 0;
    const timePerQuestion: Record<string, number> = {};
    for (const q of state.questions) {
      timePerQuestion[q.id] = perQuestionTime;
    }

    const items = state.questions.map(q => ({
      questionId: q.id,
      question: q.question + (q.subParts ? '\n' + q.subParts.map(sp => `${sp.label} ${sp.question} [${sp.marks} marks]`).join('\n') : ''),
      correctAnswer: q.correctAnswer,
      userAnswer: String(state.answers[q.id] ?? ''),
      maxMarks: q.marks,
    }));

    let grades: { questionId: string; correct: boolean; earnedMarks: number; feedback: string }[];
    try {
      grades = await this.gradeExamViaAI(items);
    } catch {
      return this.calculateResult(state);
    }

    const breakdown: ExamResult['breakdown'] = [];
    let correctCount = 0;
    let earnedMarks = 0;
    let totalMarks = 0;

    for (const q of state.questions) {
      totalMarks += q.marks;
      const grade = grades.find(g => g.questionId === q.id);
      const correct = grade?.correct ?? false;
      const qEarned = grade?.earnedMarks ?? 0;
      earnedMarks += qEarned;
      if (correct) correctCount++;

      breakdown.push({
        questionId: q.id,
        question: q.question,
        correct,
        userAnswer: state.answers[q.id] ?? '',
        correctAnswer: q.correctAnswer,
        marks: q.marks,
        earnedMarks: qEarned,
        feedback: grade?.feedback,
      });
    }

    return {
      examId: state.examId,
      totalQuestions: state.questions.length,
      correctCount,
      scorePercentage: totalMarks > 0 ? Math.round((earnedMarks / totalMarks) * 100) : 0,
      totalMarks,
      earnedMarks,
      timeUsedMs,
      timePerQuestion,
      breakdown,
    };
  },

  async gradeExamViaAI(items: { questionId: string; question: string; correctAnswer: string; userAnswer: string; maxMarks: number }[]): Promise<{ questionId: string; correct: boolean; earnedMarks: number; feedback: string }[]> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/exam-simulator/grade-exam`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ items }),
    });

    if (!response.ok) throw new Error('AI grading failed');
    const data = await response.json();
    return data.grades;
  },

  async gradeQuestionViaAI(question: string, studentAnswer: string, correctAnswer: string, maxMarks: number): Promise<{ earnedMarks: number; feedback: string; correctWording: string; encouragement: string }> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/exam-simulator/grade-question`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ question, studentAnswer, correctAnswer, maxMarks }),
    });
    if (!response.ok) throw new Error('AI question grading failed');
    return await response.json();
  },

  async getHint(question: string): Promise<{ hint: string }> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/exam-simulator/get-hint`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ question }),
    });
    if (!response.ok) throw new Error('Hint request failed');
    return await response.json();
  },

  async explainQuestion(question: string): Promise<{ explanation: string }> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/exam-simulator/explain-question`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ question }),
    });
    if (!response.ok) throw new Error('Explanation request failed');
    return await response.json();
  },

  isCorrect(question: ExamQuestion, userAnswer: string | number | undefined): boolean {
    if (userAnswer === undefined || userAnswer === null) return false;
    if (String(userAnswer).trim() === '') return false;
    const userStr = String(userAnswer).toLowerCase().trim();
    const correctStr = String(question.correctAnswer).toLowerCase().trim();
    if (userStr === correctStr) return true;
    if (question.acceptableAnswers) {
      return question.acceptableAnswers.some(a => a.toLowerCase().trim() === userStr);
    }
    return userStr.length >= Math.max(20, correctStr.length * 0.4);
  },

  async saveExamResult(result: ExamResult): Promise<void> {
    const history = (await storage.getRawData<ExamResult[]>(EXAM_HISTORY_KEY)) ?? [];
    history.push(result);
    if (history.length > 50) history.splice(0, history.length - 50);
    await storage.saveRawData(EXAM_HISTORY_KEY, history);
  },

  async getExamHistory(): Promise<ExamResult[]> {
    return (await storage.getRawData<ExamResult[]>(EXAM_HISTORY_KEY)) ?? [];
  },

  formatTimeRemaining(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  },
};
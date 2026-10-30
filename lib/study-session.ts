/**
 * Study Session Controller — V1 Guided Learning Engine
 *
 * Implements a Socratic tutoring system with:
 * - Session phases (DIAGNOSE → TEACH → PRACTICE → ASSESS → SUMMARY)
 * - Hint ladder (levels 0-5)
 * - Mastery tracking per student per unit
 * - Structured LLM responses via system prompt markers
 */

import { storage } from '@/lib/storage';

// Supabase is loaded lazily so guests/offline never pay the import cost and
// sync failures can never break the local mastery write (fail-open).
async function syncMasteryToCloud(userId: string, m: TopicMastery): Promise<void> {
  try {
    const { supabase } = await import('@/lib/supabase-client');
    const { data: { user } } = await supabase.auth.getUser();
    // Only sync the signed-in owner's own rows (RLS enforces this too).
    if (!user || user.id !== userId) return;
    await supabase.from('user_topic_mastery').upsert(
      {
        user_id: userId,
        topic_key: m.topicId,
        topic_name: m.topicName,
        mastery: m.mastery,
        attempts: m.attempts,
        correct_attempts: m.correctAttempts,
        hints_used: m.hintsUsed,
        last_studied: m.lastStudied,
        misconceptions: m.misconceptionNotes.slice(0, 10),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,topic_key' },
    );
  } catch {
    // Offline or table missing — local AsyncStorage stays source of truth.
  }
}

/** Cloud mastery rows (Progress screen merges these over local on sign-in). */
export async function getCloudMastery(): Promise<TopicMastery[]> {
  try {
    const { supabase } = await import('@/lib/supabase-client');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];
    const { data, error } = await supabase
      .from('user_topic_mastery')
      .select('topic_key, topic_name, mastery, attempts, correct_attempts, hints_used, last_studied, misconceptions')
      .eq('user_id', user.id)
      .order('last_studied', { ascending: false })
      .limit(50);
    if (error || !data) return [];
    return data.map((r: any) => ({
      topicId: r.topic_key,
      topicName: r.topic_name,
      mastery: r.mastery,
      attempts: r.attempts,
      correctAttempts: r.correct_attempts,
      hintsUsed: r.hints_used,
      lastStudied: r.last_studied,
      misconceptionNotes: r.misconceptions || [],
    }));
  } catch {
    return [];
  }
}

// ─── Types ──────────────────────────────────────────────────────────────────────

export type SessionPhase = 'plan' | 'diagnose' | 'teach' | 'practice' | 'assess' | 'summary';

export type TutorAction =
  | 'EXPLAIN'
  | 'ASK'
  | 'HINT'
  | 'QUIZ'
  | 'EVAL'
  | 'CORRECT'
  | 'RECAP'
  | 'CHALLENGE'
  | 'REFLECT'
  | 'RETRIEVE'
  | 'PHASE_DONE'
  | 'DONE';

export interface StudyTopic {
  id: string;
  name: string;
  unitCode?: string;
  unitName?: string;
}

export interface StudyMessage {
  id: string;
  role: 'tutor' | 'student';
  content: string;
  action?: TutorAction;
  phase?: SessionPhase;
  hintLevel?: number;
  concept?: string;
  timestamp: Date;
}

export interface TopicMastery {
  topicId: string;
  topicName: string;
  mastery: number; // 0-1
  attempts: number;
  correctAttempts: number;
  hintsUsed: number;
  lastStudied: string; // ISO timestamp
  misconceptionNotes: string[];
}

export interface StudyPlanTopic {
  name: string;
  description: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  estimatedMinutes: number;
}

export interface StudySession {
  id: string;
  conversationId?: string;
  topicId: string;
  topicName: string;
  unitCode?: string;
  unitName?: string;
  phase: SessionPhase;
  messages: StudyMessage[];
  studyPlan: StudyPlanTopic[];
  selectedTopicIndex: number | null;
  mastery: TopicMastery;
  hintLevel: number;
  questionsAsked: number;
  correctAnswers: number;
  hintsUsed: number;
  startTime: Date;
  endTime?: Date;
  completed: boolean;
}

export interface SessionSummary {
  sessionId: string;
  topicName: string;
  duration: number; // seconds
  questionsAsked: number;
  correctAnswers: number;
  accuracy: number;
  hintsUsed: number;
  finalMastery: number;
  masteryDelta: number;
  phases: SessionPhase[];
  concepts: string[];
  misconceptions: string[];
}

// ─── Mastery Store ───────────────────────────────────────────────────────────────

const MASTERY_KEY = 'study_mastery_v1';
const SESSION_HISTORY_KEY = 'study_sessions_v1';

export async function getMastery(userId: string): Promise<TopicMastery[]> {
  try {
    const raw = await storage.getData<string>(`${MASTERY_KEY}_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveMastery(userId: string, mastery: TopicMastery[]): Promise<void> {
  await storage.saveData(`${MASTERY_KEY}_${userId}`, JSON.stringify(mastery));
}

export async function getTopicMastery(userId: string, topicId: string): Promise<TopicMastery | null> {
  const all = await getMastery(userId);
  return all.find((m) => m.topicId === topicId) || null;
}

export async function updateTopicMastery(
  userId: string,
  topicId: string,
  topicName: string,
  correct: boolean,
  hintsUsed: number,
): Promise<TopicMastery> {
  const all = await getMastery(userId);
  const existing = all.find((m) => m.topicId === topicId);

  const attempts = (existing?.attempts || 0) + 1;
  const correctAttempts = (existing?.correctAttempts || 0) + (correct ? 1 : 0);
  const totalHints = (existing?.hintsUsed || 0) + hintsUsed;

  // Mastery formula: correctness weighted by attempts, penalized by hints
  const rawMastery = correctAttempts / attempts;
  const hintPenalty = Math.min(totalHints / (attempts * 3), 0.3); // max 30% penalty
  const newMastery = Math.max(0, Math.min(1, rawMastery - hintPenalty));

  const updated: TopicMastery = {
    topicId,
    topicName,
    mastery: newMastery,
    attempts,
    correctAttempts,
    hintsUsed: totalHints,
    lastStudied: new Date().toISOString(),
    misconceptionNotes: existing?.misconceptionNotes || [],
  };

  const idx = all.findIndex((m) => m.topicId === topicId);
  if (idx >= 0) {
    all[idx] = updated;
  } else {
    all.push(updated);
  }

  await saveMastery(userId, all);
  // Cloud sync never blocks the UI and never throws (see syncMasteryToCloud).
  void syncMasteryToCloud(userId, updated);
  return updated;
}

// ─── Session History ─────────────────────────────────────────────────────────────

export async function getSessionHistory(userId: string): Promise<StudySession[]> {
  try {
    const raw = await storage.getData<string>(`${SESSION_HISTORY_KEY}_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveSession(userId: string, session: StudySession): Promise<void> {
  const history = await getSessionHistory(userId);
  const idx = history.findIndex((s) => s.id === session.id);
  if (idx >= 0) {
    history[idx] = session;
  } else {
    history.push(session);
  }
  // Keep last 50 sessions
  const trimmed = history.slice(-50);
  await storage.saveData(`${SESSION_HISTORY_KEY}_${userId}`, JSON.stringify(trimmed));
}

// ─── Session Factory ─────────────────────────────────────────────────────────────

let sessionCounter = 0;

export interface DerivedStudyTopic {
  id: string;
  name: string;
}

/**
 * Derive a stable topic identity from the student's first guided message.
 * Leading request scaffolding ("let's study", "teach me", …) is stripped so
 * the session banner shows the actual topic and mastery keys stay stable
 * across phrasings ("teach me X" and "let's study X" share one key).
 */
export function deriveStudyTopic(rawText: string): DerivedStudyTopic {
  let text = (rawText || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) {
    const next = text
      .replace(/^(hello|hi|hey|yo|please|ok|okay|so|um|uh)[,\s!.]+/i, '')
      .replace(/^(can you|could you|would you|will you|kindly)\s+/i, '')
      .replace(/^(let'?s study|lets study|teach me|help me (learn|understand|with)|show me|walk me through|guide me through|tutor me|coach me|i want to (study|learn)|i need (help with|to learn)|explain to me|start (with|from))\s+/i, '');
    if (next === text) break;
    text = next.trim();
  }
  const name = text.slice(0, 80).trim() || 'General study';
  const id =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'general-topic';
  return { id, name };
}

export function createSession(
  topic: StudyTopic,
  existingMastery?: TopicMastery | null,
): StudySession {
  const now = new Date();
  return {
    id: `study_${now.getTime()}_${++sessionCounter}`,
    topicId: topic.id,
    topicName: topic.name,
    unitCode: topic.unitCode,
    unitName: topic.unitName,
    phase: 'plan',
    messages: [],
    studyPlan: [],
    selectedTopicIndex: null,
    mastery: existingMastery || {
      topicId: topic.id,
      topicName: topic.name,
      mastery: 0,
      attempts: 0,
      correctAttempts: 0,
      hintsUsed: 0,
      lastStudied: now.toISOString(),
      misconceptionNotes: [],
    },
    hintLevel: 0,
    questionsAsked: 0,
    correctAnswers: 0,
    hintsUsed: 0,
    startTime: now,
    completed: false,
  };
}

// ─── Phase Transitions ──────────────────────────────────────────────────────────

export function getNextPhase(session: StudySession): SessionPhase {
  const { phase, questionsAsked } = session;

  switch (phase) {
    case 'plan':
      // Plan transitions directly to teach when user picks a sub-topic (skip diagnose)
      return 'teach';

    case 'diagnose':
      // Diagnose is skipped — go straight to teaching
      return 'teach';

    case 'teach':
      return 'practice';

    case 'practice':
      return questionsAsked >= 6 ? 'assess' : 'practice';

    case 'assess':
      return questionsAsked >= 9 ? 'summary' : 'assess';

    case 'summary':
      return 'summary';

    default:
      return 'teach';
  }
}

export function shouldTransitionPhase(session: StudySession): boolean {
  return session.phase !== getNextPhase(session);
}

// ─── Session Summary Builder ─────────────────────────────────────────────────────

export function buildSessionSummary(session: StudySession): SessionSummary {
  const duration = Math.round(
    ((session.endTime || new Date()).getTime() - session.startTime.getTime()) / 1000,
  );
  const accuracy =
    session.questionsAsked > 0
      ? Math.round((session.correctAnswers / session.questionsAsked) * 100)
      : 0;

  const phases: SessionPhase[] = [];
  const concepts = new Set<string>();
  const misconceptions: string[] = [];

  for (const msg of session.messages) {
    if (msg.phase && !phases.includes(msg.phase)) {
      phases.push(msg.phase);
    }
    if (msg.concept) {
      concepts.add(msg.concept);
    }
  }

  // Extract misconception notes from mastery
  misconceptions.push(...(session.mastery.misconceptionNotes || []));

  return {
    sessionId: session.id,
    topicName: session.topicName,
    duration,
    questionsAsked: session.questionsAsked,
    correctAnswers: session.correctAnswers,
    accuracy,
    hintsUsed: session.hintsUsed,
    finalMastery: session.mastery.mastery,
    masteryDelta: session.mastery.mastery - (session.mastery.attempts > 1 ? session.mastery.mastery : 0),
    phases,
    concepts: Array.from(concepts),
    misconceptions,
  };
}

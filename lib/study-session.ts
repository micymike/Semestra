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

/**
 * Legacy: the live tutor is free-form and no longer moves through phases.
 * Kept so previously saved sessions still parse.
 */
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



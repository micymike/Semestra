import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export interface TopicScore {
  topic: string;
  asked: number;
  earned: number;
  max: number;
  pct: number;
}

export interface DiagnosticGrade {
  questionId: string;
  correct: boolean;
  earnedMarks: number;
  feedback: string;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return { Authorization: `Bearer ${token}` };
}

function apiMessage(rawBody: string, status: number, fallback: string): string {
  try {
    const data = JSON.parse(rawBody);
    return data?.message || fallback;
  } catch {
    return `${fallback} (${status})`;
  }
}

/** Groups AI grades by the topic each question was generated for. */
export function scoreByTopic(
  questions: { id: string; topic: string; marks: number }[],
  grades: DiagnosticGrade[],
): TopicScore[] {
  const byId = new Map(grades.map((g) => [g.questionId, g]));
  const acc = new Map<string, { asked: number; earned: number; max: number }>();
  for (const q of questions) {
    const slot = acc.get(q.topic) ?? { asked: 0, earned: 0, max: 0 };
    slot.asked += 1;
    slot.max += q.marks;
    slot.earned += byId.get(q.id)?.earnedMarks ?? 0;
    acc.set(q.topic, slot);
  }
  return [...acc.entries()].map(([topic, s]) => ({
    topic,
    asked: s.asked,
    earned: Math.round(s.earned * 10) / 10,
    max: s.max,
    pct: s.max > 0 ? Math.round((s.earned / s.max) * 100) : 0,
  }));
}

/** Weakest topic with at least one answered question; ties break by most asked. */
export function weakestTopic(scores: TopicScore[]): TopicScore | null {
  if (scores.length === 0) return null;
  return [...scores].sort((a, b) => a.pct - b.pct || b.asked - a.asked)[0];
}

export const DiagnosticService = {
  async suggestTopics(unitName: string, count = 6): Promise<string[]> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/diagnostic/suggest-topics`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitName, count }),
    });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not suggest topics'));
    const data = (await res.json()) as { topics: string[] };
    return data.topics ?? [];
  },
};

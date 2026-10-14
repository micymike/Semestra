/**
 * Study Nudge (Oct 14) — the "should we continue with algebra today?" brain.
 *
 * Picks WHAT to nudge about with pure logic (no AI needed for the decision):
 * mastery scores + recency + streaks. Then asks the cheap model for 1-2
 * sentences of human copy. If the model fails/offline, warm template
 * fallbacks keep the card alive — a nudge must never be an empty box.
 */

import type { TopicMastery } from './study-session';

export interface NudgeInput {
  mastery: TopicMastery[];
  /** timestamps of recent guided sessions (for streak + today detection) */
  sessionTimes: string[];
  hour?: number; // Kenya hour 0-23; defaults to device hour
}

export interface StudyNudge {
  headline: string;
  body: string;
  /** topic to deep-link into guided learning, if any */
  ctaTopic: string | null;
  ctaLabel: string;
  kind: 'continue' | 'weak' | 'due' | 'streak' | 'start';
}

const DAY_MS = 24 * 3600 * 1000;

function kenyaHour(): number {
  try {
    const fmt = new Intl.DateTimeFormat('en', { hour: 'numeric', hour12: false, timeZone: 'Africa/Nairobi' });
    return Number(fmt.format(new Date()));
  } catch {
    return new Date().getHours();
  }
}

function daypart(hour: number): string {
  if (hour < 5) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

function daysSince(iso: string): number {
  return (Date.now() - new Date(iso).getTime()) / DAY_MS;
}

/** Consecutive days (incl. today or yesterday) with at least one session. */
export function tutorStreak(sessionTimes: string[]): number {
  const days = new Set(
    sessionTimes.map((t) => {
      const d = new Date(t);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    }),
  );
  let streak = 0;
  const cursor = new Date();
  // Allow the streak to survive "not yet today" — start from yesterday if
  // today is empty, else today.
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (!days.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(key(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function templateNudge(input: NudgeInput): StudyNudge {
  const hour = input.hour ?? kenyaHour();
  const dp = daypart(hour);
  const items = [...input.mastery].sort(
    (a, b) => new Date(b.lastStudied).getTime() - new Date(a.lastStudied).getTime(),
  );
  const studiedToday = input.sessionTimes.some((t) => daysSince(t) < 1);
  const streak = tutorStreak(input.sessionTimes);

  const weak = items.filter((m) => m.mastery < 0.5).sort((a, b) => a.mastery - b.mastery)[0];
  const due = items.filter((m) => daysSince(m.lastStudied) > 7).sort((a, b) => a.mastery - b.mastery)[0];
  const recent = items[0];

  // 0 topics ever → invite them in.
  if (items.length === 0) {
    return {
      headline: `Good ${dp} ☀️`,
      body: pick([
        'Tell me what you\'re studying this semester and I\'ll build your first guided session — exam-style questions included.',
        'Got an exam coming up? Drop a topic and we\'ll start with the highest-yield concepts first.',
        'Your tutor is warmed up and waiting. Name any topic — we\'ll take it from zero to exam-ready.',
      ]),
      ctaTopic: null,
      ctaLabel: 'Start learning',
      kind: 'start',
    };
  }

  // Studied today + streak alive → protect the chain, suggest light reps.
  if (studiedToday && streak >= 2 && weak) {
    return {
      headline: `${streak}-day streak 🔥`,
      body: `You showed up today — protect the chain. Quick reps on ${weak.topicName} would lock it in. Or say the word and we go again.`,
      ctaTopic: weak.topicName,
      ctaLabel: `Revise ${weak.topicName}`,
      kind: 'streak',
    };
  }

  // Something rotting (>7 days untouched) → spaced-repetition save.
  if (due && (!recent || due.topicId !== recent.topicId)) {
    return {
      headline: `${due.topicName} is getting rusty 🍂`,
      body: `It's been ${Math.floor(daysSince(due.lastStudied))} days — perfect spaced-repetition moment. 10 minutes now saves you an hour before exams.`,
      ctaTopic: due.topicName,
      ctaLabel: `Refresh ${due.topicName}`,
      kind: 'due',
    };
  }

  // Weakest link → the money nudge.
  if (weak) {
    const rival = recent && recent.topicId !== weak.topicId ? recent.topicName : null;
    return {
      headline: `Continue with ${weak.topicName}? 📚`,
      body: rival
        ? `Should we keep pushing ${weak.topicName} today, or switch to ${rival} for a change of pace? Your call — I'm ready either way.`
        : `Should we continue with ${weak.topicName} today? You're at ${Math.round(weak.mastery * 100)}% — a short session could push it over the line.`,
      ctaTopic: weak.topicName,
      ctaLabel: `Study ${weak.topicName}`,
      kind: 'continue',
    };
  }

  // Everything healthy → stretch them.
  if (recent) {
    return {
      headline: `${recent.topicName} is at ${Math.round(recent.mastery * 100)}% 💪`,
      body: pick([
        `Solid. Want exam-style drills on ${recent.topicName}, or shall we attack a new topic while you're hot?`,
        `You're cooking on ${recent.topicName}. Next level: timed practice, or a fresh topic?`,
      ]),
      ctaTopic: recent.topicName,
      ctaLabel: `Drill ${recent.topicName}`,
      kind: 'continue',
    };
  }

  return {
    headline: `Good ${dp} ☀️`,
    body: 'Your tutor is ready when you are — pick a topic and we dive in.',
    ctaTopic: null,
    ctaLabel: 'Open tutor',
    kind: 'start',
  };
}

/**
 * Build the nudge. Logic picks the topic; the cheap model writes the copy.
 * Model failure → template copy (never an empty card, never a crash).
 */
export async function buildStudyNudge(input: NudgeInput): Promise<StudyNudge> {
  const fallback = templateNudge(input);
  try {
    const { quickAI } = await import('./services/ai-service');
    const weak3 = [...input.mastery]
      .sort((a, b) => a.mastery - b.mastery)
      .slice(0, 3)
      .map((m) => `${m.topicName} (${Math.round(m.mastery * 100)}%, last studied ${Math.max(0, Math.floor(daysSince(m.lastStudied)))}d ago)`)
      .join('; ');
    const prompt =
      `You write a 1-2 sentence study nudge for a Kenyan university student, warm older-brother tutor voice, plain text, no emoji overload (max 1), no markdown. ` +
      `Time: ${daypart(input.hour ?? kenyaHour())}. ` +
      (weak3 ? `Their topics: ${weak3}. ` : `They are brand new, no topics yet. `) +
      `The app already decided the focus: "${fallback.ctaTopic ?? 'free choice'}". ` +
      `Rewrite this draft in your own words, keep the same topic and meaning: "${fallback.body}"`;
    const copy = await quickAI(prompt, 120);
    if (copy && copy.trim().length > 20) {
      return { ...fallback, body: copy.trim().slice(0, 280) };
    }
  } catch {
    // offline / rate-limited — fallback copy stands.
  }
  return fallback;
}

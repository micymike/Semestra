/**
 * Guided-learning helpers — topic-switch / exit detection for the inline
 * guided mode in the AI Tutor screen.
 *
 * Pure logic (no React Native imports) so it can be unit-tested.
 */

import type { StudySession } from './study-session';

// Fixes the sticky-session bug: once a guided session exists, every message
// would append to the OLD topic (e.g. balloon related-rates) even when the
// student clearly asked for something new (e.g. linear algebra 2).
export function isNewTopicRequest(text: string, session: StudySession | null): boolean {
  if (!session) return false;
  const t = text.toLowerCase();
  const switchPhrases = [
    "let's study", 'lets study', 'teach me', 'help me learn',
    'my exam', 'exam tomorrow', 'switch to', 'new topic',
    'start over', 'i want to study', 'i mean lets', "i mean let's",
    'beginner to pro', 'learn ', 'study ',
  ];
  if (!switchPhrases.some((p) => t.includes(p))) return false;
  const topicWords = session.topicName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
  if (topicWords.length === 0) return true;
  const overlap = topicWords.filter((w) => t.includes(w)).length;
  return overlap / topicWords.length < 0.5;
}

export function isExitGuidedRequest(text: string): boolean {
  const t = text.toLowerCase().trim();
  return /^(exit|quit|stop|leave)(\s+(guided|tutor(ing)?|session|this(\s+topic)?))?$/.test(t)
    || t.includes('exit guided')
    || t.includes('stop tutoring')
    || t.includes('normal chat')
    || t.includes('normal mode');
}

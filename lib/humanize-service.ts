import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';
import { apiErrorMessage } from './api-error';

export type HumanizeBand = 'likely_human' | 'mixed_or_uncertain' | 'likely_ai_assisted' | 'likely_ai';
export type HumanizeConfidence = 'high' | 'medium' | 'low';

export interface HumanizeSentenceFlag {
  index: number;
  text: string;
  reasons: string[];
  votes: number;
}

export interface DetectResult {
  score: number;
  band: HumanizeBand;
  label: string;
  confidence: HumanizeConfidence;
  confidenceNote: string;
  contributions: { signal: string; score: number; weight: number }[];
  evidence: string[];
  sentenceFlags: HumanizeSentenceFlag[];
  model: string;
  generatedAt: string;
  cached: boolean;
}

export interface HumanizeRound {
  round: number;
  score: number;
  text: string;
  wordCount: number;
}

export interface HumanizeResult {
  originalScore: number;
  finalScore: number;
  finalText: string;
  metTarget: boolean;
  targetScore: number;
  rounds: HumanizeRound[];
  sentenceFlags: HumanizeSentenceFlag[];
  confidence: HumanizeConfidence;
  model: string;
  generatedAt: string;
}

export const HUMANIZE_MIN_CHARS = 200;
export const HUMANIZE_MAX_CHARS = 10000;

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${BACKEND_URL}/humanize/${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    throw new Error(apiErrorMessage(bodyText, response.status, 'Humanizer request failed'));
  }
  return (await response.json()) as T;
}

export const HumanizeService = {
  detect(text: string, title?: string): Promise<DetectResult> {
    return post<DetectResult>('detect', { text, title });
  },
  humanize(text: string, targetScore = 5, maxRounds = 3): Promise<HumanizeResult> {
    return post<HumanizeResult>('humanize', { text, targetScore, maxRounds });
  },
};

export function bandExplainer(band: HumanizeBand): string {
  switch (band) {
    case 'likely_human':
      return 'Reads like a person wrote it.';
    case 'mixed_or_uncertain':
      return 'Some passages read machine-like — check the highlights.';
    case 'likely_ai_assisted':
      return 'Substantial machine-like writing detected.';
    case 'likely_ai':
      return 'Reads strongly machine-made throughout.';
  }
}

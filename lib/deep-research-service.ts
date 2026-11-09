import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export type ResearchDepth = 'quick' | 'standard' | 'deep';

export interface ResearchSource {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  quality: 'academic' | 'official' | 'reputable' | 'general';
}

export interface ResearchReport {
  id: string;
  topic: string;
  depth: ResearchDepth;
  report: string;
  sources: ResearchSource[];
  subQuestions: string[];
  created_at: string;
}

export interface ResearchReportSummary {
  id: string;
  topic: string;
  depth: ResearchDepth;
  created_at: string;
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

export const DeepResearchService = {
  async run(topic: string, depth: ResearchDepth): Promise<ResearchReport> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/deep-research/run`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, depth }),
    });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Research failed'));
    return res.json();
  },

  async list(): Promise<ResearchReportSummary[]> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/deep-research`, { headers });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not load research history'));
    return res.json();
  },

  async get(id: string): Promise<ResearchReport> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/deep-research/${id}`, { headers });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not load report'));
    return res.json();
  },
};

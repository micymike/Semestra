import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export interface StorageQuota {
  usedBytes: number;
  limitBytes: number;
  percent: number;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.floor(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 * 1024 ? 1 : 0)} GB`;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return { Authorization: `Bearer ${token}` };
}

export const StorageQuotaService = {
  async getQuota(): Promise<StorageQuota> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/storage/quota`, { headers });
    if (!res.ok) throw new Error('Could not load storage usage');
    return res.json();
  },
};

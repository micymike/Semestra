import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export interface StudyDocument {
  id: string;
  title: string;
  status: 'processing' | 'ready' | 'failed';
  chunk_count: number;
  processed_chunks: number;
  char_count: number;
  created_at: string;
}

export interface StudyCitation {
  n: number;
  chunk_index: number;
  excerpt: string;
}

// expo-file-system v19 re-exports uploadAsync at the package root but NOT the
// FileSystemUploadType enum (legacy). MULTIPART = 1 is a stable native
// contract (BINARY_CONTENT = 0).
const UPLOAD_TYPE_MULTIPART = 1;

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

export interface StudyDocAsset {
  uri: string;
  name: string;
  mimeType?: string;
  file?: File | Blob | null;
}

export const StudyDocsService = {
  async list(): Promise<StudyDocument[]> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/study-docs`, { headers });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not load documents'));
    return res.json();
  },

  async get(id: string): Promise<StudyDocument> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/study-docs/${id}`, { headers });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not load document'));
    return res.json();
  },

  async remove(id: string): Promise<void> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/study-docs/${id}`, { method: 'DELETE', headers });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not delete document'));
  },

  async ask(documentId: string, question: string): Promise<{ answer: string; citations: StudyCitation[] }> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/study-docs/ask`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId, question }),
    });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not answer'));
    return res.json();
  },

  async ingest(asset: StudyDocAsset): Promise<StudyDocument> {
    const headers = await authHeaders();
    const url = `${BACKEND_URL}/study-docs/ingest`;
    if (Platform.OS === 'web') {
      if (!asset.file) throw new Error('Browser did not provide file data. Please pick the file again.');
      const form = new FormData();
      form.append('file', asset.file, asset.name);
      const res = await fetch(url, { method: 'POST', headers, body: form });
      if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Upload failed'));
      return res.json();
    }
    // Native: native-thread multipart so big PDFs never cross the JS bridge.
    const res = await FileSystem.uploadAsync(url, asset.uri, {
      httpMethod: 'POST',
      uploadType: UPLOAD_TYPE_MULTIPART as any,
      fieldName: 'file',
      headers,
    } as any);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(apiMessage(String(res.body ?? ''), res.status, 'Upload failed'));
    }
    return JSON.parse(res.body);
  },
};

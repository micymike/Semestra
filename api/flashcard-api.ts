import { BACKEND_URL } from '@/lib/api-config';
import { Platform } from 'react-native';
import { appendFileToFormData } from '@/lib/form-data-file';
import { supabase } from '@/lib/supabase-client';
import type { PhotoUploadPayload } from '@/lib/study-photo-picker';

const API_BASE = BACKEND_URL;

export interface CloudFlashcard {
  id: string;
  user_id: string;
  front: string;
  back: string;
  difficulty: string;
  tags: string[];
  deck_id?: string;
  source_note_id?: string;
  created_at: string;
}

export interface CloudScore {
  id: string;
  user_id: string;
  score: number;
  bonus: number;
  num_questions: number;
  correct_count: number;
  deck_id?: string;
  timestamp: string;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };
}

export const FlashcardApi = {
  async generateFromFile(fileUri: string, fileName: string, mimeType: string, numQuestions: number = 10) {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) throw new Error('Not authenticated');

    const formData = new FormData();
    await appendFileToFormData(formData, 'file', fileUri, fileName, mimeType);
    formData.append('numQuestions', String(numQuestions));

    const response = await fetch(`${API_BASE}/flashcards/generate-from-file`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'File generation failed');
    return result.flashcards as any[];
  },

  async generateFromPhotos(payloads: PhotoUploadPayload[], numQuestions: number = 10, title?: string) {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) throw new Error('Not authenticated');

    const formData = new FormData();
    for (const payload of payloads) {
      await appendFileToFormData(
        formData,
        'photos',
        String(payload.uriOrBlob),
        payload.fileName,
        payload.mimeType,
      );
    }
    formData.append('numQuestions', String(numQuestions));
    if (title) formData.append('title', title);

    const response = await fetch(`${API_BASE}/flashcards/generate-from-photos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Photo generation failed');
    return { flashcards: result.flashcards as any[], skippedCount: (result.skippedCount as number) || 0 };
  },

  async generateFromCloud(text: string, numQuestions: number = 10, title?: string) {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/flashcards/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text, numQuestions, title }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Generation failed');
    return result.flashcards as any[];
  },

  async generateFromVault(fileId: string, numQuestions: number = 10) {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/flashcards/generate-from-vault`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fileId, numQuestions }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Vault generation failed');
    return { title: result.title as string, flashcards: result.flashcards as any[] };
  },

  async save(front: string, back: string, options?: {
    difficulty?: string;
    tags?: string[];
    deckId?: string;
    sourceNoteId?: string;
  }): Promise<CloudFlashcard> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/flashcards/save`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ front, back, ...options }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Save failed');
    return result.data;
  },

  async list(): Promise<CloudFlashcard[]> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/flashcards`, {
      method: 'GET',
      headers,
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'List failed');
    return result.data;
  },

  async delete(id: string): Promise<void> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/flashcards/${id}`, {
      method: 'DELETE',
      headers,
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Delete failed');
  },

  async saveScore(score: number, numQuestions: number, options?: {
    bonus?: number;
    correctCount?: number;
    deckId?: string;
  }): Promise<CloudScore> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/flashcards/score`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ score, numQuestions, ...options }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Score save failed');
    return result.data;
  },

  async getScores(): Promise<CloudScore[]> {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/flashcards/scores`, {
      method: 'GET',
      headers,
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.message || 'Scores fetch failed');
    return result.data;
  },
};

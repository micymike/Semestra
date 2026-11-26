/**
 * Persistent AI tutor reference attachments — NotebookLM-style docs that
 * ride along with every message in a conversation and survive reloads.
 * Create/retrieve go through the backend (embedding + hybrid + rerank);
 * list/delete/bind go straight to Supabase under RLS.
 */

import { BACKEND_URL } from '@/lib/api-config';
import { supabase } from '@/lib/supabase-client';

export interface AIAttachment {
  id: string;
  name: string;
  charCount: number;
  chunkCount: number;
  conversationId?: string | null;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

export const AIAttachmentService = {
  async create(input: { conversationId?: string | null; name: string; text: string }): Promise<AIAttachment> {
    const headers = await authHeaders();
    const response = await fetch(`${BACKEND_URL}/ai/attachments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        conversationId: input.conversationId || null,
        name: input.name,
        text: input.text,
      }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
      throw new Error(result?.message || `Failed to index attachment (${response.status})`);
    }
    const a = result.attachment;
    return {
      id: a.id,
      name: a.name,
      charCount: a.char_count,
      chunkCount: a.chunk_count,
      conversationId: input.conversationId || null,
    };
  },

  async retrieve(input: {
    attachmentIds: string[];
    query: string;
    chatContext?: string | null;
    topK?: number;
  }): Promise<{ attachmentId: string; attachmentName: string; chunkIndex: number; text: string; score: number }[]> {
    const headers = await authHeaders();
    const response = await fetch(`${BACKEND_URL}/ai/attachments/retrieve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        attachmentIds: input.attachmentIds,
        query: input.query,
        chatContext: input.chatContext || null,
        topK: input.topK ?? 5,
      }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) return [];
    return (result.passages || []) as any[];
  },

  /** Cited chunk plus neighbors for the in-context citation preview. */
  async chunkContext(attachmentId: string, from: number, to: number): Promise<{ chunkIndex: number; text: string }[]> {
    const headers = await authHeaders();
    const params = new URLSearchParams({ attachmentId, from: String(from), to: String(to) });
    const response = await fetch(`${BACKEND_URL}/ai/attachments/chunk-context?${params}`, {
      method: 'GET',
      headers,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) return [];
    return (result.chunks || []) as any[];
  },

  async listForConversation(conversationId: string): Promise<AIAttachment[]> {
    const { data, error } = await supabase
      .from('ai_attachments')
      .select('id, name, char_count, chunk_count, conversation_id')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    return data.map((a: any) => ({
      id: a.id,
      name: a.name,
      charCount: a.char_count,
      chunkCount: a.chunk_count,
      conversationId: a.conversation_id,
    }));
  },

  async bindToConversation(attachmentId: string, conversationId: string): Promise<void> {
    const { error } = await supabase
      .from('ai_attachments')
      .update({ conversation_id: conversationId })
      .eq('id', attachmentId);
    if (error) throw new Error(error.message);
  },

  async delete(attachmentId: string): Promise<void> {
    const { error } = await supabase
      .from('ai_attachments')
      .delete()
      .eq('id', attachmentId);
    if (error) throw new Error(error.message);
  },
};
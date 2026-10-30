/**
 * AI answer feedback (thumbs up/down) — stored locally per message and
 * best-effort synced to the `ai_feedback` table when it exists. Cloud sync
 * is fail-open: a missing table or offline device never breaks the UI.
 */

import { storage } from './storage';

export type AIFeedback = 'up' | 'down';

function feedbackKey(conversationId: string): string {
  return `ai_feedback_${conversationId}`;
}

export async function getMessageFeedback(
  conversationId: string,
  messageKey: string,
): Promise<AIFeedback | null> {
  try {
    const all = (await storage.getData<Record<string, AIFeedback>>(feedbackKey(conversationId))) || {};
    return all[messageKey] ?? null;
  } catch {
    return null;
  }
}

export async function getConversationFeedback(
  conversationId: string,
): Promise<Record<string, AIFeedback>> {
  try {
    return (await storage.getData<Record<string, AIFeedback>>(feedbackKey(conversationId))) || {};
  } catch {
    return {};
  }
}

export async function setMessageFeedback(
  conversationId: string,
  messageKey: string,
  userId: string,
  feedback: AIFeedback | null,
  messageId?: string,
): Promise<void> {
  try {
    const all = await getConversationFeedback(conversationId);
    if (feedback) all[messageKey] = feedback;
    else delete all[messageKey];
    await storage.saveData(feedbackKey(conversationId), all);
  } catch {
    // Local write failed — still try the cloud below.
  }
  void syncFeedbackToCloud({ conversationId, messageKey, userId, feedback, messageId });
}

async function syncFeedbackToCloud(entry: {
  conversationId: string;
  messageKey: string;
  userId: string;
  feedback: AIFeedback | null;
  messageId?: string;
}): Promise<void> {
  try {
    const { supabase } = await import('./supabase-client');
    if (!entry.feedback) {
      await supabase
        .from('ai_feedback')
        .delete()
        .eq('user_id', entry.userId)
        .eq('client_key', entry.messageKey);
      return;
    }
    await supabase.from('ai_feedback').upsert(
      {
        user_id: entry.userId,
        conversation_id: entry.conversationId,
        message_id: entry.messageId ?? null,
        client_key: entry.messageKey,
        feedback: entry.feedback,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,client_key' },
    );
  } catch {
    // Table missing, offline, or RLS — local value stays source of truth.
  }
}

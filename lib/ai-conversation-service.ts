import { supabase } from './supabase-client';

export interface AIConversation {
  id: string;
  title: string;
  summary?: string;
  created_at: string;
  updated_at: string;
  last_message_at: string;
}

export interface AIMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'ai' | 'system';
  content: string;
  created_at: string;
}

export const AIConversationService = {
  async createConversation(title: string = 'New Conversation'): Promise<AIConversation | null> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user?.id) return null;

    const { data, error } = await supabase
      .from('ai_conversations')
      .insert({ user_id: session.user.id, title })
      .select('*')
      .single();

    if (error) { console.error('[AIConversation] Create failed:', error); return null; }
    return data;
  },

  async listConversations(limit: number = 30): Promise<AIConversation[]> {
    const { data, error } = await supabase
      .from('ai_conversations')
      .select('*')
      .order('last_message_at', { ascending: false })
      .limit(limit);

    if (error) { console.error('[AIConversation] List failed:', error); return []; }
    return data || [];
  },

  async loadMessages(conversationId: string): Promise<AIMessage[]> {
    const { data, error } = await supabase
      .from('ai_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (error) { console.error('[AIConversation] Load messages failed:', error); return []; }
    return data || [];
  },

  async saveMessage(conversationId: string, role: 'user' | 'ai' | 'system', content: string): Promise<void> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user?.id) return;

    const { error } = await supabase
      .from('ai_messages')
      .insert({
        conversation_id: conversationId,
        user_id: session.user.id,
        role,
        content,
      });

    if (error) { console.error('[AIConversation] Save message failed:', error); return; }

    await supabase
      .from('ai_conversations')
      .update({ last_message_at: new Date().toISOString() })
      .eq('id', conversationId);
  },

  async updateTitle(conversationId: string, title: string): Promise<void> {
    await supabase
      .from('ai_conversations')
      .update({ title, updated_at: new Date().toISOString() })
      .eq('id', conversationId);
  },

  async updateSummary(conversationId: string, summary: string): Promise<void> {
    await supabase
      .from('ai_conversations')
      .update({ summary, updated_at: new Date().toISOString() })
      .eq('id', conversationId);
  },

  async deleteConversation(conversationId: string): Promise<void> {
    await supabase
      .from('ai_conversations')
      .delete()
      .eq('id', conversationId);
  },

  generateTitle(firstMessage: string): string {
    const cleaned = firstMessage.replace(/[^\w\s]/g, '').trim();
    const words = cleaned.split(/\s+/).slice(0, 6).join(' ');
    return words.length > 0 ? words : 'New Conversation';
  },
};
import { supabase } from './supabase-client';
import type { StudySession } from './study-session';
import type { TutorNoteSource } from './tutor-note-sources';

export interface AIConversation {
  id: string;
  title: string;
  summary?: string;
  created_at: string;
  updated_at: string;
  last_message_at: string;
  guided_session?: StudySession | null;
}

export interface AIMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'ai' | 'system';
  content: string;
  created_at: string;
  /** Durable storage URL for a user-uploaded image (null for text-only). */
  image_url?: string | null;
  /** Notes consulted for this answer (JSONB) — validated at the UI layer. */
  sources?: unknown;
}

function parseGuidedSession(value: unknown): StudySession | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<StudySession>;
  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.topicId !== 'string' ||
    typeof candidate.topicName !== 'string' ||
    !Array.isArray(candidate.messages) ||
    typeof candidate.completed !== 'boolean'
  ) {
    return null;
  }

  return {
    ...candidate,
    startTime: new Date(candidate.startTime || Date.now()),
    endTime: candidate.endTime ? new Date(candidate.endTime) : undefined,
    messages: candidate.messages.map((message) => ({
      ...message,
      timestamp: new Date(message.timestamp || Date.now()),
    })),
  } as StudySession;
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

  async loadMessages(
    conversationId: string,
    options: { limit?: number; before?: string } = {},
  ): Promise<AIMessage[]> {
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
    let query = supabase
      .from('ai_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit);

    if (options.before) query = query.lt('created_at', options.before);

    const { data, error } = await query;
    if (error) { console.error('[AIConversation] Load messages failed:', error); return []; }
    return (data || []).slice().reverse();
  },

  async loadGuidedSession(conversationId: string): Promise<StudySession | null> {
    const { data, error } = await supabase
      .from('ai_conversations')
      .select('guided_session')
      .eq('id', conversationId)
      .maybeSingle();

    if (error) {
      console.error('[AIConversation] Load guided session failed:', error);
      return null;
    }
    return parseGuidedSession(data?.guided_session);
  },

  async saveGuidedSession(conversationId: string, session: StudySession): Promise<boolean> {
    const { error } = await supabase
      .from('ai_conversations')
      .update({
        guided_session: session,
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversationId);

    if (error) {
      console.error('[AIConversation] Save guided session failed:', error);
      return false;
    }
    return true;
  },

  async saveMessage(conversationId: string, role: 'user' | 'ai' | 'system', content: string, imageUrl?: string | null, sources?: TutorNoteSource[] | null): Promise<string | null> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user?.id) return null;

    const row: Record<string, unknown> = {
      conversation_id: conversationId,
      user_id: session.user.id,
      role,
      content,
    };
    if (imageUrl) row.image_url = imageUrl;
    if (sources && sources.length > 0) row.sources = sources;

    const attempt = () => supabase.from('ai_messages').insert(row).select('id').single();
    let { data, error } = await attempt();
    if (error && (imageUrl || (sources && sources.length > 0)) && /image_url|sources|column/i.test(error.message || '')) {
      // DB predates the image_url/sources migrations — save the text without them.
      delete row.image_url;
      delete row.sources;
      ({ data, error } = await attempt());
    }

    if (error) { console.error('[AIConversation] Save message failed:', error); return null; }

    await supabase
      .from('ai_conversations')
      .update({ last_message_at: new Date().toISOString() })
      .eq('id', conversationId);

    return (data as { id?: string } | null)?.id ?? null;
  },

  /**
   * Delete specific messages (edit-prompt / retry branch pruning). The UI
   * rewrites its visible branch on edit/retry — without this, the database
   * keeps both the discarded branch and the new one and history diverges.
   */
  async deleteMessages(messageIds: string[]): Promise<void> {
    const ids = (messageIds || []).filter(Boolean);
    if (ids.length === 0) return;
    const { error } = await supabase
      .from('ai_messages')
      .delete()
      .in('id', ids);
    if (error) console.error('[AIConversation] Delete messages failed:', error);
  },

  /**
   * Fallback prune when some branch message ids are unknown: delete every
   * message in the conversation created after `timestamp`.
   */
  async deleteMessagesAfter(conversationId: string, timestamp: Date): Promise<void> {
    const { error } = await supabase
      .from('ai_messages')
      .delete()
      .eq('conversation_id', conversationId)
      .gt('created_at', timestamp.toISOString());
    if (error) console.error('[AIConversation] Prune-after failed:', error);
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

  generateTitle(firstMessage: string, mode?: string): string {
    const raw = (firstMessage || '').trim();
    if (!raw) return mode === 'guided' ? 'Guided study' : 'New Conversation';
    // Image-only placeholder the UI sends when there's no text.
    if (/please analyze this image/i.test(raw)) return 'Image question';

    // Strip greetings / filler from the front so "hello, I have linear
    // algebra exams tomorrow" titles as Linear Algebra, not "hello I have".
    let text = raw
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    for (let i = 0; i < 3; i++) {
      const next = text.replace(
        /^(hello|hi|hey|yo|bro|please|thanks|thank you|ok|okay|yoh?|eh|so|um|uh)[,\s!.]+/i,
        '',
      );
      if (next === text) break;
      text = next;
    }
    // Strip leading request scaffolding, keep the actual topic.
    text = text.replace(
      /^(can you|could you|would you|will you|please|kindly)\s+/i,
      '',
    );
    const studyPrefix = text.match(
      /^(let'?s study|lets study|teach me|help me (learn|understand|with)|show me|walk me through|guide me through|i want to (study|learn)|i need (help with|to learn)|explain to me)\s+/i,
    );
    if (studyPrefix) text = text.slice(studyPrefix[0].length);

    const cleaned = text.replace(/[^\w\s]/g, '').trim();
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length === 0) return mode === 'guided' ? 'Guided study' : 'New Conversation';

    // Drop leading pronouns/auxiliaries left over ("I have linear..." -> "linear...")
    const stopwords = new Set([
      'i', 'me', 'my', 'we', 'you', 'he', 'she', 'it', 'they',
      'have', 'has', 'had', 'am', 'is', 'are', 'was', 'were',
      'a', 'an', 'the', 'this', 'that', 'these', 'those',
      'and', 'or', 'but', 'for', 'with', 'about', 'on', 'in', 'of', 'to',
      'just', 'really', 'very', 'quite', 'now', 'today',
    ]);
    while (words.length > 3 && stopwords.has(words[0].toLowerCase())) {
      words.shift();
    }

    const title = words.slice(0, 6).join(' ').slice(0, 60).trim();
    if (!title) return mode === 'guided' ? 'Guided study' : 'New Conversation';
    return title.charAt(0).toUpperCase() + title.slice(1);
  },
};
import { supabase } from './supabase-client';

export interface StudyPartnerProfile {
  id: string;
  full_name: string;
  email: string;
  role?: string;
  last_active_at?: string | null;
}

export interface StudyPartnerRequest {
  id: string;
  requester_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
}

export const StudyPartnerService = {
  async searchUsers(query: string, limit = 12): Promise<StudyPartnerProfile[]> {
    const q = query.trim();
    let request = supabase
      .from('users')
      .select('id, full_name, email, role, last_active_at')
      .order('full_name', { ascending: true })
      .limit(limit);

    if (q) {
      request = request.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
    }

    const { data, error } = await request;
    if (error) throw error;
    return (data || []) as StudyPartnerProfile[];
  },

  async sendRequest(requesterId: string, receiverId: string): Promise<void> {
    const { error } = await supabase.from('study_partner_requests').insert({
      requester_id: requesterId,
      receiver_id: receiverId,
      status: 'pending',
    });
    if (error) throw error;
  },

  async respond(requestId: string, status: 'accepted' | 'declined'): Promise<void> {
    const { error } = await supabase
      .from('study_partner_requests')
      .update({ status })
      .eq('id', requestId);
    if (error) throw error;
  },

  async listIncoming(userId: string): Promise<StudyPartnerRequest[]> {
    const { data, error } = await supabase
      .from('study_partner_requests')
      .select('id, requester_id, receiver_id, status, created_at')
      .eq('receiver_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []) as StudyPartnerRequest[];
  },

  async listOutgoing(userId: string): Promise<StudyPartnerRequest[]> {
    const { data, error } = await supabase
      .from('study_partner_requests')
      .select('id, requester_id, receiver_id, status, created_at')
      .eq('requester_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []) as StudyPartnerRequest[];
  },
};

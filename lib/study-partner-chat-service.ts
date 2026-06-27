import { supabase } from './supabase-client';
import { storage } from './storage';
import * as Notifications from 'expo-notifications';

export interface ChatMessage {
  id: string;
  partnerId: string;
  senderId: string;
  content: string;
  type: 'text' | 'note_share' | 'system';
  metadata?: {
    noteId?: string;
    noteTitle?: string;
    sharedFileUrl?: string;
  };
  timestamp: string;
  isRead: boolean;
}

export interface StudyStreak {
  partnerId: string;
  currentStreak: number;
  longestStreak: number;
  lastChatDate: string;
  totalDays: number;
}

export interface PartnershipRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  fromUserName: string;
  toUserName: string;
  status: 'pending' | 'accepted' | 'declined';
  message?: string;
  createdAt: string;
  respondedAt?: string;
}

export interface StudyPartnerChat {
  partnerId: string;
  partnerName: string;
  partnerEmail: string;
  messages: ChatMessage[];
  streak: StudyStreak;
  lastMessage?: ChatMessage;
  unreadCount: number;
}

const LOCAL_CHATS_KEY = '@semestra_partner_chats';
const LOCAL_STREAKS_KEY = '@semestra_study_streaks';
const LOCAL_REQUESTS_KEY = '@semestra_partner_requests';

export const StudyPartnerChatService = {
  async sendPartnerRequest(
    fromUserId: string,
    toUserId: string,
    fromUserName: string,
    toUserName: string,
    message?: string
  ): Promise<boolean> {
    try {
      const request: PartnershipRequest = {
        id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fromUserId,
        toUserId,
        fromUserName,
        toUserName,
        status: 'pending',
        message,
        createdAt: new Date().toISOString(),
      };

      // Save to database (in production)
      const { error } = await supabase
        .from('study_partner_requests')
        .insert({
          id: request.id,
          from_user_id: fromUserId,
          to_user_id: toUserId,
          from_user_name: fromUserName,
          to_user_name: toUserName,
          message: message || null,
          status: 'pending',
          created_at: request.createdAt,
        });

      if (error) throw error;

      // Send push notification to recipient
      await this.sendPartnerRequestNotification(toUserId, fromUserName);

      return true;
    } catch (error) {
      console.error('Failed to send partner request:', error);
      return false;
    }
  },

  async sendPartnerRequestNotification(userId: string, senderName: string): Promise<void> {
    try {
      // Get user's push token from database
      const { data: user } = await supabase
        .from('users')
        .select('push_token')
        .eq('id', userId)
        .single();

      if (user?.push_token) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'New Study Partner Request',
            body: `${senderName} wants to be your study partner!`,
            data: { type: 'partner_request', senderId: userId },
            sound: 'default',
          },
          trigger: null,
        });
      }
    } catch (error) {
      console.error('Failed to send notification:', error);
    }
  },

  async respondToRequest(requestId: string, response: 'accepted' | 'declined'): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('study_partner_requests')
        .update({
          status: response,
          responded_at: new Date().toISOString(),
        })
        .eq('id', requestId);

      if (error) throw error;

      // If accepted, create partnership
      if (response === 'accepted') {
        const { data: request } = await supabase
          .from('study_partner_requests')
          .select('from_user_id, to_user_id, from_user_name, to_user_name')
          .eq('id', requestId)
          .single();

        if (request) {
          await this.createPartnership(
            request.from_user_id,
            request.to_user_id,
            request.from_user_name,
            request.to_user_name
          );
        }
      }

      return true;
    } catch (error) {
      console.error('Failed to respond to request:', error);
      return false;
    }
  },

  async createPartnership(
    user1Id: string,
    user2Id: string,
    user1Name: string,
    user2Name: string
  ): Promise<void> {
    try {
      const partnershipId = `partnership-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      
      await supabase.from('study_partnerships').insert({
        id: partnershipId,
        user1_id: user1Id,
        user2_id: user2Id,
        user1_name: user1Name,
        user2_name: user2Name,
        created_at: new Date().toISOString(),
        is_active: true,
      });

      // Initialize streak for both users
      await this.initializeStreak(user1Id, user2Id);
      await this.initializeStreak(user2Id, user1Id);
    } catch (error) {
      console.error('Failed to create partnership:', error);
    }
  },

  async initializeStreak(userId: string, partnerId: string): Promise<void> {
    const streak: StudyStreak = {
      partnerId,
      currentStreak: 0,
      longestStreak: 0,
      lastChatDate: '',
      totalDays: 0,
    };

    const streaks = await this.getStreaks();
    streaks[partnerId] = streak;
    await storage.saveRawData(LOCAL_STREAKS_KEY, streaks);
  },

  async sendMessage(
    partnerId: string,
    content: string,
    senderId: string,
    type: 'text' | 'note_share' = 'text',
    metadata?: ChatMessage['metadata']
  ): Promise<ChatMessage> {
    const message: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      partnerId,
      senderId,
      content,
      type,
      metadata,
      timestamp: new Date().toISOString(),
      isRead: false,
    };

    // Save to local storage
    const chats = await this.getChats();
    if (!chats[partnerId]) {
      chats[partnerId] = {
        partnerId,
        partnerName: 'Partner',
        partnerEmail: '',
        messages: [],
        streak: await this.getStreak(partnerId),
        unreadCount: 0,
      };
    }

    chats[partnerId].messages.push(message);
    chats[partnerId].lastMessage = message;
    await storage.saveRawData(LOCAL_CHATS_KEY, chats);

    // Update streak
    await this.updateStreak(partnerId);

    // Send to database (in production)
    try {
      await supabase.from('chat_messages').insert({
        id: message.id,
        partner_id: partnerId,
        sender_id: senderId,
        content,
        type,
        metadata: metadata || null,
        created_at: message.timestamp,
      });
    } catch (error) {
      console.error('Failed to sync message to database:', error);
    }

    return message;
  },

  async getChats(): Promise<Record<string, StudyPartnerChat>> {
    return (await storage.getRawData<Record<string, StudyPartnerChat>>(LOCAL_CHATS_KEY)) ?? {};
  },

  async getStreaks(): Promise<Record<string, StudyStreak>> {
    return (await storage.getRawData<Record<string, StudyStreak>>(LOCAL_STREAKS_KEY)) ?? {};
  },

  async getStreak(partnerId: string): Promise<StudyStreak> {
    const streaks = await this.getStreaks();
    return streaks[partnerId] || {
      partnerId,
      currentStreak: 0,
      longestStreak: 0,
      lastChatDate: '',
      totalDays: 0,
    };
  },

  async updateStreak(partnerId: string): Promise<StudyStreak> {
    const streaks = await this.getStreaks();
    const streak = streaks[partnerId] || await this.getStreak(partnerId);
    
    const today = new Date().toDateString();
    const lastChatDate = streak.lastChatDate ? new Date(streak.lastChatDate).toDateString() : '';
    
    if (lastChatDate !== today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayString = yesterday.toDateString();
      
      if (lastChatDate === yesterdayString) {
        // Consecutive day - increment streak
        streak.currentStreak++;
        streak.totalDays++;
      } else if (lastChatDate === '') {
        // First chat ever
        streak.currentStreak = 1;
        streak.totalDays = 1;
      } else {
        // Streak broken - restart
        streak.currentStreak = 1;
        streak.totalDays++;
      }
      
      // Update longest streak
      if (streak.currentStreak > streak.longestStreak) {
        streak.longestStreak = streak.currentStreak;
      }
      
      streak.lastChatDate = new Date().toISOString();
      streaks[partnerId] = streak;
      await storage.saveRawData(LOCAL_STREAKS_KEY, streaks);

      // Send celebration notification for milestones
      if (streak.currentStreak > 0 && streak.currentStreak % 7 === 0) {
        await this.sendStreakMilestoneNotification(streak.currentStreak);
      }
    }
    
    return streak;
  },

  async sendStreakMilestoneNotification(streakDays: number): Promise<void> {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `🔥 ${streakDays}-Day Streak!`,
          body: `You and your study partner are on fire! Keep the momentum going.`,
          data: { type: 'streak_milestone', days: streakDays },
          sound: 'default',
        },
        trigger: null,
      });
    } catch (error) {
      console.error('Failed to send streak notification:', error);
    }
  },

  async markMessagesAsRead(partnerId: string): Promise<void> {
    const chats = await this.getChats();
    if (chats[partnerId]) {
      chats[partnerId].messages.forEach(msg => msg.isRead = true);
      chats[partnerId].unreadCount = 0;
      await storage.saveRawData(LOCAL_CHATS_KEY, chats);
    }
  },

  async shareNoteWithPartner(
    partnerId: string,
    noteId: string,
    noteTitle: string,
    senderId: string
  ): Promise<ChatMessage> {
    return await this.sendMessage(
      partnerId,
      `Shared note: ${noteTitle}`,
      senderId,
      'note_share',
      { noteId, noteTitle }
    );
  },

  async getPartnerRequests(userId: string): Promise<PartnershipRequest[]> {
    try {
      const { data, error } = await supabase
        .from('study_partner_requests')
        .select('*')
        .or(`from_user_id.eq.${userId},to_user_id.eq.${userId}`)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return (data || []).map(req => ({
        id: req.id,
        fromUserId: req.from_user_id,
        toUserId: req.to_user_id,
        fromUserName: req.from_user_name,
        toUserName: req.to_user_name,
        status: req.status,
        message: req.message,
        createdAt: req.created_at,
        respondedAt: req.responded_at,
      }));
    } catch (error) {
      console.error('Failed to fetch partner requests:', error);
      return [];
    }
  },

  async getActivePartnerships(userId: string): Promise<Array<{
    partnerId: string;
    partnerName: string;
    partnerEmail: string;
    createdAt: string;
  }>> {
    try {
      const { data, error } = await supabase
        .from('study_partnerships')
        .select(`
          *,
          user1:users!study_partnerships_user1_id_fkey(id, full_name, email),
          user2:users!study_partnerships_user2_id_fkey(id, full_name, email)
        `)
        .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
        .eq('is_active', true);

      if (error) throw error;

      return (data || []).map(partnership => {
        const isUser1 = partnership.user1_id === userId;
        const partner = isUser1 ? partnership.user2 : partnership.user1;
        
        return {
          partnerId: partner.id,
          partnerName: partner.full_name,
          partnerEmail: partner.email,
          createdAt: partnership.created_at,
        };
      });
    } catch (error) {
      console.error('Failed to fetch partnerships:', error);
      return [];
    }
  },

  async getStreakLeaderboard(): Promise<Array<{
    partnerId: string;
    partnerName: string;
    currentStreak: number;
    longestStreak: number;
  }>> {
    const streaks = await this.getStreaks();
    const partnerships = await this.getActivePartnerships(
      (await supabase.auth.getUser()).data.user?.id || ''
    );

    return Object.values(streaks)
      .map(streak => {
        const partner = partnerships.find(p => p.partnerId === streak.partnerId);
        return {
          partnerId: streak.partnerId,
          partnerName: partner?.partnerName || 'Partner',
          currentStreak: streak.currentStreak,
          longestStreak: streak.longestStreak,
        };
      })
      .sort((a, b) => b.currentStreak - a.currentStreak);
  },
};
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

export interface PartnerRealtimeStatus {
  userId: string;
  isOnline: boolean;
  isTyping: boolean;
  lastSeenAt: string;
}

export interface PartnerRealtimeEvent extends PartnerRealtimeStatus {
  type: 'presence' | 'typing' | 'read_receipt';
  partnerId?: string;
  messageId?: string;
  readerId?: string;
  readAt?: string;
}

const LOCAL_CHATS_KEY = '@semestra_partner_chats';
const LOCAL_STREAKS_KEY = '@semestra_study_streaks';
const ONLINE_TIMEOUT_MS = 30000;
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// Module-level array to track realtime channels
let realtimeChannels: any[] = [];
let presenceHeartbeat: ReturnType<typeof setInterval> | null = null;
let cachedTypingTimeouts: Record<string, ReturnType<typeof setTimeout>> = {};
let cachedPresence: Record<string, PartnerRealtimeStatus> = {};

const statusChannelName = (userId: string) => `study-partner-status-${userId}`;

async function sendExpoPushToUsers(
  userIds: string[],
  title: string,
  body: string,
  data: Record<string, any>,
  categoryId?: string,
): Promise<void> {
  const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueUserIds.length === 0) return;

  const { data: usersWithTokens, error } = await supabase
    .from('users')
    .select('id, fcm_token')
    .in('id', uniqueUserIds)
    .not('fcm_token', 'is', null);

  if (error) {
    console.error('[PartnerChat] Error fetching push tokens:', error);
    return;
  }

  const fcmTokens = Array.from(new Set((usersWithTokens || []).map((user: any) => user.fcm_token).filter(Boolean)));
  if (fcmTokens.length === 0) {
    console.log('[PartnerChat] No users with FCM tokens for chat push');
    return;
  }

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      to: fcmTokens,
      sound: 'default',
      title,
      body,
      categoryId,
      data,
      _displayInForeground: true,
    }),
  });

  if (!response.ok) {
    console.error('[PartnerChat] Expo push failed:', response.status);
    return;
  }

  console.log('[PartnerChat] Chat notification sent to', fcmTokens.length, 'device(s)');
}

export const StudyPartnerChatService = {
  getCachedPresence(userId: string): PartnerRealtimeStatus | null {
    return cachedPresence[userId] ?? null;
  },

  async setOnlinePresence(userId: string, isTyping = false, recipientIds: string[] = []): Promise<void> {
    const next: PartnerRealtimeStatus = {
      userId,
      isOnline: true,
      isTyping,
      lastSeenAt: new Date().toISOString(),
    };
    cachedPresence[userId] = next;
    try {
      const targetIds = Array.from(new Set([userId, ...recipientIds]));
      await Promise.all(targetIds.map((targetId) =>
        supabase.channel(statusChannelName(targetId)).send({
          type: 'broadcast',
          event: 'presence',
          payload: next,
        })
      ));
    } catch (error) {
      console.error('[PartnerChat] Failed to broadcast presence:', error);
    }
  },

  async setTyping(userId: string, isTyping: boolean, recipientId?: string): Promise<void> {
    const next: PartnerRealtimeStatus = {
      userId,
      isOnline: true,
      isTyping,
      lastSeenAt: new Date().toISOString(),
    };
    cachedPresence[userId] = next;
    try {
      await supabase.channel(statusChannelName(recipientId || userId)).send({
        type: 'broadcast',
        event: 'typing',
        payload: next,
      });
    } catch (error) {
      console.error('[PartnerChat] Failed to broadcast typing:', error);
    }

    if (cachedTypingTimeouts[userId]) clearTimeout(cachedTypingTimeouts[userId]);
    if (isTyping) {
      cachedTypingTimeouts[userId] = setTimeout(() => {
        cachedPresence[userId] = {
          userId,
          isOnline: true,
          isTyping: false,
          lastSeenAt: new Date().toISOString(),
        };
      }, 3500);
    }
  },

  async sendReadReceipt(partnerId: string, messageId: string, readerId: string): Promise<void> {
    try {
      await supabase.channel(statusChannelName(partnerId)).send({
        type: 'broadcast',
        event: 'read_receipt',
        payload: {
          partnerId,
          messageId,
          readerId,
          readAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('[PartnerChat] Failed to send read receipt:', error);
    }
  },

  startPresenceHeartbeat(userId: string, getRecipientIds?: () => string[]): void {
    this.stopPresenceHeartbeat();
    this.setOnlinePresence(userId, false, getRecipientIds?.() || []);
    presenceHeartbeat = setInterval(() => {
      this.setOnlinePresence(userId, false, getRecipientIds?.() || []);
    }, 15000);
  },

  stopPresenceHeartbeat(): void {
    if (presenceHeartbeat) {
      clearInterval(presenceHeartbeat);
      presenceHeartbeat = null;
    }
  },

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
      await this.sendPartnerRequestNotification(toUserId, fromUserId, fromUserName);

      return true;
    } catch (error) {
      console.error('Failed to send partner request:', error);
      return false;
    }
  },

  async sendTestNotification(userId: string): Promise<void> {
    try {
      const { data: user } = await supabase
        .from('users')
        .select('full_name, fcm_token')
        .eq('id', userId)
        .maybeSingle();

      const token = user?.fcm_token;
      if (!token) {
        console.log('[PartnerChat] No fcm_token for test');
        return;
      }

      const name = user.full_name || 'Your classmate';

      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: token,
          sound: 'default',
          title: '📚 Study Partner Request',
          body: `${name} invited you to be study partners! 🙌 Keep each other accountable with daily streaks, share revision notes, and crush your semester goals together. Click here to learn more.`,
          data: {
            type: 'partner_request',
            senderId: userId,
            senderName: name,
          },
          _displayInForeground: true,
        }),
      });
      console.log('[PartnerChat] Test notification sent');
    } catch (error) {
      console.error('[PartnerChat] Failed to send test notification:', error);
    }
  },

  async sendPartnerRequestNotification(userId: string, senderId: string, senderName: string): Promise<void> {
    try {
      await sendExpoPushToUsers(
        [userId],
        'Study Partner Request',
        `${senderName} invited you to be study partners. Build streaks, share notes, and keep each other accountable.`,
        {
          type: 'partner_request',
          senderId,
          senderName,
        },
        'partner_request',
      );
      return;

      const { data: user } = await supabase
        .from('users')
        .select('fcm_token, full_name, email')
        .eq('id', userId)
        .maybeSingle();

      const token = user?.fcm_token;
      console.log(`[PartnerChat] sendNotification → to user ${userId} (${user?.full_name || user?.email || 'unknown'}), fcm_token: ${token ? token.slice(0, 20) + '...' : 'null'}`);

      if (!token) {
        console.log(`[PartnerChat] ⚠️ No push token for ${senderName}'s request to ${user?.full_name || userId}. They won't get a push notification until they register their device.`);
        return;
      }

      const title = '📚 Study Partner Request';
      const body = `${senderName} invited you to be study partners! 🙌 Keep each other accountable with daily streaks, share revision notes, and crush your semester goals together. Click here to learn more.`;

      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: token,
          sound: 'default',
          title,
          body,
          data: {
            type: 'partner_request',
            senderId: userId,
            senderName,
          },
          _displayInForeground: true,
        }),
      });

      const result = await response.json();
      console.log(`[PartnerChat] ✅ Expo push response:`, JSON.stringify(result).slice(0, 200));
    } catch (error) {
      console.error('[PartnerChat] Failed to send push notification:', error);
    }
  },

  async sendMessageNotification(recipientId: string, senderId: string, senderName: string, messageContent: string): Promise<void> {
    try {
      const messagePreview = messageContent.length > 80 ? `${messageContent.slice(0, 80)}...` : messageContent;
      await sendExpoPushToUsers(
        [recipientId],
        senderName,
        messagePreview,
        {
          type: 'chat_message',
          senderId,
          senderName,
        },
        'chat_message',
      );
      return;

      const { data: user } = await supabase
        .from('users')
        .select('fcm_token, email')
        .eq('id', recipientId)
        .maybeSingle();

      const token = user?.fcm_token;
      console.log(`[PartnerChat] sendMessageNotification: recipient=${recipientId}, email=${user?.email}, token=${token ? token.slice(0, 30) + '...' : 'NULL'}`);
      if (!token) {
        console.log(`[PartnerChat] No fcm_token for message recipient ${recipientId}`);
        return;
      }

      const preview = messageContent.length > 80 ? messageContent.slice(0, 80) + '…' : messageContent;

      const result = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: token,
          sound: 'default',
          title: `💬 ${senderName}`,
          body: preview,
          categoryId: 'chat_message',
          data: {
            type: 'chat_message',
            senderId,
            senderName,
          },
          _displayInForeground: true,
        }),
      });

      const responseJson = await result.json();
      console.log(`[PartnerChat] ✅ Message notification sent to ${recipientId} — Expo response:`, JSON.stringify(responseJson).slice(0, 400));
    } catch (error) {
      console.error('[PartnerChat] Failed to send message notification:', error);
    }
  },

  async sendTestChatNotification(userId: string, myName: string): Promise<void> {
    try {
      const { data: user } = await supabase
        .from('users')
        .select('fcm_token, email')
        .eq('id', userId)
        .maybeSingle();

      const token = user?.fcm_token;
      console.log(`[PartnerChat] sendTestChatNotification: user ${userId}, fcm_token: ${token ? token.slice(0, 30) + '...' : 'NULL'}, email: ${user?.email}`);

      if (!token) {
        console.log('[PartnerChat] ⚠️ No fcm_token — register push first (re-log or check expo-push-service)');
        return;
      }

      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: token,
          sound: 'default',
          title: `💬 ${myName}`,
          body: 'Hey! Are we still studying for the exam tomorrow? 📚',
          categoryId: 'chat_message',
          data: {
            type: 'chat_message',
            senderId: userId,
            senderName: myName,
          },
          _displayInForeground: true,
        }),
      });

      const result = await response.json();
      console.log(`[PartnerChat] Expo push response:`, JSON.stringify(result).slice(0, 300));

      if (result.data?.status === 'error') {
        console.error('[PartnerChat] ❌ Push delivery error:', result.data?.message);
      }
    } catch (error) {
      console.error('[PartnerChat] Failed to send test chat notification:', error);
    }
  },

  async cancelSentRequest(requestId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('study_partner_requests')
        .delete()
        .eq('id', requestId);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Failed to cancel request:', error);
      return false;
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
    const partnershipId = `partnership-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    
    const { error } = await supabase.from('study_partnerships').insert({
      id: partnershipId,
      user1_id: user1Id,
      user2_id: user2Id,
      user1_name: user1Name,
      user2_name: user2Name,
      created_at: new Date().toISOString(),
      is_active: true,
    });

    if (error) throw error;

    // Initialize streak for both users (non-fatal if it fails)
    try {
      await this.initializeStreak(user1Id, user2Id);
      await this.initializeStreak(user2Id, user1Id);
    } catch (e) {
      console.error('Failed to initialize streaks:', e);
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

    // Persist first so realtime chat never pretends delivery if the DB write fails.
    const { error } = await supabase.from('chat_messages').insert({
      id: message.id,
      partner_id: partnerId,
      sender_id: senderId,
      content,
      type,
      metadata: metadata || null,
      created_at: message.timestamp,
      is_read: false,
    });

    if (error) {
      console.error('Failed to sync message to database:', error);
      throw error;
    }

    // Save to local storage after the DB write succeeds for fast local reopen.
    const chats = await this.getChats(senderId);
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
    await this.updateStreak(partnerId, senderId);

    return message;
  },

  async markConversationRead(partnerId: string, readerId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('chat_messages')
        .update({ is_read: true })
        .eq('sender_id', partnerId)
        .eq('partner_id', readerId)
        .eq('is_read', false);
      if (error) throw error;
    } catch (error) {
      console.error('[PartnerChat] Failed to persist read state:', error);
    }

    const chats = await this.getChats(readerId);
    if (!chats[partnerId]) return;
    const unreadMessages = chats[partnerId].messages.filter((msg) => msg.senderId !== readerId && !msg.isRead);
    unreadMessages.forEach((msg) => (msg.isRead = true));
    chats[partnerId].unreadCount = 0;
    await storage.saveRawData(LOCAL_CHATS_KEY, chats);
    await Promise.all(unreadMessages.map((msg) => this.sendReadReceipt(partnerId, msg.id, readerId)));
  },

  async getChats(userId?: string): Promise<Record<string, StudyPartnerChat>> {
    const cached = (await storage.getRawData<Record<string, StudyPartnerChat>>(LOCAL_CHATS_KEY)) ?? {};
    if (!userId) return cached;

    try {
      const partnerships = await this.getActivePartnerships(userId);
      const partnerIds = partnerships.map((p) => p.partnerId);
      if (partnerIds.length === 0) {
        await storage.saveRawData(LOCAL_CHATS_KEY, {});
        return {};
      }

      const { data, error } = await supabase
        .from('chat_messages')
        .select('id, partner_id, sender_id, content, type, metadata, created_at, is_read')
        .or(`sender_id.eq.${userId},partner_id.eq.${userId}`)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const chats: Record<string, StudyPartnerChat> = {};
      for (const partnership of partnerships) {
        chats[partnership.partnerId] = {
          partnerId: partnership.partnerId,
          partnerName: partnership.partnerName,
          partnerEmail: partnership.partnerEmail,
          messages: [],
          streak: await this.getStreak(partnership.partnerId),
          unreadCount: 0,
        };
      }

      (data || []).forEach((row: any) => {
        const convPartnerId = row.sender_id === userId ? row.partner_id : row.sender_id;
        if (!partnerIds.includes(convPartnerId)) return;
        if (!chats[convPartnerId]) {
          chats[convPartnerId] = {
            partnerId: convPartnerId,
            partnerName: 'Partner',
            partnerEmail: '',
            messages: [],
            streak: { partnerId: convPartnerId, currentStreak: 0, longestStreak: 0, lastChatDate: '', totalDays: 0 },
            unreadCount: 0,
          };
        }

        const msg: ChatMessage = {
          id: row.id,
          partnerId: convPartnerId,
          senderId: row.sender_id,
          content: row.content,
          type: row.type || 'text',
          metadata: row.metadata || undefined,
          timestamp: row.created_at,
          isRead: row.is_read ?? row.sender_id === userId,
        };
        chats[convPartnerId].messages.push(msg);
        chats[convPartnerId].lastMessage = msg;
        if (msg.senderId !== userId && !msg.isRead) {
          chats[convPartnerId].unreadCount += 1;
        }
      });

      await storage.saveRawData(LOCAL_CHATS_KEY, chats);

      // Merge read status from cached data so local read state survives reload
      for (const [partnerId, cachedChat] of Object.entries(cached)) {
        if (!chats[partnerId]) continue;
        const cachedUnread = cachedChat.unreadCount || 0;
        const cachedReadMap = new Map(
          cachedChat.messages.filter(m => m.isRead).map(m => [m.id, true])
        );
        let restoredUnread = 0;
        for (const msg of chats[partnerId].messages) {
          const wasRead = cachedReadMap.has(msg.id);
          msg.isRead = wasRead || msg.isRead;
          if (msg.senderId !== userId && !msg.isRead) {
            restoredUnread += 1;
          }
        }
        chats[partnerId].unreadCount = restoredUnread;
      }

      return chats;
    } catch (error) {
      console.error('[PartnerChat] Failed to load chats from DB:', error);
      return cached;
    }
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

  async updateStreak(partnerId: string, senderId?: string): Promise<StudyStreak> {
    const streaks = await this.getStreaks();
    const streak = streaks[partnerId] || await this.getStreak(partnerId);
    
    const now = new Date();

    // Depletion: check if this reply took > 24h since partner's last message
    if (senderId) {
      const chats = await this.getChats();
      const chat = chats[partnerId];
      if (chat?.messages.length) {
        // Find the last message FROM the partner (not from sender)
        const lastPartnerMsg = [...chat.messages].reverse().find(m => m.senderId !== senderId);
        if (lastPartnerMsg) {
          const sinceLastPartner = (now.getTime() - new Date(lastPartnerMsg.timestamp).getTime()) / (1000 * 60 * 60);
          if (sinceLastPartner >= 24) {
            const depleteDays = Math.floor(sinceLastPartner / 24);
            streak.currentStreak = Math.max(0, streak.currentStreak - depleteDays);
          }
        }
      }
    }
    
    const today = now.toDateString();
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
        // Streak broken - restart (but don't go lower than depletion already brought it)
        if (streak.currentStreak <= 0) {
          streak.currentStreak = 1;
          streak.totalDays++;
        }
      }
      
      // Update longest streak
      if (streak.currentStreak > streak.longestStreak) {
        streak.longestStreak = streak.currentStreak;
      }
      
      streak.lastChatDate = now.toISOString();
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

  async markMessagesAsRead(partnerId: string, userId?: string): Promise<void> {
    const chats = await this.getChats();
    if (chats[partnerId]) {
      chats[partnerId].messages.forEach(msg => msg.isRead = true);
      chats[partnerId].unreadCount = 0;
      await storage.saveRawData(LOCAL_CHATS_KEY, chats);
    }
    // Persist to Supabase so read status survives reload
    if (userId) {
      try {
        await supabase
          .from('chat_messages')
          .update({ is_read: true })
          .eq('partner_id', partnerId)
          .neq('sender_id', userId)
          .is('is_read', null);
      } catch (e) {
        console.error('[PartnerChat] Failed to sync read status to DB:', e);
      }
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

  // ── Realtime Subscriptions ──────────────────────────────────────────────────

  /**
   * Subscribe to new incoming partner requests in realtime.
   * Fires callback when a new request arrives or gets updated.
   */
  subscribeToRequests(
    userId: string,
    onNewRequest: (request: PartnershipRequest) => void,
    onRequestUpdated: (request: PartnershipRequest) => void,
  ) {
    const channel = supabase
      .channel('study-partner-requests')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'study_partner_requests',
          filter: `to_user_id=eq.${userId}`,
        },
        (payload) => {
          const req = payload.new as any;
          onNewRequest({
            id: req.id,
            fromUserId: req.from_user_id,
            toUserId: req.to_user_id,
            fromUserName: req.from_user_name,
            toUserName: req.to_user_name,
            status: req.status,
            message: req.message,
            createdAt: req.created_at,
            respondedAt: req.responded_at,
          });
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'study_partner_requests',
          filter: `to_user_id=eq.${userId}`,
        },
        (payload) => {
          const req = payload.new as any;
          onRequestUpdated({
            id: req.id,
            fromUserId: req.from_user_id,
            toUserId: req.to_user_id,
            fromUserName: req.from_user_name,
            toUserName: req.to_user_name,
            status: req.status,
            message: req.message,
            createdAt: req.created_at,
            respondedAt: req.responded_at,
          });
        },
      )
      .subscribe();

    realtimeChannels.push(channel);
    return channel;
  },

  /**
   * Subscribe to new chat messages from partners.
   */
  subscribeToMessages(
    userId: string,
    onNewMessage: (message: ChatMessage) => void,
  ) {
    const channel = supabase
      .channel('study-partner-messages')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `partner_id=eq.${userId}`,
        },
        async (payload) => {
          const msg = payload.new as any;
          if (msg.sender_id === userId) return;
          const partnerId = msg.sender_id === userId ? msg.partner_id : msg.sender_id;
          const isInPartnership = await this.checkPartnership(userId, partnerId);
          if (!isInPartnership) return;

          const message: ChatMessage = {
            id: msg.id,
            partnerId,
            senderId: msg.sender_id,
            content: msg.content,
            type: msg.type || 'text',
            metadata: msg.metadata,
            timestamp: msg.created_at,
            isRead: msg.is_read || false,
          };

          onNewMessage(message);
        },
      )
      .subscribe();

    realtimeChannels.push(channel);
    return channel;
  },

  subscribeToPartnerStatus(
    userId: string,
    onStatus: (status: PartnerRealtimeEvent) => void,
  ) {
    const channel = supabase
      .channel(statusChannelName(userId))
      .on('broadcast', { event: 'presence' }, ({ payload }) => onStatus({ ...(payload as any), type: 'presence' }))
      .on('broadcast', { event: 'typing' }, ({ payload }) => onStatus({ ...(payload as any), type: 'typing' }))
      .on('broadcast', { event: 'read_receipt' }, ({ payload }) => onStatus({ ...(payload as any), type: 'read_receipt' }))
      .subscribe();

    realtimeChannels.push(channel);
    return channel;
  },

  /**
   * Check if a message's partner_id matches one of the user's partnerships.
   */
  async checkPartnership(userId: string, partnerId: string): Promise<boolean> {
    try {
      const { data } = await supabase
        .from('study_partnerships')
        .select('user1_id,user2_id,is_active')
        .or(`and(user1_id.eq.${userId},user2_id.eq.${partnerId}),and(user1_id.eq.${partnerId},user2_id.eq.${userId})`)
        .eq('is_active', true)
        .maybeSingle();
      return !!data;
    } catch {
      return false;
    }
  },

  /**
   * Subscribe to new partnerships being created (e.g. when our request is accepted).
   */
  subscribeToPartnerships(
    userId: string,
    onNewPartnership: (partnership: { partnerId: string; partnerName: string; partnerEmail: string }) => void,
  ) {
    const channel = supabase
      .channel('study-partner-partnerships')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'study_partnerships',
          filter: `user2_id=eq.${userId}`,
        },
        async (payload) => {
          const p = payload.new as any;
          const { data: userData } = await supabase
            .from('users')
            .select('full_name, email')
            .eq('id', p.user1_id)
            .maybeSingle();

          onNewPartnership({
            partnerId: p.user1_id,
            partnerName: userData?.full_name || p.user1_name,
            partnerEmail: userData?.email || '',
          });
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'study_partnerships',
          filter: `user1_id=eq.${userId}`,
        },
        async (payload) => {
          const p = payload.new as any;
          const { data: userData } = await supabase
            .from('users')
            .select('full_name, email')
            .eq('id', p.user2_id)
            .maybeSingle();

          onNewPartnership({
            partnerId: p.user2_id,
            partnerName: userData?.full_name || p.user2_name,
            partnerEmail: userData?.email || '',
          });
        },
      )
      .subscribe();

    realtimeChannels.push(channel);
    return channel;
  },

  /**
   * Unsubscribe all realtime channels.
   */
  unsubscribeAll(): void {
    realtimeChannels.forEach(ch => ch.unsubscribe());
    realtimeChannels = [];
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

    return (Object.values(streaks) as StudyStreak[])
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

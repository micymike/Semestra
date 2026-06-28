import { useAuth } from '@/contexts/auth-context';
import { ExploreService } from '@/lib/explore-service';
import { StudyPartnerChatService, StudyPartnerChat, ChatMessage } from '@/lib/study-partner-chat-service';
import { StudyPartnerService } from '@/lib/study-partner-service';
import { NoteOrganizerService } from '@/lib/note-organizer-service';
import { supabase } from '@/lib/supabase-client';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

interface PartnerChatProps {
  onNavigateToMembers?: () => void;
  initialPartnerId?: string;
  initialPartnerName?: string;
}

export function PartnerChat({ onNavigateToMembers, initialPartnerId, initialPartnerName }: PartnerChatProps) {
  const { user, subscriptionTier } = useAuth();
  const insets = useSafeAreaInsets();
  const messageListRef = useRef<FlatList<ChatMessage> | null>(null);
  const activePartnerIdRef = useRef<string | null>(null);
  const [chats, setChats] = useState<StudyPartnerChat[]>([]);
  const [activeChat, setActiveChat] = useState<StudyPartnerChat | null>(null);
  const [messageText, setMessageText] = useState('');
  const [partnerships, setPartnerships] = useState<any[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const [showRequests, setShowRequests] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notesForShare, setNotesForShare] = useState<any[]>([]);
  const [showNotePicker, setShowNotePicker] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [myName, setMyName] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [partnerLastSeenAt, setPartnerLastSeenAt] = useState<string | null>(null);
  const [partnerRead, setPartnerRead] = useState(false);

  // Auto-open chat when navigated from a notification deep link
  useEffect(() => {
    if (initialPartnerId && partnerships.length > 0) {
      const partner = partnerships.find((p) => p.partnerId === initialPartnerId);
      if (partner) {
        handleOpenChat(initialPartnerId);
      }
    } else if (initialPartnerId && initialPartnerName) {
      // Partnership not loaded yet, create a temporary chat entry
      const existing = chats.find((c) => c.partnerId === initialPartnerId);
      if (existing) {
        setActiveChat(existing);
      } else {
        setActiveChat({
          partnerId: initialPartnerId,
          partnerName: initialPartnerName,
          partnerEmail: '',
          messages: [],
          streak: { partnerId: initialPartnerId, currentStreak: 0, longestStreak: 0, lastChatDate: '', totalDays: 0 },
          unreadCount: 0,
        });
      }
    }
  }, [initialPartnerId, partnerships]);

  useEffect(() => {
    if (!activeChat) return;
    const timer = setTimeout(() => {
      messageListRef.current?.scrollToEnd({ animated: true });
    }, 50);
    return () => clearTimeout(timer);
  }, [activeChat?.partnerId, activeChat?.messages?.length]);

  useEffect(() => {
    if (!user?.id) { console.log('[PartnerChat] No user id'); return; }
    loadData();
    loadSuggestions();
    StudyPartnerChatService.startPresenceHeartbeat(user.id);

    // Poll for partnership/request updates every 10s
    const pollInterval = setInterval(() => loadData(), 10000);

    // ── Wire up Realtime Subscriptions ──
    // 1. Live partner requests (new incoming + status updates)
    const reqChannel = StudyPartnerChatService.subscribeToRequests(
      user.id,
      // New request arrives
      (newReq) => {
        setIncomingRequests(prev => [newReq, ...prev.filter(r => r.id !== newReq.id)]);
        setShowRequests(true);
      },
      // Request status updated (accepted/declined)
      (updatedReq) => {
        setIncomingRequests(prev => prev.filter(r => r.id !== updatedReq.id));
        // If accepted, reload partnerships to show new partner
        if (updatedReq.status === 'accepted') {
          loadData();
        }
      },
    );

    // 2. Live messages from partners
    const msgChannel = StudyPartnerChatService.subscribeToMessages(
      user.id,
      (newMessage) => {
        // Update the chat list with the new message
        setChats(prev => {
          const updated = [...prev];
          const chatIdx = updated.findIndex(c => c.partnerId === newMessage.partnerId);
          if (chatIdx >= 0) {
            const chat = { ...updated[chatIdx] };
            chat.messages = [...chat.messages, newMessage];
            chat.lastMessage = newMessage;
            if (!chat.unreadCount) chat.unreadCount = 0;
            chat.unreadCount += 1;
            updated[chatIdx] = chat;
          }
          return updated;
        });

        // If we're actively viewing this chat, append message in realtime
        setActiveChat(prev => {
          if (prev && prev.partnerId === newMessage.partnerId) {
            return {
              ...prev,
              messages: [...prev.messages, newMessage],
              lastMessage: newMessage,
            };
          }
          // If viewing different chat, mark unread
          return prev;
        });
      },
    );

    // 3. Live new partnerships (when our request gets accepted)
    const partnerChannel = StudyPartnerChatService.subscribeToPartnerships(
      user.id,
      () => {
        loadData();
      },
    );

    const statusChannel = StudyPartnerChatService.subscribeToPartnerStatus(user.id, (status) => {
      if (status.userId !== activePartnerIdRef.current) return;
      if (status.type === 'typing') {
        setPartnerTyping(Boolean(status.isTyping));
        setPartnerOnline(true);
        setPartnerLastSeenAt(status.lastSeenAt);
      } else if (status.type === 'presence') {
        setPartnerOnline(Boolean(status.isOnline));
        setPartnerTyping(Boolean(status.isTyping));
        setPartnerLastSeenAt(status.lastSeenAt);
      } else if (status.type === 'read_receipt') {
        setPartnerOnline(true);
        setPartnerTyping(false);
        setPartnerRead(true);
      }
    });

    // Cleanup on unmount
    return () => {
      StudyPartnerChatService.unsubscribeAll();
      StudyPartnerChatService.stopPresenceHeartbeat();
      clearInterval(pollInterval);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!activeChat?.partnerId) return;
    activePartnerIdRef.current = activeChat.partnerId;
    const cached = StudyPartnerChatService.getCachedPresence(activeChat.partnerId);
    setPartnerOnline(Boolean(cached?.isOnline));
    setPartnerTyping(Boolean(cached?.isTyping));
    setPartnerLastSeenAt(cached?.lastSeenAt || null);
    setPartnerRead(false);
    if (user?.id) {
      StudyPartnerChatService.markConversationRead(activeChat.partnerId, user.id);
    }
  }, [activeChat?.partnerId]);

  const loadData = async () => {
    if (!user?.id) return;
    try {
      const [partnershipsData, requestsData, chatsData] = await Promise.all([
        StudyPartnerChatService.getActivePartnerships(user.id),
        StudyPartnerChatService.getPartnerRequests(user.id),
        StudyPartnerChatService.getChats(user.id),
      ]);
      setPartnerships(partnershipsData);
      setIncomingRequests(requestsData.filter((r: any) => r.toUserId === user.id && r.status === 'pending'));
      const chatList = Object.values(chatsData) as StudyPartnerChat[];
      // Merge partnerships into chat list — create placeholder entries for partners with no messages yet
      const partnerIdsInChats = new Set(chatList.map((c) => c.partnerId));
      for (const p of partnershipsData) {
        if (!partnerIdsInChats.has(p.partnerId)) {
          chatList.push({
            partnerId: p.partnerId,
            partnerName: p.partnerName,
            partnerEmail: p.partnerEmail || '',
            messages: [],
            streak: { partnerId: p.partnerId, currentStreak: 0, longestStreak: 0, lastChatDate: '', totalDays: 0 },
            unreadCount: 0,
          });
        }
      }
      // Enrich with names from partnerships
      const enriched = chatList.map((chat) => {
        const partner = partnershipsData.find((p: any) => p.partnerId === chat.partnerId);
        return {
          ...chat,
          partnerName: partner?.partnerName || chat.partnerName,
          partnerEmail: partner?.partnerEmail || chat.partnerEmail,
        };
      });
      setChats(enriched);
      // Auto-show request modal when pending requests exist
      if (requestsData.filter((r: any) => r.toUserId === user.id && r.status === 'pending').length > 0) {
        setShowRequests(true);
      }
    } catch (e) {
      console.error('[PartnerChat] loadData error:', e);
    }
  };

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    try {
      const results = await StudyPartnerService.searchUsers(query);
      setSearchResults(results.filter((u) => u.id !== user?.id));
    } catch (e) {
      console.error('[PartnerChat] search error:', e);
    }
  };

  const handleSendRequest = async (partnerId: string, partnerName: string) => {
    if (!user?.id) return;
    const success = await StudyPartnerChatService.sendPartnerRequest(
      user.id,
      partnerId,
      user.email || 'User',
      partnerName
    );
    if (success) {
      Alert.alert('Request Sent', `Study partner request sent to ${partnerName}.`);
    } else {
      Alert.alert('Error', 'Failed to send request.');
    }
  };

  const handleRespondRequest = async (requestId: string, response: 'accepted' | 'declined') => {
    await StudyPartnerChatService.respondToRequest(requestId, response);
    await loadData();
  };

  const handleOpenChat = async (partnerId: string) => {
    if (!user?.id) return;
    const chatsData = await StudyPartnerChatService.getChats(user.id);
    const chat = chatsData[partnerId];
    if (chat) {
      setActiveChat(chat);
      await StudyPartnerChatService.markConversationRead(partnerId, user.id);
      await loadData();
    } else {
      // Create a new chat
      const partner = partnerships.find((p) => p.partnerId === partnerId);
      if (partner) {
        const newChat: StudyPartnerChat = {
          partnerId,
          partnerName: partner.partnerName,
          partnerEmail: partner.partnerEmail,
          messages: [],
          streak: await StudyPartnerChatService.getStreak(partnerId),
          unreadCount: 0,
        };
        setActiveChat(newChat);
      }
    }
  };

  const loadSuggestions = async () => {
    if (!user?.id) { console.log('[PartnerChat] loadSuggestions: no user'); return; }
    console.log('[PartnerChat] loadSuggestions: fetching for user', user.id);
    try {
      const [members, { data: userData }] = await Promise.all([
        ExploreService.getClassMembers(user.id),
        supabase.from('users').select('full_name').eq('id', user.id).maybeSingle(),
      ]);
      console.log('[PartnerChat] loadSuggestions: members returned', members?.length, JSON.stringify(members?.slice(0, 2)));
      const filtered = members.filter((m: any) => !chats.find(c => c.partnerId === m.id));
      console.log('[PartnerChat] loadSuggestions: after filter', filtered.length);
      setSuggestions(filtered);
      if (userData?.full_name) setMyName(userData.full_name);
    } catch (e) {
      console.error('[PartnerChat] loadSuggestions error:', e);
    }
  };

  const handleInvite = async (memberId: string, memberName: string) => {
    if (!user?.id || !myName) return;
    const ok = await StudyPartnerChatService.sendPartnerRequest(user.id, memberId, myName, memberName);
    if (ok) {
      Alert.alert('Invite Sent', `Study partner request sent to ${memberName}.`);
      setSuggestions((prev) => prev.filter((s) => s.id !== memberId));
    } else {
      Alert.alert('Error', 'Failed to send request.');
    }
  };

  const handleSendMessage = async () => {
    if (!messageText.trim() || !activeChat || !user?.id) return;
    const msg = await StudyPartnerChatService.sendMessage(
      activeChat.partnerId,
      messageText.trim(),
      user.id
    );
    setMessageText('');
    StudyPartnerChatService.setTyping(user.id, false);
    setActiveChat((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: [...prev.messages, msg],
        lastMessage: msg,
      };
    });
    await loadData();
    // Send push notification to the partner
    const senderName = myName || user.email || 'Your study partner';
    StudyPartnerChatService.sendMessageNotification(activeChat.partnerId, user.id, senderName, msg.content);
  };

  const handleShareNote = async (noteId: string, noteTitle: string) => {
    if (!activeChat || !user?.id) return;
    await StudyPartnerChatService.shareNoteWithPartner(
      activeChat.partnerId,
      noteId,
      noteTitle,
      user.id
    );
    setShowNotePicker(false);
    await loadData();
    // Refresh active chat
    const chatsData = await StudyPartnerChatService.getChats(user.id);
    if (chatsData[activeChat.partnerId]) {
      setActiveChat(chatsData[activeChat.partnerId]);
    }
  };

  const openNotePicker = async () => {
    const notes = await NoteOrganizerService.getLocalNotes();
    setNotesForShare(notes);
    setShowNotePicker(true);
  };

  const isFree = subscriptionTier === 'free';
  const unreadTotal = chats.reduce((s, c) => s + c.unreadCount, 0);
  const latestMine = activeChat?.messages?.filter((m) => m.senderId === user?.id).slice(-1)[0] || null;
  const latestMineStatusEmoji = partnerRead ? '🎉' : partnerOnline ? '🙂' : '🩶';

  return (
    <>
      {/* Normal List View */}
      <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.containerInner}>
      {/* Header */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Study Partners</Text>
        <View style={styles.headerActions}>
          {incomingRequests.length > 0 && (
            <TouchableOpacity style={styles.requestBadge} onPress={() => setShowRequests(true)}>
              <Text style={styles.requestBadgeText}>{incomingRequests.length}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.findBtn} onPress={() => onNavigateToMembers?.()}>
            <Text style={styles.findBtnText}>🔍 Find</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Streak Stats */}
      {partnerships.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.streakScroll}>
          {partnerships.map((p) => {
            const chat = chats.find((c) => c.partnerId === p.partnerId);
            const streak = chat?.streak;
            return (
              <TouchableOpacity
                key={p.partnerId}
                style={styles.partnerCard}
                onPress={() => handleOpenChat(p.partnerId)}
              >
                <Text style={styles.partnerAvatar}>
                  {p.partnerName.charAt(0).toUpperCase()}
                </Text>
                <Text style={styles.partnerCardName} numberOfLines={1}>{p.partnerName}</Text>
                <Text style={styles.partnerCardStreak}>🔥 {streak?.currentStreak || 0} days</Text>
                {chat && chat.unreadCount > 0 && (
                  <View style={styles.unreadBadge}>
                    <Text style={styles.unreadBadgeText}>{chat.unreadCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Chat List */}
      <View style={styles.chatList}>
        {chats.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>🤝</Text>
            <Text style={styles.emptyTitle}>No study partners yet</Text>
            <Text style={styles.emptySub}>
              Invite classmates below to start studying together!
            </Text>
            <TouchableOpacity style={styles.findPartnerBtn} onPress={() => setShowSearch(true)}>
              <Text style={styles.findPartnerBtnText}>Search All Users</Text>
            </TouchableOpacity>
          </View>
        ) : (
          chats.map((item) => (
            <TouchableOpacity
              key={item.partnerId}
              style={styles.chatItem}
              onPress={() => handleOpenChat(item.partnerId)}
            >
              <View style={styles.chatAvatar}>
                <Text style={styles.chatAvatarText}>{item.partnerName.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.chatInfo}>
                <View style={styles.chatInfoTop}>
                  <Text style={styles.chatName}>{item.partnerName}</Text>
                  <Text style={styles.chatStreakSmall}>🔥 {item.streak.currentStreak}</Text>
                </View>
                <Text style={styles.chatPreview} numberOfLines={1}>
                  {item.lastMessage?.content || 'Start a conversation'}
                </Text>
              </View>
              {item.unreadCount > 0 && (
                <View style={styles.unreadDot}>
                  <Text style={styles.unreadDotText}>{item.unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          ))
        )}

        {/* Suggestions from class */}
        {suggestions.length > 0 && (
          <View style={styles.suggestionsSection}>
            <Text style={styles.suggestionsTitle}>Suggestions from your class</Text>
            {suggestions.map((s) => (
              <View key={s.id} style={styles.memberRow}>
                <View style={styles.memberAvatar}>
                  <Text style={styles.memberAvatarText}>{s.full_name?.charAt(0) || '?'}</Text>
                </View>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{s.full_name}</Text>
                </View>
                <TouchableOpacity style={styles.inviteBtn} onPress={() => handleInvite(s.id, s.full_name)}>
                  <Text style={styles.inviteBtnText}>Invite</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </View>
      </View>
      </SafeAreaView>

      {/* Search Modal */}
      <Modal transparent visible={showSearch} animationType="slide" onRequestClose={() => setShowSearch(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Find Study Partners</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search by name or email..."
              placeholderTextColor="#4a4a4a"
              value={searchQuery}
              onChangeText={handleSearch}
              autoCapitalize="none"
            />
            <ScrollView style={styles.searchResultsList}>
              {searchResults.map((u) => (
                <View key={u.id} style={styles.searchResult}>
                  <View style={styles.searchResultAvatar}>
                    <Text style={styles.searchResultAvatarText}>{u.full_name?.charAt(0) || '?'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.searchResultName}>{u.full_name}</Text>
                    <Text style={styles.searchResultEmail}>{u.email}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.searchInviteBtn}
                    onPress={() => handleSendRequest(u.id, u.full_name)}
                  >
                    <Text style={styles.searchInviteBtnText}>Invite</Text>
                  </TouchableOpacity>
                </View>
              ))}
              {searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                <Text style={{ color: '#4a4a4a', textAlign: 'center', paddingVertical: 20 }}>
                  No users found matching "{searchQuery}"
                </Text>
              )}
            </ScrollView>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => { setShowSearch(false); setSearchQuery(''); setSearchResults([]); }}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Incoming Requests Modal */}
      <Modal transparent visible={showRequests} animationType="slide" onRequestClose={() => setShowRequests(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>📬 Partner Requests</Text>
            {incomingRequests.length === 0 ? (
              <View style={{ paddingVertical: 30, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 28 }}>✅</Text>
                <Text style={{ color: '#4a4a4a', fontSize: 13 }}>All caught up — no pending requests</Text>
              </View>
            ) : (
              incomingRequests.map((req) => (
                <View key={req.id} style={styles.requestItem}>
                  <View style={styles.reqAvatar}>
                    <Text style={styles.reqAvatarText}>{req.fromUserName.charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={styles.reqBody}>
                    <Text style={styles.requestName}>{req.fromUserName}</Text>
                    <Text style={styles.reqSubtext}>Wants to be your study partner 🙌</Text>
                    <Text style={styles.reqBenefits}>🔥 Daily streaks · 📝 Share notes · 🎯 Stay motivated</Text>
                  </View>
                  <View style={styles.requestActions}>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      onPress={() => handleRespondRequest(req.id, 'accepted')}
                    >
                      <Text style={styles.acceptBtnText}>Accept</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.declineBtn}
                      onPress={() => handleRespondRequest(req.id, 'declined')}
                    >
                      <Text style={styles.declineBtnText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowRequests(false)}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Full-screen Chat Modal ── */}
      <Modal visible={!!activeChat} animationType="slide" onRequestClose={() => setActiveChat(null)}>
        <SafeAreaView style={styles.fullscreenChat} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={[styles.fullscreenChatInner, { paddingBottom: Math.max(insets.bottom, 12) }]}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
        >
          {/* Chat Header */}
          <View style={styles.chatHeader}>
            <TouchableOpacity onPress={() => setActiveChat(null)} style={styles.backBtn}>
              <Text style={styles.backBtnText}>←</Text>
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.chatPartnerName}>{activeChat?.partnerName}</Text>
              <Text style={styles.chatStatusLine}>
                {partnerTyping
                  ? 'Typing...'
                  : partnerOnline
                    ? 'Online now'
                    : partnerLastSeenAt
                      ? `Last seen ${new Date(partnerLastSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : 'Offline'}
              </Text>
            </View>
            <TouchableOpacity style={styles.shareNoteBtn} onPress={openNotePicker}>
              <Text style={styles.shareNoteBtnText}>📎</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.chatMetaRow}>
            <Text style={styles.chatStreak}>🔥 {activeChat?.streak.currentStreak || 0} day streak</Text>
            <Text style={styles.chatMetaDot}>•</Text>
            <Text style={styles.chatMetaText}>
              {isFree ? 'Free: chat stays local and private' : subscriptionTier === 'go' ? 'GO: cloud chat and sharing' : 'Premium: advanced study tools enabled'}
            </Text>
          </View>

          {/* Virtual Meeting Toolbar */}
          <View style={styles.meetingBar}>
            <TouchableOpacity
              style={[styles.meetingBtn, subscriptionTier === 'free' && styles.meetingBtnLocked]}
              onPress={() => {
                if (subscriptionTier === 'free') {
                  Alert.alert('Upgrade Required', 'Video conference is available for GO+ and Premium users.');
                  return;
                }
                Alert.alert('Video Conference', 'Google Meet integration coming soon.');
              }}
            >
              <Text style={styles.meetingBtnIcon}>📹</Text>
              <Text style={styles.meetingBtnLabel}>Video</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.meetingBtn, subscriptionTier === 'free' && styles.meetingBtnLocked]}
              onPress={() => {
                if (subscriptionTier !== 'premium') {
                  Alert.alert('Upgrade Required', 'AI Blackboard is available for Premium users.');
                  return;
                }
                Alert.alert('AI Blackboard', 'Coming soon.');
              }}
            >
              <Text style={styles.meetingBtnIcon}>🖊️</Text>
              <Text style={styles.meetingBtnLabel}>Blackboard</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.meetingBtn, subscriptionTier === 'free' && styles.meetingBtnLocked]}
              onPress={() => {
                if (subscriptionTier !== 'premium') {
                  Alert.alert('Upgrade Required', 'AI Transcription is available for Premium users.');
                  return;
                }
                Alert.alert('AI Transcription', 'Coming soon.');
              }}
            >
              <Text style={styles.meetingBtnIcon}>🎙️</Text>
              <Text style={styles.meetingBtnLabel}>Transcribe</Text>
            </TouchableOpacity>
          </View>

          {/* Messages */}
          <FlatList
            ref={messageListRef}
            style={styles.messageList}
            contentContainerStyle={{ paddingBottom: 12 }}
            data={activeChat?.messages || []}
            keyExtractor={(item) => item.id}
            inverted={false}
            renderItem={({ item }) => {
              const isMine = item.senderId === user?.id;
              const isLatestMine = isMine && latestMine?.id === item.id;
              return (
                <View style={[styles.messageBubble, isMine ? styles.myMessage : styles.theirMessage]}>
                  {item.type === 'note_share' ? (
                    <View>
                      <Text style={styles.shareLabel}>📄 Shared Note</Text>
                      <Text style={styles.shareTitle}>{item.metadata?.noteTitle || 'Note'}</Text>
                    </View>
                  ) : (
                    <Text style={[styles.messageText, isMine ? styles.myMessageText : styles.theirMessageText]}>
                      {item.content}
                    </Text>
                  )}
                  <Text style={styles.messageTime}>
                    {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                  {isLatestMine && (
                    <Text style={styles.messageStateEmoji}>
                      {latestMineStatusEmoji}
                      {' '}
                      {partnerRead ? 'Read' : partnerOnline ? 'Online' : 'Unread'}
                    </Text>
                  )}
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyChat}>
                <Text style={styles.emptyChatEmoji}>💬</Text>
                <Text style={styles.emptyChatTitle}>Start studying together</Text>
                <Text style={styles.emptyChatSub}>
                  Send a message to begin your study streak!
                </Text>
              </View>
            }
            onContentSizeChange={() => {
              messageListRef.current?.scrollToEnd({ animated: false });
            }}
          />

          {/* Input */}
          <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 10) + 6 }]}>
            <TextInput
              style={styles.messageInput}
              placeholder="Type a message..."
              placeholderTextColor="#4a4a4a"
              value={messageText}
              onChangeText={(text) => {
                setMessageText(text);
                if (user?.id) {
                  StudyPartnerChatService.setTyping(user.id, text.trim().length > 0);
                }
              }}
              onBlur={() => {
                if (user?.id) StudyPartnerChatService.setTyping(user.id, false);
              }}
              multiline
              maxLength={500}
            />
            <TouchableOpacity
              style={[styles.sendBtn, !messageText.trim() && { opacity: 0.4 }]}
              onPress={handleSendMessage}
              disabled={!messageText.trim()}
            >
              <Text style={styles.sendBtnText}>→</Text>
            </TouchableOpacity>
          </View>

          {/* Note Picker Modal */}
          <Modal transparent visible={showNotePicker} animationType="slide" onRequestClose={() => setShowNotePicker(false)}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalCard}>
                <View style={styles.modalHandle} />
                <Text style={styles.modalTitle}>Share a Note</Text>
                <ScrollView>
                  {notesForShare.length === 0 ? (
                    <Text style={{ color: '#4a4a4a', textAlign: 'center', paddingVertical: 20 }}>
                      No notes to share. Create notes in Study Hub first.
                    </Text>
                  ) : (
                    notesForShare.map((note) => (
                      <TouchableOpacity
                        key={note.id}
                        style={styles.noteItem}
                        onPress={() => handleShareNote(note.id, note.title)}
                      >
                        <Text style={styles.noteItemTitle}>{note.title}</Text>
                        <Text style={styles.noteItemMeta}>{note.folder}</Text>
                      </TouchableOpacity>
                    ))
                  )}
                </ScrollView>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowNotePicker(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  containerInner: { flex: 1, paddingHorizontal: 16, paddingTop: 12 },
  fullscreenChat: { flex: 1, backgroundColor: '#000000' },
  fullscreenChatInner: { flex: 1 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  headerActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  requestBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#ef4444', alignItems: 'center', justifyContent: 'center' },
  requestBadgeText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  findBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  findBtnText: { color: '#10b981', fontSize: 11, fontWeight: '800' },
  streakScroll: { marginBottom: 16, marginHorizontal: -20, paddingHorizontal: 20, maxHeight: 120 },
  partnerCard: { width: 100, backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616', padding: 12, alignItems: 'center', marginRight: 10, gap: 4 },
  partnerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(16,185,129,0.15)', textAlign: 'center', lineHeight: 40, fontSize: 18, fontWeight: '800', color: '#10b981', overflow: 'hidden' },
  partnerCardName: { color: '#ffffff', fontSize: 11, fontWeight: '700', textAlign: 'center' },
  partnerCardStreak: { color: '#f59e0b', fontSize: 10, fontWeight: '600' },
  unreadBadge: { position: 'absolute', top: -4, right: -4, width: 20, height: 20, borderRadius: 10, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center' },
  unreadBadgeText: { color: '#000000', fontSize: 9, fontWeight: '800' },
  chatList: { flex: 1, paddingBottom: 8 },
  chatItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#111111' },
  chatAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)', alignItems: 'center', justifyContent: 'center' },
  chatAvatarText: { fontSize: 18, fontWeight: '800', color: '#10b981' },
  chatInfo: { flex: 1, gap: 4 },
  chatInfoTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chatName: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  chatStreakSmall: { color: '#f59e0b', fontSize: 11, fontWeight: '600' },
  chatPreview: { color: '#4a4a4a', fontSize: 12 },
  unreadDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center' },
  unreadDotText: { color: '#000000', fontSize: 10, fontWeight: '800' },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
  emptySub: { fontSize: 12, color: '#4a4a4a', textAlign: 'center' },
  findPartnerBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  findPartnerBtnText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0, padding: 24, paddingBottom: 40, maxHeight: '85%' },
  modalHandle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#ffffff', marginBottom: 16 },
  searchInput: { backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#ffffff', marginBottom: 16 },
  searchResultsList: { maxHeight: 300, gap: 8 },
  searchResult: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#111111' },
  searchResultAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(16,185,129,0.1)', alignItems: 'center', justifyContent: 'center' },
  searchResultAvatarText: { fontSize: 14, fontWeight: '700', color: '#10b981' },
  searchResultName: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  searchResultEmail: { color: '#4a4a4a', fontSize: 11 },
  searchInviteBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  searchInviteBtnText: { color: '#10b981', fontSize: 11, fontWeight: '700' },
  inviteBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  inviteBtnText: { color: '#10b981', fontSize: 10, fontWeight: '700' },
  requestItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#111111' },
  reqAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)', alignItems: 'center', justifyContent: 'center' },
  reqAvatarText: { fontSize: 16, fontWeight: '800', color: '#10b981' },
  reqBody: { flex: 1 },
  requestName: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  reqSubtext: { color: '#9ca3af', fontSize: 11, marginTop: 2 },
  reqBenefits: { color: '#4a4a4a', fontSize: 9, marginTop: 2 },
  requestActions: { flexDirection: 'row', gap: 8 },
  acceptBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(16,185,129,0.15)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  acceptBtnText: { color: '#10b981', fontSize: 11, fontWeight: '700' },
  declineBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)' },
  declineBtnText: { color: '#ef4444', fontSize: 11, fontWeight: '700' },
  cancelBtn: { paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginTop: 8 },
  cancelBtnText: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  chatHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#111111', marginBottom: 8 },
  backBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: '#1e1e1e', alignItems: 'center', justifyContent: 'center' },
  backBtnText: { color: '#ffffff', fontSize: 18, fontWeight: '600' },
  chatPartnerName: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  chatStatusLine: { color: '#9ca3af', fontSize: 11, fontWeight: '600', marginTop: 2 },
  chatStreak: { color: '#f59e0b', fontSize: 11, fontWeight: '600', marginTop: 2 },
  chatMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, paddingHorizontal: 2 },
  chatMetaDot: { color: '#4a4a4a', fontSize: 12 },
  chatMetaText: { flex: 1, color: '#6b7280', fontSize: 10, fontWeight: '500' },
  shareNoteBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)', alignItems: 'center', justifyContent: 'center' },
  shareNoteBtnText: { fontSize: 18 },
  meetingBar: { flexDirection: 'row', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#111111', marginBottom: 8 },
  meetingBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.08)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)' },
  meetingBtnLocked: { opacity: 0.45, borderColor: '#1e1e1e', backgroundColor: '#080808' },
  meetingBtnIcon: { fontSize: 14 },
  meetingBtnLabel: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 0.3 },
  messageList: { flex: 1, paddingHorizontal: 4 },
  messageBubble: { maxWidth: '80%', padding: 12, borderRadius: 14, marginBottom: 10 },
  myMessage: { backgroundColor: 'rgba(16,185,129,0.15)', borderTopRightRadius: 4, alignSelf: 'flex-end', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)' },
  theirMessage: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 4, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#1a1a1a' },
  messageText: { fontSize: 14, lineHeight: 20 },
  myMessageText: { color: '#d1fae5' },
  theirMessageText: { color: '#e5e7eb' },
  messageTime: { color: '#4a4a4a', fontSize: 9, marginTop: 4, alignSelf: 'flex-end' },
  messageStateEmoji: { color: '#9ca3af', fontSize: 10, fontWeight: '700', marginTop: 3, alignSelf: 'flex-end' },
  shareLabel: { color: '#10b981', fontSize: 10, fontWeight: '700', letterSpacing: 0.5, marginBottom: 4 },
  shareTitle: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  suggestionsSection: { marginTop: 16, borderTopWidth: 1, borderTopColor: '#111111', paddingTop: 14 },
  suggestionsTitle: { fontSize: 11, color: '#4a4a4a', fontWeight: '700', letterSpacing: 1, marginBottom: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#111111' },
  memberAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(16,185,129,0.1)', alignItems: 'center', justifyContent: 'center' },
  memberAvatarText: { fontSize: 14, fontWeight: '700', color: '#10b981' },
  memberInfo: { flex: 1 },
  memberName: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  emptyChat: { alignItems: 'center', paddingVertical: 60, gap: 8 },
  emptyChatEmoji: { fontSize: 40 },
  emptyChatTitle: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  emptyChatSub: { color: '#4a4a4a', fontSize: 12, textAlign: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#111111', backgroundColor: '#000000' },
  messageInput: { flex: 1, backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1e1e1e', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: '#ffffff', maxHeight: 80 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center' },
  sendBtnText: { color: '#000000', fontSize: 18, fontWeight: '800' },
  noteItem: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#111111' },
  noteItemTitle: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  noteItemMeta: { color: '#4a4a4a', fontSize: 11, marginTop: 2 },
});

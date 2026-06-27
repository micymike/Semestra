import { useAuth } from '@/contexts/auth-context';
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

export function PartnerChat() {
  const { user, subscriptionTier } = useAuth();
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

  useEffect(() => {
    if (user?.id) loadData();
  }, [user?.id]);

  const loadData = async () => {
    if (!user?.id) return;
    try {
      const [partnershipsData, requestsData, chatsData] = await Promise.all([
        StudyPartnerChatService.getActivePartnerships(user.id),
        StudyPartnerChatService.getPartnerRequests(user.id),
        StudyPartnerChatService.getChats(),
      ]);
      setPartnerships(partnershipsData);
      setIncomingRequests(requestsData.filter((r: any) => r.toUserId === user.id && r.status === 'pending'));
      const chatList = Object.values(chatsData) as StudyPartnerChat[];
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
    const chatsData = await StudyPartnerChatService.getChats();
    const chat = chatsData[partnerId];
    if (chat) {
      setActiveChat(chat);
      await StudyPartnerChatService.markMessagesAsRead(partnerId);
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

  const handleSendMessage = async () => {
    if (!messageText.trim() || !activeChat || !user?.id) return;
    const msg = await StudyPartnerChatService.sendMessage(
      activeChat.partnerId,
      messageText.trim(),
      user.id
    );
    setMessageText('');
    setActiveChat((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: [...prev.messages, msg],
        lastMessage: msg,
      };
    });
    await loadData();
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
    const chatsData = await StudyPartnerChatService.getChats();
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

  if (activeChat) {
    return (
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Chat Header */}
        <View style={styles.chatHeader}>
          <TouchableOpacity onPress={() => setActiveChat(null)} style={styles.backBtn}>
            <Text style={styles.backBtnText}>←</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.chatPartnerName}>{activeChat.partnerName}</Text>
            <Text style={styles.chatStreak}>
              🔥 {activeChat.streak.currentStreak} day streak
            </Text>
          </View>
          <TouchableOpacity style={styles.shareNoteBtn} onPress={openNotePicker}>
            <Text style={styles.shareNoteBtnText}>📎</Text>
          </TouchableOpacity>
        </View>

        {/* Messages */}
        <FlatList
          style={styles.messageList}
          data={activeChat.messages}
          keyExtractor={(item) => item.id}
          inverted={false}
          renderItem={({ item }) => {
            const isMine = item.senderId === user?.id;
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
        />

        {/* Input */}
        <View style={styles.inputRow}>
          <TextInput
            style={styles.messageInput}
            placeholder={isFree ? "Type a message..." : "Type a message..."}
            placeholderTextColor="#4a4a4a"
            value={messageText}
            onChangeText={setMessageText}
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
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Study Partners</Text>
        <View style={styles.headerActions}>
          {incomingRequests.length > 0 && (
            <TouchableOpacity style={styles.requestBadge} onPress={() => setShowRequests(true)}>
              <Text style={styles.requestBadgeText}>{incomingRequests.length}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.findBtn} onPress={() => setShowSearch(true)}>
            <Text style={styles.findBtnText}>+ Find</Text>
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
      <FlatList
        style={styles.chatList}
        data={chats}
        keyExtractor={(item) => item.partnerId}
        renderItem={({ item }) => (
          <TouchableOpacity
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
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>🤝</Text>
            <Text style={styles.emptyTitle}>No study partners yet</Text>
            <Text style={styles.emptySub}>
              Find classmates to study with and build daily streaks together.
              {isFree ? ' Free users can chat and maintain streaks.' : ' GO and Premium can share notes and more.'}
            </Text>
            <TouchableOpacity style={styles.findPartnerBtn} onPress={() => setShowSearch(true)}>
              <Text style={styles.findPartnerBtnText}>Find Study Partners</Text>
            </TouchableOpacity>
          </View>
        }
      />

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
                    style={styles.inviteBtn}
                    onPress={() => handleSendRequest(u.id, u.full_name)}
                  >
                    <Text style={styles.inviteBtnText}>Invite</Text>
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
            <Text style={styles.modalTitle}>Partner Requests</Text>
            {incomingRequests.length === 0 ? (
              <Text style={{ color: '#4a4a4a', textAlign: 'center', paddingVertical: 20 }}>No pending requests</Text>
            ) : (
              incomingRequests.map((req) => (
                <View key={req.id} style={styles.requestItem}>
                  <Text style={styles.requestName}>{req.fromUserName}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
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
  chatList: { flex: 1 },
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
  inviteBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  inviteBtnText: { color: '#10b981', fontSize: 11, fontWeight: '700' },
  requestItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#111111' },
  requestName: { color: '#ffffff', fontSize: 14, fontWeight: '600', flex: 1 },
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
  chatStreak: { color: '#f59e0b', fontSize: 11, fontWeight: '600', marginTop: 2 },
  shareNoteBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)', alignItems: 'center', justifyContent: 'center' },
  shareNoteBtnText: { fontSize: 18 },
  messageList: { flex: 1, paddingHorizontal: 4 },
  messageBubble: { maxWidth: '80%', padding: 12, borderRadius: 14, marginBottom: 10 },
  myMessage: { backgroundColor: 'rgba(16,185,129,0.15)', borderTopRightRadius: 4, alignSelf: 'flex-end', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)' },
  theirMessage: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 4, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#1a1a1a' },
  messageText: { fontSize: 14, lineHeight: 20 },
  myMessageText: { color: '#d1fae5' },
  theirMessageText: { color: '#e5e7eb' },
  messageTime: { color: '#4a4a4a', fontSize: 9, marginTop: 4, alignSelf: 'flex-end' },
  shareLabel: { color: '#10b981', fontSize: 10, fontWeight: '700', letterSpacing: 0.5, marginBottom: 4 },
  shareTitle: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  emptyChat: { alignItems: 'center', paddingVertical: 60, gap: 8 },
  emptyChatEmoji: { fontSize: 40 },
  emptyChatTitle: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  emptyChatSub: { color: '#4a4a4a', fontSize: 12, textAlign: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#111111' },
  messageInput: { flex: 1, backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1e1e1e', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: '#ffffff', maxHeight: 80 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center' },
  sendBtnText: { color: '#000000', fontSize: 18, fontWeight: '800' },
  noteItem: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#111111' },
  noteItemTitle: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  noteItemMeta: { color: '#4a4a4a', fontSize: 11, marginTop: 2 },
});

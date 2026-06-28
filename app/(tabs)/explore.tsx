import { PartnerChat } from '@/components/study-partner/partner-chat';
import { useAuth } from '@/contexts/auth-context';
import { ExploreData, ExploreService } from '@/lib/explore-service';
import { StudyPartnerChatService } from '@/lib/study-partner-chat-service';
import { supabase } from '@/lib/supabase-client';
import { useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ScreenWrapper } from '@/components/ui';

type TabKey = 'chat' | 'members' | 'courses';

export default function ExploreScreen() {
  const { subscriptionTier, user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('chat');
  const [exploreData, setExploreData] = useState<ExploreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [myName, setMyName] = useState('');
  const [partnershipStatus, setPartnershipStatus] = useState<Record<string, 'invite' | 'requested' | 'partner'>>({});
  const [requestIds, setRequestIds] = useState<Record<string, string>>({});
  const exploreRef = useRef(exploreData);
  exploreRef.current = exploreData;
  const { partnerId, partnerName } = useLocalSearchParams<{ partnerId?: string; partnerName?: string }>();

  useEffect(() => {
    if (!user?.id) return;
    loadData();
    const interval = setInterval(pollPartnerStatus, 10000);
    return () => clearInterval(interval);
  }, [user?.id]);

  const pollPartnerStatus = async () => {
    const members = exploreRef.current?.classMembers;
    if (!user?.id || !members) return;
    try {
      const [requests, partnerships] = await Promise.all([
        StudyPartnerChatService.getPartnerRequests(user.id),
        StudyPartnerChatService.getActivePartnerships(user.id),
      ]);
      const partnerIds = new Set(partnerships.map((p: any) => p.partnerId));
      // Also treat accepted requests as partnerships (fallback)
      const acceptedIds = new Set(
        requests
          .filter((r: any) => r.status === 'accepted')
          .map((r: any) => r.fromUserId === user.id ? r.toUserId : r.fromUserId)
      );
      const pendingOutgoingIds = new Set(
        requests
          .filter((r: any) => r.fromUserId === user.id && r.status === 'pending')
          .map((r: any) => r.toUserId)
      );
      const statusMap: Record<string, 'invite' | 'requested' | 'partner'> = {};
      members.forEach((m) => {
        if (m.id === user.id) return;
        if (partnerIds.has(m.id) || acceptedIds.has(m.id)) statusMap[m.id] = 'partner';
        else if (pendingOutgoingIds.has(m.id)) statusMap[m.id] = 'requested';
        else statusMap[m.id] = 'invite';
      });
      setPartnershipStatus(statusMap);
    } catch (e) {
      // silent — polling errors shouldn't spam console
    }
  };

  const loadData = async () => {
    if (!user?.id) { setLoading(false); return; }
    try {
      const [data, { data: userData }, requests, partnerships] = await Promise.all([
        ExploreService.getExploreData(user.id),
        supabase.from('users').select('full_name').eq('id', user.id).maybeSingle(),
        StudyPartnerChatService.getPartnerRequests(user.id),
        StudyPartnerChatService.getActivePartnerships(user.id),
      ]);
      setExploreData(data);
      if (userData?.full_name) setMyName(userData.full_name);

      const statusMap: Record<string, 'invite' | 'requested' | 'partner'> = {};
      const requestIdMap: Record<string, string> = {};
      const partnerIds = new Set(partnerships.map((p: any) => p.partnerId));
      // Also treat accepted requests as partnerships (fallback)
      const acceptedIds = new Set(
        requests
          .filter((r: any) => r.status === 'accepted')
          .map((r: any) => r.fromUserId === user.id ? r.toUserId : r.fromUserId)
      );
      
      // Build a map of memberId -> requestId for cancelling
      const pendingOutgoing = requests.filter(
        (r: any) => r.fromUserId === user.id && r.status === 'pending'
      );
      pendingOutgoing.forEach((r: any) => {
        requestIdMap[r.toUserId] = r.id;
      });
      const pendingOutgoingIds = new Set(pendingOutgoing.map((r: any) => r.toUserId));
      
      data?.classMembers.forEach((m) => {
        if (m.id === user.id) return;
        if (partnerIds.has(m.id) || acceptedIds.has(m.id)) statusMap[m.id] = 'partner';
        else if (pendingOutgoingIds.has(m.id)) statusMap[m.id] = 'requested';
        else statusMap[m.id] = 'invite';
      });
      setPartnershipStatus(statusMap);
      setRequestIds(requestIdMap);
    } catch (e) {
      console.error('[Explore] load error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => { setRefreshing(true); loadData(); };

  const handleInvite = async (memberId: string, memberName: string) => {
    if (!user?.id || !myName) return;
    const ok = await StudyPartnerChatService.sendPartnerRequest(
      user.id, memberId, myName, memberName,
      `Let's be study partners! ✅ Daily streaks 📝 Share notes 🎯 Stay motivated!`
    );
    if (ok) {
      setPartnershipStatus((prev) => ({ ...prev, [memberId]: 'requested' }));
      pollPartnerStatus();
    } else {
      Alert.alert('Error', 'Failed to send request.');
    }
  };

  const handleCancelRequest = async (memberId: string) => {
    const reqId = requestIds[memberId];
    if (!reqId) return;
    const ok = await StudyPartnerChatService.cancelSentRequest(reqId);
    if (ok) {
      setPartnershipStatus((prev) => ({ ...prev, [memberId]: 'invite' }));
      Alert.alert('Cancelled', 'Request cancelled.');
    } else {
      Alert.alert('Error', 'Failed to cancel request.');
    }
  };

  const handleTestNotification = async () => {
    if (!user?.id) return;
    await StudyPartnerChatService.sendTestNotification(user.id);
  };

  const TABS: { key: TabKey; label: string; icon: string }[] = [
    { key: 'chat', label: 'Study Partners', icon: '💬' },
    { key: 'members', label: 'Members', icon: '👥' },
    { key: 'courses', label: 'Courses', icon: '📚' },
  ];

  if (loading) {
    return (
      <ScreenWrapper>
        <View style={styles.loadingContainer}>
          <Text style={{ fontSize: 28 }}>🤝</Text>
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#10b981" />}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>SEMESTRA</Text>
          <Text style={styles.title}>Social</Text>
          <Text style={styles.subtitle}>Study partners, classmates, and collaboration</Text>
        </View>

        {/* Hero */}
        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Study together, grow together</Text>
          <Text style={styles.heroText}>
            {subscriptionTier === 'free'
              ? 'Find partners, chat daily to build streaks, and stay motivated together.'
              : subscriptionTier === 'go'
                ? 'Chat, share notes, and collaborate with your study partners.'
                : 'Full collaboration: chat, notes, live study, and AI-powered tools.'}
          </Text>
        </View>

        {/* Tabs */}
        <View style={styles.tabBar}>
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text style={styles.tabIcon}>{tab.icon}</Text>
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Content */}
        {activeTab === 'chat' && (
          <View style={styles.chatContainer}>
            <PartnerChat
              onNavigateToMembers={() => setActiveTab('members')}
              initialPartnerId={partnerId}
              initialPartnerName={partnerName}
            />
          </View>
        )}

        {activeTab === 'members' && (
          <View>
            <Text style={{ fontSize: 11, color: '#4a4a4a', fontWeight: '700', letterSpacing: 1, marginBottom: 10 }}>Classmates</Text>
            {exploreData?.classMembers.map((member) => {
              const status = partnershipStatus[member.id] || 'invite';
              const isSelf = member.id === user?.id;
              return (
                <View key={member.id} style={styles.memberRow}>
                  <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>
                      {isSelf ? '🙋' : (member.full_name?.charAt(0) || '?')}
                    </Text>
                  </View>
                  <View style={styles.memberInfo}>
                    <Text style={styles.memberName}>
                      {member.full_name}{isSelf ? ' (you)' : ''}
                    </Text>
                    <Text style={styles.memberRole}>
                      {member.role === 'class_rep' ? 'Class Rep' : 'Student'}
                    </Text>
                  </View>
                  {isSelf ? null : member.role === 'class_rep' && status !== 'partner' && (
                    <View style={styles.repBadge}>
                      <Text style={styles.repBadgeText}>REP</Text>
                    </View>
                  )}
                  {isSelf ? null : status === 'partner' ? (
                    <View style={styles.partnerBadge}>
                      <Text style={styles.partnerBadgeText}>Partner</Text>
                    </View>
                  ) : status === 'requested' ? (
                    <TouchableOpacity
                      style={styles.requestedBadge}
                      onPress={() => handleCancelRequest(member.id)}
                    >
                      <Text style={styles.requestedBadgeText}>Requested ✕</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.inviteBtn}
                      onPress={() => handleInvite(member.id, member.full_name)}
                    >
                      <Text style={styles.inviteBtnText}>Invite</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
            {(!exploreData?.classMembers || exploreData.classMembers.length === 0) && (
              <View style={styles.emptySection}>
                <Text style={{ color: '#4a4a4a', textAlign: 'center' }}>No classmates found</Text>
              </View>
            )}
            <TouchableOpacity style={styles.testNotifBtn} onPress={handleTestNotification}>
              <Text style={styles.testNotifBtnText}>🔔 Send Test Notification</Text>
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'courses' && (
          <View>
            {exploreData?.availableCourses.map((course) => (
              <View key={course.id} style={styles.memberRow}>
                <View style={[styles.memberAvatar, { backgroundColor: 'rgba(16,185,129,0.08)' }]}>
                  <Text style={[styles.memberAvatarText, { color: '#10b981' }]}>◈</Text>
                </View>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{course.name}</Text>
                  <Text style={styles.memberRole}>{course.member_count} members</Text>
                </View>
              </View>
            ))}
            {(!exploreData?.availableCourses || exploreData.availableCourses.length === 0) && (
              <View style={styles.emptySection}>
                <Text style={{ color: '#4a4a4a', textAlign: 'center' }}>No course data</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  header: { paddingTop: 16, paddingBottom: 18 },
  eyebrow: { fontSize: 10, color: '#10b981', letterSpacing: 3, fontWeight: '700' },
  title: { fontSize: 36, fontWeight: '900', color: '#ffffff', letterSpacing: -1, lineHeight: 42 },
  subtitle: { fontSize: 13, color: '#4a4a4a', letterSpacing: 0.5, fontWeight: '500', marginTop: 4 },
  heroCard: { backgroundColor: '#0a0a0a', borderRadius: 18, borderWidth: 1, borderColor: '#1a1a1a', padding: 18, marginBottom: 18 },
  heroTitle: { color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 8 },
  heroText: { color: '#9ca3af', fontSize: 13, lineHeight: 19 },
  tabBar: { flexDirection: 'row', marginBottom: 20, borderBottomWidth: 1, borderBottomColor: 'rgba(16,185,129,0.15)', gap: 0 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabActive: { borderBottomColor: '#10b981' },
  tabIcon: { fontSize: 14 },
  tabText: { fontSize: 11, color: '#4a4a4a', fontWeight: '700', letterSpacing: 0.5 },
  tabTextActive: { color: '#10b981' },
  chatContainer: { minHeight: 400 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#111111' },
  memberAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(16,185,129,0.1)', alignItems: 'center', justifyContent: 'center' },
  memberAvatarText: { fontSize: 16, fontWeight: '700', color: '#10b981' },
  memberInfo: { flex: 1 },
  memberName: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  memberRole: { color: '#4a4a4a', fontSize: 11, marginTop: 2 },
  repBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)' },
  repBadgeText: { color: '#10b981', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  inviteBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  inviteBtnText: { color: '#10b981', fontSize: 10, fontWeight: '700' },
  partnerBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(16,185,129,0.15)', borderWidth: 1, borderColor: '#10b981' },
  partnerBadgeText: { color: '#10b981', fontSize: 10, fontWeight: '800' },
  requestedBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(234,179,8,0.08)', borderWidth: 1, borderColor: 'rgba(234,179,8,0.2)' },
  requestedBadgeText: { color: '#eab308', fontSize: 10, fontWeight: '700' },
  testNotifBtn: { paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: '#1e1e1e', alignItems: 'center', marginTop: 16 },
  testNotifBtnText: { color: '#6b7280', fontSize: 12, fontWeight: '600' },
  emptySection: { paddingVertical: 60 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  loadingText: { fontSize: 13, color: '#4a4a4a', fontWeight: '500' },
});

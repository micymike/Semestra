import { PartnerChat } from '@/components/study-partner/partner-chat';
import { useAuth } from '@/contexts/auth-context';
import { ExploreData, ExploreService } from '@/lib/explore-service';
import { supabase } from '@/lib/supabase-client';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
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

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    if (!user?.id) { setLoading(false); return; }
    try {
      const data = await ExploreService.getExploreData(user.id);
      setExploreData(data);
    } catch (e) {
      console.error('[Explore] load error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => { setRefreshing(true); loadData(); };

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
            <PartnerChat />
          </View>
        )}

        {activeTab === 'members' && (
          <View>
            {exploreData?.classMembers.map((member) => (
              <View key={member.id} style={styles.memberRow}>
                <View style={styles.memberAvatar}>
                  <Text style={styles.memberAvatarText}>
                    {member.full_name?.charAt(0) || '?'}
                  </Text>
                </View>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{member.full_name}</Text>
                  <Text style={styles.memberRole}>
                    {member.role === 'class_rep' ? 'Class Rep' : 'Student'}
                  </Text>
                </View>
                {member.role === 'class_rep' && (
                  <View style={styles.repBadge}>
                    <Text style={styles.repBadgeText}>REP</Text>
                  </View>
                )}
              </View>
            ))}
            {(!exploreData?.classMembers || exploreData.classMembers.length === 0) && (
              <View style={styles.emptySection}>
                <Text style={{ color: '#4a4a4a', textAlign: 'center' }}>No members yet</Text>
              </View>
            )}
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
  emptySection: { paddingVertical: 60 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  loadingText: { fontSize: 13, color: '#4a4a4a', fontWeight: '500' },
});

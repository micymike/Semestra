// future feature

import { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  Alert,
  RefreshControl,
  Platform,
} from 'react-native';

import { Card, colors, ScreenWrapper, SectionHeader, spacing, StatsCard, typography } from '@/components/ui';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { ExploreService, ClassMember, CourseInfo, StudyPartner, ExploreData } from '@/lib/explore-service';
import { supabase } from '@/lib/supabase-client';

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

const Divider = () => <View style={styles.divider} />;

const StatBlock = ({
  value,
  label,
  icon,
}: {
  value: string;
  label: string;
  icon: string;
}) => (
  <View style={styles.statBlock}>
    <Text style={styles.statIcon}>{icon}</Text>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const RolePill = ({ isRep }: { isRep: boolean }) => (
  <View style={[styles.rolePill, isRep && styles.rolePillRep]}>
    <Text style={[styles.rolePillText, isRep && styles.rolePillTextRep]}>
      {isRep ? 'Class Rep' : 'Student'}
    </Text>
  </View>
);

// ---------------------------------------------------------------------------
// Main Screen
// ---------------------------------------------------------------------------

export default function ExploreScreen() {
  const [exploreData, setExploreData] = useState<ExploreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'members' | 'courses' | 'partners'>('members');

  useEffect(() => {
    loadExploreData();
  }, []);

  const loadExploreData = async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const data = await ExploreService.getExploreData(user.id);
      setExploreData(data);
    } catch (error) {
      console.error('Error loading explore data:', error);
      Alert.alert('Error', 'Failed to load explore data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadExploreData();
  };

  // -------------------------------------------------------------------------
  // Row renderers
  // -------------------------------------------------------------------------

  const renderClassMember = ({ item, index }: { item: ClassMember; index: number }) => {
    const isRep = item.role === 'class_rep';
    return (
      <>
        <TouchableOpacity style={styles.row} activeOpacity={0.7}>
          {/* Avatar placeholder */}
          <View style={styles.avatar}>
            <IconSymbol name="person.fill" size={16} color="#10b981" />
          </View>

          <View style={styles.rowInfo}>
            <Text style={styles.rowTitle}>{item.full_name}</Text>
            <Text style={styles.rowMeta}>{item.email}</Text>
          </View>

          <RolePill isRep={isRep} />
        </TouchableOpacity>
        <Divider />
      </>
    );
  };

  const renderCourse = ({ item }: { item: CourseInfo }) => (
    <>
      <TouchableOpacity style={styles.row} activeOpacity={0.7}>
        <View style={styles.avatar}>
          <IconSymbol name="book.fill" size={16} color="#10b981" />
        </View>

        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle}>{item.name}</Text>
          <Text style={styles.rowMeta}>
            {item.faculty} · {item.department}
          </Text>
          <Text style={styles.rowMeta}>{item.member_count} members</Text>
        </View>

        <IconSymbol name="chevron.right" size={14} color={colors.textSecondary} />
      </TouchableOpacity>
      <Divider />
    </>
  );

  const renderStudyPartner = ({ item }: { item: StudyPartner }) => (
    <>
      <TouchableOpacity style={styles.row} activeOpacity={0.7}>
        <View style={styles.avatar}>
          <IconSymbol name="person.fill" size={16} color="#10b981" />
        </View>

        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle}>{item.full_name}</Text>
          <Text style={styles.rowMeta}>{item.email}</Text>
          <Text style={styles.rowMeta}>
            {item.shared_classes.length} shared classes · {item.compatibility_score}% match
          </Text>
        </View>

        <View style={styles.matchBadge}>
          <Text style={styles.matchBadgeText}>{item.compatibility_score}%</Text>
        </View>
      </TouchableOpacity>
      <Divider />
    </>
  );

  // -------------------------------------------------------------------------
  // Stats
  // -------------------------------------------------------------------------

  const stats = [
    { value: exploreData?.stats.totalClasses.toString() ?? '—', label: 'Classes', icon: '◈' },
    { value: exploreData?.stats.totalStudents.toString() ?? '—', label: 'Students', icon: '◉' },
    { value: exploreData?.stats.totalUnits.toString() ?? '—', label: 'Units', icon: '◇' },
    { value: exploreData?.stats.totalFiles.toString() ?? '—', label: 'Materials', icon: '◈' },
  ];

  const TABS: { key: 'members' | 'courses' | 'partners'; label: string; count: number }[] = [
    { key: 'members', label: 'Members', count: exploreData?.classMembers.length ?? 0 },
    { key: 'courses', label: 'Courses', count: exploreData?.availableCourses.length ?? 0 },
    { key: 'partners', label: 'Partners', count: exploreData?.studyPartners.length ?? 0 },
  ];

  // -------------------------------------------------------------------------
  // Loading state
  // -------------------------------------------------------------------------

  if (loading) {
    return (
      <ScreenWrapper>
        <View style={styles.loadingContainer}>
          <IconSymbol name="sparkles" size={28} color="#10b981" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </ScreenWrapper>
    );
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#10b981"
          />
        }
      >
        {/* ── Header ── */}
        <View style={styles.header}>
          <Text style={styles.eyebrow}>SEMESTRA</Text>
          <Text style={styles.title}>Explore</Text>
          <Text style={styles.subtitle}>
            Discover classmates, courses, and study partners
          </Text>
        </View>

        {/* ── Stats strip ── */}
        <View style={styles.statsStrip}>
          {stats.map((s, i) => (
            <StatBlock key={i} value={s.value} label={s.label} icon={s.icon} />
          ))}
        </View>

        {/* ── Tab bar ── */}
        <View style={styles.tabBar}>
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setActiveTab(tab.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {tab.label}
                </Text>
                {tab.count > 0 && (
                  <View style={[styles.tabCount, active && styles.tabCountActive]}>
                    <Text style={[styles.tabCountText, active && styles.tabCountTextActive]}>
                      {tab.count}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── Content ── */}
        <View style={styles.listSection}>
          {activeTab === 'members' && (
            <FlatList
              data={exploreData?.classMembers ?? []}
              renderItem={renderClassMember}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<EmptyState message="You're the only one in this class" subMessage="Share your class code to invite classmates!" />}
            />
          )}

          {activeTab === 'courses' && (
            <FlatList
              data={exploreData?.availableCourses ?? []}
              renderItem={renderCourse}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<EmptyState message="No courses available" subMessage="Check back later for new courses" />}
            />
          )}

          {activeTab === 'partners' && (
            <FlatList
              data={exploreData?.studyPartners ?? []}
              renderItem={renderStudyPartner}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<EmptyState message="No study partners found" subMessage="Invite more classmates to find study partners" />}
            />
          )}
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

const EmptyState = ({ message, subMessage }: { message: string; subMessage?: string }) => (
  <View style={styles.emptyState}>
    <Text style={styles.emptyStateText}>{message}</Text>
    {subMessage && (
      <Text style={[styles.emptyStateText, { marginTop: 8, fontSize: 11, color: '#666' }]}>
        {subMessage}
      </Text>
    )}
  </View>
);

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  scrollView: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 40,
  },

  // Header
  header: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  eyebrow: {
    fontSize: 10,
    color: '#10b981',
    letterSpacing: 3,
    fontWeight: '700',
  },
  title: {
    fontSize: 52,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -1,
    lineHeight: 56,
  },
  subtitle: {
    fontSize: 13,
    color: '#4a4a4a',
    letterSpacing: 0.8,
    fontWeight: '500',
    marginTop: 4,
  },

  // Stats strip
  statsStrip: {
    flexDirection: 'row',
    marginBottom: 32,
    backgroundColor: 'rgba(255,255,255,0.01)',
    borderRadius: 3,
    borderWidth: 0.5,
    borderColor: 'rgba(16,185,129,0.2)',
    overflow: 'hidden',
  },
  statBlock: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 20,
    borderRightWidth: 0.5,
    borderRightColor: 'rgba(16,185,129,0.2)',
  },
  statIcon: {
    fontSize: 14,
    color: '#10b981',
    marginBottom: 6,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 9,
    color: '#4a4a4a',
    letterSpacing: 1.5,
    fontWeight: '600',
    textTransform: 'uppercase',
  },

  // Tab bar
  tabBar: {
    flexDirection: 'row',
    marginBottom: 24,
    borderBottomWidth: 0.5,
    borderBottomColor: 'rgba(16,185,129,0.35)',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabActive: {
    borderBottomColor: '#10b981',
  },
  tabText: {
    fontSize: 11,
    color: '#4a4a4a',
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  tabTextActive: {
    color: '#10b981',
  },
  tabCount: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    minWidth: 16,
    alignItems: 'center',
  },
  tabCountActive: {
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
  tabCountText: {
    fontSize: 9,
    color: '#4a4a4a',
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  tabCountTextActive: {
    color: '#10b981',
  },

  // List section
  listSection: {
    paddingHorizontal: 20,
  },

  // Row (shared by all three list types)
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
    borderWidth: 0.5,
    borderColor: 'rgba(16,185,129,0.2)',
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.01)',
    marginBottom: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderWidth: 0.5,
    borderColor: 'rgba(16,185,129,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  rowMeta: {
    fontSize: 12,
    color: '#4a4a4a',
    letterSpacing: 0.5,
    lineHeight: 16,
  },

  divider: {
    height: 0.5,
    backgroundColor: 'rgba(16,185,129,0.35)',
    marginHorizontal: 20,
  },

  // Role pill
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 0.5,
    borderColor: '#333',
    backgroundColor: 'rgba(255,255,255,0.02)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 2,
    flexShrink: 0,
  },
  rolePillRep: {
    borderColor: 'rgba(16,185,129,0.25)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  rolePillText: {
    fontSize: 9,
    color: '#666',
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  rolePillTextRep: {
    color: '#10b981',
  },

  // Match badge (study partners)
  matchBadge: {
    borderWidth: 0.5,
    borderColor: 'rgba(16,185,129,0.25)',
    backgroundColor: 'rgba(16,185,129,0.08)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 2,
    flexShrink: 0,
  },
  matchBadgeText: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 1.5,
  },

  // Loading
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 13,
    color: '#4a4a4a',
    letterSpacing: 0.8,
    fontWeight: '500',
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
    paddingTop: 60,
    paddingHorizontal: 32,
  },
  emptyStateText: {
    color: '#404040',
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 20,
  },
});
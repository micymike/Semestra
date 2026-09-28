import { supabase } from '@/lib/supabase-client';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Alert } from '@/lib/alert';

const { width } = Dimensions.get('window');
const EM = '#10b981';

interface UsageStats {
  totalRequests: number;
  totalTokens: number;
  totalCostKes: number;
  uniqueUsers: number;
  successRate: number;
  avgLatencyMs: number;
  groqRequests: number;
  azureRequests: number;
  topFeatures: { feature: string; count: number; cost: number }[];
  topUsers: { email: string; requests: number; cost: number }[];
  dailyCosts: { date: string; cost: number; requests: number }[];
  totalSessions: number;
  totalAppSeconds: number;
  avgSessionMinutes: number;
  activeToday: number;
  activeThisWeek: number;
  topUsersByTime: { email: string; sessions: number; totalSeconds: number; lastSeen: string }[];
  dailyActiveUsers: { date: string; users: number; sessions: number }[];
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return `${hours}h ${remMinutes}m`;
}

export default function AIUsageDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: string; email: string; role: string }[]>([]);
  const [searching, setSearching] = useState(false);

  const loadStats = async () => {
    try {
      const { data, error } = await supabase
        .from('ai_usage_logs')
        .select('user_email, feature, model, provider, input_tokens, output_tokens, total_tokens, latency_ms, success, estimated_cost_kes, created_at')
        .order('created_at', { ascending: false })
        .limit(5000);

      if (error || !data) {
        Alert.alert('Error', 'Failed to load usage data');
        return;
      }

      const totalRequests = data.length;
      const totalTokens = data.reduce((sum, r) => sum + (r.total_tokens || 0), 0);
      const totalCostKes = data.reduce((sum, r) => sum + (r.estimated_cost_kes || 0), 0);
      const uniqueEmails = new Set(data.map((r) => r.user_email).filter(Boolean));
      const successCount = data.filter((r) => r.success).length;
      const successRate = totalRequests > 0 ? (successCount / totalRequests) * 100 : 0;
      const avgLatencyMs = totalRequests > 0
        ? data.reduce((sum, r) => sum + (r.latency_ms || 0), 0) / totalRequests
        : 0;
      const groqRequests = data.filter((r) => r.provider === 'groq').length;
      const azureRequests = data.filter((r) => r.provider === 'azure').length;

      // Top features
      const featureMap: Record<string, { count: number; cost: number }> = {};
      for (const r of data) {
        const f = r.feature || 'unknown';
        if (!featureMap[f]) featureMap[f] = { count: 0, cost: 0 };
        featureMap[f].count++;
        featureMap[f].cost += r.estimated_cost_kes || 0;
      }
      const topFeatures = Object.entries(featureMap)
        .map(([feature, v]) => ({ feature, count: v.count, cost: v.cost }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      // Top users
      const userMap: Record<string, { requests: number; cost: number }> = {};
      for (const r of data) {
        const email = r.user_email || 'unknown';
        if (!userMap[email]) userMap[email] = { requests: 0, cost: 0 };
        userMap[email].requests++;
        userMap[email].cost += r.estimated_cost_kes || 0;
      }
      const topUsers = Object.entries(userMap)
        .map(([email, v]) => ({ email, requests: v.requests, cost: v.cost }))
        .sort((a, b) => b.requests - a.requests)
        .slice(0, 10);

      // Daily costs (last 7 days)
      const dailyMap: Record<string, { cost: number; requests: number }> = {};
      for (const r of data) {
        const date = (r.created_at || '').substring(0, 10);
        if (!date) continue;
        if (!dailyMap[date]) dailyMap[date] = { cost: 0, requests: 0 };
        dailyMap[date].cost += r.estimated_cost_kes || 0;
        dailyMap[date].requests++;
      }
      const dailyCosts = Object.entries(dailyMap)
        .map(([date, v]) => ({ date, cost: v.cost, requests: v.requests }))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7);

      // --- App session stats ---
      const { data: sessions } = await supabase
        .from('app_sessions')
        .select('user_email, session_start, session_end, duration_seconds, created_at')
        .order('created_at', { ascending: false })
        .limit(5000);

      const sessionRows = sessions || [];
      const totalSessions = sessionRows.length;
      const totalAppSeconds = sessionRows.reduce((sum, r) => sum + (r.duration_seconds || 0), 0);
      const avgSessionMinutes = totalSessions > 0 ? (totalAppSeconds / totalSessions) / 60 : 0;

      const todayStr = new Date().toISOString().substring(0, 10);
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      const activeTodayEmails = new Set(
        sessionRows.filter((r) => (r.session_start || '').substring(0, 10) === todayStr).map((r) => r.user_email).filter(Boolean),
      );
      const activeThisWeekEmails = new Set(
        sessionRows.filter((r) => (r.session_start || '') >= weekAgo).map((r) => r.user_email).filter(Boolean),
      );

      // Top users by time in app
      const sessionUserMap: Record<string, { sessions: number; totalSeconds: number; lastSeen: string }> = {};
      for (const r of sessionRows) {
        const email = r.user_email || 'unknown';
        if (!sessionUserMap[email]) sessionUserMap[email] = { sessions: 0, totalSeconds: 0, lastSeen: '' };
        sessionUserMap[email].sessions++;
        sessionUserMap[email].totalSeconds += r.duration_seconds || 0;
        const start = r.session_start || '';
        if (start > sessionUserMap[email].lastSeen) sessionUserMap[email].lastSeen = start;
      }
      const topUsersByTime = Object.entries(sessionUserMap)
        .map(([email, v]) => ({ email, ...v }))
        .sort((a, b) => b.totalSeconds - a.totalSeconds)
        .slice(0, 15);

      // Daily active users (last 7 days)
      const dauMap: Record<string, { users: Set<string>; sessions: number }> = {};
      for (const r of sessionRows) {
        const date = (r.session_start || '').substring(0, 10);
        if (!date) continue;
        if (!dauMap[date]) dauMap[date] = { users: new Set(), sessions: 0 };
        if (r.user_email) dauMap[date].users.add(r.user_email);
        dauMap[date].sessions++;
      }
      const dailyActiveUsers = Object.entries(dauMap)
        .map(([date, v]) => ({ date, users: v.users.size, sessions: v.sessions }))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7);

      setStats({
        totalRequests,
        totalTokens,
        totalCostKes,
        uniqueUsers: uniqueEmails.size,
        successRate,
        avgLatencyMs,
        groqRequests,
        azureRequests,
        topFeatures,
        topUsers,
        dailyCosts,
        totalSessions,
        totalAppSeconds,
        avgSessionMinutes,
        activeToday: activeTodayEmails.size,
        activeThisWeek: activeThisWeekEmails.size,
        topUsersByTime,
        dailyActiveUsers,
      });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to load stats');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const searchUsers = async () => {
    if (!userSearch.trim()) return;
    setSearching(true);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, email, role')
        .ilike('email', `%${userSearch.trim()}%`)
        .limit(10);

      if (!error && data) {
        setSearchResults(data);
      }
    } catch {
      // ignore
    } finally {
      setSearching(false);
    }
  };

  const makeAdmin = async (userId: string, email: string, newRole: string) => {
    Alert.alert(
      'Confirm',
      `Make ${email} a ${newRole.replace('_', ' ')}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            const { error } = await supabase
              .from('users')
              .update({ role: newRole })
              .eq('id', userId);

            if (error) {
              Alert.alert('Error', error.message);
            } else {
              Alert.alert('Done', `${email} is now ${newRole.replace('_', ' ')}`);
              searchUsers();
            }
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <LinearGradient colors={['#000', '#030d03', '#000']} style={s.gradient}>
          <ActivityIndicator color={EM} size="large" style={{ marginTop: 100 }} />
        </LinearGradient>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <LinearGradient colors={['#000', '#030d03', '#000']} style={s.gradient}>
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); loadStats(); }}
              tintColor={EM}
            />
          }
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        >
          {/* Header */}
          <View style={s.header}>
            <TouchableOpacity onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/settings'); }} style={s.backBtn}>
              <Ionicons name="arrow-back" size={20} color="#fff" />
            </TouchableOpacity>
            <Text style={s.headerTitle}>AI Usage Dashboard</Text>
          </View>

          {/* Overview Stats */}
          <Text style={s.sectionLabel}>OVERVIEW</Text>
          <View style={s.statsGrid}>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{stats?.totalRequests.toLocaleString() || 0}</Text>
              <Text style={s.statLabel}>Total Requests</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{stats?.uniqueUsers || 0}</Text>
              <Text style={s.statLabel}>Unique Users</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{(stats?.totalTokens || 0).toLocaleString()}</Text>
              <Text style={s.statLabel}>Total Tokens</Text>
            </View>
            <View style={s.statCard}>
              <Text style={[s.statNumber, { color: EM }]}>KES {(stats?.totalCostKes || 0).toFixed(2)}</Text>
              <Text style={s.statLabel}>Est. Cost</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{(stats?.successRate || 0).toFixed(1)}%</Text>
              <Text style={s.statLabel}>Success Rate</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{Math.round(stats?.avgLatencyMs || 0)}ms</Text>
              <Text style={s.statLabel}>Avg Latency</Text>
            </View>
          </View>

          {/* Provider Split */}
          <Text style={s.sectionLabel}>PROVIDERS</Text>
          <View style={s.card}>
            <View style={s.providerRow}>
              <Text style={s.providerName}>Groq (Free)</Text>
              <Text style={s.providerCount}>{stats?.groqRequests.toLocaleString() || 0}</Text>
            </View>
            <View style={[s.providerRow, { borderBottomWidth: 0 }]}>
              <Text style={s.providerName}>Azure (Paid)</Text>
              <Text style={s.providerCount}>{stats?.azureRequests.toLocaleString() || 0}</Text>
            </View>
          </View>

          {/* Daily Costs */}
          {stats && stats.dailyCosts.length > 0 && (
            <>
              <Text style={s.sectionLabel}>DAILY COST (LAST 7 DAYS)</Text>
              <View style={s.card}>
                {stats.dailyCosts.map((d, i) => (
                  <View key={d.date} style={[s.dailyRow, i === stats.dailyCosts.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={s.dailyDate}>{d.date}</Text>
                    <Text style={s.dailyReqs}>{d.requests} reqs</Text>
                    <Text style={[s.dailyCost, { color: EM }]}>KES {d.cost.toFixed(2)}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Top Features */}
          {stats && stats.topFeatures.length > 0 && (
            <>
              <Text style={s.sectionLabel}>TOP FEATURES</Text>
              <View style={s.card}>
                {stats.topFeatures.map((f, i) => (
                  <View key={f.feature} style={[s.featureRow, i === stats.topFeatures.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={s.featureName}>{f.feature}</Text>
                    <Text style={s.featureCount}>{f.count}</Text>
                    <Text style={s.featureCost}>KES {f.cost.toFixed(2)}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Top Users */}
          {stats && stats.topUsers.length > 0 && (
            <>
              <Text style={s.sectionLabel}>TOP USERS</Text>
              <View style={s.card}>
                {stats.topUsers.map((u, i) => (
                  <View key={u.email} style={[s.userRow, i === stats.topUsers.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={s.userEmail} numberOfLines={1}>{u.email}</Text>
                    <Text style={s.userReqs}>{u.requests}</Text>
                    <Text style={s.userCost}>KES {u.cost.toFixed(2)}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* App Usage */}
          <Text style={s.sectionLabel}>APP USAGE</Text>
          <View style={s.statsGrid}>
            <View style={s.statCard}>
              <Text style={[s.statNumber, { color: EM }]}>{formatDuration(stats?.totalAppSeconds || 0)}</Text>
              <Text style={s.statLabel}>Total Time</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{stats?.totalSessions.toLocaleString() || 0}</Text>
              <Text style={s.statLabel}>Sessions</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{(stats?.avgSessionMinutes || 0).toFixed(1)}m</Text>
              <Text style={s.statLabel}>Avg Session</Text>
            </View>
            <View style={s.statCard}>
              <Text style={[s.statNumber, { color: EM }]}>{stats?.activeToday || 0}</Text>
              <Text style={s.statLabel}>Active Today</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{stats?.activeThisWeek || 0}</Text>
              <Text style={s.statLabel}>Active This Week</Text>
            </View>
          </View>

          {/* Daily Active Users */}
          {stats && stats.dailyActiveUsers.length > 0 && (
            <>
              <Text style={s.sectionLabel}>DAILY ACTIVE USERS</Text>
              <View style={s.card}>
                {stats.dailyActiveUsers.map((d, i) => (
                  <View key={d.date} style={[s.dailyRow, i === stats.dailyActiveUsers.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={s.dailyDate}>{d.date}</Text>
                    <Text style={s.dailyReqs}>{d.sessions} sessions</Text>
                    <Text style={[s.dailyCost, { color: EM }]}>{d.users} users</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Users by Time in App */}
          {stats && stats.topUsersByTime.length > 0 && (
            <>
              <Text style={s.sectionLabel}>USERS BY TIME IN APP</Text>
              <View style={s.card}>
                {stats.topUsersByTime.map((u, i) => (
                  <View key={u.email} style={[s.userRow, i === stats.topUsersByTime.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.userEmail} numberOfLines={1}>{u.email}</Text>
                      <Text style={s.lastSeenText}>
                        {u.lastSeen ? `Last: ${new Date(u.lastSeen).toLocaleDateString()} ${new Date(u.lastSeen).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                      </Text>
                    </View>
                    <Text style={s.userReqs}>{u.sessions}</Text>
                    <Text style={[s.userCost, { color: EM }]}>{formatDuration(u.totalSeconds)}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Admin Management */}
          <Text style={s.sectionLabel}>MANAGE ADMINS</Text>
          <View style={s.card}>
            <Text style={s.adminHint}>Search for a user by email to grant admin access</Text>
            <View style={s.searchRow}>
              <TextInput
                style={s.searchInput}
                value={userSearch}
                onChangeText={setUserSearch}
                placeholder="Search email…"
                placeholderTextColor="#555"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={s.searchBtn} onPress={searchUsers} disabled={searching}>
                {searching ? (
                  <ActivityIndicator size="small" color="#000" />
                ) : (
                  <Text style={s.searchBtnText}>FIND</Text>
                )}
              </TouchableOpacity>
            </View>

            {searchResults.map((u) => (
              <View key={u.id} style={s.searchResultRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.resultEmail}>{u.email}</Text>
                  <Text style={s.resultRole}>Current: {u.role}</Text>
                </View>
                {u.role !== 'super_admin' && (
                  <TouchableOpacity
                    style={s.makeAdminBtn}
                    onPress={() => makeAdmin(u.id, u.email, u.role === 'admin' ? 'student' : 'admin')}
                  >
                    <Text style={s.makeAdminBtnText}>
                      {u.role === 'admin' ? 'REMOVE' : 'MAKE ADMIN'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </View>
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  gradient: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 12,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },

  sectionLabel: {
    color: '#4a4a4a', fontSize: 10, fontWeight: '800',
    letterSpacing: 1.5, marginTop: 20, marginBottom: 8,
  },

  statsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
  },
  statCard: {
    width: (width - 40) / 3 - 4,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 12, padding: 12, alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)',
  },
  statNumber: { color: '#fff', fontSize: 16, fontWeight: '800' },
  statLabel: { color: '#6a6a6a', fontSize: 10, marginTop: 4, textAlign: 'center' },

  card: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 12,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)',
    overflow: 'hidden',
  },

  providerRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  providerName: { color: '#fff', fontSize: 13, fontWeight: '600' },
  providerCount: { color: '#9ca3af', fontSize: 13, fontWeight: '700' },

  dailyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  dailyDate: { color: '#fff', fontSize: 12, fontWeight: '600', flex: 1 },
  dailyReqs: { color: '#6a6a6a', fontSize: 11, width: 70, textAlign: 'right' },
  dailyCost: { fontSize: 12, fontWeight: '700', width: 80, textAlign: 'right' },

  featureRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  featureName: { color: '#fff', fontSize: 12, fontWeight: '600', flex: 1 },
  featureCount: { color: '#9ca3af', fontSize: 11, width: 50, textAlign: 'right' },
  featureCost: { color: EM, fontSize: 11, fontWeight: '700', width: 80, textAlign: 'right' },

  userRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  userEmail: { color: '#fff', fontSize: 11, fontWeight: '600', flex: 1 },
  userReqs: { color: '#9ca3af', fontSize: 11, width: 40, textAlign: 'right' },
  userCost: { color: EM, fontSize: 11, fontWeight: '700', width: 80, textAlign: 'right' },
  lastSeenText: { color: '#6a6a6a', fontSize: 9, marginTop: 2 },

  adminHint: { color: '#6a6a6a', fontSize: 11, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  searchRow: {
    flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12,
  },
  searchInput: {
    flex: 1, backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
    color: '#fff', fontSize: 13,
  },
  searchBtn: {
    backgroundColor: EM, borderRadius: 8,
    paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center',
  },
  searchBtnText: { color: '#000', fontSize: 11, fontWeight: '800' },

  searchResultRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.04)',
  },
  resultEmail: { color: '#fff', fontSize: 12, fontWeight: '600' },
  resultRole: { color: '#6a6a6a', fontSize: 10, marginTop: 2 },
  makeAdminBtn: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)',
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
  },
  makeAdminBtnText: { color: EM, fontSize: 10, fontWeight: '800' },
});
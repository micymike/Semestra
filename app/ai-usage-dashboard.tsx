import { supabase } from '@/lib/supabase-client';
import { useAuth } from '@/contexts/auth-context';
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
const EM = '#14B8A6';

type WindowKey = 'today' | '7d' | '30d' | 'all';

const WINDOWS: { key: WindowKey; label: string }[] = [
  { key: 'today', label: 'TODAY' },
  { key: '7d', label: '7 DAYS' },
  { key: '30d', label: '30 DAYS' },
  { key: 'all', label: 'ALL TIME' },
];

/** Rows produced by background jobs (embedding cron, OCR) — never a person. */
const SYSTEM_FEATURES = ['embedding', 'ocr_vision', 'smart_route'];

type UsageRow = {
  user_id: string | null;
  user_email: string | null;
  feature: string | null;
  model: string | null;
  provider: string | null;
  total_tokens: number | null;
  latency_ms: number | null;
  success: boolean | null;
  estimated_cost_kes: number | null;
  created_at: string;
};

const isSystemRow = (r: UsageRow) =>
  !r.user_id || SYSTEM_FEATURES.includes(r.feature || '');

/**
 * The client and the backend both used to log the same AI call, producing two
 * near-identical rows a few milliseconds apart (same feature, model, provider
 * and token count). Collapse those bursts into the first row so historical
 * counts and costs aren't inflated.
 */
function dropDuplicateRows(rows: UsageRow[]): UsageRow[] {
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const lastByUser = new Map<string, UsageRow>();
  const kept: UsageRow[] = [];
  for (const r of sorted) {
    if (r.user_id) {
      const prev = lastByUser.get(r.user_id);
      if (
        prev &&
        new Date(r.created_at).getTime() - new Date(prev.created_at).getTime() <= 2000 &&
        prev.feature === r.feature &&
        prev.model === r.model &&
        prev.provider === r.provider &&
        prev.total_tokens === r.total_tokens
      ) {
        continue;
      }
      lastByUser.set(r.user_id, r);
    }
    kept.push(r);
  }
  return kept;
}

function windowStart(key: WindowKey): string | null {
  const now = new Date();
  if (key === 'today') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  if (key === '7d') return new Date(Date.now() - 7 * 86400000).toISOString();
  if (key === '30d') return new Date(Date.now() - 30 * 86400000).toISOString();
  return null;
}

interface UsageStats {
  aiRequests: number;
  systemJobs: number;
  cacheHits: number;
  totalTokens: number;
  totalCostKes: number;
  uniqueUsers: number;
  successRate: number;
  failedRequests: number;
  avgLatencyMs: number;
  groqRequests: number;
  azureRequests: number;
  providers: { name: string; count: number; cost: number }[];
  topFeatures: { feature: string; count: number; cost: number }[];
  systemFeatures: { feature: string; count: number; tokens: number }[];
  topUsers: { email: string; requests: number; cost: number }[];
  daily: { date: string; cost: number; requests: number; system: number }[];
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
  const { user } = useAuth();
  const isOwner = ((user?.email || '').toLowerCase() === 'mosesmichael878@gmail.com');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [windowKey, setWindowKey] = useState<WindowKey>('today');
  const [userSearch, setUserSearch] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: string; email: string; role: string }[]>([]);
  const [searching, setSearching] = useState(false);

  const loadStats = async (win: WindowKey = windowKey) => {
    try {
      const since = windowStart(win);
      let usageQuery = supabase
        .from('ai_usage_logs')
        .select('user_id, user_email, feature, model, provider, total_tokens, latency_ms, success, estimated_cost_kes, created_at')
        .order('created_at', { ascending: false })
        .limit(5000);
      if (since) usageQuery = usageQuery.gte('created_at', since);
      const { data, error } = await usageQuery;

      if (error || !data) {
        Alert.alert('Error', 'Failed to load usage data');
        return;
      }

      const rows = dropDuplicateRows((data || []) as UsageRow[]);
      const systemRows = rows.filter(isSystemRow);
      const humanRows = rows.filter((r) => !isSystemRow(r));
      const cacheRows = humanRows.filter((r) => r.provider === 'cache');
      const aiRows = humanRows.filter((r) => r.provider !== 'cache');

      const aiRequests = aiRows.length;
      const systemJobs = systemRows.length;
      const cacheHits = cacheRows.length;

      const totalTokens = rows.reduce((sum, r) => sum + (r.total_tokens || 0), 0);
      const totalCostKes = rows.reduce((sum, r) => sum + (r.estimated_cost_kes || 0), 0);

      const uniqueUsers = new Set(
        aiRows.map((r) => r.user_id || r.user_email).filter(Boolean),
      ).size;

      const failedRequests = aiRows.filter((r) => r.success === false).length;
      const successRate = aiRequests > 0 ? ((aiRequests - failedRequests) / aiRequests) * 100 : 0;
      const avgLatencyMs = aiRequests > 0
        ? aiRows.reduce((sum, r) => sum + (r.latency_ms || 0), 0) / aiRequests
        : 0;

      const groqRequests = aiRows.filter((r) => r.provider === 'groq').length;
      const azureRequests = aiRows.filter((r) => r.provider === 'azure').length;

      // Provider split — every provider, not just groq/azure/cache. The old
      // hardcoded 3-row list hid anthropic (tutor primary, ~half the bill)
      // and gemini (TTS, ~quarter of the bill), so 197 requests showed as
      // 70 + 31 + 0 and the KES 35.67 total looked impossible. Verified
      // against prod 2026-11-15: 92 anthropic + 70 groq + 31 azure + 4 gemini.
      const providerMap: Record<string, { count: number; cost: number }> = {};
      for (const r of aiRows) {
        const p = (r.provider || 'unknown').toLowerCase();
        if (!providerMap[p]) providerMap[p] = { count: 0, cost: 0 };
        providerMap[p].count++;
        providerMap[p].cost += r.estimated_cost_kes || 0;
      }
      const providers = Object.entries(providerMap)
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.count - a.count);

      // Top features — billed AI requests only (background jobs shown separately)
      const featureMap: Record<string, { count: number; cost: number }> = {};
      for (const r of aiRows) {
        const f = r.feature || 'unknown';
        if (!featureMap[f]) featureMap[f] = { count: 0, cost: 0 };
        featureMap[f].count++;
        featureMap[f].cost += r.estimated_cost_kes || 0;
      }
      const topFeatures = Object.entries(featureMap)
        .map(([feature, v]) => ({ feature, count: v.count, cost: v.cost }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12);

      // Background jobs (embedding cron etc.)
      const systemMap: Record<string, { count: number; tokens: number }> = {};
      for (const r of systemRows) {
        const f = r.feature || 'system';
        if (!systemMap[f]) systemMap[f] = { count: 0, tokens: 0 };
        systemMap[f].count++;
        systemMap[f].tokens += r.total_tokens || 0;
      }
      const systemFeatures = Object.entries(systemMap)
        .map(([feature, v]) => ({ feature, ...v }))
        .sort((a, b) => b.count - a.count);

      // Top users — human requests only, never background/system rows
      const userMap: Record<string, { requests: number; cost: number }> = {};
      for (const r of aiRows) {
        const email = r.user_email || r.user_id || '(unknown user)';
        if (!userMap[email]) userMap[email] = { requests: 0, cost: 0 };
        userMap[email].requests++;
        userMap[email].cost += r.estimated_cost_kes || 0;
      }
      const topUsers = Object.entries(userMap)
        .map(([email, v]) => ({ email, requests: v.requests, cost: v.cost }))
        .sort((a, b) => b.requests - a.requests)
        .slice(0, 12);

      // Daily breakdown — user requests vs background jobs vs spend
      const dailyMap: Record<string, { cost: number; requests: number; system: number }> = {};
      for (const r of rows) {
        const date = (r.created_at || '').substring(0, 10);
        if (!date) continue;
        if (!dailyMap[date]) dailyMap[date] = { cost: 0, requests: 0, system: 0 };
        dailyMap[date].cost += r.estimated_cost_kes || 0;
        if (isSystemRow(r)) dailyMap[date].system++;
        else dailyMap[date].requests++;
      }
      const daily = Object.entries(dailyMap)
        .map(([date, v]) => ({ date, ...v }))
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
        aiRequests,
        systemJobs,
        cacheHits,
        totalTokens,
        totalCostKes,
        uniqueUsers,
        successRate,
        failedRequests,
        avgLatencyMs,
        groqRequests,
        azureRequests,
        providers,
        topFeatures,
        systemFeatures,
        topUsers,
        daily,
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
    if (!isOwner) {
      setLoading(false);
      return;
    }
    loadStats(windowKey);
  }, [windowKey, isOwner]);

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

  if (!isOwner) {
    return (
      <SafeAreaView style={s.container}>
        <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
          <View style={{ padding: 24, alignItems: 'center', marginTop: 80 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: '#11181C', marginBottom: 8 }}>Restricted</Text>
            <Text style={{ fontSize: 13, color: '#6B7280', textAlign: 'center', marginBottom: 20 }}>
              This dashboard is owner-only.
            </Text>
            <TouchableOpacity onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/settings'); }} style={s.backBtn}>
              <Ionicons name="arrow-back" size={20} color="#11181C" />
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
          <ActivityIndicator color={EM} size="large" style={{ marginTop: 100 }} />
        </LinearGradient>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); loadStats(windowKey); }}
              tintColor={EM}
            />
          }
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        >
          {/* Header */}
          <View style={s.header}>
            <TouchableOpacity onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/settings'); }} style={s.backBtn}>
              <Ionicons name="arrow-back" size={20} color="#11181C" />
            </TouchableOpacity>
            <Text style={s.headerTitle}>AI Usage Dashboard</Text>
          </View>

          {/* Time window */}
          <View style={s.chipRow}>
            {WINDOWS.map((w) => (
              <TouchableOpacity
                key={w.key}
                style={[s.chip, windowKey === w.key && s.chipActive]}
                onPress={() => setWindowKey(w.key)}
              >
                <Text style={[s.chipText, windowKey === w.key && s.chipTextActive]}>{w.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Overview Stats */}
          <Text style={s.sectionLabel}>OVERVIEW</Text>
          <View style={s.statsGrid}>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{stats?.aiRequests.toLocaleString() || 0}</Text>
              <Text style={s.statLabel}>User Requests</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{stats?.uniqueUsers || 0}</Text>
              <Text style={s.statLabel}>Unique Users</Text>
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
              <Text style={s.statNumber}>{stats?.systemJobs.toLocaleString() || 0}</Text>
              <Text style={s.statLabel}>Background Jobs</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{stats?.cacheHits.toLocaleString() || 0}</Text>
              <Text style={s.statLabel}>Cache Hits</Text>
            </View>
          </View>

          <View style={s.statsGrid}>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{(stats?.totalTokens || 0).toLocaleString()}</Text>
              <Text style={s.statLabel}>Total Tokens</Text>
            </View>
            <View style={s.statCard}>
              <Text style={s.statNumber}>{Math.round(stats?.avgLatencyMs || 0)}ms</Text>
              <Text style={s.statLabel}>Avg Latency</Text>
            </View>
            <View style={s.statCard}>
              <Text style={[s.statNumber, (stats?.failedRequests || 0) > 0 && { color: '#ef4444' }]}>{stats?.failedRequests || 0}</Text>
              <Text style={s.statLabel}>Failed Requests</Text>
            </View>
          </View>
          <Text style={s.caption}>
            User Requests exclude background jobs and duplicate client rows. Cache hits served without an AI call. Est. Cost covers AI calls only.
          </Text>

          {/* Provider Split — all providers, cost included so the total reconciles */}
          <Text style={s.sectionLabel}>PROVIDERS</Text>
          <View style={s.card}>
            {(stats?.providers || []).map((p, i) => (
              <View key={p.name} style={[s.providerRow, i === (stats?.providers.length || 1) - 1 && { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.providerName}>
                    {p.name.charAt(0).toUpperCase() + p.name.slice(1)}
                    {p.name === 'groq' ? ' (Free)' : p.name === 'cache' ? ' (no AI call)' : ' (Paid)'}
                  </Text>
                  <Text style={{ color: '#4B5563', fontSize: 10 }}>KES {p.cost.toFixed(2)}</Text>
                </View>
                <Text style={s.providerCount}>{p.count.toLocaleString()}</Text>
              </View>
            ))}
          </View>

          {/* Background jobs */}
          {stats && stats.systemFeatures.length > 0 && (
            <>
              <Text style={s.sectionLabel}>BACKGROUND JOBS (NOT USERS)</Text>
              <View style={s.card}>
                {stats.systemFeatures.map((f, i) => (
                  <View key={f.feature} style={[s.featureRow, i === stats.systemFeatures.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={s.featureName}>{f.feature}</Text>
                    <Text style={s.featureCount}>{f.count}</Text>
                    <Text style={[s.featureCost, { color: '#4B5563' }]}>{f.tokens.toLocaleString()} tok</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Daily Costs */}
          {stats && stats.daily.length > 0 && (
            <>
              <Text style={s.sectionLabel}>DAILY BREAKDOWN (LAST 7 DAYS)</Text>
              <View style={s.card}>
                {stats.daily.map((d, i) => (
                  <View key={d.date} style={[s.dailyRow, i === stats.daily.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={s.dailyDate}>{d.date}</Text>
                    <Text style={s.dailyReqs}>{d.requests} user</Text>
                    <Text style={s.dailySystem}>{d.system} bg</Text>
                    <Text style={[s.dailyCost, { color: EM }]}>KES {d.cost.toFixed(2)}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Top Features */}
          {stats && stats.topFeatures.length > 0 && (
            <>
              <Text style={s.sectionLabel}>TOP FEATURES (USER REQUESTS)</Text>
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
          <Text style={s.caption}>
            Sessions are recorded only from devices running the current app build — older installs do not report.
          </Text>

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
                placeholderTextColor="#4B5563"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={s.searchBtn} onPress={searchUsers} disabled={searching}>
                {searching ? (
                  <ActivityIndicator size="small" color="#11181C" />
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
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 12,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: '#F9FAFB',
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { color: '#11181C', fontSize: 18, fontWeight: '800' },

  sectionLabel: {
    color: '#4B5563', fontSize: 10, fontWeight: '800',
    letterSpacing: 1.5, marginTop: 20, marginBottom: 8,
  },

  chipRow: {
    flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8,
    backgroundColor: '#F9FAFB',
    borderWidth: 1, borderColor: '#E5E7EB',
  },
  chipActive: {
    backgroundColor: 'rgba(20,184,166,0.15)',
    borderColor: '#99F6E4',
  },
  chipText: { color: '#4B5563', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  chipTextActive: { color: EM },

  caption: {
    color: '#4B5563', fontSize: 10, lineHeight: 15, marginTop: 8,
  },

  statsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
  },
  statCard: {
    width: (width - 40) / 3 - 4,
    backgroundColor: '#F9FAFB',
    borderRadius: 12, padding: 12, alignItems: 'center',
    borderWidth: 1, borderColor: '#E5E7EB',
  },
  statNumber: { color: '#11181C', fontSize: 16, fontWeight: '800' },
  statLabel: { color: '#4B5563', fontSize: 10, marginTop: 4, textAlign: 'center' },

  card: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1, borderColor: '#E5E7EB',
    overflow: 'hidden',
  },

  providerRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  providerName: { color: '#11181C', fontSize: 13, fontWeight: '600' },
  providerCount: { color: '#4B5563', fontSize: 13, fontWeight: '700' },

  dailyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  dailyDate: { color: '#11181C', fontSize: 12, fontWeight: '600', flex: 1 },
  dailyReqs: { color: '#4B5563', fontSize: 11, width: 58, textAlign: 'right' },
  dailySystem: { color: '#4B5563', fontSize: 11, width: 46, textAlign: 'right' },
  dailyCost: { fontSize: 12, fontWeight: '700', width: 74, textAlign: 'right' },

  featureRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  featureName: { color: '#11181C', fontSize: 12, fontWeight: '600', flex: 1 },
  featureCount: { color: '#4B5563', fontSize: 11, width: 50, textAlign: 'right' },
  featureCost: { color: EM, fontSize: 11, fontWeight: '700', width: 80, textAlign: 'right' },

  userRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  userEmail: { color: '#11181C', fontSize: 11, fontWeight: '600', flex: 1 },
  userReqs: { color: '#4B5563', fontSize: 11, width: 40, textAlign: 'right' },
  userCost: { color: EM, fontSize: 11, fontWeight: '700', width: 80, textAlign: 'right' },
  lastSeenText: { color: '#4B5563', fontSize: 9, marginTop: 2 },

  adminHint: { color: '#4B5563', fontSize: 11, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  searchRow: {
    flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12,
  },
  searchInput: {
    flex: 1, backgroundColor: '#F9FAFB',
    borderWidth: 1, borderColor: '#E5E7EB',
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
    color: '#11181C', fontSize: 13,
  },
  searchBtn: {
    backgroundColor: EM, borderRadius: 8,
    paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center',
  },
  searchBtnText: { color: '#11181C', fontSize: 11, fontWeight: '800' },

  searchResultRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: '#E5E7EB',
  },
  resultEmail: { color: '#11181C', fontSize: 12, fontWeight: '600' },
  resultRole: { color: '#4B5563', fontSize: 10, marginTop: 2 },
  makeAdminBtn: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderWidth: 1, borderColor: '#99F6E4',
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
  },
  makeAdminBtnText: { color: EM, fontSize: 10, fontWeight: '800' },
});
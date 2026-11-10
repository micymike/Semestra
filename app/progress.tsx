import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { supabase } from '@/lib/supabase-client';
import { FlashcardService, FlashcardDeck, StudySession } from '@/lib/flashcard-service';
import { GoalTrackerService, StreakState, DailyStudyRecord, DailyGoalConfig, Badge } from '@/lib/goal-tracker-service';
import { getMastery, getCloudMastery, getSessionHistory, TopicMastery } from '@/lib/study-session';
import { buildStudyNudge, StudyNudge } from '@/lib/study-nudge';
import { ExamSimulatorService, ExamResult } from '@/lib/exam-simulator-service';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');
const EM = '#14B8A6';
const RED = '#ef4444';
const AMBER = '#f59e0b';
const BLUE = '#3b82f6';


interface UnitInfo {
  id: string;
  unit_code: string;
  unit_name: string;
}

interface FlashcardStats {
  totalCards: number;
  totalScores: number;
  avgScore: number;
  avgAccuracy: number;
  bestScore: number;
  totalQuestions: number;
  totalCorrect: number;
}

interface AcademicInfo {
  courseName: string;
  courseCode: string;
  currentYear: number;
  joiningYear: number;
  periodName: string;
  groupName: string;
}

interface WeeklyActivity {
  day: string;
  cards: number;
  minutes: number;
  goalMet: boolean;
}

function getMasteryLevel(avgScore: number): { level: string; color: string } {
  if (avgScore >= 0.85) return { level: 'Mastered', color: EM };
  if (avgScore >= 0.7) return { level: 'Proficient', color: BLUE };
  if (avgScore >= 0.5) return { level: 'Learning', color: AMBER };
  return { level: 'Novice', color: RED };
}

function getLocalDateString(offsetDays: number = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
}

export default function ProgressScreen() {
  const { palette, isDark } = useTheme();
  const { user } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [units, setUnits] = useState<UnitInfo[]>([]);
  const [flashcardStats, setFlashcardStats] = useState<FlashcardStats | null>(null);
  const [academicInfo, setAcademicInfo] = useState<AcademicInfo | null>(null);
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);

  const [streakState, setStreakState] = useState<StreakState | null>(null);
  const [todayRecord, setTodayRecord] = useState<DailyStudyRecord | null>(null);
  const [goalConfig, setGoalConfig] = useState<DailyGoalConfig | null>(null);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [weeklyActivity, setWeeklyActivity] = useState<WeeklyActivity[]>([]);
  const [weeklyRecap, setWeeklyRecap] = useState<{ totalCards: number; totalMinutes: number; daysStudied: number; streak: number } | null>(null);
  const [totalStudyTime, setTotalStudyTime] = useState<{ totalMinutes: number; totalCards: number } | null>(null);
  const [examHistory, setExamHistory] = useState<ExamResult[]>([]);
  const [tutorMastery, setTutorMastery] = useState<TopicMastery[]>([]);
  const [nudge, setNudge] = useState<StudyNudge | null>(null);

  const fadeAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadAll();
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  useEffect(() => {
    const unsubscribe = GoalTrackerService.addListener(() => {
      loadGoalTrackerData();
    });
    return unsubscribe;
  }, []);

  const loadAll = async () => {
    try {
      const loaders: Promise<void>[] = [
        loadFlashcardStats(),
        loadLocalStudyData(),
        loadGoalTrackerData(),
        loadExamHistory(),
        loadTutorMastery(),
      ];
      if (user?.id) {
        loaders.push(loadAcademicInfo(), loadUnits());
      }
      await Promise.all(loaders);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadAll();
  };

  const loadAcademicInfo = async () => {
    if (!user?.id) return;
    try {
      const { data: sai } = await supabase
        .from('student_academic_info')
        .select('course_name, course_code, current_year, joining_year, group_name, current_period_id')
        .eq('user_id', user.id)
        .eq('is_archived', false)
        .maybeSingle();

      if (!sai) return;

      let periodName = '';
      if (sai.current_period_id) {
        const { data: period } = await supabase
          .from('academic_periods')
          .select('name')
          .eq('id', sai.current_period_id)
          .maybeSingle();
        periodName = period?.name || '';
      }

      setAcademicInfo({
        courseName: sai.course_name,
        courseCode: sai.course_code || '',
        currentYear: sai.current_year,
        joiningYear: sai.joining_year,
        periodName,
        groupName: sai.group_name || 'General Class',
      });
    } catch {
      // silent
    }
  };

  const loadUnits = async () => {
    if (!user?.id) return;
    try {
      const { data: enrollment } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (!enrollment) return;

      const { data: sai } = await supabase
        .from('student_academic_info')
        .select('current_period_id')
        .eq('user_id', user.id)
        .eq('is_archived', false)
        .maybeSingle();

      // NOTE: units table uses code/name (not unit_code/unit_name) — the old
      // select 400'd silently and left this list permanently empty. Reps often
      // have no student_academic_info row, so fall back to all active class
      // units instead of requiring a period id.
      let query = supabase
        .from('units')
        .select('id, code, name')
        .eq('class_id', enrollment.class_id);
      query = sai?.current_period_id
        ? query.eq('period_id', sai.current_period_id)
        : query.eq('is_active', true);
      const { data: unitData, error: unitError } = await query;
      if (unitError) {
        console.error('[Progress] units query failed:', unitError.message);
        return;
      }

      setUnits((unitData || []).map((u: any) => ({
        id: u.id,
        unit_code: u.code,
        unit_name: u.name,
      })));
    } catch {
      // silent
    }
  };

  const loadFlashcardStats = async () => {
    try {
      const [localDecks, localSessions] = await Promise.all([
        FlashcardService.getDecks(),
        FlashcardService.getStudySessions(),
      ]);

      const totalCards = localDecks.reduce((sum, d) => sum + d.cards.length, 0);
      const totalScores = localSessions.length;
      const avgScore = totalScores > 0
        ? Math.round(localSessions.reduce((a, b) => a + b.score, 0) / totalScores)
        : 0;
      const bestScore = totalScores > 0
        ? Math.max(...localSessions.map((s) => s.score))
        : 0;
      const totalQuestions = localSessions.reduce((a, b) => a + b.cardsStudied, 0);
      const totalCorrect = localSessions.reduce((a, b) => a + b.correctAnswers, 0);
      const avgAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

      setFlashcardStats({
        totalCards,
        totalScores,
        avgScore,
        avgAccuracy,
        bestScore,
        totalQuestions,
        totalCorrect,
      });
    } catch {
      // silent
    }
  };

  const loadLocalStudyData = async () => {
    try {
      const [localDecks, localSessions] = await Promise.all([
        FlashcardService.getDecks(),
        FlashcardService.getStudySessions(),
      ]);
      setDecks(localDecks);
      setSessions(localSessions.slice(-10).reverse());
    } catch {
      // silent
    }
  };

  const loadGoalTrackerData = async () => {
    try {
      const [state, today, config, badgeList, recap, totalTime] = await Promise.all([
        GoalTrackerService.getStreakState(),
        GoalTrackerService.getTodayRecord(),
        GoalTrackerService.getConfig(),
        GoalTrackerService.getBadges(),
        GoalTrackerService.getWeeklyRecap(),
        GoalTrackerService.getTotalStudyTime(),
      ]);
      setStreakState(state);
      setTodayRecord(today);
      setGoalConfig(config);
      setBadges(badgeList);
      setWeeklyRecap(recap);
      setTotalStudyTime(totalTime);
      setWeeklyActivity(buildWeeklyActivity(state.history));
    } catch {
      // silent
    }
  };

  const loadExamHistory = async () => {
    try {
      const history = await ExamSimulatorService.getExamHistory();
      setExamHistory(history.slice(-10).reverse());
    } catch {
      // silent
    }
  };

  const loadTutorMastery = async () => {
    try {
      // Local first (works for guests + offline), cloud merged over it.
      const local = user?.id ? await getMastery(user.id) : [];
      const cloud = await getCloudMastery();
      const merged = new Map<string, TopicMastery>();
      for (const m of local) merged.set(m.topicId, m);
      for (const m of cloud) {
        const prev = merged.get(m.topicId);
        if (!prev || new Date(m.lastStudied).getTime() > new Date(prev.lastStudied).getTime()) {
          merged.set(m.topicId, m);
        }
      }
      const items = [...merged.values()].sort(
        (a, b) => new Date(b.lastStudied).getTime() - new Date(a.lastStudied).getTime(),
      );
      setTutorMastery(items);
      // Nudge copy: cheap LLM rewrite, template fallback when offline.
      try {
        const sessions = user?.id ? await getSessionHistory(user.id) : [];
        const times = sessions.flatMap((s) => [
          s.startTime instanceof Date ? s.startTime.toISOString() : String(s.startTime),
        ]);
        const n = await buildStudyNudge({ mastery: items, sessionTimes: times });
        setNudge(n);
      } catch {
        // nudge stays null → card hidden, mastery list still shows.
      }
    } catch {
      // silent
    }
  };

  const buildWeeklyActivity = (history: DailyStudyRecord[]): WeeklyActivity[] => {
    const days: WeeklyActivity[] = [];
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const recordMap = new Map<string, DailyStudyRecord>();
    for (const rec of history) {
      recordMap.set(rec.date, rec);
    }
    for (let i = 6; i >= 0; i--) {
      const dateStr = getLocalDateString(-i);
      const d = new Date(dateStr);
      const rec = recordMap.get(dateStr);
      days.push({
        day: dayLabels[d.getDay()],
        cards: rec?.cardsStudied ?? 0,
        minutes: rec?.minutesStudied ?? 0,
        goalMet: rec?.goalMet ?? false,
      });
    }
    return days;
  };

  if (loading) {
    return (
      <SafeAreaView style={[s.container, { backgroundColor: palette.bg }]}>
        <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
          <View style={s.center}>
            <ActivityIndicator size="large" color={EM} />
          </View>
        </LinearGradient>
      </SafeAreaView>
    );
  }

  const earnedBadges = badges.filter(b => b.earned);
  const lockedBadges = badges.filter(b => !b.earned);
  const todayCardProgress = goalConfig && todayRecord
    ? Math.min(todayRecord.cardsStudied / Math.max(goalConfig.cardsPerDay, 1), 1)
    : 0;
  const todayMinProgress = goalConfig && todayRecord
    ? Math.min(todayRecord.minutesStudied / Math.max(goalConfig.minutesPerDay, 1), 1)
    : 0;

  return (
    <SafeAreaView style={[s.container, { backgroundColor: palette.bg }]}>
      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }} style={[s.backBtn, { backgroundColor: palette.card, borderColor: palette.border, borderWidth: 1 }]}>
            <Ionicons name="chevron-back" size={22} color="#11181C" />
          </TouchableOpacity>
          <Text style={[s.headerTitle, { color: palette.text }]}>My Progress</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={EM} />}
        >
          <Animated.View style={{ opacity: fadeAnim }}>
            {/* Today's nudge — the "continue with algebra?" card */}
            {nudge && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>TODAY&apos;S NUDGE</Text>
                <View style={s.nudgeCard}>
                  <Text style={s.nudgeHeadline}>{nudge.headline}</Text>
                  <Text style={s.nudgeBody}>{nudge.body}</Text>
                  <TouchableOpacity
                    style={s.nudgeBtn}
                    onPress={() =>
                      router.push({
                        pathname: '/(tabs)/ai-tutor',
                        params: nudge.ctaTopic
                          ? { selectedTool: '/guided', topic: nudge.ctaTopic }
                          : { selectedTool: '/guided' },
                      })
                    }
                  >
                    <Ionicons name="chatbubble-ellipses" size={15} color="#11181C" />
                    <Text style={s.nudgeBtnText}>{nudge.ctaLabel}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Academic Overview */}
            {academicInfo && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>ACADEMIC INFO</Text>
                <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <Text style={[s.cardTitle, { color: palette.text }]}>{academicInfo.courseName}</Text>
                  {academicInfo.courseCode ? (
                    <Text style={[s.cardSub, { color: palette.muted }]}>{academicInfo.courseCode}</Text>
                  ) : null}
                  <View style={s.tagRow}>
                    <View style={s.tag}>
                      <Text style={s.tagText}>Year {academicInfo.currentYear}</Text>
                    </View>
                    {academicInfo.periodName ? (
                      <View style={s.tag}>
                        <Text style={s.tagText}>{academicInfo.periodName}</Text>
                      </View>
                    ) : null}
                    <View style={s.tag}>
                      <Text style={s.tagText}>{academicInfo.groupName}</Text>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* Daily Goal Progress */}
            {goalConfig && goalConfig.enabled && todayRecord && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>DAILY GOAL</Text>
                <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <View style={s.goalHeader}>
                    <Text style={[s.cardTitle, { color: palette.text }]}>Daily Target</Text>
                    {todayRecord.goalMet ? (
                      <View style={s.goalMetBadge}>
                        <Text style={s.goalMetText}>✓ MET</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={s.goalRow}>
                    <Ionicons name="layers" size={16} color={EM} />
                    <Text style={s.goalLabel}>Cards</Text>
                    <Text style={s.goalValue}>{todayRecord.cardsStudied} / {goalConfig.cardsPerDay}</Text>
                  </View>
                  <View style={s.progressBar}>
                    <View style={[s.progressFill, { width: `${todayCardProgress * 100}%` }]} />
                  </View>
                  <View style={[s.goalRow, { marginTop: 12 }]}>
                    <Ionicons name="time" size={16} color={AMBER} />
                    <Text style={s.goalLabel}>Minutes</Text>
                    <Text style={s.goalValue}>{todayRecord.minutesStudied} / {goalConfig.minutesPerDay}</Text>
                  </View>
                  <View style={s.progressBar}>
                    <View style={[s.progressFill, { width: `${todayMinProgress * 100}%`, backgroundColor: AMBER }]} />
                  </View>
                  {todayRecord.decksStudied.length > 0 && (
                    <Text style={s.goalDecks}>
                      Studied {todayRecord.decksStudied.length} deck{todayRecord.decksStudied.length > 1 ? 's' : ''} today
                    </Text>
                  )}
                </View>
              </View>
            )}

            {/* Study Streak & Weekly Activity */}
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: palette.muted }]}>STUDY ACTIVITY</Text>
              {streakState && (
                <View style={s.streakCard}>
                  <View style={s.streakLeft}>
                    <Ionicons name="flame" size={28} color={streakState.currentStreak > 0 ? '#f97316' : '#4b5563'} />
                    <View style={{ marginLeft: 10 }}>
                      <Text style={s.streakNumber}>{streakState.currentStreak}</Text>
                      <Text style={s.streakLabel}>
                        {streakState.currentStreak === 0 ? 'No streak yet' : 'day streak'}
                      </Text>
                    </View>
                  </View>
                  <View style={s.streakRight}>
                    {streakState.streakFreezesRemaining > 0 && (
                      <View style={s.freezeBadge}>
                        <Text style={s.freezeIcon}>❄️</Text>
                        <Text style={s.freezeText}>{streakState.streakFreezesRemaining}</Text>
                      </View>
                    )}
                    <Text style={s.streakHint}>
                      {streakState.currentStreak === 0
                        ? 'Study today to start!'
                        : streakState.currentStreak >= 7
                        ? 'On fire! Keep it up!'
                        : "Don't break the chain!"}
                    </Text>
                  </View>
                </View>
              )}

              {/* Streak stats row */}
              {streakState && (
                <View style={s.statsGrid}>
                  <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                    <Text style={s.statNumber}>{streakState.longestStreak}</Text>
                    <Text style={s.statLabel}>Best Streak</Text>
                  </View>
                  <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                    <Text style={s.statNumber}>{streakState.totalDaysStudied}</Text>
                    <Text style={s.statLabel}>Total Days</Text>
                  </View>
                  {totalStudyTime && (
                    <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <Text style={s.statNumber}>{totalStudyTime.totalMinutes >= 60 ? `${Math.floor(totalStudyTime.totalMinutes / 60)}h ${totalStudyTime.totalMinutes % 60}m` : `${totalStudyTime.totalMinutes}m`}</Text>
                      <Text style={s.statLabel}>Total Time</Text>
                    </View>
                  )}
                </View>
              )}

              {/* Weekly bar chart */}
              <View style={s.weeklyChart}>
                {weeklyActivity.map((d, i) => {
                  const maxCards = Math.max(...weeklyActivity.map((x) => x.cards), 1);
                  const barHeight = Math.max((d.cards / maxCards) * 50, 4);
                  return (
                    <View key={i} style={s.weeklyBarWrap}>
                      <View style={[s.weeklyBar, { height: barHeight, backgroundColor: d.goalMet ? EM : d.cards > 0 ? 'rgba(20,184,166,0.4)' : '#E5E7EB' }]} />
                      <Text style={[s.weeklyLabel, d.cards > 0 && { color: EM }]}>{d.day}</Text>
                      {d.cards > 0 && <Text style={s.weeklyCount}>{d.cards}</Text>}
                    </View>
                  );
                })}
              </View>

              {/* Weekly recap */}
              {weeklyRecap && (
                <View style={s.statsGrid}>
                  <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                    <Text style={s.statNumber}>{weeklyRecap.totalCards}</Text>
                    <Text style={s.statLabel}>Cards This Week</Text>
                  </View>
                  <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                    <Text style={s.statNumber}>{weeklyRecap.totalMinutes >= 60 ? `${Math.floor(weeklyRecap.totalMinutes / 60)}h ${weeklyRecap.totalMinutes % 60}m` : `${weeklyRecap.totalMinutes}m`}</Text>
                    <Text style={s.statLabel}>Time This Week</Text>
                  </View>
                  <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                    <Text style={s.statNumber}>{weeklyRecap.daysStudied}/7</Text>
                    <Text style={s.statLabel}>Goals Met</Text>
                  </View>
                </View>
              )}
            </View>

            {/* Badges */}
            {badges.length > 0 && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>ACHIEVEMENTS</Text>
                {earnedBadges.length > 0 && (
                  <View style={s.badgeGrid}>
                    {earnedBadges.map((badge) => (
                      <View key={badge.id} style={[s.badgeCard, { borderColor: `${badge.color}40` }]}>
                        <Ionicons name={badge.icon as any} size={22} color={badge.color} />
                        <Text style={[s.badgeLabel, { color: badge.color }]}>{badge.label}</Text>
                        {badge.earnedDate && (
                          <Text style={s.badgeDate}>
                            {new Date(badge.earnedDate).toLocaleDateString('en', { month: 'short', day: 'numeric' })}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                )}
                {lockedBadges.length > 0 && (
                  <View style={s.lockedBadgeRow}>
                    {lockedBadges.map((badge) => (
                      <View key={badge.id} style={s.lockedBadge}>
                        <Ionicons name={badge.icon as any} size={14} color="#4B5563" />
                        <Text style={s.lockedBadgeText}>{badge.threshold}d</Text>
                      </View>
                    ))}
                  </View>
                )}
                {earnedBadges.length === 0 && (
                  <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                    <Text style={s.emptyText}>No badges earned yet</Text>
                    <Text style={s.emptyHint}>Maintain a daily study streak to unlock achievements</Text>
                  </View>
                )}
              </View>
            )}

            {/* Units */}
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: palette.muted }]}>UNITS THIS PERIOD</Text>
              {units.length === 0 ? (
                <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <Text style={s.emptyText}>No units enrolled this period</Text>
                </View>
              ) : (
                units.map((u, i) => (
                  <View key={u.id} style={[s.card, i < units.length - 1 && { marginBottom: 8 }]}>
                    <View style={s.unitRow}>
                      <View style={s.unitDot} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.unitCode}>{u.unit_code}</Text>
                        <Text style={[s.unitName, { color: palette.muted }]}>{u.unit_name}</Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>

            {/* Flashcard Stats */}
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: palette.muted }]}>FLASHCARD STUDY STATS</Text>
              {flashcardStats && flashcardStats.totalCards > 0 ? (
                <>
                  <View style={s.statsGrid}>
                    <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <Text style={s.statNumber}>{flashcardStats.totalCards}</Text>
                      <Text style={s.statLabel}>Cards Created</Text>
                    </View>
                    <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <Text style={s.statNumber}>{flashcardStats.totalScores}</Text>
                      <Text style={s.statLabel}>Games Played</Text>
                    </View>
                  </View>
                  <View style={s.statsGrid}>
                    <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <Text style={s.statNumber}>{flashcardStats.avgAccuracy}%</Text>
                      <Text style={s.statLabel}>Avg Accuracy</Text>
                    </View>
                    <View style={[s.statCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <Text style={s.statNumber}>{flashcardStats.bestScore}</Text>
                      <Text style={s.statLabel}>Best Score</Text>
                    </View>
                  </View>
                  {/* Accuracy bar */}
                  <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                    <Text style={[s.cardTitle, { color: palette.text }]}>Overall Accuracy</Text>
                    <View style={s.progressBar}>
                      <View
                        style={[s.progressFill, { width: `${Math.min(flashcardStats.avgAccuracy, 100)}%` }]}
                      />
                    </View>
                    <Text style={[s.cardSub, { color: palette.muted }]}>
                      {flashcardStats.totalCorrect} correct out of {flashcardStats.totalQuestions} questions
                    </Text>
                  </View>
                </>
              ) : (
                <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <Text style={s.emptyText}>No flashcard data yet</Text>
                  <Text style={s.emptyHint}>Create flashcards in the AI Tutor to start tracking your study progress</Text>
                </View>
              )}
            </View>

            {/* Per-Deck Mastery */}
            {decks.length > 0 && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>DECK MASTERY</Text>
                {decks.map((deck, i) => {
                  const masteryPct = Math.round(deck.averageScore * 100);
                  const { level, color } = getMasteryLevel(deck.averageScore);
                  return (
                    <View key={deck.id} style={[s.card, i < decks.length - 1 && { marginBottom: 8 }]}>
                      <View style={s.deckRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[s.cardTitle, { color: palette.text }]} numberOfLines={1}>{deck.name}</Text>
                          <Text style={s.deckMeta}>
                            {deck.cards.length} cards • {deck.totalReviews} reviews
                          </Text>
                        </View>
                        <View style={[s.masteryBadge, { backgroundColor: `${color}20`, borderColor: `${color}40` }]}>
                          <Text style={[s.masteryText, { color }]}>{level}</Text>
                        </View>
                      </View>
                      <View style={s.progressBar}>
                        <View style={[s.progressFill, { width: `${masteryPct}%`, backgroundColor: color }]} />
                      </View>
                      <Text style={s.deckPct}>{masteryPct}% mastery</Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Tutor Mastery — guided-learning topics from the AI tutor */}
            {tutorMastery.length > 0 && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>TUTOR MASTERY</Text>
                {tutorMastery.slice(0, 8).map((t, i) => {
                  const pct = Math.round(t.mastery * 100);
                  const { level, color } = getMasteryLevel(t.mastery);
                  return (
                    <View key={t.topicId} style={[s.card, i < Math.min(tutorMastery.length, 8) - 1 && { marginBottom: 8 }]}>
                      <View style={s.deckRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[s.cardTitle, { color: palette.text }]} numberOfLines={1}>{t.topicName}</Text>
                          <Text style={s.deckMeta}>
                            {t.attempts} attempts • {t.correctAttempts} correct{t.hintsUsed > 0 ? ` • ${t.hintsUsed} hints` : ''}
                          </Text>
                        </View>
                        <View style={[s.masteryBadge, { backgroundColor: `${color}20`, borderColor: `${color}40` }]}>
                          <Text style={[s.masteryText, { color }]}>{level}</Text>
                        </View>
                      </View>
                      <View style={s.progressBar}>
                        <View style={[s.progressFill, { width: `${pct}%`, backgroundColor: color }]} />
                      </View>
                      <View style={s.tutorRow}>
                        <Text style={s.deckPct}>{pct}% mastery</Text>
                        <TouchableOpacity
                          style={s.practiceBtn}
                          onPress={() =>
                            router.push({
                              pathname: '/(tabs)/ai-tutor',
                              params: { selectedTool: '/guided', topic: t.topicName },
                            })
                          }
                        >
                          <Text style={s.practiceBtnText}>Practice →</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Exam History */}
            {examHistory.length > 0 && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>EXAM SIMULATOR HISTORY</Text>
                {examHistory.slice(0, 5).map((exam, i) => {

                  return (
                    <View key={exam.examId} style={[s.card, i < Math.min(examHistory.length, 5) - 1 && { marginBottom: 8 }]}>
                      <View style={s.sessionRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.sessionDate}>
                            {exam.earnedMarks}/{exam.totalMarks} marks
                          </Text>
                          <Text style={s.sessionMeta}>
                            {exam.correctCount}/{exam.totalQuestions} questions • {exam.scorePercentage}%
                          </Text>
                        </View>
                        <Text style={[s.sessionAcc, { color: exam.scorePercentage >= 70 ? EM : exam.scorePercentage >= 50 ? AMBER : RED }]}>
                          {exam.scorePercentage}%
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Recent Study Sessions */}
            {sessions.length > 0 && (
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>RECENT SESSIONS</Text>
                {sessions.slice(0, 5).map((sess, i) => {
                  const date = new Date(sess.startTime);
                  const accuracy = sess.cardsStudied > 0
                    ? Math.round((sess.correctAnswers / sess.cardsStudied) * 100)
                    : 0;
                  return (
                    <View key={sess.id} style={[s.card, i < Math.min(sessions.length, 5) - 1 && { marginBottom: 8 }]}>
                      <View style={s.sessionRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.sessionDate}>
                            {date.toLocaleDateString('en', { month: 'short', day: 'numeric' })} •{' '}
                            {date.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                          <Text style={s.sessionMeta}>
                            {sess.cardsStudied} cards • {sess.score} pts
                          </Text>
                        </View>
                        <Text style={[s.sessionAcc, { color: accuracy >= 70 ? EM : accuracy >= 50 ? AMBER : RED }]}>
                          {accuracy}%
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Grades placeholder */}
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: palette.muted }]}>GRADES & ATTENDANCE</Text>
              <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <Text style={[s.cardTitle, { color: palette.text }]}>Coming Soon</Text>
                <Text style={[s.cardSub, { color: palette.muted }]}>Grades and attendance tracking will be available when your institution enables this feature</Text>
              </View>
            </View>
          </Animated.View>
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#11181C', fontSize: 17, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40 },
  section: { marginTop: 20 },
  sectionTitle: {
    color: '#4B5563',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 10,
    marginLeft: 4,
  },
  card: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 16,
  },
  cardTitle: { color: '#11181C', fontSize: 15, fontWeight: '700' },
  cardSub: { color: '#4B5563', fontSize: 13, marginTop: 4 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tag: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagText: { color: EM, fontSize: 11, fontWeight: '600' },
  unitRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  unitDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: EM,
  },
  unitCode: { color: EM, fontSize: 13, fontWeight: '700' },
  unitName: { color: '#4B5563', fontSize: 13, marginTop: 2 },
  statsGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
  },
  statNumber: { color: '#11181C', fontSize: 24, fontWeight: '800' },
  statLabel: { color: '#4B5563', fontSize: 11, fontWeight: '600', marginTop: 4, letterSpacing: 0.5 },
  progressBar: {
    height: 8,
    backgroundColor: '#F9FAFB',
    borderRadius: 4,
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: EM,
    borderRadius: 4,
  },
  emptyText: { color: '#4B5563', fontSize: 14, textAlign: 'center', paddingVertical: 8 },
  emptyHint: { color: '#4B5563', fontSize: 12, textAlign: 'center', marginTop: 4 },
  goalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  goalMetBadge: {
    backgroundColor: 'rgba(20,184,166,0.15)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  goalMetText: { color: EM, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  goalLabel: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  goalValue: { color: '#11181C', fontSize: 13, fontWeight: '700', marginLeft: 'auto' },
  goalDecks: { color: '#4B5563', fontSize: 11, marginTop: 10, fontWeight: '500' },
  streakCard: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  streakLeft: { flexDirection: 'row', alignItems: 'center' },
  streakRight: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, justifyContent: 'flex-end' },
  streakNumber: { color: '#11181C', fontSize: 24, fontWeight: '800' },
  streakLabel: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  streakHint: { color: '#4B5563', fontSize: 11, textAlign: 'right' },
  freezeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(59,130,246,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  freezeIcon: { fontSize: 10 },
  freezeText: { fontSize: 11, color: '#3b82f6', fontWeight: '700' },
  weeklyChart: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 16,
    height: 100,
    marginTop: 4,
    marginBottom: 14,
  },
  weeklyBarWrap: { alignItems: 'center', flex: 1 },
  weeklyBar: { width: 18, borderRadius: 4, marginBottom: 6 },
  weeklyLabel: { color: '#4B5563', fontSize: 10, fontWeight: '600' },
  weeklyCount: { color: '#4B5563', fontSize: 8, fontWeight: '600', marginTop: 2 },
  badgeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  badgeCard: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    minWidth: (width - 48) / 3,
    flex: 1,
  },
  badgeLabel: { fontSize: 11, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  badgeDate: { fontSize: 9, color: '#4B5563', marginTop: 2 },
  lockedBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  lockedBadgeText: { fontSize: 10, color: '#4B5563', fontWeight: '600' },
  deckRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deckMeta: { color: '#4B5563', fontSize: 12, marginTop: 2 },
  deckPct: { color: '#4B5563', fontSize: 11, marginTop: 6, textAlign: 'right' },
  masteryBadge: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginLeft: 8,
  },
  masteryText: { fontSize: 11, fontWeight: '700' },
  nudgeCard: {
    backgroundColor: 'rgba(20,184,166,0.07)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 14,
    padding: 16,
  },
  nudgeHeadline: { color: '#11181C', fontSize: 16, fontWeight: '800' },
  nudgeBody: { color: '#4B5563', fontSize: 13, marginTop: 6, lineHeight: 18 },
  nudgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: EM,
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 12,
  },
  nudgeBtnText: { color: '#11181C', fontSize: 13, fontWeight: '800' },
  tutorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  practiceBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(20,184,166,0.12)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  practiceBtnText: { color: EM, fontSize: 12, fontWeight: '800' },
  sessionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sessionDate: { color: '#11181C', fontSize: 13, fontWeight: '600' },
  sessionMeta: { color: '#4B5563', fontSize: 12, marginTop: 2 },
  sessionAcc: { fontSize: 18, fontWeight: '800' },
});

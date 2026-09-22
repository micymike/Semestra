import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { FlashcardService, FlashcardDeck, StudySession } from '@/lib/flashcard-service';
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
import { colors, typography } from '@/constants/design-system-simple';

const { width } = Dimensions.get('window');
const EM = '#10b981';
const RED = '#ef4444';
const AMBER = '#f59e0b';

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

interface DeckMastery {
  deck: FlashcardDeck;
  masteryPct: number;
  level: string;
  levelColor: string;
}

interface WeeklyActivity {
  day: string;
  count: number;
}

function getMasteryLevel(avgScore: number): { level: string; color: string } {
  if (avgScore >= 0.85) return { level: 'Mastered', color: EM };
  if (avgScore >= 0.7) return { level: 'Proficient', color: '#3b82f6' };
  if (avgScore >= 0.5) return { level: 'Learning', color: AMBER };
  return { level: 'Novice', color: RED };
}

export default function ProgressScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [units, setUnits] = useState<UnitInfo[]>([]);
  const [flashcardStats, setFlashcardStats] = useState<FlashcardStats | null>(null);
  const [academicInfo, setAcademicInfo] = useState<AcademicInfo | null>(null);
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [studyStreak, setStudyStreak] = useState(0);
  const [weeklyActivity, setWeeklyActivity] = useState<WeeklyActivity[]>([]);
  const [scoreDates, setScoreDates] = useState<string[]>([]);

  const fadeAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadAll();
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  const loadAll = async () => {
    if (!user?.id) return;
    try {
      await Promise.all([
        loadAcademicInfo(),
        loadUnits(),
        loadFlashcardStats(),
        loadLocalStudyData(),
      ]);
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
      // Get class enrollment
      const { data: enrollment } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (!enrollment) return;

      // Get current period
      const { data: sai } = await supabase
        .from('student_academic_info')
        .select('current_period_id')
        .eq('user_id', user.id)
        .eq('is_archived', false)
        .maybeSingle();

      if (!sai?.current_period_id) return;

      const { data: unitData } = await supabase
        .from('units')
        .select('id, unit_code, unit_name')
        .eq('class_id', enrollment.class_id)
        .eq('period_id', sai.current_period_id);

      setUnits(unitData || []);
    } catch {
      // silent
    }
  };

  const loadFlashcardStats = async () => {
    if (!user?.id) return;
    try {
      const { data: cards } = await supabase
        .from('student_flashcards')
        .select('id')
        .eq('user_id', user.id);

      const { data: scores } = await supabase
        .from('flashcard_scores')
        .select('score, num_questions, correct_count')
        .eq('user_id', user.id);

      if (!cards && !scores) return;

      const totalCards = cards?.length || 0;
      const totalScores = scores?.length || 0;
      const avgScore = totalScores > 0
        ? Math.round((scores || []).reduce((a, b) => a + b.score, 0) / totalScores)
        : 0;
      const bestScore = totalScores > 0
        ? Math.max(...(scores || []).map((s) => s.score))
        : 0;
      const totalQuestions = (scores || []).reduce((a, b) => a + b.num_questions, 0);
      const totalCorrect = (scores || []).reduce((a, b) => a + b.correct_count, 0);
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

      const dates = (scores || []).map((s: any) =>
        new Date(s.timestamp || s.created_at).toISOString().split('T')[0]
      );
      setScoreDates(dates);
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

      const sessionDates = localSessions.map((s) =>
        new Date(s.startTime).toISOString().split('T')[0]
      );
      const allDates = [...scoreDates, ...sessionDates];
      setStudyStreak(calculateStreak(allDates));
      setWeeklyActivity(calculateWeeklyActivity(allDates));
    } catch {
      // silent
    }
  };

  const calculateStreak = (dates: string[]): number => {
    if (dates.length === 0) return 0;
    const uniqueDays = Array.from(new Set(dates)).sort().reverse();
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    if (uniqueDays[0] !== today && uniqueDays[0] !== yesterday) return 0;

    let streak = 0;
    let checkDate = new Date(uniqueDays[0]);
    for (const day of uniqueDays) {
      const checkStr = checkDate.toISOString().split('T')[0];
      if (day === checkStr) {
        streak++;
        checkDate = new Date(checkDate.getTime() - 86400000);
      } else {
        break;
      }
    }
    return streak;
  };

  const calculateWeeklyActivity = (dates: string[]): WeeklyActivity[] => {
    const days: WeeklyActivity[] = [];
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const dateStr = d.toISOString().split('T')[0];
      const count = dates.filter((x) => x === dateStr).length;
      days.push({ day: dayLabels[d.getDay()], count });
    }
    return days;
  };

  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <LinearGradient colors={['#000', '#050f05', '#000']} style={s.gradient}>
          <View style={s.center}>
            <ActivityIndicator size="large" color={EM} />
          </View>
        </LinearGradient>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <LinearGradient colors={['#000', '#050f05', '#000']} style={s.gradient}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>My Progress</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={EM} />}
        >
          <Animated.View style={{ opacity: fadeAnim }}>
            {/* Academic Overview */}
            {academicInfo && (
              <View style={s.section}>
                <Text style={s.sectionTitle}>ACADEMIC INFO</Text>
                <View style={s.card}>
                  <Text style={s.cardTitle}>{academicInfo.courseName}</Text>
                  {academicInfo.courseCode ? (
                    <Text style={s.cardSub}>{academicInfo.courseCode}</Text>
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

            {/* Study Streak & Weekly Activity */}
            <View style={s.section}>
              <Text style={s.sectionTitle}>STUDY ACTIVITY</Text>
              <View style={s.streakCard}>
                <View style={s.streakLeft}>
                  <Ionicons name="flame" size={28} color={studyStreak > 0 ? '#f97316' : '#4b5563'} />
                  <View style={{ marginLeft: 10 }}>
                    <Text style={s.streakNumber}>{studyStreak}</Text>
                    <Text style={s.streakLabel}>
                      {studyStreak === 0 ? 'No streak yet' : studyStreak === 1 ? 'day streak' : 'day streak'}
                    </Text>
                  </View>
                </View>
                <Text style={s.streakHint}>
                  {studyStreak === 0
                    ? 'Study today to start!'
                    : studyStreak >= 7
                    ? 'On fire! Keep it up!'
                    : "Don't break the chain!"}
                </Text>
              </View>

              {/* Weekly bar chart */}
              <View style={s.weeklyChart}>
                {weeklyActivity.map((d, i) => {
                  const maxCount = Math.max(...weeklyActivity.map((x) => x.count), 1);
                  const barHeight = Math.max((d.count / maxCount) * 50, 4);
                  return (
                    <View key={i} style={s.weeklyBarWrap}>
                      <View style={[s.weeklyBar, { height: barHeight, backgroundColor: d.count > 0 ? EM : 'rgba(255,255,255,0.08)' }]} />
                      <Text style={[s.weeklyLabel, d.count > 0 && { color: EM }]}>{d.day}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Units */}
            <View style={s.section}>
              <Text style={s.sectionTitle}>UNITS THIS PERIOD</Text>
              {units.length === 0 ? (
                <View style={s.card}>
                  <Text style={s.emptyText}>No units enrolled this period</Text>
                </View>
              ) : (
                units.map((u, i) => (
                  <View key={u.id} style={[s.card, i < units.length - 1 && { marginBottom: 8 }]}>
                    <View style={s.unitRow}>
                      <View style={s.unitDot} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.unitCode}>{u.unit_code}</Text>
                        <Text style={s.unitName}>{u.unit_name}</Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>

            {/* Flashcard Stats */}
            <View style={s.section}>
              <Text style={s.sectionTitle}>FLASHCARD STUDY STATS</Text>
              {flashcardStats && flashcardStats.totalCards > 0 ? (
                <>
                  <View style={s.statsGrid}>
                    <View style={s.statCard}>
                      <Text style={s.statNumber}>{flashcardStats.totalCards}</Text>
                      <Text style={s.statLabel}>Cards Created</Text>
                    </View>
                    <View style={s.statCard}>
                      <Text style={s.statNumber}>{flashcardStats.totalScores}</Text>
                      <Text style={s.statLabel}>Games Played</Text>
                    </View>
                  </View>
                  <View style={s.statsGrid}>
                    <View style={s.statCard}>
                      <Text style={s.statNumber}>{flashcardStats.avgAccuracy}%</Text>
                      <Text style={s.statLabel}>Avg Accuracy</Text>
                    </View>
                    <View style={s.statCard}>
                      <Text style={s.statNumber}>{flashcardStats.bestScore}</Text>
                      <Text style={s.statLabel}>Best Score</Text>
                    </View>
                  </View>
                  {/* Accuracy bar */}
                  <View style={s.card}>
                    <Text style={s.cardTitle}>Overall Accuracy</Text>
                    <View style={s.progressBar}>
                      <View
                        style={[s.progressFill, { width: `${Math.min(flashcardStats.avgAccuracy, 100)}%` }]}
                      />
                    </View>
                    <Text style={s.cardSub}>
                      {flashcardStats.totalCorrect} correct out of {flashcardStats.totalQuestions} questions
                    </Text>
                  </View>
                </>
              ) : (
                <View style={s.card}>
                  <Text style={s.emptyText}>No flashcard data yet</Text>
                  <Text style={s.emptyHint}>Create flashcards in the AI Tutor to start tracking your study progress</Text>
                </View>
              )}
            </View>

            {/* Per-Deck Mastery */}
            {decks.length > 0 && (
              <View style={s.section}>
                <Text style={s.sectionTitle}>DECK MASTERY</Text>
                {decks.map((deck, i) => {
                  const masteryPct = Math.round(deck.averageScore * 100);
                  const { level, color } = getMasteryLevel(deck.averageScore);
                  return (
                    <View key={deck.id} style={[s.card, i < decks.length - 1 && { marginBottom: 8 }]}>
                      <View style={s.deckRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.cardTitle} numberOfLines={1}>{deck.name}</Text>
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

            {/* Recent Study Sessions */}
            {sessions.length > 0 && (
              <View style={s.section}>
                <Text style={s.sectionTitle}>RECENT SESSIONS</Text>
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
              <Text style={s.sectionTitle}>GRADES & ATTENDANCE</Text>
              <View style={s.card}>
                <Text style={s.cardTitle}>Coming Soon</Text>
                <Text style={s.cardSub}>Grades and attendance tracking will be available when your institution enables this feature</Text>
              </View>
            </View>
          </Animated.View>
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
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
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40 },
  section: { marginTop: 20 },
  sectionTitle: {
    color: '#6b7280',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 10,
    marginLeft: 4,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 16,
  },
  cardTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  cardSub: { color: '#6b7280', fontSize: 13, marginTop: 4 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tag: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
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
  unitName: { color: '#d1d5db', fontSize: 13, marginTop: 2 },
  statsGrid: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  statCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
  },
  statNumber: { color: '#fff', fontSize: 24, fontWeight: '800' },
  statLabel: { color: '#6b7280', fontSize: 11, fontWeight: '600', marginTop: 4, letterSpacing: 0.5 },
  progressBar: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 4,
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: EM,
    borderRadius: 4,
  },
  emptyText: { color: '#6b7280', fontSize: 14, textAlign: 'center', paddingVertical: 8 },
  emptyHint: { color: '#4a4a4a', fontSize: 12, textAlign: 'center', marginTop: 4 },
  streakCard: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  streakLeft: { flexDirection: 'row', alignItems: 'center' },
  streakNumber: { color: '#fff', fontSize: 24, fontWeight: '800' },
  streakLabel: { color: '#6b7280', fontSize: 11, fontWeight: '600' },
  streakHint: { color: '#4a4a4a', fontSize: 11, textAlign: 'right', flex: 1, marginLeft: 12 },
  weeklyChart: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 16,
    height: 90,
  },
  weeklyBarWrap: { alignItems: 'center', flex: 1 },
  weeklyBar: { width: 18, borderRadius: 4, marginBottom: 6 },
  weeklyLabel: { color: '#4a4a4a', fontSize: 10, fontWeight: '600' },
  deckRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deckMeta: { color: '#6b7280', fontSize: 12, marginTop: 2 },
  deckPct: { color: '#6b7280', fontSize: 11, marginTop: 6, textAlign: 'right' },
  masteryBadge: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginLeft: 8,
  },
  masteryText: { fontSize: 11, fontWeight: '700' },
  sessionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sessionDate: { color: '#fff', fontSize: 13, fontWeight: '600' },
  sessionMeta: { color: '#6b7280', fontSize: 12, marginTop: 2 },
  sessionAcc: { fontSize: 18, fontWeight: '800' },
});

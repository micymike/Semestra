import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { storage } from '@/lib/storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Vibration,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');
const EM = '#10b981';
const RED = '#ef4444';
const BLUE = '#3b82f6';

const WORK_DURATION = 25 * 60;
const SHORT_BREAK = 5 * 60;
const LONG_BREAK = 15 * 60;
const ROUNDS_BEFORE_LONG_BREAK = 4;

const TIMER_LOG_KEY = '@semestra_study_timer_logs';

interface TimerLog {
  id: string;
  unitId: string | null;
  unitName: string;
  durationSec: number;
  completedAt: string;
}

interface UnitInfo {
  id: string;
  unit_code: string;
  unit_name: string;
}

type TimerMode = 'work' | 'break' | 'longBreak';

export default function StudyTimerScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [units, setUnits] = useState<UnitInfo[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<UnitInfo | null>(null);
  const [mode, setMode] = useState<TimerMode>('work');
  const [secondsLeft, setSecondsLeft] = useState(WORK_DURATION);
  const [running, setRunning] = useState(false);
  const [round, setRound] = useState(1);
  const [totalFocusSec, setTotalFocusSec] = useState(0);
  const [completedRounds, setCompletedRounds] = useState(0);
  const [todayFocusMin, setTodayFocusMin] = useState(0);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fadeAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadUnits();
    loadTodayStats();
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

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

  const loadTodayStats = async () => {
    try {
      const logs = (await storage.getRawData<TimerLog[]>(TIMER_LOG_KEY)) ?? [];
      const today = new Date().toISOString().split('T')[0];
      const todayLogs = logs.filter((l) => l.completedAt.startsWith(today));
      const totalSec = todayLogs.reduce((a, b) => a + b.durationSec, 0);
      setTodayFocusMin(Math.round(totalSec / 60));
      setCompletedRounds(todayLogs.length);
    } catch {
      // silent
    }
  };

  const logSession = async (durationSec: number) => {
    try {
      const logs = (await storage.getRawData<TimerLog[]>(TIMER_LOG_KEY)) ?? [];
      const entry: TimerLog = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        unitId: selectedUnit?.id || null,
        unitName: selectedUnit?.unit_name || 'General Study',
        durationSec,
        completedAt: new Date().toISOString(),
      };
      logs.push(entry);
      if (logs.length > 500) logs.splice(0, logs.length - 500);
      await storage.saveRawData(TIMER_LOG_KEY, logs);
      await loadTodayStats();
    } catch {
      // silent
    }
  };

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            handleTimerComplete();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running]);

  const handleTimerComplete = () => {
    setRunning(false);
    Vibration.vibrate([400, 200, 400]);

    if (mode === 'work') {
      setTotalFocusSec((s) => s + WORK_DURATION);
      logSession(WORK_DURATION);

      if (round % ROUNDS_BEFORE_LONG_BREAK === 0) {
        setMode('longBreak');
        setSecondsLeft(LONG_BREAK);
      } else {
        setMode('break');
        setSecondsLeft(SHORT_BREAK);
      }
    } else {
      setMode('work');
      setSecondsLeft(WORK_DURATION);
      setRound((r) => r + 1);
    }
  };

  const handleStartPause = () => {
    if (secondsLeft === 0) {
      setMode('work');
      setSecondsLeft(WORK_DURATION);
      setRound(1);
      setRunning(true);
    } else {
      setRunning((r) => !r);
    }
  };

  const handleReset = () => {
    setRunning(false);
    setMode('work');
    setSecondsLeft(WORK_DURATION);
    setRound(1);
  };

  const handleSkip = () => {
    setRunning(false);
    if (mode === 'work') {
      if (round % ROUNDS_BEFORE_LONG_BREAK === 0) {
        setMode('longBreak');
        setSecondsLeft(LONG_BREAK);
      } else {
        setMode('break');
        setSecondsLeft(SHORT_BREAK);
      }
    } else {
      setMode('work');
      setSecondsLeft(WORK_DURATION);
      setRound((r) => r + 1);
    }
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const modeLabel = mode === 'work' ? 'FOCUS' : mode === 'break' ? 'SHORT BREAK' : 'LONG BREAK';
  const modeColor = mode === 'work' ? EM : BLUE;
  const progress = 1 - secondsLeft / (mode === 'work' ? WORK_DURATION : mode === 'break' ? SHORT_BREAK : LONG_BREAK);
  const timerSize = Math.min(width - 80, 260);

  return (
    <SafeAreaView style={s.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={s.gradient}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Study Timer</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent}>
          <Animated.View style={{ opacity: fadeAnim }}>
            {/* Today's stats */}
            <View style={s.statsRow}>
              <View style={s.statBox}>
                <Text style={s.statNum}>{completedRounds}</Text>
                <Text style={s.statLbl}>Rounds Today</Text>
              </View>
              <View style={s.statBox}>
                <Text style={s.statNum}>{todayFocusMin}</Text>
                <Text style={s.statLbl}>Min Focused</Text>
              </View>
              <View style={s.statBox}>
                <Text style={s.statNum}>{round}</Text>
                <Text style={s.statLbl}>Current Round</Text>
              </View>
            </View>

            {/* Unit selector */}
            <View style={s.section}>
              <Text style={s.sectionTitle}>STUDYING</Text>
              <TouchableOpacity
                style={s.unitSelector}
                onPress={() => {
                  if (units.length === 0) return;
                  const currentIndex = selectedUnit
                    ? units.findIndex((u) => u.id === selectedUnit.id)
                    : -1;
                  const nextIndex = (currentIndex + 1) % (units.length + 1);
                  setSelectedUnit(nextIndex === units.length ? null : units[nextIndex]);
                }}
              >
                <Ionicons name="book-outline" size={18} color={EM} />
                <Text style={s.unitSelectorText} numberOfLines={1}>
                  {selectedUnit ? `${selectedUnit.unit_code} — ${selectedUnit.unit_name}` : 'General Study'}
                </Text>
                {units.length > 0 && <Ionicons name="swap-horizontal" size={16} color="#6b7280" />}
              </TouchableOpacity>
            </View>

            {/* Timer circle */}
            <View style={s.timerWrap}>
              <View
                style={[
                  s.timerCircle,
                  {
                    width: timerSize,
                    height: timerSize,
                    borderRadius: timerSize / 2,
                    borderColor: `${modeColor}40`,
                  },
                ]}
              >
                <View
                  style={[
                    s.timerProgress,
                    {
                      width: timerSize * progress,
                      height: timerSize * progress,
                      borderRadius: (timerSize * progress) / 2,
                      backgroundColor: `${modeColor}15`,
                    },
                  ]}
                />
                <View style={s.timerInner}>
                  <Text style={[s.timerMode, { color: modeColor }]}>{modeLabel}</Text>
                  <Text style={s.timerText}>{formatTime(secondsLeft)}</Text>
                  <Text style={s.timerHint}>
                    {running ? 'Stay focused!' : secondsLeft === 0 ? 'Ready to start?' : 'Paused'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Controls */}
            <View style={s.controls}>
              <TouchableOpacity style={s.ctrlBtnSecondary} onPress={handleReset}>
                <Ionicons name="refresh-outline" size={20} color="#9ca3af" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.ctrlBtnPrimary, { backgroundColor: modeColor }]}
                onPress={handleStartPause}
                activeOpacity={0.8}
              >
                <Ionicons name={running ? 'pause' : 'play'} size={28} color="#000" />
              </TouchableOpacity>

              <TouchableOpacity style={s.ctrlBtnSecondary} onPress={handleSkip}>
                <Ionicons name="play-skip-forward-outline" size={20} color="#9ca3af" />
              </TouchableOpacity>
            </View>

            {/* Round indicators */}
            <View style={s.roundDots}>
              {Array.from({ length: ROUNDS_BEFORE_LONG_BREAK }).map((_, i) => (
                <View
                  key={i}
                  style={[
                    s.roundDot,
                    {
                      backgroundColor:
                        (round - 1) % ROUNDS_BEFORE_LONG_BREAK === i && mode === 'work'
                          ? modeColor
                          : (round - 1) % ROUNDS_BEFORE_LONG_BREAK > i
                          ? `${EM}80`
                          : 'rgba(255,255,255,0.1)',
                    },
                  ]}
                />
              ))}
            </View>

            {/* Session info */}
            {totalFocusSec > 0 && (
              <View style={s.sessionInfo}>
                <Text style={s.sessionInfoText}>
                  Total focus time: {Math.floor(totalFocusSec / 60)} min
                </Text>
              </View>
            )}
          </Animated.View>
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
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  statNum: { color: '#fff', fontSize: 20, fontWeight: '800' },
  statLbl: { color: '#6b7280', fontSize: 10, fontWeight: '600', marginTop: 2, textAlign: 'center' },
  section: { marginTop: 20 },
  sectionTitle: {
    color: '#6b7280',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 8,
    marginLeft: 4,
  },
  unitSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  unitSelectorText: { color: '#fff', fontSize: 14, fontWeight: '600', flex: 1 },
  timerWrap: { alignItems: 'center', marginTop: 30, marginBottom: 30 },
  timerCircle: {
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerProgress: {
    position: 'absolute',
  },
  timerInner: { alignItems: 'center' },
  timerMode: { fontSize: 12, fontWeight: '700', letterSpacing: 2, marginBottom: 8 },
  timerText: { color: '#fff', fontSize: 48, fontWeight: '300', fontVariant: ['tabular-nums'] },
  timerHint: { color: '#6b7280', fontSize: 12, marginTop: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  ctrlBtnPrimary: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnSecondary: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundDots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 20 },
  roundDot: { width: 10, height: 10, borderRadius: 5 },
  sessionInfo: { alignItems: 'center', marginTop: 16 },
  sessionInfoText: { color: '#6b7280', fontSize: 12 },
});
import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import { storage } from '@/lib/storage';
import { StudyTimerService } from '@/lib/study-timer-service';
import { playAlarm, stopAlarm, initAudio } from '@/lib/alarm-sound';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Vibration,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/contexts/theme-context';

const { width } = Dimensions.get('window');
const EM = '#14B8A6';
const RED = '#ef4444';
const BLUE = '#3b82f6';

const DEFAULT_DURATIONS = { work: 25 * 60, break: 5 * 60, longBreak: 15 * 60 };
const DURATIONS_KEY = '@semestra_timer_lengths_v1';
const FOCUS_PRESETS = [15, 25, 45, 60, 90];
const BREAK_PRESETS = [5, 10, 15, 20];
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
  const { palette, isDark } = useTheme();

  const [units, setUnits] = useState<UnitInfo[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<UnitInfo | null>(null);
  const [mode, setMode] = useState<TimerMode>('work');
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_DURATIONS.work);
  const [durations, setDurations] = useState(DEFAULT_DURATIONS);
  const [running, setRunning] = useState(false);
  const [round, setRound] = useState(1);
  const [totalFocusSec, setTotalFocusSec] = useState(0);
  const [completedRounds, setCompletedRounds] = useState(0);
  const [todayFocusMin, setTodayFocusMin] = useState(0);
  const [alarmPlaying, setAlarmPlaying] = useState(false);
  // Phase that just finished. Captured BEFORE advance*() flips `mode`, otherwise
  // the banner describes the upcoming phase instead of the completed one.
  const [completedMode, setCompletedMode] = useState<TimerMode>('work');

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fadeAnim = React.useRef(new Animated.Value(0)).current;
  // Oct 10: deadline-driven countdown — endsAt is truth, the interval only
  // repaints. Backgrounding/locking the phone can't drift it; the OS alarm
  // (see StudyTimerService) fires even with the app killed.
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const endsAtRef = useRef<number | null>(null);
  const modeRef = useRef<TimerMode>(mode);
  const roundRef = useRef(round);
  const selectedUnitRef = useRef<UnitInfo | null>(null);
  const durationsRef = useRef<Record<TimerMode, number>>(DEFAULT_DURATIONS);  const completedForEndsAt = useRef<number | null>(null);
  // The 1000ms interval and AppState listener are mounted once ([] deps), so
  // they capture render-0 closures. Route completion through a ref so they
  // always invoke the CURRENT handler (unit, round, mode all read live).
  const completeRef = useRef<() => void>(() => {});
  const unitNameRef = useRef<string>('General Study');
  endsAtRef.current = endsAt;
  modeRef.current = mode;
  roundRef.current = round;
  selectedUnitRef.current = selectedUnit;
  unitNameRef.current = selectedUnit?.unit_name || 'General Study';

  durationsRef.current = durations;

  useEffect(() => {
    storage.getRawData<Record<TimerMode, number>>(DURATIONS_KEY).then((saved) => {
      if (saved && saved.work > 0 && saved.break > 0) {
        const workM = Math.min(180, Math.max(1, Math.round(saved.work / 60)));
        const breakM = Math.min(60, Math.max(1, Math.round(saved.break / 60)));
        const clean = { work: workM * 60, break: breakM * 60, longBreak: breakM * 3 * 60 };
        setDurations(clean);
        setSecondsLeft((s) => s);
      }
    }).catch(() => {});
    loadUnits();
    loadTodayStats();
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    // Reconcile a timer that outlived the screen (background, lock, kill).
    StudyTimerService.read().then(async (stored) => {
      if (!stored) return;
      const left = StudyTimerService.remainingSec(stored.endsAt);
      if (left > 2) {
        setMode(stored.mode);
        setRound(stored.round);
        setEndsAt(stored.endsAt);
        setSecondsLeft(left);
        setRunning(true);
        completedForEndsAt.current = null;
        if (stored.unitId) {
          // Restore attribution directly — no need to wait on the units list.
          setSelectedUnit({ id: stored.unitId, unit_code: '', unit_name: stored.unitName });
        }
        // Re-arm the OS alarm + persistence. (This used to cancel() here,
        // which killed the background alarm and wiped state on every reopen.)
        await StudyTimerService.rearm(stored).catch(() => {});
        return;
      }
      if (stored.mode === 'work') {
        // Finished while away: the alarm fired, credit the session — to the
        // unit it actually belonged to (was logging "General Study").
        logSession(stored.durationSec, stored.unitId, stored.unitName);
        setTotalFocusSec((s) => s + stored.durationSec);
        advanceAfterWork(stored.round);
      } else {
        advanceAfterBreak(stored.round);
      }
      // Stale deadline cleared only now that the expiry is handled.
      await StudyTimerService.cancel().catch(() => {});
    }).catch(() => {});
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      stopAlarm();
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

  const logSession = async (durationSec: number, unitIdOverride?: string | null, unitNameOverride?: string) => {
    try {
      const logs = (await storage.getRawData<TimerLog[]>(TIMER_LOG_KEY)) ?? [];
      // Explicit args win (restore-after-expiry path); otherwise read the live
      // selection via ref — the completion handler runs from a render-0
      // closure, so capturing `selectedUnit` directly always logged "General Study".
      const unitId = unitIdOverride !== undefined ? unitIdOverride : selectedUnitRef.current?.id || null;
      const unitName =
        unitNameOverride ?? selectedUnitRef.current?.unit_name ?? 'General Study';
      const entry: TimerLog = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        unitId,
        unitName,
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

  // Repaint loop: recompute from the deadline every second. Completion fires
  // once per deadline (guarded) even if the tick was throttled in background.
  useEffect(() => {
    intervalRef.current = setInterval(() => {
      const ea = endsAtRef.current;
      if (ea == null) return;
      const left = StudyTimerService.remainingSec(ea);
      setSecondsLeft(left);
      if (left > 0) {
        StudyTimerService.updateSticky(left, durationsRef.current[modeRef.current], modeRef.current, unitNameRef.current).catch(() => {});
      }
      if (left <= 0 && completedForEndsAt.current !== ea) {
        completedForEndsAt.current = ea;
        completeRef.current();
      }
    }, 1000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        const ea = endsAtRef.current;
        if (ea != null) {
          const left = StudyTimerService.remainingSec(ea);
          setSecondsLeft(left);
          if (left <= 0 && completedForEndsAt.current !== ea) {
            completedForEndsAt.current = ea;
            completeRef.current();
          }
        }
      }
    });
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      sub.remove();
    };
  }, []);

  const advanceAfterWork = (roundNum?: number) => {
    const r = roundNum ?? roundRef.current;
    if (r % ROUNDS_BEFORE_LONG_BREAK === 0) {
      setMode('longBreak');
      setSecondsLeft(durations.longBreak);
    } else {
      setMode('break');
      setSecondsLeft(durations.break);
    }
  };

  const advanceAfterBreak = (roundNum?: number) => {
    setMode('work');
    setSecondsLeft(durations.work);
    setRound((roundNum ?? roundRef.current) + 1);
  };

  const handleTimerComplete = () => {
    // Snapshot the finishing phase first — advance*() below changes `mode`.
    const finished = modeRef.current;
    // Kill the scheduled OS alarm first — handled in-app, no double alert.
    StudyTimerService.cancel().catch(() => {});
    setRunning(false);
    setEndsAt(null);
    setCompletedMode(finished);
    playAlarm();
    setAlarmPlaying(true);
    Vibration.vibrate([400, 200, 400]);

    if (finished === 'work') {
      const full = durationsRef.current.work;
      setTotalFocusSec((s) => s + full);
      logSession(full);
      advanceAfterWork();
    } else {
      advanceAfterBreak();
    }
  };
  completeRef.current = handleTimerComplete;

  const dismissAlarm = () => {
    stopAlarm();
    setAlarmPlaying(false);
  };

  const handleStartPause = async () => {
    dismissAlarm();
    if (endsAtRef.current != null && running) {
      // Pause: freeze remaining, drop the OS alarm + sticky note.
      const left = await StudyTimerService.pause(endsAtRef.current);
      setSecondsLeft(left);
      setEndsAt(null);
      setRunning(false);
      return;
    }
    const full = durations[modeRef.current];
    const fresh = secondsLeft === 0;
    const useSecs = fresh ? durations.work : secondsLeft > 0 && secondsLeft < full ? secondsLeft : full;
    const useMode = fresh ? 'work' : modeRef.current;
    if (fresh) {
      setMode('work');
      setRound(1);
    }
    initAudio();
    const state = await StudyTimerService.start({
      durationSec: useSecs,
      mode: useMode,
      round,
      unitId: selectedUnit?.id || null,
      unitName: selectedUnit?.unit_name || 'General Study',
    });
    completedForEndsAt.current = null;
    setEndsAt(state.endsAt);
    setSecondsLeft(useSecs);
    setRunning(true);
  };

  const handleReset = () => {
    dismissAlarm();
    StudyTimerService.cancel().catch(() => {});
    setRunning(false);
    setEndsAt(null);
    setMode('work');
    setSecondsLeft(durations.work);
    setRound(1);
  };

  const changeLength = (kind: 'work' | 'break', secs: number) => {
    // Long break is always 3x the short break (classic ratio, default 15 = 3x5).
    const next = kind === 'work'
      ? { ...durations, work: secs }
      : { ...durations, break: secs, longBreak: secs * 3 };
    setDurations(next);
    storage.saveRawData(DURATIONS_KEY, next).catch(() => {});
    // Idle timer jumps straight to the new length; a running one picks it up next phase.
    if (!running && ((kind === 'work' && mode === 'work') || (kind === 'break' && mode !== 'work'))) {
      setSecondsLeft(secs);
    }
  };

  const handleSkip = () => {
    dismissAlarm();
    StudyTimerService.cancel().catch(() => {});
    setRunning(false);
    setEndsAt(null);
    if (mode === 'work') {
      if (round % ROUNDS_BEFORE_LONG_BREAK === 0) {
        setMode('longBreak');
        setSecondsLeft(durations.longBreak);
      } else {
        setMode('break');
        setSecondsLeft(durations.break);
      }
    } else {
      setMode('work');
      setSecondsLeft(durations.work);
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
  const progress = 1 - secondsLeft / (mode === 'work' ? durations.work : mode === 'break' ? durations.break : durations.longBreak);
  const timerSize = Math.min(width - 80, 260);

  return (
    <SafeAreaView style={[s.container, { backgroundColor: palette.bg }]}>
      <LinearGradient colors={isDark ? ['#0B1413', '#071210', '#0B1413'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }} style={[s.backBtn, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Ionicons name="chevron-back" size={22} color={palette.text} />
          </TouchableOpacity>
          <Text style={[s.headerTitle, { color: palette.text }]}>Study Timer</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent}>
          <Animated.View style={{ opacity: fadeAnim }}>
            {/* Today's stats */}
            <View style={s.statsRow}>
              <View style={[s.statBox, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <Text style={[s.statNum, { color: palette.text }]}>{completedRounds}</Text>
                <Text style={[s.statLbl, { color: palette.muted }]}>Rounds Today</Text>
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

            {/* Alarm banner */}
            {alarmPlaying && (
              <TouchableOpacity style={s.alarmBanner} onPress={dismissAlarm} activeOpacity={0.8}>
                <Ionicons name="alarm" size={24} color="#FFFFFF" />
                <View style={s.alarmTextWrap}>
                  <Text style={[s.alarmTitle, { color: '#FFFFFF' }]}>
                    {completedMode === 'work' ? 'Focus session complete!' : 'Break over!'}
                  </Text>
                  <Text style={[s.alarmSub, { color: 'rgba(255,255,255,0.85)' }]}>Tap to dismiss</Text>
                </View>
                <Ionicons name="close-circle" size={28} color="#FFFFFF" />
              </TouchableOpacity>
            )}

            {/* Unit selector */}
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: palette.muted }]}>STUDYING</Text>
              <TouchableOpacity
                style={[s.unitSelector, { backgroundColor: palette.card, borderColor: palette.border }]}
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
                <Text style={[s.unitSelectorText, { color: palette.text }]} numberOfLines={1}>
                  {selectedUnit ? `${selectedUnit.unit_code} — ${selectedUnit.unit_name}` : 'General Study'}
                </Text>
                {units.length > 0 && <Ionicons name="swap-horizontal" size={16} color={palette.muted} />}
              </TouchableOpacity>
            </View>

            {/* Session lengths — yours, not forced 25/5. Applies now when idle, next phase when running. */}
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: palette.muted }]}>SESSION LENGTH</Text>
              <Text style={[s.lengthLabel, { color: palette.muted }]}>Focus</Text>
              <View style={s.chipRow}>
                {FOCUS_PRESETS.map((m) => {
                  const active = durations.work === m * 60;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[s.chip, { backgroundColor: palette.card, borderColor: palette.border }, active && s.chipActive]}
                      onPress={() => changeLength('work', m * 60)}
                      activeOpacity={0.8}
                    >
                      <Text style={[s.chipText, { color: palette.muted }, active && s.chipTextActive]}>{m}m</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[s.lengthLabel, { color: palette.muted, marginTop: 8 }]}>Break</Text>
              <View style={s.chipRow}>
                {BREAK_PRESETS.map((m) => {
                  const active = durations.break === m * 60;
                  return (
                    <TouchableOpacity
                    key={m}
                    style={[s.chip, { backgroundColor: palette.card, borderColor: palette.border }, active && s.chipActive]}
                      onPress={() => changeLength('break', m * 60)}
                      activeOpacity={0.8}
                    >
                      <Text style={[s.chipText, { color: palette.muted }, active && s.chipTextActive]}>{m}m</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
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
                  <Text style={[s.timerText, { color: palette.text }]}>{formatTime(secondsLeft)}</Text>
                  <Text style={[s.timerHint, { color: palette.muted }]}>
                    {running ? 'Stay focused!' : secondsLeft === 0 ? 'Ready to start?' : 'Paused'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Controls */}
            <View style={s.controls}>
              <TouchableOpacity style={[s.ctrlBtnSecondary, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={handleReset}>
                <Ionicons name="refresh-outline" size={20} color={palette.muted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.ctrlBtnPrimary, { backgroundColor: modeColor }]}
                onPress={handleStartPause}
                activeOpacity={0.8}
              >
                <Ionicons name={running ? 'pause' : 'play'} size={28} color="#FFFFFF" />
              </TouchableOpacity>

              <TouchableOpacity style={s.ctrlBtnSecondary} onPress={handleSkip}>
                <Ionicons name="play-skip-forward-outline" size={20} color={palette.muted} />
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
                          : palette.border,
                    },
                  ]}
                />
              ))}
            </View>

            {/* Session info */}
            {totalFocusSec > 0 && (
              <View style={s.sessionInfo}>
                <Text style={[s.sessionInfoText, { color: palette.muted }]}>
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
  container: { flex: 1, backgroundColor: '#FFFFFF' },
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
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#11181C', fontSize: 17, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statBox: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  statNum: { color: '#11181C', fontSize: 20, fontWeight: '800' },
  statLbl: { color: '#4B5563', fontSize: 10, fontWeight: '600', marginTop: 2, textAlign: 'center' },
  section: { marginTop: 20 },
  sectionTitle: {
    color: '#4B5563',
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
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  unitSelectorText: { color: '#11181C', fontSize: 14, fontWeight: '600', flex: 1 },
  lengthLabel: { color: '#4B5563', fontSize: 12, fontWeight: '700', marginLeft: 4, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#F9FAFB',
    borderRadius: 999, paddingVertical: 9, paddingHorizontal: 16,
  },
  chipActive: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  chipText: { color: '#4B5563', fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#FFFFFF' },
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
  timerText: { color: '#11181C', fontSize: 48, fontWeight: '300', fontVariant: ['tabular-nums'] },
  timerHint: { color: '#4B5563', fontSize: 12, marginTop: 8 },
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
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundDots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 20 },
  roundDot: { width: 10, height: 10, borderRadius: 5 },
  sessionInfo: { alignItems: 'center', marginTop: 16 },
  sessionInfoText: { color: '#4B5563', fontSize: 12 },
  alarmBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderRadius: 16,
    backgroundColor: '#ef4444',
    marginTop: 12,
  },
  alarmTextWrap: { flex: 1 },
  alarmTitle: { color: '#11181C', fontSize: 16, fontWeight: '800' },
  alarmSub: { color: '#4B5563', fontSize: 12, marginTop: 2 },
});
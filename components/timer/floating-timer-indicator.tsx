import { StudyTimerService, type PersistedTimer } from '@/lib/study-timer-service';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

const EM = '#10b981';
const BLUE = '#3b82f6';
const RED = '#ef4444';

const WORK_DURATION = 25 * 60;
const SHORT_BREAK = 5 * 60;
const LONG_BREAK = 15 * 60;

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function durationFor(mode: string): number {
  if (mode === 'break') return SHORT_BREAK;
  if (mode === 'longBreak') return LONG_BREAK;
  return WORK_DURATION;
}

export function FloatingTimerIndicator() {
  const router = useRouter();
  const [timer, setTimer] = useState<PersistedTimer | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [visible, setVisible] = useState(false);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let mounted = true;

    const check = async () => {
      const stored = await StudyTimerService.read();
      if (!mounted) return;
      if (!stored) {
        setVisible(false);
        setTimer(null);
        return;
      }
      const left = StudyTimerService.remainingSec(stored.endsAt);
      if (left <= 0) {
        setVisible(false);
        setTimer(null);
        StudyTimerService.cancel().catch(() => {});
        return;
      }
      setTimer(stored);
      setSecondsLeft(left);
      setVisible(true);
    };

    check();

    intervalRef.current = setInterval(check, 1000);

    return () => {
      mounted = false;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  useEffect(() => {
    Animated.timing(slideAnim, {
      toValue: visible ? 1 : 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [visible]);

  if (!visible || !timer) return null;

  const isWork = timer.mode === 'work';
  const color = isWork ? EM : BLUE;
  const total = timer.durationSec || durationFor(timer.mode);
  const progress = total > 0 ? 1 - secondsLeft / total : 0;
  const modeLabel = isWork ? 'Focus' : timer.mode === 'break' ? 'Break' : 'Long Break';

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.container,
        {
          transform: [
            {
              translateY: slideAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [100, 0],
              }),
            },
          ],
          opacity: slideAnim,
        },
      ]}
    >
      <Pressable
        style={styles.pill}
        onPress={() => router.push('/study-timer')}
        android_ripple={{ color: 'rgba(255,255,255,0.08)', radius: 200 }}
      >
        <View style={[styles.iconWrap, { backgroundColor: `${color}22` }]}>
          <Ionicons name={isWork ? 'timer-outline' : 'cafe-outline'} size={18} color={color} />
        </View>

        <View style={styles.info}>
          <View style={styles.topRow}>
            <Text style={styles.modeLabel}>{modeLabel}</Text>
            <Text style={[styles.timeText, { color }]}>{formatTime(secondsLeft)}</Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.max(0, progress * 100))}%`,
                  backgroundColor: color,
                },
              ]}
            />
          </View>
        </View>

        <Ionicons name="chevron-forward" size={16} color="#6b7280" />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: Platform.OS === 'web' ? 20 : 88,
    left: 16,
    right: 16,
    zIndex: 9990,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(18,18,18,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    width: '100%',
    maxWidth: 420,
    ...Platform.select({
      web: { boxShadow: '0 4px 20px rgba(0,0,0,0.5)' },
      default: { elevation: 8 },
    }),
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    gap: 5,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modeLabel: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  timeText: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
});
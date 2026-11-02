import { useEffect, useMemo, useRef } from 'react';
import { Animated, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import type { SessionAward } from '@/lib/gamification';

/**
 * Full-screen session celebration — replaces the plain "Session Complete!"
 * alert. Shows XP earned, combo, accuracy, and the level bar (with a level-up
 * banner when you crossed a level). Hand-rolled confetti — no new deps.
 */

interface SessionCelebrationProps {
  visible: boolean;
  award: SessionAward | null;
  correct: number;
  total: number;
  sessionCombo: number;
  onStudyAgain: () => void;
  onDone: () => void;
}

const CONFETTI_COLORS = ['#10b981', '#fbbf24', '#3b82f6', '#f472b6', '#a78bfa'];

function ConfettiPiece({ index }: { index: number }) {
  const fall = useRef(new Animated.Value(0)).current;
  const seed = useMemo(() => Math.random(), [index]);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(fall, {
        toValue: 1,
        duration: 2200 + seed * 1200,
        delay: index * 90,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, []);

  const left = 4 + ((seed * 96) % 92);
  const size = 6 + ((seed * 7) % 6);
  const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: `${left}%`,
        top: -12,
        width: size,
        height: size * 1.6,
        borderRadius: 2,
        backgroundColor: color,
        opacity: fall.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
        transform: [
          {
            translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [0, 520] }),
          },
          {
            rotate: fall.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', `${360 + seed * 360}deg`],
            }),
          },
        ],
      }}
    />
  );
}

export function SessionCelebration({
  visible,
  award,
  correct,
  total,
  sessionCombo,
  onStudyAgain,
  onDone,
}: SessionCelebrationProps) {
  const scale = useRef(new Animated.Value(0.85)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const levelBar = useRef(new Animated.Value(0)).current;

  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const headline =
    pct >= 80 ? 'You absolutely crushed it!' : pct >= 50 ? 'Solid work, keep it up!' : 'Keep grinding — you\u2019ve got this!';
  const subline =
    pct >= 80
      ? 'Your brain is basically a library at this point.'
      : pct >= 50
        ? 'More reps and you\u2019ll be unstoppable.'
        : 'Every session gets you closer to the top.';

  useEffect(() => {
    if (!visible) return;
    scale.setValue(0.85);
    opacity.setValue(0);
    levelBar.setValue(award?.progress ?? 0);
    Animated.spring(scale, { toValue: 1, friction: 5, useNativeDriver: true }).start();
    Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    Animated.timing(levelBar, {
      toValue: award?.progress ?? 0,
      duration: 900,
      delay: 350,
      useNativeDriver: false,
    }).start();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [visible]);

  if (!visible || !award) return null;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onDone}>
      <View style={styles.overlay}>
      {/* confetti */}
      <View style={styles.confettiLayer}>
        {Array.from({ length: 14 }).map((_, i) => (
          <ConfettiPiece key={i} index={i} />
        ))}
      </View>

      <Animated.View style={[styles.sheet, { opacity, transform: [{ scale }] }]}>
        <View style={styles.handle} />

        <View style={styles.starWrap}>
          <LinearGradient
            colors={award.leveledUp ? ['#fbbf24', '#f59e0b'] : ['#10b981', '#059669']}
            style={styles.starGrad}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Text style={styles.starEmoji}>{award.leveledUp ? '\u{1F3C6}' : '\u2B50}'}</Text>
          </LinearGradient>
        </View>

        <Text style={styles.headline}>{headline}</Text>
        <Text style={styles.subline}>{subline}</Text>

        {/* XP earned — the big number */}
        <Text style={styles.xpBig}>+{award.xpEarned} XP</Text>

        {/* Level progress */}
        {award.leveledUp && (
          <View style={styles.levelUpBanner}>
            <Text style={styles.levelUpText}>{`LEVEL UP! Now Level ${award.level} 🎉`}</Text>
          </View>
        )}
        <View style={styles.levelRow}>
          <Text style={styles.levelLabel}>Lv {award.level}</Text>
          <View style={styles.levelTrack}>
            <Animated.View
              style={[
                styles.levelFill,
                {
                  width: levelBar.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>
          <Text style={styles.levelLabel}>{award.xpToNextLevel} XP to next</Text>
        </View>

        {/* Stat row */}
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={[styles.statNum, { color: '#059669' }]}>{correct}</Text>
            <Text style={styles.statLabel}>Got it</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={[styles.statNum, { color: '#f87171' }]}>{total - correct}</Text>
            <Text style={styles.statLabel}>Forgot</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={[styles.statNum, { color: '#fbbf24' }]}>{pct}%</Text>
            <Text style={styles.statLabel}>Score</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={[styles.statNum, { color: '#f472b6' }]}>
              {sessionCombo > 0 ? `${sessionCombo}` : '—'}
            </Text>
            <Text style={styles.statLabel}>Best combo</Text>
          </View>
        </View>

        {award.newBestCombo && <Text style={styles.newBest}>New best combo! 🔥</Text>}

        {/* Actions */}
        <TouchableOpacity style={styles.againBtn} onPress={onStudyAgain} activeOpacity={0.85}>
          <LinearGradient
            colors={['#10b981', '#059669']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.againGrad}
          >
            <Text style={styles.againText}>Study Again</Text>
          </LinearGradient>
        </TouchableOpacity>
        <TouchableOpacity style={styles.doneBtn} onPress={onDone} activeOpacity={0.8}>
          <Text style={styles.doneText}>Done</Text>
        </TouchableOpacity>
      </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 50,
  },
  confettiLayer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  sheet: {
    width: '88%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 22,
    paddingBottom: 24,
    paddingTop: 12,
    alignItems: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
    marginBottom: 14,
    alignSelf: 'center',
  },
  starWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    overflow: 'hidden',
    marginBottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starGrad: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  starEmoji: { fontSize: 36 },
  headline: { color: '#11181C', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  subline: { color: '#4B5563', fontSize: 13, textAlign: 'center', marginTop: 4 },
  xpBig: {
    color: '#fbbf24',
    fontSize: 34,
    fontWeight: '900',
    marginTop: 14,
    textShadowColor: 'rgba(251,191,36,0.35)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  },
  levelUpBanner: {
    backgroundColor: 'rgba(251,191,36,0.12)',
    borderColor: 'rgba(251,191,36,0.45)',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginTop: 10,
  },
  levelUpText: { color: '#fbbf24', fontWeight: '900', fontSize: 13 },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    width: '100%',
  },
  levelLabel: { color: '#4B5563', fontSize: 11, fontWeight: '700', width: 64 },
  levelTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  levelFill: { height: '100%', borderRadius: 4, backgroundColor: '#10b981' },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    width: '100%',
    justifyContent: 'space-around',
  },
  stat: { alignItems: 'center', flex: 1 },
  statDivider: { width: 1, height: 28, backgroundColor: '#FFFFFF' },
  statNum: { fontSize: 20, fontWeight: '900' },
  statLabel: { color: '#4B5563', fontSize: 10, fontWeight: '700', marginTop: 2 },
  newBest: { color: '#f472b6', fontSize: 12, fontWeight: '800', marginTop: 10 },
  againBtn: { width: '100%', marginTop: 20, borderRadius: 14, overflow: 'hidden' },
  againGrad: { paddingVertical: 14, alignItems: 'center' },
  againText: { color: '#11181C', fontSize: 15, fontWeight: '900' },
  doneBtn: { paddingVertical: 12, marginTop: 4 },
  doneText: { color: '#4B5563', fontSize: 14, fontWeight: '700' },
});

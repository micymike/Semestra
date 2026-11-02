import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GoalTrackerService, DailyStudyRecord, StreakState } from '@/lib/goal-tracker-service';
import { IconSymbol } from '@/components/ui/icon-symbol';

export function StreakDisplay({ compact = false }: { compact?: boolean }) {
  const [streak, setStreak] = useState<StreakState | null>(null);
  const [today, setToday] = useState<DailyStudyRecord | null>(null);
  const [config, setConfig] = useState<{ cardsPerDay: number; enabled: boolean } | null>(null);

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    const s = await GoalTrackerService.getStreakState();
    const t = await GoalTrackerService.getTodayRecord();
    const c = await GoalTrackerService.getConfig();
    setStreak(s);
    setToday(t);
    setConfig({ cardsPerDay: c.cardsPerDay, enabled: c.enabled });
  };

  if (!streak || !today || !config || !config.enabled) return null;

  const cardProgress = Math.min(today.cardsStudied / config.cardsPerDay, 1);
  const goalMet = today.goalMet;
  const streakColor = GoalTrackerService.getStreakColor(streak.currentStreak);
  const fireCount = streak.currentStreak >= 30 ? 4 : streak.currentStreak >= 14 ? 3 : streak.currentStreak >= 7 ? 2 : streak.currentStreak >= 1 ? 1 : 0;

  if (compact) {
    return (
      <View style={styles.compactRow}>
        <Text style={styles.compactFire}>{'🔥'.repeat(fireCount) || '💧'}</Text>
        <Text style={[styles.compactStreak, { color: streakColor }]}>{streak.currentStreak}</Text>
        <Text style={styles.compactGoal}>
          {today.cardsStudied}/{config.cardsPerDay}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.streakRow}>
        <View style={styles.streakBadge}>
          <Text style={styles.fireEmoji}>{'🔥'.repeat(fireCount) || '💧'}</Text>
          <Text style={[styles.streakNum, { color: streakColor }]}>{streak.currentStreak}</Text>
          <Text style={styles.streakLabel}>day streak</Text>
        </View>
        {streak.streakFreezesRemaining > 0 && (
          <View style={styles.freezeBadge}>
            <Text style={styles.freezeIcon}>❄️</Text>
            <Text style={styles.freezeNum}>{streak.streakFreezesRemaining}</Text>
          </View>
        )}
      </View>

      <View style={styles.progressContainer}>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${cardProgress * 100}%`,
                backgroundColor: goalMet ? '#fbbf24' : '#10b981',
              },
            ]}
          />
        </View>
        <Text style={styles.progressLabel}>
          {goalMet ? '✅ Goal met!' : `${today.cardsStudied}/${config.cardsPerDay} cards today`}
        </Text>
      </View>

      {streak.longestStreak > streak.currentStreak && (
        <Text style={styles.bestStreak}>Best: {streak.longestStreak} days</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    marginBottom: 8,
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fireEmoji: { fontSize: 16 },
  streakNum: { fontSize: 20, fontWeight: '900' },
  streakLabel: { fontSize: 11, color: '#4B5563', fontWeight: '600' },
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
  freezeNum: { fontSize: 11, color: '#3b82f6', fontWeight: '700' },
  progressContainer: { gap: 6 },
  progressTrack: {
    height: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  progressLabel: { fontSize: 11, color: '#4B5563', fontWeight: '600' },
  bestStreak: { fontSize: 10, color: '#4B5563', marginTop: 6, fontWeight: '500' },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compactFire: { fontSize: 12 },
  compactStreak: { fontSize: 13, fontWeight: '800' },
  compactGoal: { fontSize: 10, color: '#4B5563', fontWeight: '600' },
});
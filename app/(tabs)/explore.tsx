import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ActivityItem, Card, colors, ScreenWrapper, SectionHeader, spacing, StatsCard, typography } from '@/components/ui';
import { IconSymbol } from '@/components/ui/icon-symbol';

const stats = [
  { number: '8', label: 'New\nCourses', icon: '◈' },
  { number: '24', label: 'Study\nGroups', icon: '◉' },
  { number: '156', label: 'Resources\nAvailable', icon: '◇' },
];

const activities = [
  { title: 'New Computer Science course added', time: '2h ago', icon: '+' },
  { title: 'Study group meeting tomorrow', time: '5h ago', icon: '!' },
  { title: 'New research papers available', time: '1d ago', icon: '◉' },
];

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
  },
  header: {
    paddingTop: spacing.huge,
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  title: {
    ...typography.hero,
    marginBottom: spacing.lg,
  },
  subtitle: {
    ...typography.caption,
    marginBottom: spacing.xxxl,
  },
  statsSection: {
    marginBottom: spacing.xxxl,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  activitySection: {
    marginBottom: spacing.xl,
  },
  activityList: {
    gap: spacing.sm,
  },
  exploreSection: {
    marginBottom: spacing.xl,
  },
  exploreGrid: {
    gap: spacing.sm,
  },
  exploreCard: {
    padding: spacing.lg,
    alignItems: 'center',
  },
  exploreIcon: {
    fontSize: 40,
    color: colors.primary,
    marginBottom: spacing.md,
  },
  exploreTitle: {
    ...typography.subtitle,
    marginBottom: spacing.sm,
  },
  exploreDescription: {
    ...typography.caption,
    textAlign: 'center',
  },
});

export default function TabTwoScreen() {
  return (
    <ScreenWrapper>
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <SectionHeader title="EXPLORE" symbol="◉" />
          <Text style={styles.title}>Discover{'\n'}More.</Text>
          <Text style={styles.subtitle}>Expand your academic horizons</Text>
        </View>

        {/* Stats */}
        <View style={styles.statsSection}>
          <SectionHeader title="CAMPUS STATS" symbol="◈" />
          <View style={styles.statsGrid}>
            {stats.map((stat, i) => (
              <StatsCard key={i} number={stat.number} label={stat.label} icon={stat.icon} />
            ))}
          </View>
        </View>

        {/* Recent Activity */}
        <View style={styles.activitySection}>
          <SectionHeader title="RECENT ACTIVITY" symbol="◉" />
          <View style={styles.activityList}>
            {activities.map((item, i) => (
              <ActivityItem key={i} title={item.title} time={item.time} icon={item.icon} />
            ))}
          </View>
        </View>

        {/* Explore Categories */}
        <View style={styles.exploreSection}>
          <SectionHeader title="CATEGORIES" symbol="◇" />
          <View style={styles.exploreGrid}>
            <Card useGradient>
              <View style={styles.exploreCard}>
                <IconSymbol size={40} name="book.fill" color={colors.primary} />
                <Text style={styles.exploreTitle}>Courses</Text>
                <Text style={styles.exploreDescription}>Browse available courses</Text>
              </View>
            </Card>
            
            <Card useGradient>
              <View style={styles.exploreCard}>
                <IconSymbol size={40} name="person.2.fill" color={colors.primary} />
                <Text style={styles.exploreTitle}>Study Groups</Text>
                <Text style={styles.exploreDescription}>Join study communities</Text>
              </View>
            </Card>
            
            <Card useGradient>
              <View style={styles.exploreCard}>
                <IconSymbol size={40} name="doc.text.fill" color={colors.primary} />
                <Text style={styles.exploreTitle}>Resources</Text>
                <Text style={styles.exploreDescription}>Access learning materials</Text>
              </View>
            </Card>
          </View>
        </View>

        <View style={{ height: spacing.xxxl }} />
      </ScrollView>
    </ScreenWrapper>
  );
}

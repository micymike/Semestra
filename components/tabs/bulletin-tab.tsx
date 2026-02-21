import { IconSymbol } from '@/components/ui/icon-symbol';
import { colors, spacing, typography } from '@/constants/design-system-simple';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface BulletinItem {
  id: string;
  title: string;
  content: string;
  timestamp: string;
  priority: 'high' | 'medium' | 'low';
  category: string;
  courseYear: number;
  courseSemester: number;
  isArchived: boolean;
}

interface AcademicLevel {
  year: number;
  semester: number;
  status: 'current' | 'past';
}

const ArchivalSystem = {
  filterContentByLevel: (bulletins: BulletinItem[], currentLevel: AcademicLevel) => {
    const current = bulletins.filter((bulletin) => {
      if (currentLevel.status === 'current') {
        return bulletin.courseYear === currentLevel.year && bulletin.courseSemester === currentLevel.semester && !bulletin.isArchived;
      } else {
        return bulletin.courseYear < currentLevel.year || (bulletin.courseYear === currentLevel.year && bulletin.courseSemester < currentLevel.semester) || bulletin.isArchived;
      }
    });

    const archived = bulletins.filter((bulletin) => {
      if (currentLevel.status === 'current') {
        return bulletin.courseYear < currentLevel.year || (bulletin.courseYear === currentLevel.year && bulletin.courseSemester < currentLevel.semester) || bulletin.isArchived;
      } else {
        return bulletin.courseYear === currentLevel.year && bulletin.courseSemester === currentLevel.semester && !bulletin.isArchived;
      }
    });

    return { current, archived };
  },
};

export function BulletinTab() {
  const [refreshing, setRefreshing] = useState(false);
  const [currentLevel] = useState<AcademicLevel>({
    year: 2024,
    semester: 1,
    status: 'current',
  });

  // Mock data with archival information
  const allBulletins: BulletinItem[] = [
    {
      id: '1',
      title: 'Assignment 1 Due',
      content: 'Complete the calculus problems from Chapter 3',
      timestamp: '2 hours ago',
      priority: 'high',
      category: 'Assignment',
      courseYear: 2024,
      courseSemester: 1,
      isArchived: false,
    },
    {
      id: '2',
      title: 'Study Group Meeting',
      content: 'Join us for the programming study session',
      timestamp: '5 hours ago',
      priority: 'medium',
      category: 'Study Group',
      courseYear: 2024,
      courseSemester: 1,
      isArchived: false,
    },
    {
      id: '3',
      title: 'Old Assignment',
      content: 'This is from last semester',
      timestamp: '2 weeks ago',
      priority: 'low',
      category: 'Assignment',
      courseYear: 2023,
      courseSemester: 2,
      isArchived: true,
    },
  ];

  // Filter bulletins based on academic level
  const { current, archived } = ArchivalSystem.filterContentByLevel(allBulletins, currentLevel);

  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      setRefreshing(false);
    }, 2000);
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return colors.primary;
      case 'medium':
        return colors.textSecondary;
      case 'low':
        return colors.textDisabled;
      default:
        return colors.textDisabled;
    }
  };

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
    >
      <View style={styles.content}>
        {/* Header Stats */}
        <View style={styles.headerCard}>
          <View style={styles.rowBetweenCenter}>
            <View>
              <Text style={styles.headerTitle}>Active Bulletins</Text>
              <Text style={styles.mutedText}>{current.length} announcements</Text>
            </View>
            <View style={styles.accentPill}>
              <IconSymbol name="bell.fill" size={20} color={colors.textPrimary} />
            </View>
          </View>
        </View>

        {/* Bulletin Items */}
        {current.map((bulletin: BulletinItem) => (
          <View key={bulletin.id} style={styles.bulletinCard}>
            <View style={styles.rowBetweenStart}>
              <View style={styles.flex1}>
                <View style={styles.rowCenterGap}>
                  <View
                    style={[
                      styles.priorityDot,
                      {
                        backgroundColor: getPriorityColor(bulletin.priority),
                      },
                    ]}
                  />
                  <Text style={styles.categoryText}>
                    {bulletin.category}
                  </Text>
                </View>
                <Text style={styles.bulletinTitle}>
                  {bulletin.title}
                </Text>
                <Text style={styles.bulletinBody}>
                  {bulletin.content}
                </Text>
              </View>
            </View>
            <View style={styles.footerRow}>
              <Text style={styles.mutedTextSmall}>{bulletin.timestamp}</Text>
              <TouchableOpacity style={styles.readMoreButton}>
                <Text style={styles.readMoreText}>Read More</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {/* Empty State */}
        {current.length === 0 && (
          <View style={styles.emptyState}>
            <IconSymbol name="doc.text" size={48} color={colors.textDisabled} />
            <Text style={styles.emptyText}>
              No bulletins available at the moment.
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.xl,
  },
  flex1: {
    flex: 1,
  },
  accent: {
    color: colors.primary,
  },
  headerCard: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 12,
    padding: spacing.xl,
    marginBottom: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  rowBetweenCenter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowBetweenStart: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  rowCenterGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  headerTitle: {
    ...typography.title,
    color: colors.textPrimary,
  },
  mutedText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  mutedTextSmall: {
    ...typography.small,
    color: colors.textMuted,
  },
  accentPill: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    padding: spacing.sm,
  },
  bulletinCard: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 12,
    padding: spacing.xl,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  priorityDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  categoryText: {
    ...typography.micro,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  bulletinTitle: {
    ...typography.label,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  bulletinBody: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderDefault,
  },
  readMoreButton: {
    backgroundColor: colors.borderDefault,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
  },
  readMoreText: {
    ...typography.button,
    color: colors.primary,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
  },
  emptyText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});

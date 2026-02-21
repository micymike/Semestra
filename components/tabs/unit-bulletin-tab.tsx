import { IconSymbol } from '@/components/ui/icon-symbol';
import { colors, spacing, typography } from '@/constants/design-system-simple';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

interface Comment {
  id: string;
  author: string;
  content: string;
  timestamp: string;
  replies: Comment[];
}

interface Notification {
  id: string;
  title: string;
  content: string;
  timestamp: string;
  priority: 'high' | 'medium' | 'low';
  author: string;
  comments: Comment[];
}

export function UnitBulletinTab({ unitId }: { unitId: string }) {
  const [notifications, setNotifications] = useState<Notification[]>([
    {
      id: '1',
      title: 'Assignment 3 Due Date Extended',
      content: 'The deadline for Assignment 3 has been extended to next Friday.',
      timestamp: '2 hours ago',
      priority: 'high',
      author: 'Prof. Smith',
      comments: [
        {
          id: 'c1',
          author: 'John Doe',
          content: 'Thank you for the extension!',
          timestamp: '1 hour ago',
          replies: [],
        },
      ],
    },
  ]);
  const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);

  const toggleComments = (notificationId: string) => {
    setExpandedComments(prev => {
      const next = new Set(prev);
      next.has(notificationId) ? next.delete(notificationId) : next.add(notificationId);
      return next;
    });
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return '#ef4444';
      case 'medium': return '#f59e0b';
      case 'low': return '#22c55e';
      default: return '#6b7280';
    }
  };

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => setRefreshing(false)} tintColor={colors.primary} />}
    >
      <View style={styles.content}>
        {notifications.map((notification) => (
          <View key={notification.id} style={styles.notificationCard}>
            <View style={styles.notificationHeader}>
              <View style={[styles.priorityDot, { backgroundColor: getPriorityColor(notification.priority) }]} />
              <Text style={styles.notificationTitle}>{notification.title}</Text>
            </View>
            <Text style={styles.authorText}>By {notification.author} • {notification.timestamp}</Text>
            <Text style={styles.notificationContent}>{notification.content}</Text>
            
            <TouchableOpacity style={styles.commentsToggle} onPress={() => toggleComments(notification.id)}>
              <IconSymbol name="bubble.left" size={16} color={colors.textSecondary} />
              <Text style={styles.commentsCount}>{notification.comments.length} comments</Text>
            </TouchableOpacity>

            {expandedComments.has(notification.id) && (
              <View style={styles.commentsSection}>
                {notification.comments.map((comment) => (
                  <View key={comment.id} style={styles.commentCard}>
                    <Text style={styles.commentAuthor}>{comment.author}</Text>
                    <Text style={styles.commentContent}>{comment.content}</Text>
                    <Text style={styles.commentTime}>{comment.timestamp}</Text>
                  </View>
                ))}
                <TextInput
                  style={styles.commentInput}
                  placeholder="Add a comment..."
                  placeholderTextColor={colors.textDisabled}
                />
              </View>
            )}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl },
  notificationCard: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 12,
    padding: spacing.xl,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  notificationHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  priorityDot: { width: 8, height: 8, borderRadius: 4, marginRight: spacing.sm },
  notificationTitle: { ...typography.label, color: colors.textPrimary, flex: 1 },
  authorText: { ...typography.small, color: colors.textMuted, marginBottom: spacing.sm },
  notificationContent: { ...typography.caption, color: colors.textSecondary, lineHeight: 20, marginBottom: spacing.md },
  commentsToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  commentsCount: { ...typography.small, color: colors.textSecondary },
  commentsSection: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.borderDefault },
  commentCard: { backgroundColor: colors.background, borderRadius: 8, padding: spacing.md, marginBottom: spacing.sm },
  commentAuthor: { ...typography.small, color: colors.textPrimary, fontWeight: '600', marginBottom: 4 },
  commentContent: { ...typography.caption, color: colors.textSecondary, marginBottom: 4 },
  commentTime: { ...typography.micro, color: colors.textDisabled },
  commentInput: {
    backgroundColor: colors.background,
    borderRadius: 8,
    padding: spacing.md,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
});

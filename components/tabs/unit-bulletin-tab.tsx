import { IconSymbol } from '@/components/ui/icon-symbol';
import { LinearGradient } from 'expo-linear-gradient';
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => setRefreshing(false)} tintColor="#10b981" />}
    >
      <LinearGradient colors={['#000000', '#064e3b', '#000000']} style={styles.gradient}>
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
              <Text style={styles.commentsCount}>💬 {notification.comments.length} comments</Text>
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
                  placeholderTextColor="#3a3a3a"
                />
              </View>
            )}
          </View>
          ))}
        </View>
      </LinearGradient>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  content: { padding: 20 },
  notificationCard: {
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  notificationHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  priorityDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  notificationTitle: { fontSize: 14, fontWeight: '600', color: '#ffffff', flex: 1 },
  authorText: { fontSize: 11, color: '#6b7280', marginBottom: 8 },
  notificationContent: { fontSize: 13, color: '#8a8a8a', lineHeight: 20, marginBottom: 12 },
  commentsToggle: { flexDirection: 'row', alignItems: 'center' },
  commentsCount: { fontSize: 12, color: '#10b981' },
  commentsSection: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#1e1e1e' },
  commentCard: { backgroundColor: '#050505', borderRadius: 6, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#141414' },
  commentAuthor: { fontSize: 12, color: '#10b981', fontWeight: '600', marginBottom: 4 },
  commentContent: { fontSize: 12, color: '#8a8a8a', marginBottom: 4 },
  commentTime: { fontSize: 10, color: '#3a3a3a' },
  commentInput: {
    backgroundColor: '#050505',
    borderRadius: 6,
    padding: 12,
    color: '#ffffff',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    fontSize: 12,
  },
});

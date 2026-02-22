import { IconSymbol } from '@/components/ui/icon-symbol';
import { colors, spacing, typography } from '@/constants/design-system-simple';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface DiscussionItem {
  id: string;
  title: string;
  author: string;
  content: string;
  category: 'general' | 'study-groups' | 'help' | 'announcements';
  replies: number;
  likes: number;
  timestamp: string;
  isPinned: boolean;
  isLiked: boolean;
}

interface StudyGroup {
  id: string;
  name: string;
  subject: string;
  members: number;
  nextMeeting: string;
  description: string;
  isJoined: boolean;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    ...typography.title,
    color: colors.textPrimary,
  },
  seeAllButton: {
    ...typography.button,
    color: colors.primary,
  },
  categoryTabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  categoryTab: {
    backgroundColor: colors.backgroundSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  categoryTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryTabText: {
    ...typography.small,
    color: colors.textDisabled,
  },
  categoryTabTextActive: {
    ...typography.small,
    color: colors.background,
  },
  discussionCard: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 12,
    padding: spacing.xl,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  pinnedCard: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  discussionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  pinnedBadge: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: spacing.sm,
  },
  pinnedText: {
    ...typography.micro,
    color: colors.background,
  },
  discussionTitle: {
    ...typography.label,
    color: colors.textPrimary,
  },
  discussionMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  authorText: {
    ...typography.small,
    color: colors.textSecondary,
  },
  timestampText: {
    ...typography.small,
    color: colors.textDisabled,
  },
  categoryBadge: {
    backgroundColor: colors.borderDefault,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 4,
  },
  categoryText: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  discussionContent: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  discussionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  actionText: {
    ...typography.small,
    color: colors.textDisabled,
  },
  likedText: {
    ...typography.small,
    color: colors.primary,
  },
  studyGroupCard: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 12,
    padding: spacing.xl,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  studyGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  studyGroupName: {
    ...typography.label,
    color: colors.textPrimary,
  },
  joinButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 6,
  },
  joinButtonJoined: {
    backgroundColor: colors.borderDefault,
  },
  joinButtonText: {
    ...typography.button,
    color: colors.background,
  },
  studyGroupMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  subjectBadge: {
    backgroundColor: colors.borderDefault,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 4,
  },
  subjectText: {
    ...typography.micro,
    color: colors.background,
  },
  membersText: {
    ...typography.small,
    color: colors.textSecondary,
  },
  meetingText: {
    ...typography.small,
    color: colors.primary,
  },
  studyGroupDescription: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 20,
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
  floatingButton: {
    position: 'absolute',
    bottom: spacing.xxl,
    right: spacing.xxl,
    backgroundColor: colors.primary,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.background,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
});

const mockDiscussions: DiscussionItem[] = [
  {
    id: '1',
    title: 'Study Group for Linear Algebra',
    author: 'Sarah Chen',
    content: 'Looking for study partners for the upcoming linear algebra midterm. We can meet in the library on weekends.',
    category: 'study-groups',
    replies: 12,
    likes: 8,
    timestamp: '2 hours ago',
    isPinned: true,
    isLiked: false,
  },
  {
    id: '2',
    title: 'Help with Calculus Problem Set 3',
    author: 'Mike Johnson',
    content: 'Struggling with integration by parts problems. Can someone explain the method step by step?',
    category: 'help',
    replies: 7,
    likes: 3,
    timestamp: '5 hours ago',
    isPinned: false,
    isLiked: true,
  },
  {
    id: '3',
    title: 'Physics Lab Report Guidelines',
    author: 'Prof. Williams',
    content: 'Reminder: Lab reports must follow the standard format. Check the course website for templates.',
    category: 'announcements',
    replies: 4,
    likes: 15,
    timestamp: '1 day ago',
    isPinned: true,
    isLiked: false,
  },
];

const mockStudyGroups: StudyGroup[] = [
  {
    id: '1',
    name: 'Calculus Study Squad',
    subject: 'Mathematics',
    members: 8,
    nextMeeting: 'Tomorrow, 3 PM',
    description: 'Weekly problem-solving sessions for calculus students.',
    isJoined: false,
  },
  {
    id: '2',
    name: 'Physics Lab Partners',
    subject: 'Physics',
    members: 6,
    nextMeeting: 'Friday, 2 PM',
    description: 'Collaborative lab work and experiment preparation.',
    isJoined: true,
  },
];

export function CommonsTab() {
  const [discussions, setDiscussions] = useState<DiscussionItem[]>(mockDiscussions);
  const [studyGroups, setStudyGroups] = useState<StudyGroup[]>(mockStudyGroups);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const categories = [
    { key: 'all', label: 'All' },
    { key: 'general', label: 'General' },
    { key: 'study-groups', label: 'Study Groups' },
    { key: 'help', label: 'Help' },
    { key: 'announcements', label: 'Announcements' },
  ];

  const filteredDiscussions = discussions.filter(discussion => 
    selectedCategory === 'all' || discussion.category === selectedCategory
  );

  const toggleLike = (id: string) => {
    setDiscussions(prev => prev.map(discussion => 
      discussion.id === id 
        ? { 
            ...discussion, 
            isLiked: !discussion.isLiked,
            likes: discussion.isLiked ? discussion.likes - 1 : discussion.likes + 1
          } 
        : discussion
    ));
  };

  const toggleJoinGroup = (id: string) => {
    setStudyGroups(prev => prev.map(group => 
      group.id === id 
        ? { 
            ...group, 
            isJoined: !group.isJoined,
            members: group.isJoined ? group.members - 1 : group.members + 1
          } 
        : group
    ));
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'general': return '#6b7280';
      case 'study-groups': return '#3b82f6';
      case 'help': return '#f59e0b';
      case 'announcements': return '#ef4444';
      default: return '#6b7280';
    }
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.content}>
        {/* Study Groups Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Active Study Groups</Text>
          <TouchableOpacity>
            <Text style={styles.seeAllButton}>See All</Text>
          </TouchableOpacity>
        </View>

        {studyGroups.slice(0, 2).map(group => (
          <View key={group.id} style={styles.studyGroupCard}>
            <View style={styles.studyGroupHeader}>
              <Text style={styles.studyGroupName}>{group.name}</Text>
              <TouchableOpacity
                style={[
                  styles.joinButton,
                  group.isJoined && styles.joinButtonJoined
                ]}
                onPress={() => toggleJoinGroup(group.id)}
              >
                <Text style={styles.joinButtonText}>
                  {group.isJoined ? 'Joined' : 'Join'}
                </Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.studyGroupMeta}>
              <View style={[styles.subjectBadge, { backgroundColor: getCategoryColor('study-groups') + '20' }]}>
                <Text style={[styles.subjectText, { color: getCategoryColor('study-groups') }]}>
                  {group.subject}
                </Text>
              </View>
              <Text style={styles.membersText}>{group.members} members</Text>
              <Text style={styles.meetingText}>{group.nextMeeting}</Text>
            </View>
            
            <Text style={styles.studyGroupDescription}>{group.description}</Text>
          </View>
        ))}

        {/* Discussions Section */}
        <View style={[styles.sectionHeader, { marginTop: 24 }]}>
          <Text style={styles.sectionTitle}>Community Discussions</Text>
          <TouchableOpacity>
            <Text style={styles.seeAllButton}>See All</Text>
          </TouchableOpacity>
        </View>

        {/* Category Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.categoryTabs}>
            {categories.map(category => (
              <TouchableOpacity
                key={category.key}
                style={[
                  styles.categoryTab,
                  selectedCategory === category.key && styles.categoryTabActive
                ]}
                onPress={() => setSelectedCategory(category.key)}
              >
                <Text style={[
                  styles.categoryTabText,
                  selectedCategory === category.key && styles.categoryTabTextActive
                ]}>
                  {category.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        {/* Discussion List */}
        {filteredDiscussions.map(discussion => (
          <View key={discussion.id} style={[styles.discussionCard, discussion.isPinned && styles.pinnedCard]}>
            <View style={styles.discussionHeader}>
              {discussion.isPinned && (
                <View style={styles.pinnedBadge}>
                  <Text style={styles.pinnedText}>PINNED</Text>
                </View>
              )}
              <Text style={styles.discussionTitle}>{discussion.title}</Text>
            </View>
            
            <View style={styles.discussionMeta}>
              <Text style={styles.authorText}>{discussion.author}</Text>
              <Text style={styles.timestampText}>•</Text>
              <Text style={styles.timestampText}>{discussion.timestamp}</Text>
              <View style={[styles.categoryBadge, { backgroundColor: getCategoryColor(discussion.category) + '20' }]}>
                <Text style={[styles.categoryText, { color: getCategoryColor(discussion.category) }]}>
                  {discussion.category}
                </Text>
              </View>
            </View>
            
            <Text style={styles.discussionContent}>{discussion.content}</Text>
            
            <View style={styles.discussionActions}>
              <TouchableOpacity 
                style={styles.actionButton}
                onPress={() => toggleLike(discussion.id)}
              >
                <IconSymbol 
                  name={discussion.isLiked ? "heart.fill" : "heart"} 
                  size={16} 
                  color={discussion.isLiked ? "#e94560" : "#6b7280"} 
                />
                <Text style={[styles.actionText, discussion.isLiked && styles.likedText]}>
                  {discussion.likes}
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.actionButton}>
                <IconSymbol name="bubble.left" size={16} color="#6b7280" />
                <Text style={styles.actionText}>{discussion.replies}</Text>
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.actionButton}>
                <IconSymbol name="square.and.arrow.up" size={16} color="#6b7280" />
                <Text style={styles.actionText}>Share</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {/* Empty State */}
        {filteredDiscussions.length === 0 && (
          <View style={styles.emptyState}>
            <IconSymbol name="bubble.left" size={48} color="#475569" />
            <Text style={styles.emptyText}>
              No discussions in this category yet.
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

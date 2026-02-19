import { IconSymbol } from '@/components/ui/icon-symbol';
import React, { useState } from 'react';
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
    backgroundColor: '#0a0a0f',
  },
  content: {
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '600',
  },
  seeAllButton: {
    color: '#e94560',
    fontSize: 14,
  },
  categoryTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  categoryTab: {
    backgroundColor: '#1a1a2e',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#16213e',
  },
  categoryTabActive: {
    backgroundColor: '#e94560',
    borderColor: '#e94560',
  },
  categoryTabText: {
    color: '#a0a0a0',
    fontSize: 12,
    fontWeight: '500',
  },
  categoryTabTextActive: {
    color: '#ffffff',
  },
  discussionCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#16213e',
  },
  pinnedCard: {
    borderColor: '#e94560',
    borderWidth: 2,
  },
  discussionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  pinnedBadge: {
    backgroundColor: '#e94560',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: 8,
  },
  pinnedText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  discussionTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  discussionMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  authorText: {
    color: '#e8e8e8',
    fontSize: 12,
    fontWeight: '500',
  },
  timestampText: {
    color: '#a0a0a0',
    fontSize: 12,
  },
  categoryBadge: {
    backgroundColor: '#16213e',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  categoryText: {
    color: '#e8e8e8',
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
  },
  discussionContent: {
    color: '#a0a0a0',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  discussionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionText: {
    color: '#a0a0a0',
    fontSize: 12,
  },
  likedText: {
    color: '#e94560',
  },
  studyGroupCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#16213e',
  },
  studyGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  studyGroupName: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  joinButton: {
    backgroundColor: '#e94560',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  joinButtonJoined: {
    backgroundColor: '#16213e',
  },
  joinButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '500',
  },
  studyGroupMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  subjectBadge: {
    backgroundColor: '#533483',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  subjectText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '500',
  },
  membersText: {
    color: '#a0a0a0',
    fontSize: 12,
  },
  meetingText: {
    color: '#10b981',
    fontSize: 12,
  },
  studyGroupDescription: {
    color: '#a0a0a0',
    fontSize: 14,
    lineHeight: 20,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    color: '#a0a0a0',
    textAlign: 'center',
    marginTop: 16,
  },
  floatingButton: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    backgroundColor: '#e94560',
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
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

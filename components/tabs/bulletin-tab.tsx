import { IconSymbol } from '@/components/ui/icon-symbol';
import { colors, spacing, typography } from '@/constants/design-system-simple';
import { useAuth } from '@/contexts/auth-context';
import { useUserEnrollment } from '@/hooks/use-user-enrollment';
import { ChannelService } from '@/lib/channel-service';
import { useDataWithCache } from '@/lib/use-data-with-cache';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';

export function BulletinTab() {
  const { user, role } = useAuth();
  const { courseInfo, unitId: activeUnitId, loading: enrollmentLoading } = useUserEnrollment(user?.id);
  const [showAddModal, setShowAddModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // New announcement state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Cache-first data loading
  const { data: announcements = [], loading, error, refresh } = useDataWithCache({
    cacheKey: `@cache_bulletins_unit_${activeUnitId}`,
    fetchFn: async () => {
      if (!activeUnitId) return [];
      const result = await ChannelService.getAnnouncements({ unitId: activeUnitId });
      return result;
    },
  });

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    if (refresh) {
      refresh().then(() => {
        setRefreshing(false);
      }).catch(() => {
        setRefreshing(false);
      });
    } else {
      setRefreshing(false);
    }
  }, [refresh]);

  const handleAddAnnouncement = async () => {
    if (!newTitle.trim() || !newContent.trim()) {
      Alert.alert('Error', 'Please provide both a title and content.');
      return;
    }

    if (!courseInfo?.id) {
      Alert.alert('Error', 'Course information not found.');
      return;
    }

    if (!activeUnitId) {
      Alert.alert('Error', 'No unit found. Please ensure you are enrolled in a class with units.');
      return;
    }

    try {
      setIsSubmitting(true);
      
      const result = await ChannelService.createAnnouncement({
        title: newTitle,
        content: newContent,
        courseId: courseInfo.id,
        unitId: activeUnitId,
        isPinned: isPinned,
        priority: isPinned ? 1 : 0
      });

      if (result) {
        setShowAddModal(false);
        setNewTitle('');
        setNewContent('');
        setIsPinned(false);
        onRefresh();
        Alert.alert('Success', 'Announcement posted successfully!');
      } else {
        Alert.alert('Error', 'Failed to create announcement.');
      }
    } catch (error) {
      Alert.alert('Error', 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPriorityColor = (priority: number) => {
    if (priority > 0) return colors.primary;
    return colors.textSecondary;
  };

  const formatTimestamp = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d ago`;
    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return 'Just now';
  };

  return (
    <View style={{ flex: 1 }}>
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
                <Text style={styles.headerTitle}>Course Bulletins</Text>
                <Text style={styles.mutedText}>
                  {courseInfo?.name || 'General Announcements'}
                </Text>
              </View>
              <View style={styles.accentPill}>
                <IconSymbol name="bell.fill" size={20} color={colors.background} />
              </View>
            </View>
          </View>

          {/* Bulletin Items */}
          {loading && !refreshing ? (
            <View style={{ alignItems: 'center', marginTop: 40 }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ marginTop: 10, color: colors.textSecondary }}>Loading bulletins...</Text>
            </View>
          ) : announcements.length === 0 ? (
            <View style={styles.emptyState}>
              <IconSymbol name="doc.text" size={48} color={colors.textDisabled} />
              <Text style={styles.emptyText}>
                No bulletins available at the moment.
              </Text>
              <Text style={styles.emptySubtext}>
                {error ? `Error: ${error}` : 'Try refreshing or check your connection.'}
              </Text>
              {role === "class_rep" && (
                <Text style={styles.emptySubtext}>Start by posting your first update!</Text>
              )}
            </View>
          ) : (
            announcements.map((item) => (
              <View key={item.id} style={[styles.bulletinCard, item.isPinned && styles.pinnedCard]}>
                <View style={styles.rowBetweenStart}>
                  <View style={styles.flex1}>
                    <View style={styles.rowCenterGap}>
                      <View
                        style={[
                          styles.priorityDot,
                          { backgroundColor: getPriorityColor(item.priority) },
                        ]}
                      />
                      <Text style={styles.categoryText}>
                        {item.isPinned ? 'PINNED' : 'UPDATE'}
                      </Text>
                    </View>
                    <Text style={styles.bulletinTitle}>{item.title}</Text>
                    <Text style={styles.bulletinBody}>{item.content}</Text>
                  </View>
                </View>
                <View style={styles.footerRow}>
                  <Text style={styles.mutedTextSmall}>
                    By {item.authorName} • {formatTimestamp(item.createdAt)}
                  </Text>
                </View>
              </View>
            ))
          )}
          <View style={{ height: 100 }} />
        </View>
      </ScrollView>
      

       {role === "class_rep" && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setShowAddModal(true)}
          activeOpacity={0.85}
        >
          <IconSymbol name="plus" size={18} color="#ffffff" />
          
        </TouchableOpacity>
      )}

      {/* Add Announcement Modal */}
      <Modal
        visible={showAddModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAddModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>New Course Bulletin</Text>
            
            <Text style={styles.modalLabel}>TITLE</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Exam Schedule Update"
              placeholderTextColor="#3a3a3a"
              value={newTitle}
              onChangeText={setNewTitle}
            />

            <Text style={styles.modalLabel}>CONTENT</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Write your announcement here..."
              placeholderTextColor="#3a3a3a"
              multiline
              numberOfLines={4}
              value={newContent}
              onChangeText={setNewContent}
            />

            <TouchableOpacity 
              style={styles.checkboxContainer}
              onPress={() => setIsPinned(!isPinned)}
            >
              <View style={[styles.checkbox, isPinned && styles.checkboxActive]}>
                {isPinned && <Text style={styles.checkboxCheck}>✓</Text>}
              </View>
              <Text style={styles.checkboxLabel}>Pin this to top</Text>
            </TouchableOpacity>

            <View style={styles.modalButtons}>
              <TouchableOpacity 
                style={[styles.modalButton, styles.cancelButton]} 
                onPress={() => setShowAddModal(false)}
                disabled={isSubmitting}
              >
                <Text style={styles.cancelButtonText}>CANCEL</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.modalButton, styles.submitButton]} 
                onPress={handleAddAnnouncement}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#000000" />
                ) : (
                  <Text style={styles.submitButtonText}>POST</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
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
  pinnedCard: {
    borderColor: colors.primary,
    borderLeftWidth: 3,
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
  emptySubtext: {
    ...typography.small,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  fab: {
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.backgroundSecondary,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.borderDefault,
  },
  modalTitle: {
    ...typography.title,
    color: colors.textPrimary,
    marginBottom: spacing.xl,
  },
  modalLabel: {
    ...typography.micro,
    color: colors.primary,
    marginBottom: spacing.sm,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  input: {
    backgroundColor: colors.background,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    padding: spacing.md,
    color: colors.textPrimary,
    fontSize: 14,
    marginBottom: spacing.lg,
  },
  textArea: {
    height: 120,
    textAlignVertical: 'top',
  },
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    marginRight: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkboxCheck: {
    color: colors.background,
    fontSize: 12,
    fontWeight: 'bold',
  },
  checkboxLabel: {
    ...typography.small,
    color: colors.textPrimary,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  modalButton: {
    flex: 1,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: colors.borderDefault,
  },
  cancelButtonText: {
    ...typography.button,
    color: colors.textPrimary,
  },
  submitButton: {
    backgroundColor: colors.primary,
  },
  submitButtonText: {
    ...typography.button,
    color: colors.background,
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

import { IconSymbol } from '@/components/ui/icon-symbol';
import { colors, spacing, typography } from '@/constants/design-system-simple';
import { useAuth } from '@/contexts/auth-context';
import { AcademicConfigService } from '@/lib/academic-config-service-v2';
import { ChannelService } from '@/lib/channel-service';
import { supabase } from '@/lib/supabase-client';
import { useDataWithCache } from '@/lib/use-data-with-cache';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';

export function BulletinTab() {
  const { user, role } = useAuth();
  const isGuest = !user;
  const [academicInfo, setAcademicInfo] = useState<any>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // New announcement state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Cache-first data loading
  const { data: announcementsData, loading, error, refresh } = useDataWithCache({
    cacheKey: `@cache_bulletins_unit_${academicInfo?.course?.id}`,
    fetchFn: async () => {
      // Fetch by unitId since announcements have course_id: null and unit_id set
      console.log('[Bulletin] Initial load: fetching announcements for unit:', 'c1874519-e479-4783-b9f0-b6502345274f');
      const result = await ChannelService.getAnnouncements({ unitId: 'c1874519-e479-4783-b9f0-b6502345274f' });
      console.log('[Bulletin] Fetched announcements count:', result.length);
      console.log('[Bulletin] Fetched announcements:', result.map(a => ({ id: a.id, title: a.title })));
      return result;
    },
  });
  const announcements = Array.isArray(announcementsData) ? announcementsData : [];

  // Load academic info - using same approach as index.tsx
  useEffect(() => {
    if (!user) return;
    
    const loadAcademicInfo = async () => {
      try {
        // Get user's enrollment/course info - same as index.tsx
        const { data: userData } = await supabase
          .from('users')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();

        const isClassRep = userData?.role === 'class_rep';
        
        let courseInfo;
        if (isClassRep) {
          // For class reps, get from classes table - same as index.tsx
          const { data: classData } = await supabase
            .from('classes')
            .select('id, course_name, created_at')
            .eq('created_by', user.id)
            .order('created_at', { ascending: false })
            .limit(1);
          
          if (classData && classData.length > 0) {
            // Try to get the full course details from courses table - same as index.tsx
            let courseDetails = null;
            try {
              courseDetails = await AcademicConfigService.getCourseById(classData[0].id);
            } catch (error) {
              console.log('[Bulletin] Course details not found in courses table, using class data');
            }
            
            courseInfo = {
              id: classData[0].id,
              name: classData[0].course_name,
              faculty: courseDetails?.name || classData[0].course_name || 'General Studies',
              department: courseDetails?.name || classData[0].course_name || 'General Studies'
            };
          }
        } else {
          // For students, get from student_academic_info - same as index.tsx
          const { data: studentData } = await supabase
            .from('student_academic_info')
            .select('course_id, course_name, course_code')
            .eq('user_id', user.id)
            .limit(1);
          
          if (studentData && studentData.length > 0) {
            // Try to get the full course details from courses table - same as index.tsx
            let courseDetails = null;
            try {
              courseDetails = await AcademicConfigService.getCourseById(studentData[0].course_id);
            } catch (error) {
              console.log('[Bulletin] Course details not found in courses table, using student data');
            }
            
            courseInfo = {
              id: studentData[0].course_id,
              name: studentData[0].course_name,
              faculty: courseDetails?.name || studentData[0].course_name || studentData[0].course_code || 'General Studies',
              department: courseDetails?.name || studentData[0].course_name || 'General Studies'
            };
          }
        }

        if (courseInfo) {
          setAcademicInfo({
            course: courseInfo
          });
          console.log('[Bulletin] Course loaded:', courseInfo);
        }
      } catch (error) {
        console.error('[Bulletin] Error loading course:', error);
      }
    };

    loadAcademicInfo();
  }, [user]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    console.log('[Bulletin] Manual refresh triggered');
    if (refresh) {
      refresh().then(() => {
        setRefreshing(false);
        console.log('[Bulletin] Refresh completed');
      }).catch((error) => {
        console.error('[Bulletin] Refresh error:', error);
        setRefreshing(false);
      });
    } else {
      setRefreshing(false);
    }
  }, [refresh]);

  const handleAddAnnouncement = async () => {
    if (isGuest) {
      Alert.alert('Sign in required', 'Posting announcements is available after you sign in.');
      return;
    }
    if (!newTitle.trim() || !newContent.trim()) {
      Alert.alert('Error', 'Please provide both a title and content.');
      return;
    }

    if (!academicInfo?.course?.id) {
      Alert.alert('Error', 'Course information not found.');
      return;
    }

    try {
      setIsSubmitting(true);
      
      console.log('[Bulletin] Posting announcement with academicInfo:', academicInfo);
      console.log('[Bulletin] Resolved courseId:', academicInfo.course.id);
      console.log('[Bulletin] User role:', role);
      console.log('[Bulletin] User info:', { id: user?.id, email: user?.email });
      
      const result = await ChannelService.createAnnouncement({
        title: newTitle,
        content: newContent,
        courseId: academicInfo.course.id,
        unitId: 'c1874519-e479-4783-b9f0-b6502345274f', // Use the unit_id from database
        periodId: academicInfo.currentPeriodId, // Use default period
        isPinned: isPinned,
        priority: isPinned ? 1 : 0
      });

      if (result) {
        console.log('[Bulletin] Announcement created successfully:', result.id);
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
      console.error('Error creating bulletin:', error);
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

  console.log('[Bulletin] Render state:', { 
  loading, 
  refreshing, 
  announcementsCount: announcements.length, 
  error,
  academicInfo: academicInfo?.course?.name,
  userRole: role 
});

  if (isGuest) {
    return (
      <View style={{ flex: 1, backgroundColor: '#FFFFFF', padding: 20, justifyContent: 'center' }}>
        <View style={{
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#E5E7EB',
          borderRadius: 16,
          padding: 18,
          gap: 10,
        }}>
          <Text style={{ color: '#11181C', fontSize: 22, fontWeight: '800' }}>Bulletins are class-based</Text>
          <Text style={{ color: '#4B5563', fontSize: 13, lineHeight: 19 }}>
            Guest users can explore the app, but announcements and class bulletin boards become available after sign in and class access.
          </Text>
          <Text style={{ color: '#059669', fontSize: 12, fontWeight: '700' }}>
            Sign in to view your class announcements.
          </Text>
        </View>
      </View>
    );
  }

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
                  {academicInfo?.course?.name || 'General Announcements'}
                </Text>
              </View>
              <View style={styles.accentPill}>
                <IconSymbol name="bell.fill" size={20} color={colors.background} />
              </View>
            </View>
          </View>

          {/* Debug Info */}
          <View style={{ padding: 10, backgroundColor: '#f0f0f0', margin: 10, borderRadius: 5 }}>
            <Text style={{ fontSize: 12, color: '#4B5563' }}>Debug Info:</Text>
            <Text style={{ fontSize: 10, color: '#4B5563' }}>Loading: {loading ? 'Yes' : 'No'}</Text>
            <Text style={{ fontSize: 10, color: '#4B5563' }}>Announcements: {announcements.length}</Text>
            <Text style={{ fontSize: 10, color: '#4B5563' }}>User: {user?.email}</Text>
            <Text style={{ fontSize: 10, color: '#4B5563' }}>Role: {role}</Text>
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
          <IconSymbol name="plus" size={18} color="#11181C" />
          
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
              placeholderTextColor="#4B5563"
              value={newTitle}
              onChangeText={setNewTitle}
            />

            <Text style={styles.modalLabel}>CONTENT</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Write your announcement here..."
              placeholderTextColor="#4B5563"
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
                  <ActivityIndicator size="small" color="#11181C" />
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

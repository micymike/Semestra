import { useAuth } from '@/contexts/auth-context';
import { useOnboarding } from '@/contexts/onboarding-context';
import { Announcement, ChannelService } from '@/lib/channel-service';
import { LinearGradient } from 'expo-linear-gradient';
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

export function UnitBulletinTab({ unitId }: { unitId: string }) {
  const { role, user } = useAuth();
  const { academicInfo } = useOnboarding();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [isClassRep, setIsClassRep] = useState(false);
  
  // New announcement state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchAnnouncements = useCallback(async () => {
    try {
      setLoading(true);
      
      const filters: any = { unitId };
      const [annData, repData] = await Promise.all([
        ChannelService.getAnnouncements(filters),
        user && academicInfo?.course?.id ? ChannelService.isClassRep(user.id, academicInfo.course.id) : Promise.resolve(false)
      ]);
      
      setAnnouncements(annData);
      setIsClassRep(repData);
    } catch (error) {
      console.error('Error fetching announcements:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [unitId, user, academicInfo?.course?.id]);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchAnnouncements();
  };

  const handleAddAnnouncement = async () => {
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
      const result = await ChannelService.createAnnouncement({
        title: newTitle,
        content: newContent,
        courseId: academicInfo.course.id,
        unitId: unitId,
        periodId: academicInfo.currentPeriodId,
        isPinned: isPinned,
        priority: isPinned ? 1 : 0
      });

      if (result) {
        setAnnouncements(prev => [result, ...prev]);
        setShowAddModal(false);
        setNewTitle('');
        setNewContent('');
        setIsPinned(false);
      } else {
        Alert.alert('Error', 'Failed to create announcement.');
      }
    } catch (error) {
      console.error('Error creating announcement:', error);
      Alert.alert('Error', 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPriorityColor = (priority: number) => {
    if (priority > 0) return '#ef4444'; // High/Pinned
    return '#10b981'; // Normal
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#10b981" />}
      >
        <LinearGradient colors={['#000000', '#064e3b', '#000000']} style={styles.gradient}>
          <View style={styles.content}>
            {loading && !refreshing ? (
              <ActivityIndicator color="#10b981" style={{ marginTop: 40 }} />
            ) : announcements.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No announcements yet.</Text>
                {isClassRep && (
                  <Text style={styles.emptySubtext}>Tap the + button to share notes or news!</Text>
                )}
              </View>
            ) : (
              announcements.map((item) => (
                <View key={item.id} style={[styles.notificationCard, item.isPinned && styles.pinnedCard]}>
                  {item.isPinned && (
                    <View style={styles.pinnedBadge}>
                      <Text style={styles.pinnedText}>PINNED</Text>
                    </View>
                  )}
                  <View style={styles.notificationHeader}>
                    <View style={[styles.priorityDot, { backgroundColor: getPriorityColor(item.priority) }]} />
                    <Text style={styles.notificationTitle}>{item.title}</Text>
                  </View>
                  <Text style={styles.authorText}>
                    By {item.authorName} • {formatTimestamp(item.createdAt)}
                  </Text>
                  <Text style={styles.notificationContent}>{item.content}</Text>
                </View>
              ))
            )}
            <View style={{ height: 100 }} />
          </View>
        </LinearGradient>
      </ScrollView>

      {isClassRep && (
        <TouchableOpacity 
          style={styles.fab} 
          onPress={() => setShowAddModal(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.fabIcon}>+</Text>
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
            <Text style={styles.modalTitle}>Share Announcement</Text>
            
            <Text style={styles.label}>TITLE</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Assignment 3 Resources"
              placeholderTextColor="#3a3a3a"
              value={newTitle}
              onChangeText={setNewTitle}
            />

            <Text style={styles.label}>CONTENT</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Share notes, news, or updates..."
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
              <Text style={styles.checkboxLabel}>Pin this announcement</Text>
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
  pinnedCard: { borderColor: '#10b981', borderLeftWidth: 3 },
  pinnedBadge: { backgroundColor: 'rgba(16,185,129,0.1)', alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, marginBottom: 8 },
  pinnedText: { color: '#10b981', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emptyText: { color: '#4a4a4a', fontSize: 16, fontWeight: '700', marginBottom: 8 },
  emptySubtext: { color: '#2a2a2a', fontSize: 13, textAlign: 'center' },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
  },
  fabIcon: { fontSize: 24, color: '#000000', fontWeight: 'bold' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#0a0a0a',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    borderTopWidth: 1,
    borderTopColor: '#1e1e1e',
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 24, letterSpacing: -0.5 },
  label: { fontSize: 10, fontWeight: '700', color: '#10b981', marginBottom: 8, letterSpacing: 1.5 },
  input: {
    backgroundColor: '#050505',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    padding: 12,
    color: '#ffffff',
    fontSize: 14,
    marginBottom: 20,
  },
  textArea: { height: 120, textAlignVertical: 'top' },
  checkboxContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: '#1e1e1e', marginRight: 12, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: '#10b981', borderColor: '#10b981' },
  checkboxCheck: { color: '#000000', fontSize: 12, fontWeight: 'bold' },
  checkboxLabel: { color: '#ffffff', fontSize: 14 },
  modalButtons: { flexDirection: 'row', gap: 12 },
  modalButton: { flex: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { backgroundColor: '#1e1e1e' },
  cancelButtonText: { color: '#ffffff', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  submitButton: { backgroundColor: '#10b981' },
  submitButtonText: { color: '#000000', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
});

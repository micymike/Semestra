import { useAuth } from '@/contexts/auth-context';
import { Announcement, ChannelService } from '@/lib/channel-service';
import { sendAnnouncementNotification } from '@/lib/notification-service';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import { useTheme } from '@/contexts/theme-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';

export function UnitBulletinTab({ unitId, readOnly = false }: { unitId: string; readOnly?: boolean }) {
  console.log('[UnitBulletin] Component mounted with unitId:', unitId);
  const { role, user } = useAuth();
  const [academicInfo, setAcademicInfo] = useState<any>(null);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [viewingPeriodId] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [isClassRep, setIsClassRep] = useState(false);

  // Load academic info from the unit itself and check role
  useEffect(() => {
    if (!user?.id || !unitId) return;
    
    const loadData = async () => {
      try {
        console.log('[UnitBulletin] Loading academic info for unit:', unitId);
        
        // Get unit info to extract course_id and period_id
        const { data: unitData, error: unitError } = await supabase
          .from('units')
          .select('class_id, course_id, period_id')
          .eq('id', unitId)
          .maybeSingle();

        if (unitError) {
          console.error('[UnitBulletin] Error fetching unit:', unitError);
          return;
        }

        if (!unitData) {
          console.error('[UnitBulletin] Unit not found:', unitId);
          return;
        }

        console.log('[UnitBulletin] Unit data:', unitData);

        // Get course name
        let courseName = 'Unknown Course';
        const { data: courseData } = await supabase
          .from('classes')
          .select('course_name')
          .eq('id', unitData.class_id)
          .maybeSingle();

        if (courseData) {
          courseName = courseData.course_name;
        }

        // Get period name
        let periodName = null;
        if (unitData.period_id) {
          const { data: periodData } = await supabase
            .from('academic_periods')
            .select('name')
            .eq('id', unitData.period_id)
            .maybeSingle();

          if (periodData) {
            periodName = periodData.name;
          }
        }

        // Get user role
        const { data: userData } = await supabase
          .from('users')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();

        const isClassRep = userData?.role === 'class_rep';
        
        const courseInfo = { 
          id: unitData.course_id, 
          name: courseName 
        };

        const academicInfoData = {
          course: courseInfo,
          courseId: unitData.course_id,
          currentPeriodId: unitData.period_id,
          currentPeriod: periodName
        };

        console.log('[UnitBulletin] Setting academic info:', academicInfoData);
        setAcademicInfo(academicInfoData);
        setActiveCourseId(unitData.course_id);
        
        setIsClassRep(isClassRep || (unitData.class_id && await checkClassRepEnrollment(user.id, unitData.class_id)));
      } catch (error) {
        console.error('[UnitBulletin] Error loading academic info:', error);
      }
    };
    
    const checkClassRepEnrollment = async (userId: string, classId: string) => {
        const { data } = await supabase
            .from('class_enrollments')
            .select('role')
            .eq('user_id', userId)
            .eq('class_id', classId)
            .maybeSingle();
        return data?.role === 'class_rep';
    };
    
    loadData();
  }, [user?.id, role, unitId]);
  
  // New announcement state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const { palette, isDark } = useTheme();

  const fetchAnnouncements = useCallback(async () => {
    console.log('[UnitBulletin] fetchAnnouncements called for unitId:', unitId);
    try {
      console.log('[UnitBulletin] Fetching announcements for unitId:', unitId);
      // Only show full loading if we don't have announcements in state yet
      if (announcements.length === 0) {
        setLoading(true);
      }
      
      const filters: any = { unitId };
      console.log('[UnitBulletin] Filters:', filters);
      const annData = await ChannelService.getAnnouncements(filters);
      
      console.log('[UnitBulletin] Fetched announcements count:', annData.length);
      console.log('[UnitBulletin] Fetched announcements:', annData.map(a => ({ id: a.id, title: a.title })));
      
      setAnnouncements(annData);
      
      // Cache the announcements
      await storage.saveRawData(`ANNOUNCEMENTS_${unitId}`, annData);
    } catch (error) {
      console.error('[UnitBulletin] Error fetching announcements:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [unitId, user, academicInfo?.course?.id, announcements.length]);

  useEffect(() => {
    console.log('[UnitBulletin] useEffect triggered for unitId:', unitId);
    const loadCached = async () => {
      try {
        console.log('[UnitBulletin] Loading cached data for unitId:', unitId);
        const cached = await storage.getRawData<Announcement[]>(`ANNOUNCEMENTS_${unitId}`);
        if (cached && cached.length > 0) {
          console.log('[UnitBulletin] Found cached announcements:', cached.length);
          setAnnouncements(cached);
          setLoading(false);
        } else {
          console.log('[UnitBulletin] No cached data found');
        }
      } catch (err) {
        console.warn('[UnitBulletin] Error loading cached announcements:', err);
      }
    };
    
    loadCached().then(() => {
      console.log('[UnitBulletin] Cache load complete, calling fetchAnnouncements');
      fetchAnnouncements();
    });
  }, [unitId]); // Run when unit changes

  const onRefresh = () => {
    setRefreshing(true);
    fetchAnnouncements();
  };

  const handlePickImage = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'image/*',
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        uploadImage(asset);
      }
    } catch (err) {
      console.error('Error picking image:', err);
      Alert.alert('Error', 'Failed to pick image.');
    }
  };

  const uploadImage = async (asset: any) => {
    if (!academicInfo?.course?.id) return;
    
    try {
      setIsSubmitting(true);
      setUploadProgress(0.1);
      
      const localFileResp = await fetch(asset.uri);
      const blob = await localFileResp.blob();
      
      setUploadProgress(0.2);
      
      const fileName = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}.jpg`;
      const filePath = `announcements/${unitId}/${fileName}`;
      
      // Signed URL now comes from our backend (POST /storage/supabase-upload-url)
      // instead of the retired create-upload-url edge function.
      const { data: { session } } = await supabase.auth.getSession();
      const accessToken = session?.access_token;
      if (!accessToken) throw new Error('Please sign in to upload images.');

      // Get upload URL from backend
      const tokenResponse = await fetch(`${BACKEND_URL}/storage/supabase-upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          fileName: fileName,
          unitId: unitId,
          fileSize: asset.size,
          contentType: asset.mimeType || 'image/jpeg',
        }),
      });
      
      if (!tokenResponse.ok) throw new Error(`Failed to get upload URL: ${tokenResponse.status}`);
      const { uploadUrl, publicUrl } = await tokenResponse.json();
      
      setUploadProgress(0.4);
      
      // Upload to presigned URL
      const uploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        body: blob,
        headers: { 'Content-Type': asset.mimeType || 'image/jpeg' },
      });
      
      if (!uploadResponse.ok) throw new Error(`Upload failed: ${uploadResponse.status}`);
      
      setUploadProgress(0.8);
      setImageUrl(publicUrl);
      setUploadProgress(1);
    } catch (err) {
      console.error('Upload failed:', err);
      Alert.alert('Upload Error', 'Failed to upload image. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePostAnnouncement = async () => {
    let currentAcademicInfo = academicInfo;
    
    // Safety fallback: fetch if missing
    if (!currentAcademicInfo && user?.id) {
        console.log('[Bulletin] academicInfo was null, attempting emergency fetch...');
        currentAcademicInfo = await ChannelService.getAcademicInfo(user.id);
        setAcademicInfo(currentAcademicInfo);
    }
    
    console.log('[Bulletin] Posting announcement with academicInfo:', JSON.stringify(currentAcademicInfo, null, 2));

    if (!newTitle.trim() || !newContent.trim()) {
      Alert.alert('Error', 'Please provide both a title and content.');
      return;
    }

    const courseId = activeCourseId || currentAcademicInfo?.course?.id || currentAcademicInfo?.courseId;
    console.log('[Bulletin] Resolved courseId:', courseId);

    if (!courseId) {
      Alert.alert('Error', 'Course information not found. Please try refreshing the tab.');
      return;
    }

    try {
      setIsSubmitting(true);
      
      if (editingAnnouncement) {
        // Update logic
        const success = await ChannelService.updateAnnouncement(editingAnnouncement.id, {
          title: newTitle,
          content: newContent,
          isPinned: isPinned,
          imageUrl: imageUrl,
          priority: isPinned ? 1 : 0
        });

        if (success) {
          setAnnouncements(prev => prev.map(a => a.id === editingAnnouncement.id ? {
            ...a,
            title: newTitle,
            content: newContent,
            isPinned: isPinned,
            imageUrl: imageUrl,
            priority: isPinned ? 1 : 0,
            updatedAt: new Date().toISOString()
          } : a));
          closeModal();
        } else {
          Alert.alert('Error', 'Failed to update announcement.');
        }
      } else {
        // Create logic
        const result = await ChannelService.createAnnouncement({
          title: newTitle,
          content: newContent,
          courseId: courseId,
          unitId: unitId,
          periodId: viewingPeriodId || currentAcademicInfo.currentPeriodId,
          isPinned: isPinned,
          imageUrl: imageUrl,
          priority: isPinned ? 1 : 0
        });

        if (result) {
          setAnnouncements(prev => [result, ...prev]);
          
          try {
            await sendAnnouncementNotification(
              courseId,
              unitId,
              newTitle,
              user?.user_metadata?.full_name || user?.email || 'Class Representative',
              viewingPeriodId || currentAcademicInfo.currentPeriodId
            );
          } catch (notificationError) {
            console.error('Error sending announcement notification:', notificationError);
          }
          
          closeModal();
        } else {
          Alert.alert('Error', 'Failed to create announcement.');
        }
      }
    } catch (error) {
      console.error('Error handling announcement:', error);
      Alert.alert('Error', 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAnnouncement = (id: string) => {
    Alert.alert(
      'Delete Announcement',
      'Are you sure you want to remove this announcement?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            const success = await ChannelService.deleteAnnouncement(id);
            if (success) {
              setAnnouncements(prev => prev.filter(a => a.id !== id));
            } else {
              Alert.alert('Error', 'Failed to delete announcement.');
            }
          }
        }
      ]
    );
  };

  const openEditModal = (item: Announcement) => {
    setEditingAnnouncement(item);
    setNewTitle(item.title);
    setNewContent(item.content);
    setIsPinned(item.isPinned);
    setImageUrl(item.imageUrl);
    setShowAddModal(true);
  };

  const closeModal = () => {
    setShowAddModal(false);
    setEditingAnnouncement(null);
    setNewTitle('');
    setNewContent('');
    setIsPinned(false);
    setImageUrl(undefined);
    setUploadProgress(0);
  };

  const getPriorityColor = (priority: number) => {
    if (priority > 0) return '#ef4444'; // High/Pinned
    return '#14B8A6'; // Normal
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
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <ScrollView
        style={[styles.container, { backgroundColor: palette.bg }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.primary} />}
      >
        <LinearGradient colors={isDark ? ['#060D0C', '#0B1A17', '#060D0C'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
          <View style={styles.content}>
            {loading && !refreshing ? (
              <ActivityIndicator color={palette.primary} style={{ marginTop: 40 }} />
            ) : announcements.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={[styles.emptyText, { color: palette.muted }]}>No announcements yet.</Text>
                {isClassRep && !readOnly && (
                  <Text style={[styles.emptySubtext, { color: palette.muted }]}>Tap the + button to share notes or news!</Text>
                )}
              </View>
            ) : (
              announcements.map((item) => (
                <View key={item.id} style={[styles.notificationCard, { backgroundColor: palette.card, borderColor: palette.border }, item.isPinned && styles.pinnedCard]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1 }}>
                      {item.isPinned && (
                        <View style={[styles.pinnedBadge, { backgroundColor: palette.primarySoft }]}>
                          <Text style={[styles.pinnedText, { color: palette.primary }]}>PINNED</Text>
                        </View>
                      )}
                      <View style={styles.notificationHeader}>
                        <View style={[styles.priorityDot, { backgroundColor: getPriorityColor(item.priority) }]} />
                        <Text style={[styles.notificationTitle, { color: palette.text }]}>{item.title}</Text>
                      </View>
                    </View>

                    {isClassRep && !readOnly && (
                      <View style={styles.adminActions}>
                        <TouchableOpacity onPress={() => openEditModal(item)} style={[styles.actionBtn, { backgroundColor: palette.card, borderColor: palette.border }]}>
                          <Text style={[styles.actionIcon, { color: palette.primary }]}>✎</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDeleteAnnouncement(item.id)} style={[styles.actionBtn, styles.deleteBtn]}>
                          <Text style={[styles.actionIcon, { color: '#ef4444' }]}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  <Text style={[styles.authorText, { color: palette.muted }]}>
                    By {item.authorName} • {formatTimestamp(item.createdAt)}
                  </Text>
                  
                  {item.imageUrl && (
                    <TouchableOpacity 
                      activeOpacity={0.9} 
                      onPress={() => setFullscreenImage(item.imageUrl!)}
                    >
                      <Image 
                        source={{ uri: item.imageUrl }} 
                        style={[styles.announcementImage, { backgroundColor: palette.card, borderColor: palette.border }]}
                        contentFit="contain"
                      />
                    </TouchableOpacity>
                  )}

                  <Text style={[styles.notificationContent, { color: palette.muted }]}>{item.content}</Text>
                </View>
              ))
            )}
            <View style={{ height: 100 }} />
          </View>
        </LinearGradient>
      </ScrollView>

      {isClassRep && !readOnly && (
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
        onRequestClose={closeModal}
      >
        <KeyboardAvoidingView behavior="padding" style={styles.modalOverlay}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
            <View style={[styles.modalContent, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text style={[styles.modalTitle, { color: palette.text }]}>
                {editingAnnouncement ? 'Edit Announcement' : 'Share Announcement'}
              </Text>
              
              <Text style={[styles.label, { color: palette.primary }]}>TITLE</Text>
              <TextInput
                style={[styles.input, { backgroundColor: palette.card, borderColor: palette.border, color: palette.text }]}
                placeholder="e.g., Assignment 3 Resources"
                placeholderTextColor={palette.muted}
                value={newTitle}
                onChangeText={setNewTitle}
              />

              <Text style={[styles.label, { color: palette.primary }]}>CONTENT</Text>
              <TextInput
                style={[styles.input, styles.textArea, { backgroundColor: palette.card, borderColor: palette.border, color: palette.text }]}
                placeholder="Share notes, news, or updates..."
                placeholderTextColor={palette.muted}
                multiline
                numberOfLines={4}
                value={newContent}
                onChangeText={setNewContent}
              />

              <Text style={[styles.label, { color: palette.primary }]}>ATTACHMENT</Text>
              {imageUrl ? (
                <View style={[styles.imagePreviewWrap, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <Image source={{ uri: imageUrl }} style={styles.imagePreview} contentFit="contain" />
                  <TouchableOpacity 
                    style={styles.removeImageBtn} 
                    onPress={() => setImageUrl(undefined)}
                  >
                    <Text style={{ color: palette.text, fontSize: 10, fontWeight: '800' }}>REMOVE</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity 
                  style={styles.imagePickerBtn} 
                  onPress={handlePickImage}
                  disabled={isSubmitting}
                >
                  <Text style={[styles.imagePickerBtnText, { color: palette.primary }]}>
                    {isSubmitting && uploadProgress > 0 ? 'UPLOADING...' : '+ UPLOAD PICTURE'}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity 
                style={styles.checkboxContainer}
                onPress={() => setIsPinned(!isPinned)}
              >
                <View style={[styles.checkbox, { borderColor: palette.border }, isPinned && styles.checkboxActive]}>
                  {isPinned && <Text style={[styles.checkboxCheck, { color: '#FFFFFF' }]}>✓</Text>}
                </View>
                <Text style={[styles.checkboxLabel, { color: palette.text }]}>Pin this announcement</Text>
              </TouchableOpacity>

              <View style={styles.modalButtons}>
                <TouchableOpacity 
                  style={[styles.modalButton, styles.cancelButton, { backgroundColor: palette.card, borderColor: palette.border }]}
                  onPress={closeModal}
                  disabled={isSubmitting}
                >
                  <Text style={[styles.cancelButtonText, { color: palette.muted }]}>CANCEL</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[styles.modalButton, styles.submitButton]} 
                  onPress={handlePostAnnouncement}
                  disabled={isSubmitting}
                >
                  {isSubmitting && !imageUrl ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitButtonText}>
                      {editingAnnouncement ? 'UPDATE' : 'POST'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Fullscreen Image Modal */}
      <Modal
        visible={!!fullscreenImage}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setFullscreenImage(null)}
      >
        <View style={styles.fullscreenModal}>
          <TouchableOpacity 
            style={styles.closeFullscreenBtn}
            onPress={() => setFullscreenImage(null)}
          >
            <Text style={styles.closeFullscreenText}>✕ CLOSE</Text>
          </TouchableOpacity>
          {fullscreenImage && (
            <Image 
              source={{ uri: fullscreenImage }} 
              style={styles.fullscreenImageOverlay}
              contentFit="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1 },
  content: { padding: 20 },
  notificationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  notificationHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  priorityDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  notificationTitle: { fontSize: 14, fontWeight: '600', color: '#11181C', flex: 1 },
  authorText: { fontSize: 11, color: '#4B5563', marginBottom: 8 },
  notificationContent: { fontSize: 13, color: '#4B5563', lineHeight: 20, marginBottom: 12 },
  pinnedCard: { borderColor: '#14B8A6', borderLeftWidth: 3 },
  pinnedBadge: { backgroundColor: 'rgba(20,184,166,0.1)', alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, marginBottom: 8 },
  pinnedText: { color: '#0F766E', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emptyText: { color: '#4B5563', fontSize: 16, fontWeight: '700', marginBottom: 8 },
  emptySubtext: { color: '#4B5563', fontSize: 13, textAlign: 'center' },
  adminActions: { flexDirection: 'row', gap: 8 },
  actionBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E5E7EB' },
  deleteBtn: { borderColor: '#ef444430' },
  actionIcon: { fontSize: 14, color: '#0F766E' },
  announcementImage: { width: '100%', height: 220, borderRadius: 8, marginTop: 12, marginBottom: 12, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E5E7EB' },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#14B8A6',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
  },
  fabIcon: { fontSize: 24, color: '#11181C', fontWeight: 'bold' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#11181C', marginBottom: 24, letterSpacing: -0.5 },
  label: { fontSize: 10, fontWeight: '700', color: '#0F766E', marginBottom: 8, letterSpacing: 1.5 },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    color: '#11181C',
    fontSize: 14,
    marginBottom: 20,
  },
  textArea: { height: 100, textAlignVertical: 'top' },
  imagePreviewWrap: { marginBottom: 20, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#F8FAFC' },
  imagePreview: { width: '100%', height: 160, backgroundColor: '#F8FAFC' },
  removeImageBtn: { position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(239, 68, 68, 0.8)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 4 },
  imagePickerBtn: { height: 48, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#14B8A6', alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  imagePickerBtnText: { color: '#0F766E', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  checkboxContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: '#E5E7EB', marginRight: 12, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: '#14B8A6', borderColor: '#14B8A6' },
  checkboxCheck: { color: '#11181C', fontSize: 12, fontWeight: 'bold' },
  checkboxLabel: { color: '#11181C', fontSize: 14 },
  modalButtons: { flexDirection: 'row', gap: 12 },
  modalButton: { flex: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { backgroundColor: '#FFFFFF' },
  cancelButtonText: { color: '#11181C', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  submitButton: { backgroundColor: '#14B8A6' },
  submitButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  fullscreenModal: { flex: 1, backgroundColor: '#0B1210', justifyContent: 'center', alignItems: 'center' },
  fullscreenImageOverlay: { width: '100%', height: '100%' },
  closeFullscreenBtn: { position: 'absolute', top: 40, right: 20, zIndex: 10, backgroundColor: 'rgba(255,255,255,0.95)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 30, borderWidth: 1, borderColor: '#E5E7EB' },
  closeFullscreenText: { color: '#11181C', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
});

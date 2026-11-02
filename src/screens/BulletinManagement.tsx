import { useAuth } from '@/contexts/auth-context';
import { AcademicConfigService } from '@/lib/academic-config-service';
import { AdminService } from '@/lib/admin-service';
import { GroupService } from '@/lib/group-service';
import { PushNotificationService } from '@/lib/push-notification-service';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');

export default function BulletinManagement() {
  const { user, role } = useAuth();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [bulletins, setBulletins] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [periodId, setPeriodId] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [isClassRep, setIsClassRep] = useState(false);

  const canPost = useMemo(() => isClassRep && !!periodId && !!groupId, [groupId, isClassRep, periodId]);

  const loadContext = useCallback(async (): Promise<{ resolvedPeriodId: string; resolvedGroupId: string; resolvedIsClassRep: boolean }> => {
    if (!user) throw new Error('Not authenticated');

    const resolvedIsClassRep = role === 'class_rep';
    setIsClassRep(resolvedIsClassRep);

    const academicInfo = await AcademicConfigService.getStudentAcademicInfo(user.id);
    if (!academicInfo?.currentPeriod) {
      throw new Error('Missing academic period. Complete onboarding first.');
    }

    const resolvedPeriodId = academicInfo.currentPeriod;
    setPeriodId(resolvedPeriodId);

    const resolvedGroupId = await GroupService.getCurrentGroupId();
    if (!resolvedGroupId) {
      throw new Error('Missing group assignment. Complete onboarding first.');
    }
    setGroupId(resolvedGroupId);

    return { resolvedPeriodId, resolvedGroupId, resolvedIsClassRep };
  }, [role, user]);

  const loadBulletins = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const { resolvedPeriodId, resolvedGroupId } = await loadContext();
      const data = await AdminService.getGroupAnnouncements(resolvedPeriodId, resolvedGroupId, null);
      setBulletins(data);
    } catch (err) {
      console.error('Failed to load bulletins:', err);
      setError(err instanceof Error ? err.message : 'Failed to load bulletins');
    } finally {
      setLoading(false);
    }
  }, [loadContext]);

  useEffect(() => {
    loadBulletins();
  }, [loadBulletins]);

  const handlePost = async () => {
    if (!canPost) {
      return;
    }
    if (!title.trim() || !content.trim()) {
      return;
    }

    try {
      setPosting(true);
      
      const newBulletin = await AdminService.createAnnouncement(
        periodId as string,
        groupId as string,
        null,
        title.trim(),
        content.trim(),
        isPinned,
        isPinned ? 'high' : 'normal'
      );

      const academicInfo = await AcademicConfigService.getStudentAcademicInfo(user!.id);
      if (academicInfo?.course?.id) {
        await PushNotificationService.sendToCourse(
          academicInfo.course.id,
          `📢 ${title.trim()}`,
          content.trim().substring(0, 100),
          { type: 'announcement', id: newBulletin.id }
        );
      }

      setBulletins([{
        ...newBulletin,
        author_name: 'You'
      }, ...bulletins]);
      
      setTitle('');
      setContent('');
      setIsPinned(false);
    } catch (err) {
      console.error('Failed to post announcement:', err);
    } finally {
      setPosting(false);
    }
  };

  const togglePin = async (bulletinId: string, currentPinned: boolean) => {
    if (!isClassRep) return;
    try {
      await AdminService.updateAnnouncement(bulletinId, {
        is_pinned: !currentPinned
      });
      
      // Update local state
      setBulletins(bulletins.map(b => 
        b.id === bulletinId ? { ...b, is_pinned: !currentPinned } : b
      ));
    } catch (err) {
      console.error('Failed to toggle pin:', err);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#FFFFFF', '#ECFDF5', '#FFFFFF']} style={styles.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>◈ BULLETIN</Text>
            </View>
            <Text style={styles.title}>Bulletin{'\n'}Board</Text>
            <View style={styles.titleLine} />
            <Text style={styles.subtitle}>Manage class announcements</Text>
          </View>
          
          {error && (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {isClassRep && (
            <View style={styles.createCard}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Create Announcement</Text>
              </View>
              
              <TextInput
                style={styles.input}
                placeholder="Announcement title"
                placeholderTextColor="#4B5563"
                value={title}
                onChangeText={setTitle}
              />
              
              <TextInput
                style={styles.inputMulti}
                placeholder="Write your announcement here..."
                placeholderTextColor="#4B5563"
                multiline
                value={content}
                onChangeText={setContent}
              />
              
              <View style={styles.switchRow}>
                <View>
                  <Text style={styles.switchLabel}>Pin to top</Text>
                  <Text style={styles.switchDescription}>Important announcements</Text>
                </View>
                <Switch
                  value={isPinned}
                  onValueChange={setIsPinned}
                  trackColor={{ false: '#1e1e1e', true: '#10b981' }}
                  thumbColor={isPinned ? '#ffffff' : '#6b7280'}
                />
              </View>
              
              <TouchableOpacity
                style={[styles.primaryButton, posting ? styles.primaryButtonDisabled : null]}
                onPress={handlePost}
                activeOpacity={0.8}
                disabled={posting}
              >
                <Text style={styles.primaryButtonText}>{posting ? 'Posting...' : 'Post Announcement'}</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Bulletins ({bulletins.length})</Text>
            {loading ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>Loading...</Text>
              </View>
            ) : bulletins.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyIcon}>📢</Text>
                <Text style={styles.emptyTitle}>No announcements yet</Text>
                <Text style={styles.emptyDescription}>Create your first announcement above</Text>
              </View>
            ) : (
              bulletins
                .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
                .map((bulletin) => (
                  <View key={bulletin.id} style={styles.bulletinCard}>
                    {bulletin.is_pinned && (
                      <View style={styles.pinnedBadge}>
                        <Text style={styles.pinnedText}>◈ PINNED</Text>
                      </View>
                    )}
                    <Text style={styles.bulletinTitle}>{bulletin.title}</Text>
                    <Text style={styles.bulletinContent}>{bulletin.content}</Text>
                    <View style={styles.bulletinFooter}>
                      <Text style={styles.bulletinMeta}>0 reads</Text>
                      {isClassRep && (
                        <TouchableOpacity 
                          style={styles.secondaryButton} 
                          onPress={() => togglePin(bulletin.id, bulletin.is_pinned)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.secondaryButtonText}>
                            {bulletin.is_pinned ? 'Unpin' : 'Pin'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))
            )}
          </View>

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glow: { position: 'absolute', top: -100, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  header: { paddingTop: 16, paddingBottom: 32 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#D1FAE5', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2, marginBottom: 20 },
  badgeText: { fontSize: 10, color: '#059669', fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 48, fontWeight: '900', color: '#11181C', letterSpacing: -1.5, lineHeight: 52, marginBottom: 14 },
  titleLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  subtitle: { fontSize: 12, color: '#4B5563', letterSpacing: 1, textTransform: 'uppercase' },
  createCard: { backgroundColor: '#FFFFFF', borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', padding: 16, marginBottom: 20 },
  errorCard: { backgroundColor: '#FFFFFF', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.35)', padding: 12, marginBottom: 12 },
  errorText: { color: '#ef4444', fontSize: 12 },
  cardHeader: { marginBottom: 16 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: '#11181C' },
  primaryButtonDisabled: { opacity: 0.6 },
  input: { 
    backgroundColor: '#FFFFFF', 
    color: '#11181C', 
    padding: 16, 
    borderRadius: 8, 
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  inputMulti: { 
    backgroundColor: '#FFFFFF', 
    color: '#11181C', 
    padding: 16, 
    borderRadius: 8, 
    marginBottom: 16,
    height: 120, 
    textAlignVertical: 'top',
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  switchRow: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    marginBottom: 20,
    paddingVertical: 8,
  },
  switchLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#11181C',
  },
  switchDescription: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 4,
  },
  primaryButton: { 
    backgroundColor: '#10b981', 
    paddingVertical: 16, 
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryButtonText: { 
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#11181C',
    marginBottom: 16,
    letterSpacing: 1,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#4B5563',
    marginBottom: 8,
  },
  emptyDescription: {
    fontSize: 14,
    color: '#4B5563',
    textAlign: 'center',
  },
  bulletinCard: { 
    backgroundColor: '#FFFFFF', 
    borderRadius: 8, 
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16, 
    marginBottom: 12,
  },
  pinnedBadge: { 
    backgroundColor: '#10b981', 
    paddingHorizontal: 12, 
    paddingVertical: 4, 
    borderRadius: 4, 
    alignSelf: 'flex-start', 
    marginBottom: 12,
  },
  pinnedText: { 
    fontSize: 10,
    color: '#11181C', 
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  bulletinTitle: { 
    fontSize: 16,
    fontWeight: '600',
    color: '#11181C', 
    marginBottom: 8,
  },
  bulletinContent: {
    fontSize: 14,
    color: '#4B5563',
    marginBottom: 16,
    lineHeight: 20,
  },
  bulletinFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bulletinMeta: {
    fontSize: 12,
    color: '#4B5563',
  },
  secondaryButton: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  secondaryButtonText: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '600',
    letterSpacing: 1,
  },
});

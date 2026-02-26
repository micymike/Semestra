import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Dimensions, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');

// Type definition for announcement analytics
interface AnnouncementAnalytics {
  id: string;
  title: string;
  posted_at: string;
  total_members: number;
  read_count: number;
  unread_count: number;
  read_percentage: number;
}

// Mock unit ID - in real app this would come from navigation or context
const UNIT_ID = 'mock-unit-id';

export default function AnnouncementAnalytics() {
  const [announcements, setAnnouncements] = useState<AnnouncementAnalytics[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadAnnouncementAnalytics();
  }, []);

  const loadAnnouncementAnalytics = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // For now use mock data until backend is fully integrated
      const data: AnnouncementAnalytics[] = [
        { 
          id: '1', 
          title: 'Midterm Exam Schedule', 
          posted_at: '2024-01-20', 
          total_members: 45, 
          read_count: 38, 
          unread_count: 7,
          read_percentage: 84
        },
        { 
          id: '2', 
          title: 'Assignment Deadline Extended', 
          posted_at: '2024-01-22', 
          total_members: 45, 
          read_count: 42, 
          unread_count: 3,
          read_percentage: 93
        },
        { 
          id: '3', 
          title: 'Guest Lecture Tomorrow', 
          posted_at: '2024-01-25', 
          total_members: 45, 
          read_count: 15, 
          unread_count: 30,
          read_percentage: 33
        },
      ];
      setAnnouncements(data);
    } catch (err) {
      console.error('Failed to load announcement analytics:', err);
      setError('Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  const getReadPercentage = (read: number, total: number): string => 
    total > 0 ? ((read / total) * 100).toFixed(0) : '0';

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#10b981" />
            <Text style={styles.loadingText}>Loading analytics...</Text>
          </View>
        </LinearGradient>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.container}>
        <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={loadAnnouncementAnalytics}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>◈ ANALYTICS</Text>
            </View>
            <Text style={styles.title}>Analytics{'\n'}Dashboard</Text>
            <View style={styles.titleLine} />
            <Text style={styles.subtitle}>Announcement performance metrics</Text>
          </View>
          
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Overview</Text>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statNumber}>{announcements.length}</Text>
                <Text style={styles.statLabel}>Total Posts</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statNumber}>45</Text>
                <Text style={styles.statLabel}>Members</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statNumber}>
                  {getReadPercentage(
                    announcements.reduce((sum, a) => sum + a.read_count, 0),
                    announcements.reduce((sum, a) => sum + a.total_members, 0)
                  )}%
                </Text>
                <Text style={styles.statLabel}>Avg. Reach</Text>
              </View>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Announcement Reach</Text>
          {announcements.map((announcement) => {
            const readPercent = announcement.read_percentage;
            return (
              <View key={announcement.id} style={styles.card}>
                <Text style={styles.announcementTitle}>{announcement.title}</Text>
                <Text style={styles.metaText}>Posted: {announcement.posted_at}</Text>
                
                <View style={styles.progressBg}>
                  <View style={[styles.progressBar, { width: `${readPercent}%` } as any]} />
                </View>
                
                <View style={styles.metricsRow}>
                  <View>
                    <Text style={styles.metricNumber}>{announcement.read_count}</Text>
                    <Text style={styles.metricLabel}>Read</Text>
                  </View>
                  <View>
                    <Text style={styles.metricNumberGray}>{announcement.unread_count}</Text>
                    <Text style={styles.metricLabel}>Unread</Text>
                  </View>
                  <View>
                    <Text style={styles.metricNumberWhite}>{announcement.read_percentage}%</Text>
                    <Text style={styles.metricLabel}>Reach</Text>
                  </View>
                </View>
                
                <TouchableOpacity style={styles.button}>
                  <Text style={styles.buttonText}>View Details</Text>
                </TouchableOpacity>
              </View>
            );
          })}

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glow: { position: 'absolute', top: -100, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  header: { paddingTop: 16, paddingBottom: 32 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2, marginBottom: 20 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 48, fontWeight: '900', color: '#ffffff', letterSpacing: -1.5, lineHeight: 52, marginBottom: 14 },
  titleLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  subtitle: { fontSize: 12, color: '#4a4a4a', letterSpacing: 1, textTransform: 'uppercase' },
  card: { backgroundColor: '#080808', borderRadius: 8, borderWidth: 1, borderColor: '#141414', padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff', marginBottom: 16 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statBox: { alignItems: 'center' },
  statNumber: { fontSize: 32, fontWeight: '900', color: '#10b981', marginBottom: 4 },
  statLabel: { fontSize: 11, color: '#6b7280', letterSpacing: 1, textTransform: 'uppercase' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff', marginBottom: 12, letterSpacing: 1 },
  announcementTitle: { fontSize: 16, fontWeight: '600', color: '#ffffff', marginBottom: 4 },
  metaText: { fontSize: 11, color: '#6b7280', marginBottom: 12 },
  progressBg: { backgroundColor: '#1e1e1e', borderRadius: 4, height: 8, marginVertical: 12, overflow: 'hidden' },
  progressBar: { backgroundColor: '#10b981', height: '100%' },
  metricsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  metricNumber: { fontSize: 20, fontWeight: '700', color: '#10b981' },
  metricNumberGray: { fontSize: 20, fontWeight: '700', color: '#4b5563' },
  metricNumberWhite: { fontSize: 20, fontWeight: '700', color: '#ffffff' },
  metricLabel: { fontSize: 10, color: '#6b7280', letterSpacing: 1, textTransform: 'uppercase' },
  button: { backgroundColor: '#10b981', paddingVertical: 10, borderRadius: 6, alignItems: 'center' },
  buttonText: { color: '#000000', fontWeight: '700', fontSize: 12, letterSpacing: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#ffffff', marginTop: 16, fontSize: 16 },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  errorText: { color: '#ef4444', fontSize: 16, textAlign: 'center', marginBottom: 16 },
  retryButton: { backgroundColor: '#10b981', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8 },
  retryButtonText: { color: '#000000', fontWeight: '700', fontSize: 14 },
});

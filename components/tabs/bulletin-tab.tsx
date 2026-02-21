import { IconSymbol } from '@/components/ui/icon-symbol';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface BulletinItem {
  id: string;
  title: string;
  content: string;
  timestamp: string;
  priority: 'high' | 'medium' | 'low';
  category: string;
}

export function BulletinTab() {
  const [bulletins, setBulletins] = useState<BulletinItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    // Mock data for demonstration
    setBulletins([
      {
        id: '1',
        title: 'Midterm Examination Schedule',
        content: 'Midterm examinations will commence next week. Please check your individual schedules.',
        timestamp: '2 hours ago',
        priority: 'high',
        category: 'Academic'
      },
      {
        id: '2',
        title: 'Library Hours Extended',
        content: 'Library hours extended until 11 PM during examination period.',
        timestamp: '5 hours ago',
        priority: 'medium',
        category: 'Facilities'
      },
      {
        id: '3',
        title: 'Guest Lecture Series',
        content: 'Renowned professor Dr. Smith will deliver a guest lecture on Quantum Computing.',
        timestamp: '1 day ago',
        priority: 'low',
        category: 'Events'
      },
    ]);
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      setRefreshing(false);
    }, 2000);
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return '#ef4444';
      case 'medium':
        return '#f59e0b';
      case 'low':
        return '#22c55e';
      default:
        return '#6b7280';
    }
  };

  return (
    <ScrollView 
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={styles.accent.color} />
      }
    >
      <View style={styles.content}>
        {/* Header Stats */}
        <View style={styles.headerCard}>
          <View style={styles.rowBetweenCenter}>
            <View>
              <Text style={styles.headerTitle}>Active Bulletins</Text>
              <Text style={styles.mutedText}>{bulletins.length} announcements</Text>
            </View>
            <View style={styles.accentPill}>
              <IconSymbol name="bell.fill" size={20} color="#ffffff" />
            </View>
          </View>
        </View>

        {/* Bulletin Items */}
        {bulletins.map((bulletin) => (
          <View key={bulletin.id} style={styles.bulletinCard}>
            <View style={styles.rowBetweenStart}>
              <View style={styles.flex1}>
                <View style={styles.rowCenterGap}>
                  <View
                    style={[
                      styles.priorityDot,
                      {
                        backgroundColor: getPriorityColor(bulletin.priority),
                      },
                    ]}
                  />
                  <Text style={styles.categoryText}>
                    {bulletin.category}
                  </Text>
                </View>
                <Text style={styles.bulletinTitle}>
                  {bulletin.title}
                </Text>
                <Text style={styles.bulletinBody}>
                  {bulletin.content}
                </Text>
              </View>
            </View>
            <View style={styles.footerRow}>
              <Text style={styles.mutedTextSmall}>{bulletin.timestamp}</Text>
              <TouchableOpacity style={styles.readMoreButton}>
                <Text style={styles.readMoreText}>Read More</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {/* Empty State */}
        {bulletins.length === 0 && (
          <View style={styles.emptyState}>
            <IconSymbol name="doc.text" size={48} color="#475569" />
            <Text style={styles.emptyText}>
              No bulletins available at the moment.
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b1220',
  },
  content: {
    padding: 16,
  },
  flex1: {
    flex: 1,
  },
  accent: {
    color: '#e94560',
  },
  headerCard: {
    backgroundColor: '#121a2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1f2a44',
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
    marginBottom: 8,
  },
  rowCenterGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  headerTitle: {
    color: '#f1f5f9',
    fontSize: 18,
    fontWeight: '600',
  },
  mutedText: {
    color: '#94a3b8',
    fontSize: 14,
  },
  mutedTextSmall: {
    color: '#94a3b8',
    fontSize: 12,
  },
  categoryText: {
    color: '#94a3b8',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  accentPill: {
    backgroundColor: '#e94560',
    borderRadius: 999,
    padding: 8,
  },
  bulletinCard: {
    backgroundColor: '#121a2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1f2a44',
  },
  priorityDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  bulletinTitle: {
    color: '#f1f5f9',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  bulletinBody: {
    color: '#94a3b8',
    fontSize: 14,
    lineHeight: 20,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1f2a44',
  },
  readMoreButton: {
    backgroundColor: '#1f2a44',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  readMoreText: {
    color: '#e94560',
    fontSize: 12,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: 16,
  },
});

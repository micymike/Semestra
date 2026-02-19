import { IconSymbol } from '@/components/ui/icon-symbol';
import React, { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';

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
      case 'high': return 'bg-red-500';
      case 'medium': return 'bg-yellow-500';
      case 'low': return 'bg-green-500';
      default: return 'bg-gray-500';
    }
  };

  return (
    <ScrollView 
      className="flex-1 bg-dark-bg"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#e94560" />
      }
    >
      <View className="p-4">
        {/* Header Stats */}
        <View className="bg-dark-surface rounded-xl p-4 mb-4 border border-dark-card">
          <View className="flex-row justify-between items-center">
            <View>
              <Text className="text-academic-50 text-lg font-semibold">Active Bulletins</Text>
              <Text className="text-dark-muted text-sm">{bulletins.length} announcements</Text>
            </View>
            <View className="bg-accent rounded-full p-2">
              <IconSymbol name="bell.fill" size={20} color="#ffffff" />
            </View>
          </View>
        </View>

        {/* Bulletin Items */}
        {bulletins.map((bulletin) => (
          <View key={bulletin.id} className="bg-dark-surface rounded-xl p-4 mb-3 border border-dark-card">
            <View className="flex-row items-start justify-between mb-2">
              <View className="flex-1">
                <View className="flex-row items-center gap-2 mb-1">
                  <View className={`w-2 h-2 rounded-full ${getPriorityColor(bulletin.priority)}`} />
                  <Text className="text-xs text-dark-muted uppercase tracking-wide">
                    {bulletin.category}
                  </Text>
                </View>
                <Text className="text-academic-50 font-semibold text-base mb-2">
                  {bulletin.title}
                </Text>
                <Text className="text-dark-muted text-sm leading-relaxed">
                  {bulletin.content}
                </Text>
              </View>
            </View>
            <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-dark-card">
              <Text className="text-xs text-dark-muted">{bulletin.timestamp}</Text>
              <TouchableOpacity className="bg-dark-card px-3 py-1 rounded-full">
                <Text className="text-xs text-accent">Read More</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {/* Empty State */}
        {bulletins.length === 0 && (
          <View className="flex-1 items-center justify-center py-12">
            <IconSymbol name="doc.text" size={48} color="#475569" />
            <Text className="text-dark-muted text-center mt-4">
              No bulletins available at the moment.
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

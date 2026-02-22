import React from 'react';
import { Text, View } from 'react-native';
import { colors, components, typography } from '@/constants/design-system-simple';

interface ActivityItemProps {
  title: string;
  time: string;
  icon?: string;
  onPress?: () => void;
}

export function ActivityItem({ title, time, icon = '!', onPress }: ActivityItemProps) {
  return (
    <View style={components.activityItem}>
      <View style={components.iconWrapper}>
        <Text style={[typography.micro, { color: colors.primary, fontWeight: '700' }]}>
          {icon}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[typography.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
          {title}
        </Text>
        <Text style={[typography.small, { color: colors.textDisabled }]}>
          {time}
        </Text>
      </View>
      <Text style={[typography.title, { color: colors.textDisabled }]}>›</Text>
    </View>
  );
}

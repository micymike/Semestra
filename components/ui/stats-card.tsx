import React from 'react';
import { Text, View } from 'react-native';
import { colors, components, typography } from '@/constants/design-system-simple';

interface StatsCardProps {
  number: string;
  label: string;
  icon?: string;
}

export function StatsCard({ number, label, icon = '◈' }: StatsCardProps) {
  return (
    <View style={components.statsCard}>
      <Text style={[typography.micro, { color: colors.primary, marginBottom: 10 }]}>
        {icon}
      </Text>
      <Text style={typography.number}>{number}</Text>
      <Text style={[typography.micro, { color: colors.textDisabled, textAlign: 'center', lineHeight: 14 }]}>
        {label}
      </Text>
    </View>
  );
}

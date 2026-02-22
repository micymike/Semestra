import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { View } from 'react-native';
import { colors, components, gradients } from '@/constants/design-system-simple';

interface CardProps {
  children: React.ReactNode;
  useGradient?: boolean;
  style?: any;
}

export function Card({ children, useGradient = false, style }: CardProps) {
  if (useGradient) {
    return (
      <View style={[components.card, style]}>
        <LinearGradient colors={gradients.card} style={components.cardGradient}>
          {children}
        </LinearGradient>
      </View>
    );
  }

  return (
    <View style={[components.card, style]}>
      {children}
    </View>
  );
}

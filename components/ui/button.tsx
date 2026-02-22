import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { colors, components, gradients, typography } from '@/constants/design-system-simple';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  style?: any;
  textStyle?: any;
}

export function Button({ 
  title, 
  onPress, 
  variant = 'primary', 
  disabled = false,
  style,
  textStyle 
}: ButtonProps) {
  if (variant === 'primary') {
    return (
      <TouchableOpacity 
        style={[components.buttonPrimary, disabled && { opacity: 0.4 }, style]}
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.85}
      >
        <LinearGradient 
          colors={disabled ? ['#1a1a1a', '#1a1a1a'] : gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={components.buttonPrimaryGradient}
        >
          <Text style={[
            typography.button, 
            { color: disabled ? colors.textDisabled : colors.background },
            textStyle
          ]}>
            {title} →
          </Text>
        </LinearGradient>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity 
      style={[components.buttonSecondary, style]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
    >
      <Text style={[
        typography.button, 
        { color: colors.textDisabled },
        textStyle
      ]}>
        {title}
      </Text>
    </TouchableOpacity>
  );
}

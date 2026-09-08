import { IconSymbol } from '@/components/ui/icon-symbol';
import { useState } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View } from 'react-native';

interface AITutorFabProps {
  onPress: () => void;
  isVisible: boolean;
  bottom?: number;
  left?: number;
  right?: number;
}

const styles = StyleSheet.create({
  fabContainer: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    zIndex: 9999,
    elevation: 10,
  },
  fabButton: {
    backgroundColor: '#e94560',
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  fabButtonActive: {
    backgroundColor: '#dc2626',
    transform: [{ rotate: '45deg' }],
  },
  pulseAnimation: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#e94560',
    opacity: 0.3,
  },
});

export function AITutorFab({ onPress, isVisible, bottom = 96, left, right = 24 }: AITutorFabProps) {
  const [scaleAnim] = useState(new Animated.Value(1));

  const handlePress = () => {
    console.log('AITutorFab pressed!');
    // Pulse animation
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 0.9,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1.1,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start();

    onPress();
  };

  console.log('AITutorFab rendering, isVisible:', isVisible);

  if (!isVisible) return null;

  return (
    <View style={[styles.fabContainer, { bottom, left, right: left === undefined ? right : undefined }]}>
      {/* Pulse effect */}
      <Animated.View 
        style={[
          styles.pulseAnimation,
          {
            transform: [{ scale: scaleAnim }]
          }
        ]}
      />
      
      {/* FAB Button */}
      <TouchableOpacity
        style={styles.fabButton}
        onPress={handlePress}
        activeOpacity={0.8}
      >
        <IconSymbol name="sparkles" size={24} color="#ffffff" />
      </TouchableOpacity>
    </View>
  );
}

import { IconSymbol } from '@/components/ui/icon-symbol';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface AITutorFabProps {
  onPress: () => void;
  isVisible: boolean;
  bottom?: number;
  left?: number;
  right?: number;
}

export function AITutorFab({ onPress, isVisible, bottom = 96, left, right = 20 }: AITutorFabProps) {
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!isVisible || dismissed) return;

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1200,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1200,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );

    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 0,
          duration: 800,
          useNativeDriver: true,
        }),
      ]),
    );

    pulseLoop.start();
    glowLoop.start();

    return () => {
      pulseLoop.stop();
      glowLoop.stop();
    };
  }, [isVisible, dismissed, pulseAnim, glowAnim]);

  const handlePress = () => {
    setDismissed(true);
    onPress();
  };

  if (!isVisible || dismissed) return null;

  const glowOpacity = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.25, 0.55],
  });

  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.35],
  });

  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 0],
  });

  return (
    <View
      style={[
        styles.container,
        { bottom, left, right: left === undefined ? right : undefined },
      ]}
    >
      {/* Expanding pulse ring */}
      <Animated.View
        style={[
          styles.pulseRing,
          {
            opacity: pulseOpacity,
            transform: [{ scale: pulseScale }],
          },
        ]}
      />

      {/* Glow halo */}
      <Animated.View
        style={[
          styles.glowHalo,
          { opacity: glowOpacity },
        ]}
      />

      {/* Pill button */}
      <TouchableOpacity
        style={styles.pillButton}
        onPress={handlePress}
        activeOpacity={0.85}
      >
        <View style={styles.iconCircle}>
          <IconSymbol name="sparkles" size={22} color="#ffffff" />
        </View>
        <Text style={styles.label}>Ask AI Tutor</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    zIndex: 9999,
    elevation: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 180,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#e94560',
  },
  glowHalo: {
    position: 'absolute',
    width: 200,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#e94560',
  },
  pillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e94560',
    paddingVertical: 12,
    paddingLeft: 8,
    paddingRight: 20,
    borderRadius: 32,
    shadowColor: '#e94560',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 10,
    gap: 8,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});

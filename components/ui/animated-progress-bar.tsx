import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

export function AnimatedProgressBar({
  progress,
  color = '#10b981',
  trackColor = '#1a1a1a',
  height = 3,
  marginBottom = 10,
}: {
  progress: number;
  color?: string;
  trackColor?: string;
  height?: number;
  marginBottom?: number;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: Math.max(0, Math.min(1, progress)),
      useNativeDriver: false,
      duration: 300,
    }).start();
  }, [progress]);
  return (
    <View style={[styles.track, { height, backgroundColor: trackColor, marginBottom }]}>
      <Animated.View
        style={[
          styles.fill,
          {
            backgroundColor: color,
            width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
});
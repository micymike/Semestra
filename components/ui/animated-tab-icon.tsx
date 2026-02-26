import { useEffect } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { IconSymbolName } from './icon-symbol';
import { IconSymbol } from './icon-symbol';

interface AnimatedTabIconProps {
  name: IconSymbolName;
  color: string;
  focused: boolean;
}

export function AnimatedTabIcon({ name, color, focused }: AnimatedTabIconProps) {
  const scale = new Animated.Value(focused ? 1 : 0.9);
  const opacity = new Animated.Value(focused ? 1 : 0.7);

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: focused ? 1.1 : 0.9,
        friction: 3,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: focused ? 1 : 0.7,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [focused]);

  return (
    <View style={styles.container}>
      {focused && <View style={[styles.glow, { backgroundColor: color }]} />}
      <Animated.View style={{ transform: [{ scale }], opacity }}>
        <IconSymbol size={24} name={name} color={color} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 40,
  },
  glow: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    opacity: 0.2,
  },
});

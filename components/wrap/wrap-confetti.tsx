import { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';

const COLORS = ['#F4C76A', '#FF6B6B', '#8F7FE8', '#5EEAD4', '#FFFFFF'];
const PIECES = 36;

/** Deterministic confetti burst. Plays once on mount; purely decorative. */
export function WrapConfetti() {
  const progress = useRef(new Animated.Value(0)).current;
  const { width, height } = useMemo(() => Dimensions.get('window'), []);
  const pieces = useMemo(() => Array.from({ length: PIECES }, (_, i) => {
    const hash = (salt: number) => {
      const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    return {
      left: hash(1) * width,
      width: 6 + hash(2) * 6,
      height: 10 + hash(3) * 8,
      color: COLORS[i % COLORS.length],
      drift: (hash(4) - 0.5) * 240,
      fall: height * (0.85 + hash(5) * 0.3),
      spins: 1 + Math.floor(hash(6) * 3),
      round: hash(7) > 0.6,
    };
  }), [width, height]);

  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: 1, duration: 2800, easing: Easing.out(Easing.quad), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress]);

  return <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {pieces.map((piece, i) => (
      <Animated.View key={i} style={{
        position: 'absolute', top: -24, left: piece.left, width: piece.width, height: piece.height,
        backgroundColor: piece.color, borderRadius: piece.round ? 6 : 2, opacity: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
        transform: [
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-30, piece.fall] }) },
          { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, piece.drift] }) },
          { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${piece.spins * 360}deg`] }) },
        ],
      }} />
    ))}
  </View>;
}

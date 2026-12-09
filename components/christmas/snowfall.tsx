import { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '@/contexts/theme-context';
import { isChristmasSeason } from '@/lib/christmas';

const FLAKE_COUNT = 28;

type FlakeSpec = {
  left: number;
  size: number;
  opacity: number;
  fallMs: number;
  swayPx: number;
  swayMs: number;
  glyph: boolean;
  startY: number;
};

function buildFlakes(width: number, height: number): FlakeSpec[] {
  return Array.from({ length: FLAKE_COUNT }, (_, i) => ({
    left: Math.random() * width,
    size: 3 + Math.random() * 5,
    opacity: 0.35 + Math.random() * 0.5,
    fallMs: 6000 + Math.random() * 7000,
    swayPx: 12 + Math.random() * 22,
    swayMs: 1600 + Math.random() * 2200,
    glyph: i % 7 === 3,
    // Start scattered down the screen so snow is visible immediately.
    startY: -40 + Math.random() * (height + 80),
  }));
}

/**
 * Full-screen falling snow. Mounted once at the root during Dec 1–26.
 * Touch-transparent and native-driven; renders nothing outside the season.
 */
export default function Snowfall() {
  const { isDark } = useTheme();
  const festive = isChristmasSeason();
  const { width, height } = Dimensions.get('window');
  const flakes = useMemo(() => buildFlakes(width, height), [width, height]);
  const fall = useRef<Animated.Value[]>([]);
  const sway = useRef<Animated.Value[]>([]);
  if (fall.current.length !== flakes.length) {
    fall.current = flakes.map((f) => new Animated.Value(f.startY));
    sway.current = flakes.map(() => new Animated.Value(0));
  }

  useEffect(() => {
    if (!festive) return;
    const anims: Animated.CompositeAnimation[] = [];
    flakes.forEach((f, i) => {
      const y = fall.current[i];
      const x = sway.current[i];
      const drop = Animated.loop(
        Animated.sequence([
          Animated.timing(y, {
            toValue: height + 40,
            duration: f.fallMs,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
          Animated.timing(y, { toValue: -40, duration: 0, useNativeDriver: true }),
        ])
      );
      const drift = Animated.loop(
        Animated.sequence([
          Animated.timing(x, {
            toValue: f.swayPx,
            duration: f.swayMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(x, {
            toValue: -f.swayPx,
            duration: f.swayMs * 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(x, {
            toValue: 0,
            duration: f.swayMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      drop.start();
      drift.start();
      anims.push(drop, drift);
    });
    return () => {
      anims.forEach((a) => a.stop());
    };
  }, [festive, flakes, height]);

  if (!festive) return null;

  // White snow vanishes on the light theme — use icy blue there.
  const color = isDark ? '#FFFFFF' : '#7DD3FC';
  return (
    <View style={styles.layer} pointerEvents="none">
      {flakes.map((f, i) =>
        f.glyph ? (
          <Animated.Text
            key={i}
            style={[
              styles.flake,
              {
                left: f.left,
                fontSize: f.size * 2.4,
                color,
                opacity: f.opacity,
                transform: [{ translateX: sway.current[i] }, { translateY: fall.current[i] }],
              },
            ]}
          >
            ❄
          </Animated.Text>
        ) : (
          <Animated.View
            key={i}
            style={[
              styles.flake,
              {
                left: f.left,
                width: f.size,
                height: f.size,
                borderRadius: f.size / 2,
                backgroundColor: color,
                opacity: f.opacity,
                transform: [{ translateX: sway.current[i] }, { translateY: fall.current[i] }],
              },
            ]}
          />
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    elevation: 999,
  },
  flake: {
    position: 'absolute',
    top: 0,
  },
});

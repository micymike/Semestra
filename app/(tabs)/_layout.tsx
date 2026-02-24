import OnboardingGuard from '@/components/onboarding/OnboardingGuard';
import { useAuth } from '@/contexts/auth-context';
import { Redirect, Tabs } from 'expo-router';
import { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const TABS = [
  { name: 'index',          label: 'HOME',   glyph: '◈' },
  { name: 'unit-dashboard', label: 'UNITS',  glyph: '◫' },
  { name: 'ai-tutor',       label: 'AI',     glyph: '◉' },
  { name: 'settings',       label: 'CONFIG', glyph: '◧' },
];

const ACTIVE_W = SCREEN_WIDTH * 0.44;
const SIDE_W   = SCREEN_WIDTH * 0.2;
const GAP = 8;

function CarouselTabBar({ state, navigation }: any) {
  const insets = useSafeAreaInsets();
  const anims = useRef(TABS.map((_, i) => new Animated.Value(i === state.index ? 1 : 0))).current;

  useEffect(() => {
    TABS.forEach((_, i) => {
      Animated.spring(anims[i], {
        toValue: i === state.index ? 1 : 0,
        tension: 80,
        friction: 13,
        useNativeDriver: false,
      }).start();
    });
  }, [state.index]);

  const total = TABS.length;
  const active = state.index;
  const prev = (active - 1 + total) % total;
  const next = (active + 1) % total;
  const visible = [prev, active, next];

  return (
    <View style={[styles.wrapper, { paddingBottom: insets.bottom ? insets.bottom : 16 }]}>
      {/* Top accent line */}
      <View style={styles.topLine} />

      {/* Carousel row */}
      <View style={styles.row}>
        {visible.map((tabIdx, position) => {
          const tab = TABS[tabIdx];
          const isActive = tabIdx === active;

          const pillW = anims[tabIdx].interpolate({
            inputRange: [0, 1],
            outputRange: [SIDE_W, ACTIVE_W],
          });
          const bgColor = anims[tabIdx].interpolate({
            inputRange: [0, 1],
            outputRange: ['#080808', '#0d0d0d'],
          });
          const borderColor = anims[tabIdx].interpolate({
            inputRange: [0, 1],
            outputRange: ['#141414', 'rgba(16,185,129,0.45)'],
          });

          return (
            <Animated.View
              key={`${tabIdx}-${position}`}
              style={[
                styles.pill,
                {
                  width: pillW,
                  backgroundColor: bgColor,
                  borderColor,
                  opacity: isActive ? 1 : 0.5,
                  transform: [{ scale: isActive ? 1 : 0.9 }],
                },
              ]}
            >
              <Pressable
                style={styles.pressable}
                onPress={() => !isActive && navigation.navigate(tab.name)}
                android_ripple={{ color: 'rgba(16,185,129,0.12)', borderless: true }}
              >
                {/* Glyph circle */}
                <View style={[styles.glyphWrap, isActive && styles.glyphWrapActive]}>
                  <Text style={[styles.glyph, isActive && styles.glyphActive]}>
                    {tab.glyph}
                  </Text>
                </View>

                {/* Label: only on active */}
                {isActive && (
                  <Text style={styles.label}>{tab.label}</Text>
                )}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>

      {/* Position dots */}
      <View style={styles.dots}>
        {TABS.map((_, i) => (
          <Animated.View
            key={i}
            style={[
              styles.dot,
              {
                width: anims[i].interpolate({ inputRange: [0, 1], outputRange: [4, 18] }),
                backgroundColor: anims[i].interpolate({
                  inputRange: [0, 1],
                  outputRange: ['#1a1a1a', '#10b981'],
                }),
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return null;
  }

  if (!user) {
    return <Redirect href="/auth" />;
  }

  return <>{children}</>;
}

export default function TabLayout() {
  return (
    <AuthGuard>
      <OnboardingGuard>
        <Tabs
          tabBar={(props) => <CarouselTabBar {...props} />}
          screenOptions={{ headerShown: false }}
        >
          <Tabs.Screen name="index" />
          <Tabs.Screen name="unit-dashboard" />
          <Tabs.Screen name="ai-tutor" />
          <Tabs.Screen name="settings" />
          <Tabs.Screen name="unit-dashboard-new" options={{ href: null }} />
          <Tabs.Screen name="explore" options={{ href: null }} />
        </Tabs>
      </OnboardingGuard>
    </AuthGuard>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#050505',
    paddingTop: 10,
    borderTopWidth: 0,
  },
  topLine: {
    height: 1,
    marginHorizontal: 24,
    marginBottom: 12,
    backgroundColor: 'rgba(16,185,129,0.18)',
    // glow effect via shadow on iOS
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: GAP,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  pill: {
    height: 58,
    borderRadius: 100,
    borderWidth: 1,
    overflow: 'hidden',
  },
  pressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
  glyphWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  glyphWrapActive: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.3)',
  },
  glyph: {
    fontSize: 18,
    color: '#444444',
    lineHeight: 22,
  },
  glyphActive: {
    color: '#10b981',
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 2,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  dot: {
    height: 3,
    borderRadius: 2,
  },
});
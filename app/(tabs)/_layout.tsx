import { OfflineModal } from '@/components/offline-modal';
import { AdBanner } from '@/components/ads/ad-banner';
import { FloatingTimerIndicator } from '@/components/timer/floating-timer-indicator';

import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { TabBarVisibilityContext, useTabBarVisibility, type TabBarMode } from '@/contexts/tab-bar-visibility-context';
import { checkConnectivity, useNetwork } from '@/contexts/network-context';
import { useRouter, Tabs } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ─────────────────────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────────────────────

const EM     = '#14B8A6';   // emerald accent
const PILL_H = 68;
const PAD    = 6;

// Notched pill background: the bar scoops out around the active tab.
// Plain rounded rect when cx is null (pre-measure).
function notchPath(W: number, H: number, R: number, cx: number | null): string {
  const tl = `M ${R} 0 L ${W - R} 0 Q ${W} 0, ${W} ${R} L ${W} ${H - R} Q ${W} ${H}, ${W - R} ${H} L ${R} ${H} Q 0 ${H}, 0 ${H - R} L 0 ${R} Q 0 0, ${R} 0 Z`;
  if (cx == null || !(W > 0)) return tl;
  const NW = 36;   // notch half-width
  const ND = 20;   // notch depth
  const c = Math.max(NW + R, Math.min(W - NW - R, cx));
  return [
    `M ${R} 0`,
    `L ${c - NW} 0`,
    `C ${c - NW + 14} 0, ${c - 16} ${ND}, ${c} ${ND}`,
    `C ${c + 16} ${ND}, ${c + NW - 14} 0, ${c + NW} 0`,
    `L ${W - R} 0`,
    `Q ${W} 0, ${W} ${R}`,
    `L ${W} ${H - R}`,
    `Q ${W} ${H}, ${W - R} ${H}`,
    `L ${R} ${H}`,
    `Q 0 ${H}, 0 ${H - R}`,
    `L 0 ${R}`,
    `Q 0 0, ${R} 0`,
    'Z',
  ].join(' ');
}

// Study Hub is the navigator's initial tab and the only home screen.
// The old Home tab was removed; this route redirects so stale deep
// links land on Study Hub instead of a blank screen.
export const unstable_settings = {
  initialRouteName: 'ai-tools',
};

type TabCfg = {
  name:  string;
  label: string;
  icon:  keyof typeof Ionicons.glyphMap;
  flex:  number;
};

const TABS: TabCfg[] = [
  { name: 'ai-tools',         label: 'Study Hub',  icon: 'sparkles',                   flex: 1    },
  { name: 'ai-tutor',         label: 'AI Chat',   icon: 'chatbubble-ellipses-sharp',  flex: 1.1  },
  { name: 'unit-dashboard',   label: 'Class Mgmt',icon: 'layers',                     flex: 1    },
  { name: 'settings',         label: 'Account',    icon: 'settings-sharp',             flex: 1    },
];


// ─────────────────────────────────────────────────────────────────────────────
// TabItem — individual tab with all animations
// ─────────────────────────────────────────────────────────────────────────────

function TabItem({
  tab,
  isActive,
  anim,
  onPress,
}: {
  tab: TabCfg;
  isActive: boolean;
  anim: Animated.Value;
  onPress: () => void;
}) {
  const pressScale = useRef(new Animated.Value(1)).current;

  const bounce = (toValue: number) =>
    Animated.spring(pressScale, {
      toValue,
      tension: 300,
      friction: 12,
      useNativeDriver: true,   // scale transform runs on native thread ✓
    }).start();

  // Non-native interpolations (color, transform driven by JS-thread anim)
  const { palette: _itemPalette } = useTheme();
  // Pop-out bubble: inactive = plain icon, active = circle that lifts above
  // the bar's top edge (bar bg so it reads as one surface, shadow for lift).
  const iconBg     = anim.interpolate({ inputRange: [0, 1], outputRange: ['rgba(20,184,166,0)', _itemPalette.card] });
  const iconBorder = anim.interpolate({ inputRange: [0, 1], outputRange: ['rgba(20,184,166,0)', _itemPalette.tintBorder as string] });
  const labelColor = anim.interpolate({ inputRange: [0, 1], outputRange: [_itemPalette.muted, EM] });
  const itemOpacity= anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] });
  const bubbleLift = anim.interpolate({ inputRange: [0, 1], outputRange: [0, -18] });
  const bubbleSize = anim.interpolate({ inputRange: [0, 1], outputRange: [36, 54] });
  const bubbleRadius = anim.interpolate({ inputRange: [0, 1], outputRange: [11, 27] });

  return (
    <Animated.View
      style={[styles.tabWrap, { flex: tab.flex, opacity: itemOpacity }]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={() => bounce(0.84)}
        onPressOut={() => bounce(1)}
        android_ripple={{ color: 'rgba(20,184,166,0.07)', borderless: true }}
        style={styles.tabPress}
      >
        {/* Outer scale wrapper — uses native driver for press feedback */}
        <Animated.View style={[styles.tabInner, { transform: [{ scale: pressScale }] }]}>

          {/* Icon bubble — pops out above the bar when active */}
          <Animated.View
            style={[
              styles.iconBubble,
              {
                backgroundColor: iconBg,
                borderColor: iconBorder,
                width: bubbleSize,
                height: bubbleSize,
                borderRadius: bubbleRadius,
                transform: [
                  { translateY: bubbleLift },
                ],
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: isActive ? 0.28 : 0,
                shadowRadius: 10,
                elevation: isActive ? 8 : 0,
              },
            ]}
          >
            <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons
                name={tab.icon}
                size={isActive ? 23 : 18}
                color={isActive ? EM : _itemPalette.muted}
              />
            </View>
          </Animated.View>

          {/* Label — always visible, color animates */}
          <Animated.Text style={[styles.label, { color: labelColor }]}>
            {tab.label}
          </Animated.Text>

        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TabBar — the main container
// ─────────────────────────────────────────────────────────────────────────────

function TabBar({ state, navigation, visible, setVisible }: any) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  const { user } = useAuth();
  const isGuest = !user;
  const activeRouteName = state.routes[state.index]?.name;
  const [barWidth, setBarWidth] = useState(0);
  const [notchX, setNotchX] = useState<number | null>(null);
  const visibility = useRef(new Animated.Value(1)).current;
  const visibleTabs = isGuest
    ? TABS.filter((tab) => ['ai-tools', 'ai-tutor', 'settings'].includes(tab.name))
    : TABS;

  // Lazy init — respects deep-link cold-start active index
  const anims = useRef(
    Object.fromEntries(
      TABS.map((tab) => [tab.name, new Animated.Value(tab.name === activeRouteName ? 1 : 0)])
    ) as Record<string, Animated.Value>
  );

  useEffect(() => {
    visibleTabs.forEach((tab) => {
      Animated.spring(anims.current[tab.name], {
        toValue: tab.name === activeRouteName ? 1 : 0,
        tension: 80,
        friction: 12,
        useNativeDriver: false,
      }).start();
    });
  }, [activeRouteName, isGuest, visibleTabs]);

  useEffect(() => {
    Animated.timing(visibility, {
      toValue: visible === 'visible' ? 1 : 0,
      duration: 180,
      useNativeDriver: false,
    }).start();
  }, [visible, visibility]);

  useEffect(() => {
    if (activeRouteName !== 'ai-tutor' && visible !== 'visible') setVisible('visible');
  }, [activeRouteName, setVisible, visible]);

  // Scoop center from flex math — deterministic, no measurement needed.
  // (Equal-flex tabs => positions are pure arithmetic from the bar width.)
  useEffect(() => {
    const idx = visibleTabs.findIndex((t) => t.name === activeRouteName);
    if (idx < 0 || barWidth <= 0) return;
    const total = visibleTabs.reduce((s, t) => s + t.flex, 0);
    const before = visibleTabs.slice(0, idx).reduce((s, t) => s + t.flex, 0);
    const contentW = barWidth - PAD * 2;
    const cx = PAD + (contentW * (before + visibleTabs[idx].flex / 2)) / total;
    if (cx !== notchX) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setNotchX(cx);
    }
  }, [activeRouteName, visibleTabs, barWidth, notchX]);

  const handlePress = (name: string) => {
    const route = state.routes.find((item: any) => item.name === name);
    if (!route || name === activeRouteName) return;

    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });

    if (event.defaultPrevented) return;

    setVisible('visible');

    if (Platform.OS !== 'web' && Platform.OS !== 'windows') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    navigation.navigate(route.name);
  };


  return (
    <Animated.View
      style={[
        styles.wrapper,
        { backgroundColor: palette.bg },
        {
          height: visibility.interpolate({
            inputRange: [0, 1],
            outputRange: [0, PILL_H + 15 + insets.bottom],
          }),
          overflow: 'hidden',
        },
      ]}
    >
      <Animated.View
        pointerEvents={visible === 'visible' ? 'auto' : 'none'}
        style={{ opacity: visibility }}
      >
        <View style={styles.topAccent} />
        <View
          style={[styles.barOuter, { borderColor: palette.tintBorder }]}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (Math.abs(w - barWidth) > 1) setBarWidth(w);
          }}
        >
          <Svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${Math.max(Math.round(barWidth), 1)} ${PILL_H}`}
            preserveAspectRatio="none"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Path
              d={notchPath(barWidth, PILL_H, 22, notchX)}
              fill={palette.card}
              stroke={palette.tintBorder}
              strokeWidth={1}
            />
          </Svg>
          {visibleTabs.map((tab) => (
            <TabItem
              key={tab.name}
              tab={tab}
              isActive={tab.name === activeRouteName}
              anim={anims.current[tab.name]}
              onPress={() => handlePress(tab.name)}
            />
          ))}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AuthGuard
// ─────────────────────────────────────────────────────────────────────────────

function OfflineBanner() {
  return (
    <View style={{
      backgroundColor: "rgba(245,158,11,0.08)",
      borderBottomWidth: 1,
      borderBottomColor: "rgba(245,158,11,0.15)",
      paddingVertical: 6,
      paddingHorizontal: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    }}>
      <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: "#f59e0b" }} />
      <Text style={{ fontSize: 11, color: "#f59e0b", fontWeight: "600", letterSpacing: 0.2 }}>
        Offline — showing cached data
      </Text>
    </View>
  );
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, bootstrapped, bootstrapTimedOut } = useAuth();
  const { palette, isDark } = useTheme();
  const { isConnected } = useNetwork();
  const { mode: tabBarMode } = useTabBarVisibility();
  const router = useRouter();

  const [showOffline, setShowOffline] = useState(false);

  useEffect(() => {
    if (!loading && !user && !isConnected) {
      setShowOffline(true);
    } else {
      setShowOffline(false);
    }
  }, [loading, user, isConnected]);

  const handleRetry = useCallback(() => {
    checkConnectivity().then((ok) => {
      if (ok) setShowOffline(false);
    });
  }, []);

  // Cold start only: gate on context bootstrapped (lives in AuthProvider,
  // survives Tabs remounts — unlike a local ref). Mid-session flips
  // (bootstrapped true) render children through: no white flash + remount.
  if (loading && !bootstrapped) return null;

  // Timeout without a real event: do NOT silently flash guest tabs.
  // Show an explicit retry state instead of pretending auth resolved.
  if (!bootstrapped && !loading && bootstrapTimedOut) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: palette.text, textAlign: 'center' }}>
          Still signing you in…
        </Text>
        <Text style={{ marginTop: 8, fontSize: 13, color: palette.muted, textAlign: 'center', lineHeight: 19 }}>
          The connection is slow. Check your network, then try again — your session is safe.
        </Text>
        <Pressable
          onPress={() => router.replace('/auth')}
          style={{ marginTop: 20, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999, backgroundColor: palette.primarySoft, borderWidth: 1, borderColor: palette.tintBorder }}
        >
          <Text style={{ color: isDark ? palette.primary : '#0F766E', fontSize: 13, fontWeight: '700' }}>
            Retry sign-in
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!loading && !user && !isConnected) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg }}>
        <OfflineModal
          visible={showOffline}
          onRetry={handleRetry}
          message="Could not verify your session. Cached data is still available."
        />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.bg }} edges={["top"]}>
      {!user && (
        <View style={{
          backgroundColor: palette.tintCard,
          borderBottomWidth: 1,
          borderBottomColor: palette.tintBorder,
          paddingVertical: 8,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11, color: isDark ? palette.primary : "#0F766E", fontWeight: "700", letterSpacing: 1.2 }}>
              GUEST MODE
            </Text>
            <Text style={{ fontSize: 12, color: palette.muted, marginTop: 2 }}>
              Browse and preview the app. Sign in to download, upload, and sync your work.
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/auth')}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: palette.primarySoft,
              borderWidth: 1,
              borderColor: palette.tintBorder,
            }}
          >
            <Text style={{ color: isDark ? palette.primary : "#0F766E", fontSize: 11, fontWeight: "700" }}>
              Sign in
            </Text>
          </Pressable>
        </View>
      )}
      {!isConnected && <OfflineBanner />}
      <AdBanner />
      {children}
      {tabBarMode !== 'hidden' && <FloatingTimerIndicator />}

    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Layout export
// ─────────────────────────────────────────────────────────────────────────────

export default function TabLayout() {
  const { user } = useAuth();
  const isGuest = !user;
  const [tabBarMode, setTabBarMode] = useState<TabBarMode>('visible');

  return (
    <TabBarVisibilityContext.Provider value={{ mode: tabBarMode, setMode: setTabBarMode }}>
      <AuthGuard>
        <Tabs
          initialRouteName="ai-tools"
          tabBar={(props) => <TabBar {...props} visible={tabBarMode} setVisible={setTabBarMode} />}
          screenOptions={{ headerShown: false }}
        >
          <Tabs.Screen name="ai-tools" />
          <Tabs.Screen name="ai-tutor" />
          {/* Home removed: Study Hub is the landing tab. The index route
              file itself redirects to ai-tools so stale deep links don't 404. */}
          <Tabs.Screen name="index" options={{ href: null }} />
          <Tabs.Screen name="unit-dashboard" options={isGuest ? { href: null } : undefined} />
          <Tabs.Screen name="settings" options={isGuest ? { href: null } : undefined} />
        </Tabs>
      </AuthGuard>
    </TabBarVisibilityContext.Provider>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#FFFFFF',
    position: 'relative',
  },

  // Hairline across the very top — emits an emerald glow on iOS
  topAccent: {
    height: 1,
    backgroundColor: 'rgba(20,184,166,0.15)',
    shadowColor: EM,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },

  // The floating rounded-pill bar
  barOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginTop: 18,
    marginBottom: 4,
    height: PILL_H,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: PAD,
    // "Floating" shadow
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 12,
    overflow: 'visible',
  },

  tabWrap: {
    alignItems: 'center',
    zIndex: 1,
  },

  tabPress: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },

  // Inner content — receives native-driver press scale
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'column',
    rowGap: 4,
  },

  iconBubble: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // explicit flex ensures the icon stays perfectly centred
    // regardless of parent gap or transform origin
    display: 'flex',
    flexShrink: 0,
  },

  label: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },

});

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
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ─────────────────────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────────────────────

const EM     = '#14B8A6';   // emerald accent
const PILL_H = 74;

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
};

const TABS: TabCfg[] = [
  { name: 'ai-tools',         label: 'Study Hub',  icon: 'sparkles'                  },
  { name: 'ai-tutor',         label: 'AI Chat',    icon: 'chatbubble-ellipses-sharp' },
  { name: 'unit-dashboard',   label: 'Class Mgmt', icon: 'layers'                    },
  { name: 'settings',         label: 'Account',    icon: 'settings-sharp'            },
];


// ─────────────────────────────────────────────────────────────────────────────
// TabItem — individual tab with all animations
// ─────────────────────────────────────────────────────────────────────────────

// Label inside the active capsule — fades + rises in on mount.
function ActivePillLabel({ text }: { text: string }) {
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(4)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.timing(slide, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [fade, slide]);

  return (
    <Animated.Text style={[styles.capsuleLabel, { opacity: fade, transform: [{ translateY: slide }] }]}>
      {text}
    </Animated.Text>
  );
}

function TabItem({
  tab,
  isActive,
  onPress,
}: {
  tab: TabCfg;
  isActive: boolean;
  onPress: () => void;
}) {
  const pressScale = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const { palette } = useTheme();

  const bounce = (toValue: number) =>
    Animated.spring(pressScale, {
      toValue,
      tension: 300,
      friction: 12,
      useNativeDriver: true,   // scale transform runs on native thread ✓
    }).start();

  // Icon pops when its tab becomes active.
  useEffect(() => {
    if (!isActive) return;
    pop.setValue(0.55);
    Animated.spring(pop, {
      toValue: 1,
      tension: 380,
      friction: 9,
      useNativeDriver: true,
    }).start();
  }, [isActive, pop]);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => bounce(0.86)}
      onPressOut={() => bounce(1)}
      android_ripple={{ color: 'rgba(20,184,166,0.12)', borderless: true }}
      style={styles.tabPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={tab.label}
    >
      <Animated.View style={{ transform: [{ scale: pressScale }] }}>
        {isActive ? (
          <LinearGradient
            colors={['#2DD4BF', '#0D9488']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.capsule}
          >
            <Animated.View style={{ transform: [{ scale: pop }] }}>
              <Ionicons name={tab.icon} size={22} color="#FFFFFF" />
            </Animated.View>
            <ActivePillLabel text={tab.label} />
          </LinearGradient>
        ) : (
          <View style={styles.idleCapsule}>
            <Ionicons name={tab.icon} size={22} color={palette.muted} />
            <Text style={[styles.idleLabel, { color: palette.muted }]} numberOfLines={1}>
              {tab.label}
            </Text>
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TabBar — the main container
// ─────────────────────────────────────────────────────────────────────────────

// expo-blur has no Windows target — solid surface there instead.
function DockSurface({
  children,
  style,
  intensity,
  tint,
}: {
  children: React.ReactNode;
  style: any;
  intensity: number;
  tint: 'light' | 'dark';
}) {
  if (Platform.OS === 'windows') {
    return <View style={style}>{children}</View>;
  }
  return (
    <BlurView intensity={intensity} tint={tint} style={style}>
      {children}
    </BlurView>
  );
}

function TabBar({ state, navigation, visible, setVisible }: any) {
  const insets = useSafeAreaInsets();
  const { palette, isDark } = useTheme();
  const { user } = useAuth();
  const isGuest = !user;
  const activeRouteName = state.routes[state.index]?.name;
  const visibility = useRef(new Animated.Value(1)).current;
  const visibleTabs = isGuest
    ? TABS.filter((tab) => ['ai-tools', 'ai-tutor', 'settings'].includes(tab.name))
    : TABS;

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
    // Morph the pill to its new home on the next layout commit.
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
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
            outputRange: [0, PILL_H + 24 + insets.bottom],
          }),
          overflow: 'hidden',
        },
      ]}
    >
      <Animated.View
        pointerEvents={visible === 'visible' ? 'auto' : 'none'}
        style={{ opacity: visibility }}
      >
        <View style={styles.dockShadow}>
          <View style={[styles.dockClip, { borderColor: palette.tintBorder }]}>
            <DockSurface
              intensity={isDark ? 60 : 45}
              tint={isDark ? 'dark' : 'light'}
              style={[
                styles.dockBlur,
                {
                  backgroundColor:
                    Platform.OS === 'windows'
                      ? palette.card
                      : isDark
                        ? 'rgba(6,13,12,0.6)'
                        : 'rgba(255,255,255,0.65)',
                },
              ]}
            >
              <View style={styles.glassShine} />
              <View style={styles.dockRow}>
                {visibleTabs.map((tab) => (
                  <TabItem
                    key={tab.name}
                    tab={tab}
                    isActive={tab.name === activeRouteName}
                    onPress={() => handlePress(tab.name)}
                  />
                ))}
              </View>
            </DockSurface>
          </View>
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

  // Outer dock — carries the floating shadow (never clipped, so the
  // shadow survives on iOS; the blur is clipped one level down).
  dockShadow: {
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 4,
    height: PILL_H,
    borderRadius: 26,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 14,
  },

  // Clips the blur to the rounded shape + draws the border.
  dockClip: {
    flex: 1,
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },

  dockBlur: {
    flex: 1,
  },

  // Glass highlight along the top edge.
  glassShine: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.35)',
    zIndex: 1,
  },

  dockRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: 8,
  },

  tabPress: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },

  // Active tab — glowing gradient capsule around icon + label.
  capsule: {
    alignItems: 'center',
    gap: 3,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 18,
    shadowColor: EM,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },

  capsuleLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: '#FFFFFF',
  },

  idleCapsule: {
    alignItems: 'center',
    gap: 3,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },

  idleLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },

});

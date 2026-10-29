import { OfflineModal } from '@/components/offline-modal';
import { AdBanner } from '@/components/ads/ad-banner';
import { FloatingTimerIndicator } from '@/components/timer/floating-timer-indicator';

import { WhatsNewTour } from '@/components/ui/whats-new-tour';
import { useAuth } from '@/contexts/auth-context';
import { TabBarVisibilityContext } from '@/contexts/tab-bar-visibility-context';
import { checkConnectivity, useNetwork } from '@/contexts/network-context';
import { useRouter, Tabs } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

// ─────────────────────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────────────────────

const EM     = '#10b981';   // emerald accent
const PILL_H = 68;
const PAD    = 6;

type TabCfg = {
  name:  string;
  label: string;
  icon:  keyof typeof Ionicons.glyphMap;
  flex:  number;
};

const TABS: TabCfg[] = [
  { name: 'index',            label: 'Home',      icon: 'home',                       flex: 1    },
  { name: 'unit-dashboard',   label: 'Class Mgmt',icon: 'layers',                     flex: 1    },
  { name: 'ai-tools',         label: 'Study Hub',  icon: 'sparkles',                   flex: 1    },
  { name: 'ai-tutor',         label: 'AI Tutor',   icon: 'chatbubble-ellipses-sharp',  flex: 1.1  },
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
  const iconBg     = anim.interpolate({ inputRange: [0, 1], outputRange: ['#111111', 'rgba(16,185,129,0.13)'] });
  const iconBorder = anim.interpolate({ inputRange: [0, 1], outputRange: ['#1d1d1d', 'rgba(16,185,129,0.38)'] });
  const labelColor = anim.interpolate({ inputRange: [0, 1], outputRange: ['#9ca3af', EM] });
  const itemOpacity= anim.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] });
  const iconScale  = anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.12] });
  const iconTransY = anim.interpolate({ inputRange: [0, 1], outputRange: [2, -1] });
  const dashWidth  = anim.interpolate({ inputRange: [0, 1], outputRange: [4, 14] });

  return (
    <Animated.View
      style={[styles.tabWrap, { flex: tab.flex, opacity: itemOpacity }]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={() => bounce(0.84)}
        onPressOut={() => bounce(1)}
        android_ripple={{ color: 'rgba(16,185,129,0.07)', borderless: true }}
        style={styles.tabPress}
      >
        {/* Outer scale wrapper — uses native driver for press feedback */}
        <Animated.View style={[styles.tabInner, { transform: [{ scale: pressScale }] }]}>

          {/* Icon bubble with spring scale + lift + emerald glow */}
          <Animated.View
            style={[
              styles.iconBubble,
              {
                backgroundColor: iconBg,
                borderColor:     iconBorder,
                transform: [
                  { scale:      iconScale  },
                  { translateY: iconTransY },
                ],
                shadowColor:   EM,
                shadowOffset:  { width: 0, height: 0 },
                shadowOpacity: isActive ? 0.55 : 0,
                shadowRadius:  10,
                elevation:     isActive ? 6 : 0,
              },
            ]}
          >
            <View style={{ width: 17, height: 17, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons
                name={tab.icon}
                size={17}
                color={isActive ? EM : '#9ca3af'}
              />
            </View>
          </Animated.View>

          {/* Label — always visible, color animates */}
          <Animated.Text style={[styles.label, { color: labelColor }]}>
            {tab.label}
          </Animated.Text>

          {/* Active dash — width expands from dot to bar */}
          <Animated.View
            style={[styles.activeDash, { width: dashWidth, opacity: anim }]}
          />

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
  const { user } = useAuth();
  const isGuest = !user;
  const activeRouteName = state.routes[state.index]?.name;
  const visibility = useRef(new Animated.Value(1)).current;
  const visibleTabs = isGuest
    ? TABS.filter((tab) => ['index', 'ai-tools', 'ai-tutor', 'settings'].includes(tab.name))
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
      toValue: visible ? 1 : 0,
      duration: 180,
      useNativeDriver: false,
    }).start();
  }, [visible, visibility]);

  useEffect(() => {
    if (activeRouteName !== 'ai-tutor' && !visible) setVisible(true);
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

    setVisible(true);

    if (Platform.OS !== 'web' && Platform.OS !== 'windows') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    navigation.navigate(route.name);
  };


  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          height: visibility.interpolate({
            inputRange: [0, 1],
            outputRange: [34 + insets.bottom, PILL_H + 15 + insets.bottom],
          }),
          overflow: 'hidden',
        },
      ]}
    >
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={{ opacity: visibility }}
      >
        <View style={styles.topAccent} />
        <View style={styles.barOuter}>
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
      {!visible && (
        <Pressable
          style={[styles.revealTabs, { paddingBottom: insets.bottom }]}
          onPress={() => setVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Show navigation tabs"
          accessibilityHint="Expands the app navigation tabs"
        >
          <Ionicons name="chevron-up" size={15} color={EM} />
          <Text style={styles.revealTabsText}>Show tabs</Text>
        </Pressable>
      )}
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
  const { user, loading } = useAuth();
  const { isConnected } = useNetwork();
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

  if (loading) return null;

  if (!user && !isConnected) {
    return (
      <View style={{ flex: 1, backgroundColor: "#000000" }}>
        <OfflineModal
          visible={showOffline}
          onRetry={handleRetry}
          message="Could not verify your session. Cached data is still available."
        />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#050505" }} edges={["top"]}>
      {!user && (
        <View style={{
          backgroundColor: "rgba(16,185,129,0.08)",
          borderBottomWidth: 1,
          borderBottomColor: "rgba(16,185,129,0.16)",
          paddingVertical: 8,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11, color: "#10b981", fontWeight: "700", letterSpacing: 1.2 }}>
              GUEST MODE
            </Text>
            <Text style={{ fontSize: 12, color: "#d1d5db", marginTop: 2 }}>
              Browse and preview the app. Sign in to download, upload, and sync your work.
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/auth')}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: "rgba(16,185,129,0.18)",
              borderWidth: 1,
              borderColor: "rgba(16,185,129,0.28)",
            }}
          >
            <Text style={{ color: "#10b981", fontSize: 11, fontWeight: "700" }}>
              Sign in
            </Text>
          </Pressable>
        </View>
      )}
      {!isConnected && <OfflineBanner />}
      <AdBanner />
      {children}
      <FloatingTimerIndicator />
      <WhatsNewTour />

    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Layout export
// ─────────────────────────────────────────────────────────────────────────────

export default function TabLayout() {
  const { user } = useAuth();
  const isGuest = !user;
  const [tabBarVisible, setTabBarVisible] = useState(true);

  return (
    <AuthGuard>
      <TabBarVisibilityContext.Provider value={setTabBarVisible}>
        <Tabs
          tabBar={(props) => <TabBar {...props} visible={tabBarVisible} setVisible={setTabBarVisible} />}
          screenOptions={{ headerShown: false }}
        >
          <Tabs.Screen name="index" />
          <Tabs.Screen name="unit-dashboard" options={isGuest ? { href: null } : undefined} />
          <Tabs.Screen name="ai-tools" />
          <Tabs.Screen name="ai-tutor" />
          <Tabs.Screen name="settings" options={isGuest ? { href: null } : undefined} />
        </Tabs>
      </TabBarVisibilityContext.Provider>
    </AuthGuard>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#050505',
    position: 'relative',
  },

  revealTabs: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
    backgroundColor: '#050505',
  },
  revealTabsText: { color: '#9ca3af', fontSize: 10, fontWeight: '600', letterSpacing: 0.4 },

  // Hairline across the very top — emits an emerald glow on iOS
  topAccent: {
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.15)',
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
    marginTop: 10,
    marginBottom: 4,
    height: PILL_H,
    backgroundColor: '#090909',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.1)',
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
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // explicit flex ensures the icon stays perfectly centred
    // regardless of parent gap or transform origin
    display: 'flex',
    flexShrink: 0,
  },

  label: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },

  // Animated dash — expands from 4px dot to 14px bar when active
  activeDash: {
    height: 2,
    borderRadius: 1,
    backgroundColor: EM,
  },
});

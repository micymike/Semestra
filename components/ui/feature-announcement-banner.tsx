import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';

const DISMISS_KEY = 'feature_banner_memory_import';
const EXPIRY_DAYS = 7;

export function FeatureAnnouncementBanner() {
  const [visible, setVisible] = useState(false);
  const opacity = React.useRef(new Animated.Value(0)).current;
  const router = useRouter();

  useEffect(() => {
    checkVisibility();
  }, []);

  const checkVisibility = async () => {
    try {
      const dismissed = await AsyncStorage.getItem(DISMISS_KEY);
      if (dismissed) return;

      // Check if banner was created within last 7 days
      const createdKey = 'feature_banner_memory_import_created';
      let createdAt = await AsyncStorage.getItem(createdKey);
      if (!createdAt) {
        createdAt = Date.now().toString();
        await AsyncStorage.setItem(createdKey, createdAt);
      }
      const age = Date.now() - parseInt(createdAt, 10);
      if (age > EXPIRY_DAYS * 24 * 60 * 60 * 1000) return;

      setVisible(true);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } catch {
      // Non-critical
    }
  };

  const handleDismiss = async () => {
    Animated.timing(opacity, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(() => {
      setVisible(false);
    });
    await AsyncStorage.setItem(DISMISS_KEY, '1');
  };

  const handleCTA = async () => {
    await AsyncStorage.setItem(DISMISS_KEY, '1');
    setVisible(false);
    // Navigate to AI Tutor where the settings gear icon is
    router.push('/(tabs)/ai-tutor');
  };

  if (!visible) return null;

  return (
    <Animated.View style={[s.container, { opacity }]}>
      <View style={s.card}>
        <View style={s.iconRow}>
          <View style={s.iconBox}>
            <IconSymbol name="sparkles" size={16} color="#10b981" />
          </View>
          <Text style={s.badge}>NEW</Text>
          <TouchableOpacity onPress={handleDismiss} style={s.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={s.closeBtnText}>✕</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.title}>Your AI Now Remembers You</Text>
        <Text style={s.body}>
          Import your personality from ChatGPT or Gemini. The AI will know your name,
          learning style, and preferences.
        </Text>

        <TouchableOpacity style={s.ctaBtn} onPress={handleCTA} activeOpacity={0.8}>
          <Text style={s.ctaText}>Try It Now</Text>
          <IconSymbol name="chevron.right" size={12} color="#000" />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  container: {
    marginHorizontal: 14,
    marginBottom: 12,
  },
  card: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    borderRadius: 12,
    padding: 14,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(16,185,129,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    color: '#10b981',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    backgroundColor: 'rgba(16,185,129,0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  closeBtn: {
    marginLeft: 'auto',
  },
  closeBtnText: {
    color: '#4b5563',
    fontSize: 14,
  },
  title: {
    color: '#f9fafb',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  body: {
    color: '#6b7280',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#10b981',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  ctaText: {
    color: '#000',
    fontSize: 12,
    fontWeight: '700',
  },
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';

const DISMISS_KEY = 'feature_banner_whatsapp_channel';
const EXPIRY_DAYS = 30;
const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029VbDnYapInlqWn91kQq3Q';

export function FeatureAnnouncementBanner() {
  const [visible, setVisible] = useState(false);
  const { palette, isDark } = useTheme();
  const opacity = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    checkVisibility();
  }, []);

  const checkVisibility = async () => {
    try {
      const dismissed = await AsyncStorage.getItem(DISMISS_KEY);
      if (dismissed) return;

      // Check if banner was created within the campaign window
      const createdKey = 'feature_banner_whatsapp_channel_created';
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
    const { Linking } = require('react-native');
    Linking.openURL(WHATSAPP_CHANNEL_URL).catch(() => {});
  };

  if (!visible) return null;

  return (
    <Animated.View style={[s.container, { opacity }]}>
      <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.tintBorder }]}>
        <View style={s.iconRow}>
          <View style={[s.iconBox, { backgroundColor: palette.primarySoft }]}>
            <IconSymbol name="megaphone" size={16} color={palette.primary} />
          </View>
          <Text style={[s.badge, { color: isDark ? palette.primary : '#0F766E', backgroundColor: palette.primarySoft }]}>STAY UPDATED</Text>
          <TouchableOpacity onPress={handleDismiss} style={s.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={[s.closeBtnText, { color: palette.muted }]}>✕</Text>
          </TouchableOpacity>
        </View>

        <Text style={[s.title, { color: palette.text }]}>Semestra updates on WhatsApp</Text>
        <Text style={[s.body, { color: palette.muted }]}>
          Follow our channel for new features, study tips and announcements — straight to your WhatsApp.
        </Text>

        <TouchableOpacity style={[s.ctaBtn, { backgroundColor: '#25D366' }]} onPress={handleCTA} activeOpacity={0.8}>
          <Text style={s.ctaText}>Follow channel</Text>
          <IconSymbol name="chevron.right" size={12} color="#FFFFFF" />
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
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#99F6E4',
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
    backgroundColor: 'rgba(20,184,166,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    color: '#0F766E',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    backgroundColor: 'rgba(20,184,166,0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  closeBtn: {
    marginLeft: 'auto',
  },
  closeBtnText: {
    color: '#4B5563',
    fontSize: 14,
  },
  title: {
    color: '#11181C',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  body: {
    color: '#4B5563',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#14B8A6',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});

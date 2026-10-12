import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Platform, Animated, Text, Easing } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaywallScreen } from '@/components/ui/paywall-modal';
import { WebPaywallContent } from '@/components/ui/web-paywall-content';
import { useEntitlements } from '@/hooks/use-entitlements';

export default function PricingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { refresh, tier } = useEntitlements();
  const [toastAnim] = useState(new Animated.Value(0));
  const [showToast, setShowToast] = useState(false);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    if (!status) return;

    if (status === 'COMPLETED') {
      setToastType('success');
      setShowToast(true);
      refresh();
    } else {
      setToastType('error');
      setShowToast(true);
    }

    Animated.sequence([
      Animated.timing(toastAnim, { toValue: 1, duration: 300, useNativeDriver: true, easing: Easing.out(Easing.cubic) }),
      Animated.delay(5000),
      Animated.timing(toastAnim, { toValue: 0, duration: 300, useNativeDriver: true, easing: Easing.in(Easing.cubic) }),
    ]).start(() => setShowToast(false));
  }, []);

  const handleDismiss = () => {
    refresh();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {showToast && (
        <Animated.View
          style={[
            styles.toast,
            toastType === 'error' && styles.toastError,
            {
              opacity: toastAnim,
              transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [-60, 0] }) }],
            },
          ]}
        >
          <Text style={styles.toastEmoji}>{toastType === 'success' ? '🎉' : '⚠️'}</Text>
          <View style={styles.toastTextWrap}>
            <Text style={[styles.toastTitle, toastType === 'error' && styles.toastTitleError]}>
              {toastType === 'success' ? 'Payment successful!' : 'Payment failed'}
            </Text>
            <Text style={styles.toastSub}>
              {toastType === 'success'
                ? 'Your Pro features are now unlocked.'
                : 'Your payment could not be completed. Please try again.'}
            </Text>
          </View>
        </Animated.View>
      )}

      {Platform.OS === 'web' ? (
        <WebPaywallContent onClose={handleDismiss} onPurchased={() => refresh()} tier={tier} />
      ) : (
        <PaywallScreen
          onDismiss={handleDismiss}
          onPurchaseCompleted={() => refresh()}
          onRestoreCompleted={() => refresh()}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  toast: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    zIndex: 100,
  },
  toastError: {
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderColor: 'rgba(239,68,68,0.3)',
  },
  toastEmoji: {
    fontSize: 24,
  },
  toastTextWrap: {
    flex: 1,
  },
  toastTitle: {
    color: '#10b981',
    fontSize: 15,
    fontWeight: '800',
  },
  toastTitleError: {
    color: '#ef4444',
  },
  toastSub: {
    color: '#9ca3af',
    fontSize: 12,
    marginTop: 2,
  },
});

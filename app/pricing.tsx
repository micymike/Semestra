import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaywallScreen } from '@/components/ui/paywall-modal';
import { WebPaywallContent } from '@/components/ui/web-paywall-content';
import { useEntitlements } from '@/hooks/use-entitlements';

export default function PricingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { refresh } = useEntitlements();

  const handleDismiss = () => {
    refresh();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/index');
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <WebPaywallContent onClose={handleDismiss} onPurchased={() => refresh()} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <PaywallScreen
        onDismiss={handleDismiss}
        onPurchaseCompleted={() => refresh()}
        onRestoreCompleted={() => refresh()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
});

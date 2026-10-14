import React, { useState, useCallback } from 'react';
import { Modal, View, StyleSheet, TouchableOpacity, Text, ActivityIndicator } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { presentPaywall, ENTITLEMENT_PRO } from '@/lib/revenuecat-service';

// ─── PARKED (Oct 14) ─────────────────────────────────────────────────────
// RevenueCat (`react-native-purchases` + `react-native-purchases-ui`) was
// removed: zero live usage, and the native UI module forces every production
// binary to carry dead native weight (OTA can't ship/remove native code).
// Entitlements currently resolve from Supabase (`user_entitlements`), all
// features unlocked, paywall legally parked on "coming soon".
//
// TO RESTORE when payments go live:
//   1. npx expo install react-native-purchases react-native-purchases-ui
//      (native module => requires a fresh production BUILD + store review,
//      EAS Update alone is NOT enough)
//   2. git log -S'react-native-purchases-ui' -- components/ui/paywall-modal.tsx
//      to find this file's pre-park version, then restore the RevenueCatUI
//      import + <RevenueCatUI.Paywall> below.
// ─────────────────────────────────────────────────────────────────────────

interface PaywallModalProps {
  visible: boolean;
  onClose: () => void;
  onPurchased?: () => void;
  entitlement?: string;
  offering?: any;
}

export function PaywallModal({
  visible,
  onClose,
  onPurchased,
  entitlement = ENTITLEMENT_PRO,
}: PaywallModalProps) {
  const [purchasing, setPurchasing] = useState(false);

  const handlePresentPaywall = useCallback(async () => {
    setPurchasing(true);
    try {
      const success = await presentPaywall();
      if (success && onPurchased) {
        onPurchased();
      }
    } catch (error) {
      console.error('[PaywallModal] Error:', error);
    } finally {
      setPurchasing(false);
      onClose();
    }
  }, [onPurchased, onClose]);

  React.useEffect(() => {
    if (visible) {
      handlePresentPaywall();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Modal visible={visible && purchasing} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.card}>
          <ActivityIndicator size="large" color="#10b981" />
          <Text style={styles.text}>Loading plans...</Text>
        </View>
      </View>
    </Modal>
  );
}

interface PaywallScreenProps {
  onDismiss: () => void;
  onPurchaseCompleted?: (customerInfo: any) => void;
  onRestoreCompleted?: (customerInfo: any) => void;
}

export function PaywallScreen({ onDismiss }: PaywallScreenProps) {
  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.closeBtn} onPress={onDismiss} hitSlop={8}>
        <IconSymbol name="xmark" size={18} color="#9ca3af" />
      </TouchableOpacity>
      <View style={styles.comingSoon}>
        <Text style={styles.comingSoonTitle}>Plans coming soon</Text>
        <Text style={styles.comingSoonSub}>
          Subscriptions aren&apos;t available yet. Everything is unlocked for now — enjoy studying.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#0a0a0a',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#1a1a1a',
  },
  text: {
    color: '#9ca3af',
    fontSize: 14,
    fontWeight: '500',
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  comingSoon: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 8,
  },
  comingSoonTitle: {
    color: '#f9fafb',
    fontSize: 20,
    fontWeight: '800',
  },
  comingSoonSub: {
    color: '#6b7280',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});

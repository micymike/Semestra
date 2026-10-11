import React, { useState, useCallback } from 'react';
import { Modal, View, StyleSheet, TouchableOpacity, Text, ActivityIndicator } from 'react-native';
import RevenueCatUI from 'react-native-purchases-ui';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { presentPaywall, presentPaywallIfNeeded, ENTITLEMENT_PRO } from '@/lib/revenuecat-service';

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
  offering,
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

export function PaywallScreen({ onDismiss, onPurchaseCompleted, onRestoreCompleted }: PaywallScreenProps) {
  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.closeBtn} onPress={onDismiss} hitSlop={8}>
        <IconSymbol name="xmark" size={18} color="#9ca3af" />
      </TouchableOpacity>
      <RevenueCatUI.Paywall
        onDismiss={onDismiss}
        onPurchaseCompleted={({ customerInfo }: { customerInfo: any }) => {
          onPurchaseCompleted?.(customerInfo);
        }}
        onRestoreCompleted={({ customerInfo }: { customerInfo: any }) => {
          onRestoreCompleted?.(customerInfo);
        }}
      />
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
});
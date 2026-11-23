import React from 'react';
import { View, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

const EM = '#14B8A6';

// TEMPORARILY DISABLED — legal review in progress
// All payment/paywall code is commented out until legal clears it.
// The original pricing screen content is preserved below for easy restoration.

export default function PricingScreen() {
  const router = useRouter(); 
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/ai-tools');
          }}
          hitSlop={10}
        >
          <Ionicons name="chevron-back" size={18} color={EM} />
        </TouchableOpacity>
      </View>
      <View style={styles.center}>
        <Text style={styles.emoji}>📋</Text>
        <Text style={styles.title}>Coming soon</Text>
        <Text style={styles.body}>
          We&apos;re polishing a few things. Subscriptions will be available shortly.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emoji: { fontSize: 40 },
  title: { color: '#11181C', fontSize: 22, fontWeight: '800' },
  body: { color: '#4B5563', fontSize: 14, lineHeight: 20, textAlign: 'center' },
});



// --- ORIGINAL PRICING SCREEN (commented out for legal review) ---
//
// import { useState, useEffect, useRef, useCallback } from 'react';
// import {
//   Platform,
//   Animated,
//   Easing,
//   ActivityIndicator,
//   AppState,
// } from 'react-native';
// import { WebPaywallContent } from '@/components/ui/web-paywall-content';
// import { useEntitlements } from '@/hooks/use-entitlements';
// import {
//   getPendingPayment,
//   clearPendingPayment,
//   checkOrderStatus,
//   isStale,
//   type PendingPayment,
// } from '@/lib/payment-confirmation';
//
// type ConfirmationState = 'idle' | 'checking' | 'still_pending' | 'confirmed' | 'failed';
// ...
// (Full original content preserved in git history — restore with git checkout app/pricing.tsx)

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Platform,
  Animated,
  Text,
  Easing,
  ActivityIndicator,
  TouchableOpacity,
  AppState,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebPaywallContent } from '@/components/ui/web-paywall-content';
import { useEntitlements } from '@/hooks/use-entitlements';
import {
  getPendingPayment,
  clearPendingPayment,
  checkOrderStatus,
  isStale,
  type PendingPayment,
} from '@/lib/payment-confirmation';

type ConfirmationState = 'idle' | 'checking' | 'still_pending' | 'confirmed' | 'failed';

const POLL_INTERVAL_MS = 4000;
const MAX_POLLS = 30; // ~2 minutes of active polling before falling back to a passive wait

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function PricingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { refresh, tier } = useEntitlements();
  const [toastAnim] = useState(new Animated.Value(0));
  const [showToast, setShowToast] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationState>('idle');
  const [notice, setNotice] = useState<string | null>(null);

  const aliveRef = useRef(true);
  const pollingRef = useRef(false);
  const pendingRef = useRef<PendingPayment | null>(null);

  const triggerToast = useCallback(() => {
    setShowToast(true);
    Animated.sequence([
      Animated.timing(toastAnim, { toValue: 1, duration: 300, useNativeDriver: true, easing: Easing.out(Easing.cubic) }),
      Animated.delay(4000),
      Animated.timing(toastAnim, { toValue: 0, duration: 300, useNativeDriver: true, easing: Easing.in(Easing.cubic) }),
    ]).start(() => setShowToast(false));
  }, [toastAnim]);

  const confirmPayment = useCallback(
    async (pending: PendingPayment) => {
      if (pollingRef.current) return;
      pollingRef.current = true;
      pendingRef.current = pending;
      setConfirmation('checking');
      setNotice(null);

      try {
        for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
          if (!aliveRef.current) return;

          const status = await checkOrderStatus(pending.merchantReference);
          if (!aliveRef.current) return;

          if (status === 'COMPLETED') {
            await clearPendingPayment();
            pendingRef.current = null;
            setConfirmation('confirmed');
            setNotice(null);
            await refresh();
            triggerToast();
            return;
          }

          if (status === 'FAILED' || status === 'INVALID' || status === 'REVERSED') {
            await clearPendingPayment();
            pendingRef.current = null;
            setConfirmation('failed');
            setNotice('We could not confirm your payment. If you were charged, please contact support.');
            return;
          }

          if (status === 'UNAUTHENTICATED') {
            setConfirmation('failed');
            setNotice('Please sign in again to confirm your payment.');
            return;
          }

          if (attempt < MAX_POLLS - 1) await sleep(POLL_INTERVAL_MS);
        }

        if (!aliveRef.current) return;
        setConfirmation('still_pending');
        setNotice(
          "We're still confirming your payment. If you completed it, your plan will activate automatically — tap Check again in a moment.",
        );
      } finally {
        pollingRef.current = false;
      }
    },
    [refresh, triggerToast],
  );

  useEffect(() => {
    aliveRef.current = true;

    const init = async () => {
      // Web: Pesapal's callback redirects here with ?status=...
      let urlStatus: string | null = null;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        urlStatus = new URLSearchParams(window.location.search).get('status');
      }

      const pending = await getPendingPayment();
      if (!aliveRef.current) return;

      if (pending && !isStale(pending)) {
        // Fresh order: poll until Pesapal confirms it (or we time out).
        confirmPayment(pending);
        return;
      }

      if (pending) {
        // Abandoned order: one silent check in case it completed via IPN.
        const status = await checkOrderStatus(pending.merchantReference).catch(() => 'UNKNOWN');
        if (status === 'COMPLETED') {
          await clearPendingPayment();
          if (!aliveRef.current) return;
          setConfirmation('confirmed');
          await refresh();
          triggerToast();
          return;
        }
        await clearPendingPayment();
        if (!aliveRef.current) return;
      }

      if (urlStatus === 'COMPLETED') {
        setConfirmation('confirmed');
        await refresh();
        triggerToast();
      } else if (urlStatus === 'FAILED' || urlStatus === 'INVALID' || urlStatus === 'REVERSED') {
        setConfirmation('failed');
        setNotice('Payment failed — you have not been charged. Please try again.');
      } else if (urlStatus === 'error') {
        setNotice("We couldn't confirm your payment automatically. If you completed it, your plan will activate shortly.");
      }
    };

    init();

    // Mobile: payment happens in the external browser — re-check the moment the
    // user comes back to the app, in case our polling window has expired.
    let appStateSub: { remove: () => void } | undefined;
    if (Platform.OS !== 'web') {
      appStateSub = AppState.addEventListener('change', (state) => {
        if (state !== 'active' || pollingRef.current) return;
        getPendingPayment().then((pending) => {
          if (pending && !isStale(pending)) confirmPayment(pending);
        });
      });
    }

    return () => {
      aliveRef.current = false;
      appStateSub?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDismiss = () => {
    refresh();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const handleCheckAgain = () => {
    if (pendingRef.current) confirmPayment(pendingRef.current);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {showToast && (
        <Animated.View
          style={[
            styles.toast,
            {
              opacity: toastAnim,
              transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 60], outputRange: [0, -60] }) }],
            },
          ]}
        >
          <Text style={styles.toastEmoji}>🎉</Text>
          <View style={styles.toastTextWrap}>
            <Text style={styles.toastTitle}>Payment successful!</Text>
            <Text style={styles.toastSub}>
              {tier === 'premium' ? 'Your Premium features are now unlocked.' : 'Your Pro features are now unlocked.'}
            </Text>
          </View>
        </Animated.View>
      )}

      {confirmation === 'checking' && (
        <View style={styles.statusBar}>
          <ActivityIndicator size="small" color="#10b981" />
          <Text style={styles.statusBarText}>Confirming your payment…</Text>
        </View>
      )}

      {(confirmation === 'still_pending' || confirmation === 'failed') && notice && (
        <View style={[styles.statusBar, styles.statusBarAlert]}>
          <Text style={[styles.statusBarText, styles.statusBarAlertText]}>{notice}</Text>
          {confirmation === 'still_pending' && (
            <TouchableOpacity style={styles.checkBtn} onPress={handleCheckAgain} activeOpacity={0.8}>
              <Text style={styles.checkBtnText}>Check again</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <WebPaywallContent onClose={handleDismiss} onPurchased={() => refresh()} tier={tier} />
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
  toastSub: {
    color: '#9ca3af',
    fontSize: 12,
    marginTop: 2,
  },
  statusBar: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.25)',
    zIndex: 90,
  },
  statusBarAlert: {
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderColor: 'rgba(245,158,11,0.3)',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 8,
  },
  statusBarText: {
    color: '#10b981',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  statusBarAlertText: {
    color: '#f59e0b',
  },
  checkBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(245,158,11,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
  },
  checkBtnText: {
    color: '#f59e0b',
    fontSize: 12,
    fontWeight: '800',
  },
});

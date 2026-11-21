import React, { useState, useCallback, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, ActivityIndicator, ScrollView, Platform, Linking, useWindowDimensions, StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BACKEND_URL } from '@/lib/api-config';
import { supabase } from '@/lib/supabase-client';
import { savePendingPayment } from '@/lib/payment-confirmation';

interface PackageInfo {
  id: string;
  label: string;
  price: string;
  period: string;
}

const PLANS: PackageInfo[] = [
  { id: 'pro_monthly', label: 'Pro Monthly', price: 'KES 250', period: '/month' },
  { id: 'pro_annual', label: 'Pro Annual', price: 'KES 2,500', period: '/year' },
  { id: 'premium_monthly', label: 'Premium Monthly', price: 'KES 500', period: '/month' },
  { id: 'premium_annual', label: 'Premium Annual', price: 'KES 5,000', period: '/year' },
];

const PRO_FEATURES = [
  'Unlimited AI tutoring',
  'Deep Thinking & Guided Learning',
  'Human-like conversation mode',
  'Expanded flashcards & summaries',
  'Full mock examinations',
  'AI study plans & revision schedules',
  'Cloud sync across devices',
  'Podcast generation (10/mo)',
  'Ad-free experience',
];

const PREMIUM_FEATURES = [
  'Everything in Pro',
  'AI Essay Writer with export',
  'AI-assisted answer marking',
  'Weak-topic analysis',
  'Personalized revision plans',
  'Priority AI models',
  'Unlimited podcast generation',
  'Advanced learning analytics',
];

interface WebPaywallContentProps {
  onClose?: () => void;
  onPurchased?: () => void;
  tier?: 'free' | 'pro' | 'premium';
}

export function WebPaywallContent({ onClose, tier = 'free' }: WebPaywallContentProps) {
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedTier, setSelectedTier] = useState<'pro' | 'premium'>('pro');
  const [paymentsLive, setPaymentsLive] = useState<boolean | null>(null);

  // Fluid layout metrics — the old design was fixed-pixel and web-first, so it
  // collapsed on phones. Scale padding/type by screen size and respect the
  // bottom safe area (home indicator) on native.
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompact = width < 380;
  const isWide = width >= 700; // tablets and web
  const hPad = isWide ? 40 : 24;
  const titleSize = isCompact ? 23 : isWide ? 32 : 26;
  const contentMaxWidth = isWide ? 520 : undefined;

  const scrollContentStyle: StyleProp<ViewStyle> = [
    styles.scrollContent,
    {
      flexGrow: 1,
      justifyContent: 'center',
      width: isWide ? '92%' : '100%',
      maxWidth: contentMaxWidth,
      paddingHorizontal: hPad,
      paddingTop: isWide ? 48 : 32,
      paddingBottom: isWide ? 32 : Math.max(insets.bottom, 16) + 16,
    },
  ];
  const titleStyle = [styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.2 }];
  const titleAccentStyle = [styles.titleAccent, { fontSize: titleSize, lineHeight: titleSize * 1.2 }];
  const featureTextStyle = [styles.featureText, { fontSize: isCompact ? 13 : 14 }];
  const featuresListStyle = [styles.featuresList, { marginBottom: isCompact ? 22 : 28 }];
  const packageBtnStyle = [styles.packageBtn, { paddingVertical: isCompact ? 14 : 16 }];
  const packagePriceStyle = [styles.packagePrice, { fontSize: isCompact ? 16 : 18 }];
  const tierBtnStyle = [styles.tierBtn, { paddingVertical: isCompact ? 12 : 14 }];
  const disclaimerStyle = [styles.disclaimer, { fontSize: isWide ? 12 : 11 }];

  // Admin kill switch: when payments are off we show a friendly offline state
  // instead of buy buttons. null = unknown yet (render normally; the backend
  // 503 is the real gate).
  useEffect(() => {
    let alive = true;
    fetch(`${BACKEND_URL}/payment/status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (alive && typeof data?.paymentsEnabled === 'boolean') setPaymentsLive(data.paymentsEnabled);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handlePurchase = useCallback(async (planId: string) => {
    setPurchasing(planId);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setError('Please sign in to subscribe.');
        return;
      }

      const response = await fetch(`${BACKEND_URL}/payment/pesapal/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ planId }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        console.warn(`[paywall] initiate failed (${response.status}):`, text);
        if (response.status === 401) setError('Please sign in again to subscribe.');
        else if (response.status === 400) setError('Invalid plan selected. Please try again.');
        else if (response.status === 503) setError('Payments are temporarily unavailable. Please check back soon.');
        else setError('Unable to start payment. Please try again.');
        return;
      }

      const data = await response.json();
      if (data.redirectUrl) {
        // Save the order so we can confirm it when the user comes back —
        // this is what makes payment confirmation independent of the IPN.
        if (data.merchantReference) {
          await savePendingPayment({
            merchantReference: data.merchantReference,
            orderTrackingId: data.orderTrackingId ?? '',
            planId,
            createdAt: new Date().toISOString(),
          });
        }
        if (Platform.OS === 'web') {
          window.location.href = data.redirectUrl;
        } else {
          await Linking.openURL(data.redirectUrl);
        }
      } else {
        setError('Payment setup failed. Please try again.');
      }
    } catch {
      setError('Network error. Check your connection and try again.');
    } finally {
      setPurchasing(null);
    }
  }, []);

  const handleClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  const tierPlans = PLANS.filter((p) =>
    selectedTier === 'pro' ? p.id.startsWith('pro') : p.id.startsWith('premium'),
  );

  const features = selectedTier === 'pro' ? PRO_FEATURES : PREMIUM_FEATURES;

  if (paymentsLive === false) {
    return (
      <View style={styles.page}>
        {onClose && (
          <TouchableOpacity style={styles.closeBtn} onPress={handleClose} hitSlop={12}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
        )}
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={scrollContentStyle}>
          <Text style={styles.brand}>SEMESTRA</Text>
          <Text style={titleStyle}>Subscriptions are</Text>
          <Text style={titleAccentStyle}>coming soon ⏳</Text>
          <Text style={disclaimerStyle}>
            Payments are temporarily offline while we finalise a few things. Your study tools stay free in
            the meantime — we will announce the relaunch right here in the app.
          </Text>
        </ScrollView>
      </View>
    );
  }

  if (tier === 'premium') {
    return (
      <View style={styles.page}>
        {onClose && (
          <TouchableOpacity style={styles.closeBtn} onPress={handleClose} hitSlop={12}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
        )}
        <View style={scrollContentStyle}>
          <Text style={styles.brand}>SEMESTRA</Text>
          <Text style={titleStyle}>You&apos;re on</Text>
          <Text style={titleAccentStyle}>Premium 🎉</Text>
          <Text style={disclaimerStyle}>
            You have access to all features including AI Essay Writer, answer marking, and unlimited podcasts.
          </Text>
        </View>
      </View>
    );
  }

  if (tier === 'pro') {
    return (
      <View style={styles.page}>
        {onClose && (
          <TouchableOpacity style={styles.closeBtn} onPress={handleClose} hitSlop={12}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
        )}
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={scrollContentStyle}>
          <Text style={styles.brand}>SEMESTRA</Text>
          <Text style={titleStyle}>You&apos;re on Pro</Text>
          <Text style={titleAccentStyle}>Upgrade to Premium</Text>

          <View style={featuresListStyle}>
            {PREMIUM_FEATURES.map((feature, i) => (
              <View key={i} style={styles.featureRow}>
                <View style={styles.featureDot} />
                <Text style={featureTextStyle}>{feature}</Text>
              </View>
            ))}
          </View>

          <View style={styles.packageRow}>
            {PLANS.filter((p) => p.id.startsWith('premium')).map((pkg) => (
              <TouchableOpacity
                key={pkg.id}
                style={packageBtnStyle}
                onPress={() => handlePurchase(pkg.id)}
                disabled={purchasing !== null}
                activeOpacity={0.8}
              >
                {purchasing === pkg.id ? (
                  <ActivityIndicator size="small" color="#11181C" />
                ) : (
                  <>
                    <Text style={packagePriceStyle}>{pkg.price}</Text>
                    <Text style={styles.packagePeriod}>{pkg.period}</Text>
                  </>
                )}
              </TouchableOpacity>
            ))}
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      {onClose && (
        <TouchableOpacity style={styles.closeBtn} onPress={handleClose} hitSlop={12}>
          <Text style={styles.closeText}>✕</Text>
        </TouchableOpacity>
      )}

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={scrollContentStyle}>
        <Text style={styles.brand}>SEMESTRA</Text>
        <Text style={titleStyle}>Unlock your full</Text>
        <Text style={titleAccentStyle}>learning power</Text>

        <View style={styles.tierToggle}>
          <TouchableOpacity
            style={[tierBtnStyle, selectedTier === 'pro' && styles.tierBtnActive]}
            onPress={() => setSelectedTier('pro')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tierBtnText, selectedTier === 'pro' && styles.tierBtnTextActive]}>PRO</Text>
            <Text style={styles.tierBtnPrice}>KES 250/mo</Text>
          </TouchableOpacity>
          <TouchableOpacity

            style={[tierBtnStyle, selectedTier === 'premium' && styles.tierBtnActive]}
            onPress={() => setSelectedTier('premium')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tierBtnText, selectedTier === 'premium' && styles.tierBtnTextActive]}>PREMIUM</Text>
            <Text style={styles.tierBtnPrice}>KES 500/mo</Text>
          </TouchableOpacity>
        </View>

        <View style={featuresListStyle}>
          {features.map((feature, i) => (
            <View key={i} style={styles.featureRow}>
              <View style={styles.featureDot} />
              <Text style={featureTextStyle}>{feature}</Text>
            </View>
          ))}
        </View>

        <View style={styles.packageRow}>
          {tierPlans.map((pkg) => (
            <TouchableOpacity
              key={pkg.id}
              style={packageBtnStyle}
              onPress={() => handlePurchase(pkg.id)}
              disabled={purchasing !== null}
              activeOpacity={0.8}
            >
              {purchasing === pkg.id ? (
                <ActivityIndicator size="small" color="#11181C" />
              ) : (
                <>
                  <Text style={packagePriceStyle}>{pkg.price}</Text>
                  <Text style={styles.packagePeriod}>{pkg.period}</Text>
                </>
              )}
            </TouchableOpacity>
          ))}
        </View>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <Text style={disclaimerStyle}>
          You&apos;ll be redirected to Pesapal to complete payment via M-Pesa, card, or Airtel Money. Cancel anytime.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  closeText: {
    color: '#4B5563',
    fontSize: 16,
    fontWeight: '600',
  },
  scrollContent: {
    alignItems: 'center',
  },
  brand: {
    color: '#0F766E',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 3,
    marginBottom: 14,
  },
  title: {
    color: '#11181C',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
  },
  titleAccent: {
    color: '#0F766E',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 24,
  },
  tierToggle: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginBottom: 24,
  },
  tierBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  tierBtnActive: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderColor: '#14B8A6',
  },
  tierBtnText: {
    color: '#4B5563',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1,
  },
  tierBtnTextActive: {
    color: '#0F766E',
  },
  tierBtnPrice: {
    color: '#4B5563',
    fontSize: 11,
    marginTop: 4,
  },
  featuresList: {
    width: '100%',
    gap: 10,
    marginBottom: 28,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  featureDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#14B8A6',
    marginTop: 6,
  },
  featureText: {
    color: '#4B5563',
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },
  packageRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginBottom: 16,
  },
  packageBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: '#14B8A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  packagePrice: {
    color: '#11181C',
    fontSize: 18,
    fontWeight: '900',
  },
  packagePeriod: {
    color: '#11181C',
    fontSize: 12,
    fontWeight: '600',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12,
  },
  disclaimer: {
    color: '#4B5563',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
  },
});

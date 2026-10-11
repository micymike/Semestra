import React, { useState, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, ActivityIndicator, ScrollView } from 'react-native';
import { getOfferings, purchasePackage, restorePurchases, getEntitlementState } from '@/lib/revenuecat-service';

interface PackageInfo {
  identifier: string;
  title: string;
  priceString: string;
  period: string;
  rawPrice: number;
}

const FALLBACK_PACKAGES: PackageInfo[] = [
  { identifier: 'pro_monthly', title: 'Pro', priceString: 'KES 250', period: '/month', rawPrice: 250 },
  { identifier: 'pro_annual', title: 'Pro', priceString: 'KES 2,500', period: '/year', rawPrice: 2500 },
  { identifier: 'premium_monthly', title: 'Premium', priceString: 'KES 500', period: '/month', rawPrice: 500 },
  { identifier: 'premium_annual', title: 'Premium', priceString: 'KES 5,000', period: '/year', rawPrice: 5000 },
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
}

export function WebPaywallContent({ onClose, onPurchased }: WebPaywallContentProps) {
  const [packages, setPackages] = useState<PackageInfo[]>(FALLBACK_PACKAGES);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedTier, setSelectedTier] = useState<'pro' | 'premium'>('pro');

  const handlePurchase = useCallback(async (pkgIdentifier: string) => {
    setPurchasing(pkgIdentifier);
    setError(null);
    try {
      const offering = await getOfferings();
      if (offering) {
        const pkg = offering.availablePackages.find((p) => p.identifier === pkgIdentifier);
        if (pkg) {
          await purchasePackage(pkg);
          onPurchased?.();
          onClose?.();
          return;
        }
      }
      setError('Unable to process purchase. Please set up products in RevenueCat dashboard.');
    } catch (err: any) {
      setError(err?.message ?? 'Purchase failed. Please try again.');
    } finally {
      setPurchasing(null);
    }
  }, [onClose, onPurchased]);

  const handleRestore = useCallback(async () => {
    setPurchasing('restore');
    try {
      const info = await restorePurchases();
      if (info) {
        const state = await getEntitlementState();
        if (state.isPro || state.isPremium) {
          onPurchased?.();
          onClose?.();
          return;
        }
      }
      setError('No previous purchases found.');
    } catch {
      setError('Restore failed. Please try again.');
    } finally {
      setPurchasing(null);
    }
  }, [onClose, onPurchased]);

  const tierPackages = packages.filter((p) =>
    selectedTier === 'pro' ? p.title.toLowerCase().includes('pro') : p.title.toLowerCase().includes('premium'),
  );

  const features = selectedTier === 'pro' ? PRO_FEATURES : PREMIUM_FEATURES;

  return (
    <View style={styles.page}>
      {onClose && (
        <TouchableOpacity style={styles.closeBtn} onPress={onClose} hitSlop={12}>
          <Text style={styles.closeText}>✕</Text>
        </TouchableOpacity>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.brand}>SEMESTRA</Text>
        <Text style={styles.title}>Unlock your full</Text>
        <Text style={styles.titleAccent}>learning power</Text>

        <View style={styles.tierToggle}>
          <TouchableOpacity
            style={[styles.tierBtn, selectedTier === 'pro' && styles.tierBtnActive]}
            onPress={() => setSelectedTier('pro')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tierBtnText, selectedTier === 'pro' && styles.tierBtnTextActive]}>PRO</Text>
            <Text style={styles.tierBtnPrice}>KES 250/mo</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tierBtn, selectedTier === 'premium' && styles.tierBtnActive]}
            onPress={() => setSelectedTier('premium')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tierBtnText, selectedTier === 'premium' && styles.tierBtnTextActive]}>PREMIUM</Text>
            <Text style={styles.tierBtnPrice}>KES 500/mo</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.featuresList}>
          {features.map((feature, i) => (
            <View key={i} style={styles.featureRow}>
              <View style={styles.featureDot} />
              <Text style={styles.featureText}>{feature}</Text>
            </View>
          ))}
        </View>

        <View style={styles.packageRow}>
          {tierPackages.map((pkg) => (
            <TouchableOpacity
              key={pkg.identifier}
              style={styles.packageBtn}
              onPress={() => handlePurchase(pkg.identifier)}
              disabled={purchasing !== null}
              activeOpacity={0.8}
            >
              {purchasing === pkg.identifier ? (
                <ActivityIndicator size="small" color="#000000" />
              ) : (
                <>
                  <Text style={styles.packagePrice}>{pkg.priceString}</Text>
                  <Text style={styles.packagePeriod}>{pkg.period}</Text>
                </>
              )}
            </TouchableOpacity>
          ))}
        </View>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <TouchableOpacity style={styles.restoreBtn} onPress={handleRestore} disabled={purchasing !== null}>
          <Text style={styles.restoreText}>
            {purchasing === 'restore' ? 'Restoring...' : 'Restore purchases'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.disclaimer}>
          Cancel anytime. Your subscription helps keep Semestra accessible to students.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#0a0a0a',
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
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  closeText: {
    color: '#9ca3af',
    fontSize: 16,
    fontWeight: '600',
  },
  scrollContent: {
    padding: 28,
    paddingTop: 36,
    alignItems: 'center',
    maxWidth: 460,
    width: '92%',
  },
  brand: {
    color: '#10b981',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 3,
    marginBottom: 14,
  },
  title: {
    color: '#ffffff',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
  },
  titleAccent: {
    color: '#10b981',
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
    backgroundColor: '#0f0f0f',
    borderWidth: 1,
    borderColor: '#1a1a1a',
  },
  tierBtnActive: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: '#10b981',
  },
  tierBtnText: {
    color: '#6b7280',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1,
  },
  tierBtnTextActive: {
    color: '#10b981',
  },
  tierBtnPrice: {
    color: '#4b5563',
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
    backgroundColor: '#10b981',
    marginTop: 6,
  },
  featureText: {
    color: '#d1d5db',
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
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  packagePrice: {
    color: '#000000',
    fontSize: 18,
    fontWeight: '900',
  },
  packagePeriod: {
    color: 'rgba(0,0,0,0.6)',
    fontSize: 12,
    fontWeight: '600',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12,
  },
  restoreBtn: {
    paddingVertical: 8,
    marginBottom: 12,
  },
  restoreText: {
    color: '#6b7280',
    fontSize: 13,
    fontWeight: '500',
  },
  disclaimer: {
    color: '#4b5563',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
  },
});
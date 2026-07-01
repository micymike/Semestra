import { SubscriptionService, BillingPeriod } from '@/lib/subscription-service';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const PLANS = {
  free: {
    label: 'Free',
    price: '0',
    color: '#6b7280',
    features: [
      'Local notes',
      'Browse public notes',
      'Partner chat',
      '1 quiz / day',
      '2 flashcard runs / day',
      'class management',
    ],
    monthly: 0,
    semester: 0,
    originalMonthly: 0,
    originalSemester: 0,
  },
  pro: {
    label: 'Pro',
    monthly: 199,
    semester: 799,
    originalMonthly: 332,
    originalSemester: 1332,
    color: '#3b82f6',
    features: [
      'Cloud notes sync',
      'Note sharing with study partners',
      'Unlimited quizzes and flashcards',
      'AI transcription',
      'Pomodoro and card notes view',
      'Bookmark tags',
      'Google Meet study sessions',
      '100 AI chats per day',
    ],
  },
  premium: {
    label: 'Premium',
    monthly: 299,
    semester: 949,
    originalMonthly: 498,
    originalSemester: 1582,
    color: '#8b5cf6',
    features: [
      'Everything in Pro',
      'Mock exam generator',
      'JKUAT-style exam generator',
      'AI exam predictor',
      'AI marking for written answers',
      'Weak topic analysis',
      'Personalized revision plans',
      'Unlimited transcription',
      'Blackboard tools and live study support',
      'Priority AI processing',
    ],
  },
};

export default function PricingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ status?: string; reason?: string; tracking?: string }>();
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const [loading, setLoading] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const bannerOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!params.status) return;
    let message = '';
    let type: 'success' | 'error' | 'info' = 'info';

    switch (params.status) {
      case 'success':
        message = 'Payment successful! Your plan is now active.';
        type = 'success';
        break;
      case 'activated':
        message = 'Your plan was already activated.';
        type = 'success';
        break;
      case 'failed':
        message = 'Payment was not completed. Please try again.';
        type = 'error';
        break;
      case 'error':
        message = params.reason === 'missing_id' ? 'No payment reference found.' : 'Something went wrong. Please contact support.';
        type = 'error';
        break;
    }

    if (message) {
      setBanner({ message, type });
      Animated.timing(bannerOpacity, { toValue: 1, duration: 300, useNativeDriver: true }).start();

      if (type === 'success') {
        setTimeout(() => router.replace('/(tabs)/settings'), 2000);
      }
    }
  }, [params.status]);

  const handleUpgrade = async (tier: 'pro' | 'premium') => {
    try {
      setLoading(tier);
      const checkout = await SubscriptionService.createCheckout(tier, period);
      await Linking.openURL(checkout.redirect_url);
      Alert.alert(
        'Complete payment',
        'After paying, you will be redirected back and your plan activates automatically.'
      );
    } catch (error: any) {
      Alert.alert('Checkout unavailable', error?.message || 'Please try again.');
    } finally {
      setLoading(null);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Plans & Pricing</Text>
        <View style={styles.backBtn} />
      </View>

      <Text style={styles.subtitle}>Secure Pesapal checkout. Prices verified on the server.</Text>

      {banner && (
        <Animated.View style={[styles.banner, banner.type === 'success' ? styles.bannerSuccess : styles.bannerError, { opacity: bannerOpacity }]}>
          <Text style={styles.bannerText}>{banner.message}</Text>
          {banner.type === 'error' && (
            <TouchableOpacity onPress={() => setBanner(null)}>
              <Text style={styles.bannerDismiss}>X</Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      )}

      <View style={styles.toggle}>
        <TouchableOpacity
          style={[styles.toggleBtn, period === 'monthly' && styles.toggleActive]}
          onPress={() => setPeriod('monthly')}
        >
          <Text style={[styles.toggleText, period === 'monthly' && styles.toggleTextActive]}>Monthly</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleBtn, period === 'semester' && styles.toggleActive]}
          onPress={() => setPeriod('semester')}
        >
          <Text style={[styles.toggleText, period === 'semester' && styles.toggleTextActive]}>Semester</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        {(['free', 'pro', 'premium'] as const).map((plan) => {
          const info = PLANS[plan];
          const isPaid = plan !== 'free';
          const price = isPaid ? (period === 'monthly' ? info.monthly : info.semester) : null;
          const original = isPaid ? (period === 'monthly' ? info.originalMonthly : info.originalSemester) : null;
          const suffix = period === 'monthly' ? '/mo' : '/sem';
          const highlighted = plan === 'premium';

          return (
            <View
              key={plan}
              style={[styles.card, highlighted && styles.premiumCard]}
            >
              <View style={styles.cardHeader}>
                <View>
                  <Text style={[styles.planLabel, { color: info.color }]}>{info.label}</Text>
                  {isPaid ? (
                    <View style={styles.priceRow}>
                      <Text style={styles.originalPrice}>{original} KSH</Text>
                      <Text style={styles.planPrice}>{price} KSH<Text style={styles.suffix}>{suffix}</Text></Text>
                      <View style={styles.badge}><Text style={styles.badgeText}>-40%</Text></View>
                    </View>
                  ) : (
                    <Text style={styles.planPrice}>Free</Text>
                  )}
                </View>
              </View>

              <View style={styles.features}>
                {info.features.map((f) => (
                  <View key={f} style={styles.featureRow}>
                    <Text style={[styles.check, highlighted && styles.premiumCheck]}>+</Text>
                    <Text style={styles.featureText}>{f}</Text>
                  </View>
                ))}
              </View>

              {isPaid && (
                <TouchableOpacity
                  style={[styles.upgradeBtn, highlighted && styles.premiumBtn]}
                  disabled={loading !== null}
                  onPress={() => handleUpgrade(plan)}
                >
                  <Text style={styles.upgradeBtnText}>
                    {loading === plan ? 'Opening...' : 'Upgrade'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000', paddingTop: 60 },
  banner: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginBottom: 16, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12 },
  bannerSuccess: { backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)' },
  bannerError: { backgroundColor: 'rgba(239,68,68,0.12)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.25)' },
  bannerText: { color: '#fff', fontSize: 13, fontWeight: '600', flex: 1 },
  bannerDismiss: { color: '#9ca3af', fontSize: 16, fontWeight: '800', marginLeft: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 8 },
  backBtn: { width: 60 },
  backText: { color: '#10b981', fontSize: 16, fontWeight: '700' },
  title: { color: '#fff', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  subtitle: { color: '#7a7a7a', fontSize: 12, textAlign: 'center', marginBottom: 16, paddingHorizontal: 20 },
  toggle: { flexDirection: 'row', backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#1a1a1a', padding: 4, marginHorizontal: 20, marginBottom: 20 },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  toggleActive: { backgroundColor: 'rgba(16,185,129,0.15)' },
  toggleText: { color: '#6b7280', fontSize: 13, fontWeight: '700' },
  toggleTextActive: { color: '#10b981' },
  list: { paddingHorizontal: 20 },
  card: { backgroundColor: '#080808', borderRadius: 18, borderWidth: 1, borderColor: '#1a1a1a', padding: 18, marginBottom: 16 },
  premiumCard: { borderColor: 'rgba(139,92,246,0.3)' },
  cardHeader: { marginBottom: 16 },
  planLabel: { fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  originalPrice: { color: '#6b7280', fontSize: 18, fontWeight: '700', textDecorationLine: 'line-through' },
  planPrice: { color: '#fff', fontSize: 30, fontWeight: '900' },
  suffix: { color: '#6b7280', fontSize: 14, fontWeight: '600' },
  badge: { backgroundColor: 'rgba(239,68,68,0.15)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: '#ef4444', fontSize: 11, fontWeight: '900' },
  upgradeBtn: { marginTop: 16, paddingVertical: 14, borderRadius: 12, backgroundColor: 'rgba(59,130,246,0.15)', borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)', alignItems: 'center' },
  premiumBtn: { backgroundColor: 'rgba(139,92,246,0.15)', borderColor: 'rgba(139,92,246,0.3)' },
  upgradeBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  features: { gap: 10 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  check: { color: '#3b82f6', fontSize: 14, fontWeight: '900', width: 20 },
  premiumCheck: { color: '#8b5cf6' },
  featureText: { color: '#9ca3af', fontSize: 13, flex: 1 },
});

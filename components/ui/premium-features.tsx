import { BillingPeriod, SubscriptionService, SubscriptionTier } from '@/lib/subscription-service';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const PRICING = {
  pro: {
    monthly: 250,
    semester: 800,
    label: 'Pro',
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
    monthly: 300,
    semester: 950,
    label: 'Premium',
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

interface PaymentProps {
  currentTier: SubscriptionTier;
  onUpgrade: (tier: SubscriptionTier) => void;
}

export function PremiumFeaturesCard({ currentTier, onUpgrade }: PaymentProps) {
  const [showPlans, setShowPlans] = useState(false);

  if (currentTier === 'premium') {
    return (
      <View style={styles.currentTierCard}>
        <Text style={styles.currentTierIcon}>Crown</Text>
        <Text style={styles.currentTierTitle}>Premium Active</Text>
        <Text style={styles.currentTierSub}>You have full access to Semestra exam and live study tools.</Text>
      </View>
    );
  }

  return (
    <View>
      <TouchableOpacity style={styles.upgradePrompt} onPress={() => setShowPlans(true)}>
        <Text style={styles.upgradeIcon}>Plan</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.upgradeTitle}>
            {currentTier === 'free' ? 'Upgrade to Pro or Premium' : 'Upgrade to Premium'}
          </Text>
          <Text style={styles.upgradeSub}>
            {currentTier === 'free'
              ? 'Pro starts at KSH 250/mo. Premium starts at KSH 300/mo.'
              : 'Premium unlocks exam AI, blackboard tools, and priority processing.'}
          </Text>
        </View>
        <Text style={styles.upgradeArrow}>Open</Text>
      </TouchableOpacity>

      <PricingModal
        visible={showPlans}
        currentTier={currentTier}
        onClose={() => setShowPlans(false)}
        onUpgrade={onUpgrade}
      />
    </View>
  );
}

function PricingModal({
  visible,
  currentTier,
  onClose,
  onUpgrade,
}: {
  visible: boolean;
  currentTier: SubscriptionTier;
  onClose: () => void;
  onUpgrade: (tier: SubscriptionTier) => void;
}) {
  const [selectedPeriod, setSelectedPeriod] = useState<BillingPeriod>('monthly');
  const [startingCheckout, setStartingCheckout] = useState(false);

  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [pollingTier, setPollingTier] = useState<Exclude<SubscriptionTier, 'free'> | null>(null);

  const pollForActivation = useCallback(async (targetTier: Exclude<SubscriptionTier, 'free'>) => {
    let attempts = 0;
    const maxAttempts = 20;

    pollingRef.current = setInterval(async () => {
      attempts++;
      try {
        const plan = await SubscriptionService.getCurrentPlan();
        if (plan?.plan_id === targetTier && plan?.status === 'active') {
          if (pollingRef.current) clearInterval(pollingRef.current);
          pollingRef.current = null;
          setPollingTier(null);
          Alert.alert('Payment confirmed', `Your ${targetTier === 'pro' ? 'Pro' : 'Premium'} plan is now active!`);
          return;
        }
      } catch {}

      if (attempts >= maxAttempts) {
        if (pollingRef.current) clearInterval(pollingRef.current);
        pollingRef.current = null;
        setPollingTier(null);
      }
    }, 3000);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && pollingTier) {
        if (pollingRef.current) clearInterval(pollingRef.current);
        pollForActivation(pollingTier);
      }
    });
    return () => sub.remove();
  }, [pollingTier, pollForActivation]);

  const handleUpgrade = async (tier: Exclude<SubscriptionTier, 'free'>) => {
    try {
      setStartingCheckout(true);
      const checkout = await SubscriptionService.createCheckout(tier, selectedPeriod);
      onClose();
      setPollingTier(tier);
      await Linking.openURL(checkout.redirect_url);
      onUpgrade(currentTier);
      pollForActivation(tier);
      Alert.alert(
        'Complete payment',
        'After paying, you will be redirected back and your plan activates automatically.'
      );
    } catch (error: any) {
      Alert.alert('Checkout unavailable', error?.message || 'Please try again in a moment.');
    } finally {
      setStartingCheckout(false);
    }
  };

  const intervals = [
    { key: 'monthly' as const, label: 'Monthly', suffix: '/mo' },
    { key: 'semester' as const, label: 'Semester', suffix: '/sem' },
  ];

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.card}>
          <View style={s.handle} />
          <Text style={s.title}>Choose Your Plan</Text>
          <Text style={s.subtitle}>Secure Pesapal checkout. Prices are verified on the server.</Text>

          <View style={s.intervalRow}>
            {intervals.map((interval) => (
              <TouchableOpacity
                key={interval.key}
                style={[s.intervalBtn, selectedPeriod === interval.key && s.intervalBtnActive]}
                onPress={() => setSelectedPeriod(interval.key)}
              >
                <Text style={[s.intervalText, selectedPeriod === interval.key && s.intervalTextActive]}>
                  {interval.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView style={s.plansList} showsVerticalScrollIndicator={false}>
            {currentTier !== 'pro' && (
              <PlanCard
                plan="pro"
                selectedPeriod={selectedPeriod}
                startingCheckout={startingCheckout}
                onUpgrade={() => handleUpgrade('pro')}
              />
            )}

            <PlanCard
              plan="premium"
              selectedPeriod={selectedPeriod}
              startingCheckout={startingCheckout}
              onUpgrade={() => handleUpgrade('premium')}
              highlighted
            />

            <View style={s.freeRef}>
              <Text style={s.freeRefTitle}>Free plan includes</Text>
              <Text style={s.freeRefText}>
                Local notes, public notes, partner chat, 1 quiz/day, and 2 flashcard runs/day.
              </Text>
            </View>
          </ScrollView>

          <TouchableOpacity style={s.closeBtn} onPress={onClose}>
            <Text style={s.closeBtnText}>Maybe Later</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function PlanCard({
  plan,
  selectedPeriod,
  startingCheckout,
  highlighted,
  onUpgrade,
}: {
  plan: 'pro' | 'premium';
  selectedPeriod: BillingPeriod;
  startingCheckout: boolean;
  highlighted?: boolean;
  onUpgrade: () => void;
}) {
  const info = PRICING[plan];
  const suffix = selectedPeriod === 'monthly' ? '/mo' : '/sem';

  return (
    <View style={[s.planCard, highlighted && s.premiumCard]}>
      <View style={s.planHeader}>
        <View>
          <Text style={[s.planLabel, highlighted && s.premiumLabel]}>{info.label}</Text>
          <Text style={[s.planPrice, highlighted && s.premiumPrice]}>
            {info[selectedPeriod]} KSH
            <Text style={s.planSuffix}>{suffix}</Text>
          </Text>
        </View>
        <TouchableOpacity
          style={[s.upgradeBtn, highlighted && s.premiumBtn]}
          disabled={startingCheckout}
          onPress={onUpgrade}
        >
          <Text style={s.upgradeBtnText}>{startingCheckout ? 'Opening...' : 'Upgrade'}</Text>
        </TouchableOpacity>
      </View>

      <View style={s.planFeatures}>
        {info.features.map((feature) => (
          <View key={feature} style={s.featureRow}>
            <Text style={[s.featureCheck, highlighted && s.premiumCheck]}>+</Text>
            <Text style={s.featureText}>{feature}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  currentTierCard: { backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616', padding: 20, alignItems: 'center', gap: 8 },
  currentTierIcon: { color: '#fbbf24', fontSize: 12, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  currentTierTitle: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  currentTierSub: { color: '#8a8a8a', fontSize: 12, textAlign: 'center' },
  upgradePrompt: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(16,185,129,0.08)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)', padding: 16 },
  upgradeIcon: { color: '#10b981', fontSize: 12, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  upgradeTitle: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  upgradeSub: { color: '#8a8a8a', fontSize: 11, marginTop: 2 },
  upgradeArrow: { color: '#10b981', fontSize: 12, fontWeight: '800' },
});

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0, padding: 24, paddingBottom: 40, maxHeight: '92%' },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  title: { fontSize: 24, fontWeight: '900', color: '#ffffff', textAlign: 'center', marginBottom: 4 },
  subtitle: { fontSize: 12, color: '#7a7a7a', textAlign: 'center', marginBottom: 20 },
  intervalRow: { flexDirection: 'row', backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#1a1a1a', padding: 4, marginBottom: 20 },
  intervalBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  intervalBtnActive: { backgroundColor: 'rgba(16,185,129,0.15)' },
  intervalText: { color: '#6b7280', fontSize: 12, fontWeight: '700' },
  intervalTextActive: { color: '#10b981' },
  plansList: { flex: 1, marginBottom: 16 },
  planCard: { backgroundColor: '#080808', borderRadius: 18, borderWidth: 1, borderColor: '#1a1a1a', padding: 18, marginBottom: 14 },
  premiumCard: { borderColor: 'rgba(139,92,246,0.3)' },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  planLabel: { color: '#3b82f6', fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  premiumLabel: { color: '#8b5cf6' },
  planPrice: { color: '#ffffff', fontSize: 28, fontWeight: '900', marginTop: 4 },
  premiumPrice: { color: '#c4b5fd' },
  planSuffix: { color: '#6b7280', fontSize: 14, fontWeight: '600' },
  upgradeBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(59,130,246,0.15)', borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)' },
  premiumBtn: { backgroundColor: 'rgba(139,92,246,0.15)', borderColor: 'rgba(139,92,246,0.3)' },
  upgradeBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  planFeatures: { gap: 10 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureCheck: { color: '#3b82f6', fontSize: 14, fontWeight: '900', width: 20 },
  premiumCheck: { color: '#8b5cf6' },
  featureText: { color: '#9ca3af', fontSize: 13, flex: 1 },
  freeRef: { backgroundColor: '#060606', borderRadius: 12, padding: 14, marginTop: 4 },
  freeRefTitle: { color: '#9ca3af', fontSize: 11, fontWeight: '800', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.6 },
  freeRefText: { color: '#7a7a7a', fontSize: 11, lineHeight: 16 },
  closeBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', alignItems: 'center' },
  closeBtnText: { color: '#9ca3af', fontSize: 14, fontWeight: '700' },
});

import { SubscriptionService, SubscriptionTier, FeatureKey } from '@/lib/subscription-service';
import { storage } from '@/lib/storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const PRICING = {
  go: {
    monthly: 200,
    weekly: 60,
    daily: 10,
    label: 'GO',
    color: '#3b82f6',
    features: [
      'Cloud notes sync',
      'Note sharing with partners',
      'AI Quiz Generator (20 questions)',
      'Organize notes on cloud',
      'Study partner chat + streaks',
      'Google Meet study sessions',
    ],
  },
  premium: {
    monthly: 300,
    weekly: 90,
    daily: 15,
    label: 'Premium',
    color: '#8b5cf6',
    features: [
      'Everything in GO',
      'Bookmark tags for notes',
      'Assignment tools',
      'Mock exam generator',
      'Card/Kanban note view',
      'Video conference with AI transcribe',
      'Blackboard / Chalkboard tools',
    ],
  },
};

const FEATURE_ICONS: Record<string, string> = {
  offline_notes: '📝',
  cloud_notes: '☁️',
  flashcards: '🃏',
  study_partner: '🤝',
  partner_chat: '💬',
  note_sharing: '📤',
  quiz_generator: '✍️',
  bookmark_tags: '🏷️',
  assignment_tools: '📋',
  mock_exam_generator: '📝',
  card_view: '📇',
  video_conference: '📹',
  transcription: '🎙️',
  blackboard: '🖊️',
};

interface PaymentSimProps {
  currentTier: SubscriptionTier;
  onUpgrade: (tier: SubscriptionTier) => void;
}

export function PremiumFeaturesCard({ currentTier, onUpgrade }: PaymentSimProps) {
  const [showPlans, setShowPlans] = useState(false);

  if (currentTier === 'premium') {
    return (
      <View style={styles.currentTierCard}>
        <Text style={styles.currentTierIcon}>👑</Text>
        <Text style={styles.currentTierTitle}>Premium Active</Text>
        <Text style={styles.currentTierSub}>You have full access to all features</Text>
      </View>
    );
  }

  return (
    <View>
      <TouchableOpacity style={styles.upgradePrompt} onPress={() => setShowPlans(true)}>
        <Text style={styles.upgradeIcon}>✨</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.upgradeTitle}>
            {currentTier === 'free' ? 'Upgrade to GO or Premium' : 'Upgrade to Premium'}
          </Text>
          <Text style={styles.upgradeSub}>
            {currentTier === 'free'
              ? 'GO: 200 KSH/mo • Premium: 300 KSH/mo'
              : 'Premium: 300 KSH/mo — unlock everything'}
          </Text>
        </View>
        <Text style={styles.upgradeArrow}>→</Text>
      </TouchableOpacity>

      <PricingModal visible={showPlans} currentTier={currentTier} onClose={() => setShowPlans(false)} onUpgrade={onUpgrade} />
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
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'weekly' | 'daily'>('monthly');

  const handleUpgrade = async (tier: 'go' | 'premium') => {
    await SubscriptionService.setTier(tier as SubscriptionTier);
    onUpgrade(tier as SubscriptionTier);
    onClose();
    Alert.alert(
      'Upgrade Successful!',
      `You are now on the ${tier.toUpperCase()} plan (Dev Simulation). Swipe down to refresh.`
    );
  };

  const intervals = [
    { key: 'daily' as const, label: 'Per Day', suffix: '/day' },
    { key: 'weekly' as const, label: 'Per Week', suffix: '/wk' },
    { key: 'monthly' as const, label: 'Per Month', suffix: '/mo' },
  ];

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.card}>
          <View style={s.handle} />
          <Text style={s.title}>Choose Your Plan</Text>
          <Text style={s.subtitle}>Dev Simulation — no real payment required</Text>

          {/* Interval Toggle */}
          <View style={s.intervalRow}>
            {intervals.map((int) => (
              <TouchableOpacity
                key={int.key}
                style={[s.intervalBtn, selectedPlan === int.key && s.intervalBtnActive]}
                onPress={() => setSelectedPlan(int.key)}
              >
                <Text style={[s.intervalText, selectedPlan === int.key && s.intervalTextActive]}>
                  {int.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Plans */}
          <ScrollView style={s.plansList} showsVerticalScrollIndicator={false}>
            {/* GO Plan */}
            {currentTier !== 'go' && (
              <View style={s.planCard}>
                <View style={s.planHeader}>
                  <View>
                    <Text style={s.planLabel}>GO</Text>
                    <Text style={s.planPrice}>
                      {PRICING.go[selectedPlan]} KSH
                      <Text style={s.planSuffix}>{intervals.find((i) => i.key === selectedPlan)?.suffix}</Text>
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={s.upgradeBtn}
                    onPress={() => handleUpgrade('go')}
                  >
                    <Text style={s.upgradeBtnText}>Upgrade</Text>
                  </TouchableOpacity>
                </View>
                <View style={s.planFeatures}>
                  {PRICING.go.features.map((f, i) => (
                    <View key={i} style={s.featureRow}>
                      <Text style={s.featureCheck}>✓</Text>
                      <Text style={s.featureText}>{f}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Premium Plan */}
            <View style={[s.planCard, s.premiumCard]}>
              {currentTier === 'go' && (
                <View style={s.bestBadge}>
                  <Text style={s.bestBadgeText}>BEST VALUE</Text>
                </View>
              )}
              <View style={s.planHeader}>
                <View>
                  <Text style={[s.planLabel, s.premiumLabel]}>Premium</Text>
                  <Text style={[s.planPrice, s.premiumPrice]}>
                    {PRICING.premium[selectedPlan]} KSH
                    <Text style={s.planSuffix}>{intervals.find((i) => i.key === selectedPlan)?.suffix}</Text>
                  </Text>
                </View>
                <TouchableOpacity
                  style={[s.upgradeBtn, s.premiumBtn]}
                  onPress={() => handleUpgrade('premium')}
                >
                  <Text style={s.upgradeBtnText}>Upgrade</Text>
                </TouchableOpacity>
              </View>
              <View style={s.planFeatures}>
                {PRICING.premium.features.map((f, i) => (
                  <View key={i} style={s.featureRow}>
                    <Text style={[s.featureCheck, s.premiumCheck]}>✓</Text>
                    <Text style={s.featureText}>{f}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Current free features reference */}
            <View style={s.freeRef}>
              <Text style={s.freeRefTitle}>Free plan includes:</Text>
              <Text style={s.freeRefText}>
                Offline notes, flashcards, study partner chat, card view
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

const styles = StyleSheet.create({
  currentTierCard: { backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616', padding: 20, alignItems: 'center', gap: 8 },
  currentTierIcon: { fontSize: 32 },
  currentTierTitle: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  currentTierSub: { color: '#4a4a4a', fontSize: 12, textAlign: 'center' },
  upgradePrompt: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(16,185,129,0.08)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)', padding: 16 },
  upgradeIcon: { fontSize: 24 },
  upgradeTitle: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  upgradeSub: { color: '#4a4a4a', fontSize: 11, marginTop: 2 },
  upgradeArrow: { color: '#10b981', fontSize: 18, fontWeight: '600' },
});

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0, padding: 24, paddingBottom: 40, maxHeight: '92%' },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  title: { fontSize: 24, fontWeight: '900', color: '#ffffff', textAlign: 'center', marginBottom: 4 },
  subtitle: { fontSize: 12, color: '#4a4a4a', textAlign: 'center', marginBottom: 20 },
  intervalRow: { flexDirection: 'row', backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#1a1a1a', padding: 4, marginBottom: 20 },
  intervalBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  intervalBtnActive: { backgroundColor: 'rgba(16,185,129,0.15)' },
  intervalText: { color: '#4a4a4a', fontSize: 12, fontWeight: '700' },
  intervalTextActive: { color: '#10b981' },
  plansList: { flex: 1, marginBottom: 16 },
  planCard: { backgroundColor: '#080808', borderRadius: 18, borderWidth: 1, borderColor: '#1a1a1a', padding: 18, marginBottom: 14 },
  premiumCard: { borderColor: 'rgba(139,92,246,0.3)' },
  bestBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(139,92,246,0.15)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)', marginBottom: 12 },
  bestBadgeText: { color: '#a78bfa', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  planLabel: { color: '#3b82f6', fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  premiumLabel: { color: '#8b5cf6' },
  planPrice: { color: '#ffffff', fontSize: 28, fontWeight: '900', marginTop: 4 },
  premiumPrice: { color: '#c4b5fd' },
  planSuffix: { color: '#4a4a4a', fontSize: 14, fontWeight: '600' },
  upgradeBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(59,130,246,0.15)', borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)' },
  premiumBtn: { backgroundColor: 'rgba(139,92,246,0.15)', borderColor: 'rgba(139,92,246,0.3)' },
  upgradeBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  planFeatures: { gap: 10 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureCheck: { color: '#3b82f6', fontSize: 14, fontWeight: '700', width: 20 },
  premiumCheck: { color: '#8b5cf6' },
  featureText: { color: '#9ca3af', fontSize: 13, flex: 1 },
  freeRef: { backgroundColor: '#060606', borderRadius: 12, padding: 14, marginTop: 4 },
  freeRefTitle: { color: '#6b7280', fontSize: 11, fontWeight: '700', marginBottom: 4 },
  freeRefText: { color: '#4a4a4a', fontSize: 11, lineHeight: 16 },
  closeBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', alignItems: 'center' },
  closeBtnText: { color: '#6b7280', fontSize: 14, fontWeight: '700' },
});

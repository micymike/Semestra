import { SubscriptionService, SubscriptionTier } from '@/lib/subscription-service';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const PRICING = {
  pro: {
    monthly: 199,
    semester: 799,
    originalMonthly: 332,
    originalSemester: 1332,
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
    monthly: 299,
    semester: 949,
    originalMonthly: 498,
    originalSemester: 1582,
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
}

export function PremiumFeaturesCard({ currentTier }: PaymentProps) {
  const router = useRouter();
  const [planInfo, setPlanInfo] = useState<any>(null);
  const [startingTrial, setStartingTrial] = useState(false);

  useEffect(() => {
    SubscriptionService.getCurrentPlan().then(setPlanInfo).catch(() => {});
  }, []);

  const isTrialing = planInfo?.source === 'trial' && planInfo?.status === 'trialing';
  const trialEndsAt = planInfo?.ends_at ? new Date(planInfo.ends_at) : null;
  const trialDaysLeft = trialEndsAt
    ? Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86400000))
    : 0;

  const handleStartTrial = async () => {
    try {
      setStartingTrial(true);
      const result = await SubscriptionService.startPremiumTrial();
      if (result?.started) {
        setPlanInfo({ ...planInfo, status: 'trialing', source: 'trial', ends_at: result.ends_at });
        Alert.alert('Trial started', `You have 3 days of Premium free. Explore all features!`);
      } else {
        Alert.alert('Trial unavailable', result?.reason || 'You are not eligible for a trial at this time.');
      }
    } catch (error: any) {
      Alert.alert('Trial unavailable', error?.message || 'Could not start trial.');
    } finally {
      setStartingTrial(false);
    }
  };

  if (currentTier === 'premium' && !isTrialing) {
    return (
      <View style={styles.currentTierCard}>
        <Text style={styles.currentTierIcon}>Crown</Text>
        <Text style={styles.currentTierTitle}>Premium Active</Text>
        <Text style={styles.currentTierSub}>You have full access to Semestra exam and live study tools.</Text>
      </View>
    );
  }

  if (isTrialing) {
    return (
      <View style={styles.currentTierCard}>
        <Text style={styles.currentTierIcon}>Trial</Text>
        <Text style={styles.currentTierTitle}>Premium Trial — {trialDaysLeft} day{trialDaysLeft !== 1 ? 's' : ''} left</Text>
        <Text style={styles.currentTierSub}>
          You're on a 3-day free trial with full Premium access. Subscribe before it ends to keep features.
        </Text>
        <TouchableOpacity style={styles.upgradePrompt} onPress={() => router.push('/pricing')}>
          <Text style={styles.upgradeIcon}>Subscribe</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.upgradeTitle}>Subscribe to keep Premium</Text>
            <Text style={styles.upgradeSub}>Pro KSH 199/mo or Premium KSH 299/mo</Text>
          </View>
          <Text style={styles.upgradeArrow}>Open</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View>
      {currentTier === 'free' && (
        <TouchableOpacity
          style={[styles.upgradePrompt, { marginBottom: 10, borderColor: 'rgba(139,92,246,0.3)' }]}
          onPress={handleStartTrial}
          disabled={startingTrial}
        >
          <Text style={[styles.upgradeIcon, { color: '#8b5cf6' }]}>Free</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.upgradeTitle}>Try Premium Free for 3 Days</Text>
            <Text style={styles.upgradeSub}>Full access. No risk. Cancel anytime.</Text>
          </View>
          <Text style={[styles.upgradeArrow, { color: '#8b5cf6' }]}>{startingTrial ? '...' : '>'}</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.upgradePrompt} onPress={() => router.push('/pricing')}>
        <Text style={styles.upgradeIcon}>Plan</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.upgradeTitle}>
            {currentTier === 'free' ? 'Upgrade to Pro or Premium' : 'Upgrade to Premium'}
          </Text>
          <Text style={styles.upgradeSub}>
            {currentTier === 'free'
              ? 'Pro starts at KSH 199/mo. Premium starts at KSH 299/mo.'
              : 'Premium unlocks exam AI, blackboard tools, and priority processing.'}
          </Text>
        </View>
        <Text style={styles.upgradeArrow}>Open</Text>
      </TouchableOpacity>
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



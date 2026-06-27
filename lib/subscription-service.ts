import AsyncStorage from '@react-native-async-storage/async-storage';

export type SubscriptionTier = 'free' | 'go' | 'premium';

export type FeatureKey =
  | 'offline_notes'
  | 'cloud_notes'
  | 'flashcards'
  | 'study_partner'
  | 'partner_chat'
  | 'note_sharing'
  | 'quiz_generator'
  | 'bookmark_tags'
  | 'assignment_tools'
  | 'mock_exam_generator'
  | 'card_view'
  | 'video_conference'
  | 'transcription'
  | 'blackboard';

const STORAGE_KEY = '@semestra_subscription_tier';

const TIER_FEATURES: Record<SubscriptionTier, FeatureKey[]> = {
  free: ['offline_notes', 'flashcards', 'study_partner', 'partner_chat', 'card_view'],
  go: [
    'offline_notes',
    'cloud_notes',
    'flashcards',
    'study_partner',
    'partner_chat',
    'note_sharing',
    'quiz_generator',
    'card_view',
  ],
  premium: [
    'offline_notes',
    'cloud_notes',
    'flashcards',
    'study_partner',
    'partner_chat',
    'note_sharing',
    'quiz_generator',
    'bookmark_tags',
    'assignment_tools',
    'mock_exam_generator',
    'card_view',
    'video_conference',
    'transcription',
    'blackboard',
  ],
};

export const SubscriptionService = {
  async getTier(): Promise<SubscriptionTier> {
    const value = await AsyncStorage.getItem(STORAGE_KEY);
    if (value === 'go' || value === 'premium' || value === 'free') return value;
    return 'free';
  },

  async setTier(tier: SubscriptionTier): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEY, tier);
  },

  async clearTier(): Promise<void> {
    await AsyncStorage.removeItem(STORAGE_KEY);
  },

  async hasFeature(feature: FeatureKey): Promise<boolean> {
    const tier = await this.getTier();
    return TIER_FEATURES[tier].includes(feature);
  },

  featuresFor(tier: SubscriptionTier): FeatureKey[] {
    return TIER_FEATURES[tier];
  },
};


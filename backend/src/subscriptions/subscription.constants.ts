export type PlanId = 'free' | 'pro' | 'premium';
export type BillingPeriod = 'monthly' | 'semester';

export type FeatureKey =
  | 'local_notes'
  | 'browse_public_notes'
  | 'partner_chat'
  | 'cloud_sync'
  | 'note_sharing'
  | 'quiz_generator'
  | 'flashcards'
  | 'ai_transcription'
  | 'pomodoro'
  | 'card_view'
  | 'bookmark_tags'
  | 'google_meet_sessions'
  | 'ai_chat'
  | 'mock_exam_generator'
  | 'jkuat_exam_generator'
  | 'ai_exam_predictor'
  | 'ai_marks_written_answers'
  | 'weak_topic_analysis'
  | 'personalized_revision_plans'
  | 'blackboard_tools'
  | 'live_study_support'
  | 'priority_ai_processing';

export type AiAction = 'quiz_generator' | 'flashcards' | 'ai_chat' | 'ai_transcription';

export interface PlanDefinition {
  id: PlanId;
  label: string;
  description: string;
  prices: Record<BillingPeriod, number>;
  features: FeatureKey[];
  aiDailyLimits: Partial<Record<AiAction, number>>;
}

export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    label: 'Free',
    description: 'Device-first studying with limited AI support.',
    prices: { monthly: 0, semester: 0 },
    features: ['local_notes', 'browse_public_notes', 'partner_chat', 'quiz_generator', 'flashcards'],
    aiDailyLimits: {
      quiz_generator: 1,
      flashcards: 2,
      ai_chat: 0,
      ai_transcription: 0,
    },
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    description: 'Cloud study workflow for active learners and study partners.',
    prices: { monthly: 250, semester: 800 },
    features: [
      'local_notes',
      'browse_public_notes',
      'partner_chat',
      'cloud_sync',
      'note_sharing',
      'quiz_generator',
      'flashcards',
      'ai_transcription',
      'pomodoro',
      'card_view',
      'bookmark_tags',
      'google_meet_sessions',
      'ai_chat',
    ],
    aiDailyLimits: {
      quiz_generator: -1,
      flashcards: -1,
      ai_chat: 100,
      ai_transcription: 20,
    },
  },
  premium: {
    id: 'premium',
    label: 'Premium',
    description: 'Exam-focused AI, deeper analytics, and live study tools.',
    prices: { monthly: 300, semester: 950 },
    features: [
      'local_notes',
      'browse_public_notes',
      'partner_chat',
      'cloud_sync',
      'note_sharing',
      'quiz_generator',
      'flashcards',
      'ai_transcription',
      'pomodoro',
      'card_view',
      'bookmark_tags',
      'google_meet_sessions',
      'ai_chat',
      'mock_exam_generator',
      'jkuat_exam_generator',
      'ai_exam_predictor',
      'ai_marks_written_answers',
      'weak_topic_analysis',
      'personalized_revision_plans',
      'blackboard_tools',
      'live_study_support',
      'priority_ai_processing',
    ],
    aiDailyLimits: {
      quiz_generator: -1,
      flashcards: -1,
      ai_chat: -1,
      ai_transcription: -1,
    },
  },
};

export const TRIAL_DAYS = 3;

export function normalizePlanId(planId: string): PlanId {
  if (planId === 'go') return 'pro';
  if (planId === 'free' || planId === 'pro' || planId === 'premium') return planId;
  throw new Error('Unsupported subscription plan');
}

export function getPlanPrice(planId: PlanId, billingPeriod: BillingPeriod): number {
  return PLAN_CATALOG[planId].prices[billingPeriod];
}

export function getPaidPlanDurationDays(billingPeriod: BillingPeriod): number {
  return billingPeriod === 'semester' ? 120 : 30;
}

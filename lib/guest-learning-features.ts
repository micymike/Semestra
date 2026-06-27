export type GuestLearningFeatureKey =
  | 'note_organizer'
  | 'ai_study_tools'
  | 'shared_learning'
  | 'smart_filtering'

export interface GuestLearningFeature {
  key: GuestLearningFeatureKey
  title: string
  subtitle: string
  description: string
  bullets: string[]
}

export const GUEST_LEARNING_FEATURES: GuestLearningFeature[] = [
  {
    key: 'note_organizer',
    title: 'Note organizer',
    subtitle: 'Folders, tags, labels, searchable notes',
    description:
      'Keep notes structured by topic, upload type, and importance so students can find the right material fast.',
    bullets: ['Folders by unit or topic', 'Tags and color labels', 'Fast search across notes'],
  },
  {
    key: 'ai_study_tools',
    title: 'AI study tools',
    subtitle: 'Flashcards, study buddy, quiz/help modes',
    description:
      'Help students revise faster with guided explanations, flashcard generation, and quick practice modes.',
    bullets: ['Flashcard generation', 'Study buddy chat', 'Quiz and help modes'],
  },
  {
    key: 'shared_learning',
    title: 'Shared learning',
    subtitle: 'Study groups, shared notes, peer collaboration',
    description:
      'Make it easy for students to learn together through shared resources and collaborative spaces.',
    bullets: ['Study groups', 'Shared notes', 'Peer collaboration'],
  },
  {
    key: 'smart_filtering',
    title: 'Smart filtering',
    subtitle: 'By year, semester, unit, class, upload type',
    description:
      'Let students narrow content instantly with filters that match how they actually study.',
    bullets: ['Year and semester filters', 'Unit and class filters', 'Upload-type filters'],
  },
]

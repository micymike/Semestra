import { FlashcardStudio } from '@/components/flashcard/flashcard-studio';
import { NotesOrganizer } from '@/components/notes/notes-organizer';
import { QuizStudio } from '@/components/quiz/quiz-studio';
import { useAuth } from '@/contexts/auth-context';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

const ChevronLeft = ({ size = 16, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M15 18l-6-6 6-6" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const SparkIcon = ({ size = 14, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinejoin="round"
    />
  </Svg>
);

type SectionKey = 'organizer' | 'flashcards' | 'quiz';

const SECTIONS: { key: SectionKey; label: string; icon: string }[] = [
  { key: 'organizer', label: 'Notes', icon: '📝' },
  { key: 'flashcards', label: 'Flashcards', icon: '🏏' },
  { key: 'quiz', label: 'Quiz Gen', icon: '✍️' },
];

export default function StudyHubScreen() {
  const { user, subscriptionTier } = useAuth();
  const insets = useSafeAreaInsets();
  const isGuest = !user;
  const [activeSection, setActiveSection] = useState<SectionKey>('organizer');

  const requireAuthForStudyTool = (section: SectionKey) => {
    if (!isGuest || section === 'organizer') {
      setActiveSection(section);
      return;
    }
    Alert.alert(
      'Save your study magic',
      'Quiz and flashcard generation needs an account so Semestra can protect your AI credits, keep your progress, and bring your decks back when you return.',
      [
        { text: 'Keep browsing', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ],
    );
  };

  const renderSection = () => {
    switch (activeSection) {
      case 'organizer':
        return <NotesOrganizer isGuest={isGuest} />;
      case 'flashcards':
        return <FlashcardStudio isGuest={isGuest} subscriptionTier={subscriptionTier} />;
      case 'quiz':
        return <QuizStudio isGuest={isGuest} subscriptionTier={subscriptionTier} />;
      default:
        return null;
    }
  };

  return (
    <ScrollView style={[styles.root, { paddingTop: insets.top }]} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={16} color="#10b981" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>STUDY HUB</Text>
          <Text style={styles.headerTitle}>{activeSection === 'organizer' ? 'Notes' : activeSection === 'flashcards' ? 'Flashcards' : 'Quiz Generator'}</Text>
        </View>
        <View style={styles.tierBadge}>
          <SparkIcon size={10} color="#10b981" />
          <Text style={styles.tierText}>{subscriptionTier.toUpperCase()}</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll} contentContainerStyle={styles.tabContainer}>
        {SECTIONS.map((section) => {
          const active = activeSection === section.key;
          return (
            <TouchableOpacity
              key={section.key}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => requireAuthForStudyTool(section.key)}
              activeOpacity={0.8}
            >
              <Text style={styles.tabIcon}>{section.icon}</Text>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{section.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.contentArea}>
        {renderSection()}
      </View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  pageContent: { paddingBottom: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#111111',
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: '#10b981', letterSpacing: 2, fontWeight: '700' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff' },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
  },
  tierText: { color: '#10b981', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  tabScroll: { maxHeight: 40, marginVertical: 8 },
  tabContainer: { paddingHorizontal: 20, gap: 4, alignItems: 'center' },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#080808',
    borderWidth: 1,
    borderColor: '#161616',
    marginRight: 4,
  },
  tabActive: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.3)' },
  tabIcon: { fontSize: 12 },
  tabLabel: { color: '#6b7280', fontSize: 10, fontWeight: '700' },
  tabLabelActive: { color: '#10b981' },
  contentArea: { paddingHorizontal: 16, paddingTop: 8 },
});

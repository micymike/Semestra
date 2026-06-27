import { FlashcardStudio } from '@/components/flashcard/flashcard-studio';
import { NotesOrganizer } from '@/components/notes/notes-organizer';
import { QuizStudio } from '@/components/quiz/quiz-studio';
import { useAuth } from '@/contexts/auth-context';
import { aiTutorTools } from '@/lib/ai-tutor-tools';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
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

const TerminalIcon = ({ size = 14, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M4 17l6-6-6-6M12 19h8" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

type SectionKey = 'organizer' | 'flashcards' | 'quiz' | 'tools';
type ToolUsageStat = { tool: string; usage: number; avgDuration: number };

const SECTIONS: { key: SectionKey; label: string; icon: string }[] = [
  { key: 'organizer', label: 'Notes', icon: '📝' },
  { key: 'flashcards', label: 'Flashcards', icon: '🏏' },
  { key: 'quiz', label: 'Quiz Gen', icon: '✍️' },
  { key: 'tools', label: 'AI Tools', icon: '✦' },
];

function getOpenToolCount(section: SectionKey) {
  switch (section) {
    case 'organizer':
      return '1';
    case 'flashcards':
      return '1';
    case 'quiz':
      return '1';
    case 'tools':
      return '6+';
    default:
      return '0';
  }
}

export default function StudyHubScreen() {
  const { subscriptionTier, user } = useAuth();
  const insets = useSafeAreaInsets();
  const isGuest = !user;
  const [activeSection, setActiveSection] = useState<SectionKey>('organizer');

  const renderSection = () => {
    switch (activeSection) {
      case 'organizer':
        return <NotesOrganizer subscriptionTier={subscriptionTier} isGuest={isGuest} />;
      case 'flashcards':
        return <FlashcardStudio subscriptionTier={subscriptionTier} isGuest={isGuest} />;
      case 'quiz':
        return <QuizStudio subscriptionTier={subscriptionTier} isGuest={isGuest} />;
      case 'tools':
        return <AIToolsSection subscriptionTier={subscriptionTier} isGuest={isGuest} />;
      default:
        return null;
    }
  };

  return (
    <ScrollView style={[styles.root, { paddingTop: insets.top }]} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
      <View>
      {/* Header + tabs: fixed scrollable area */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={16} color="#10b981" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>STUDY HUB</Text>
          <Text style={styles.headerTitle}>{activeSection === 'organizer' ? 'Notes' : activeSection === 'flashcards' ? 'Flashcards' : activeSection === 'quiz' ? 'Quiz Generator' : 'AI Tools'}</Text>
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
              onPress={() => setActiveSection(section.key)}
              activeOpacity={0.8}
            >
              <Text style={styles.tabIcon}>{section.icon}</Text>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{section.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Section content: takes remaining space, scrolls internally */}
      <View style={styles.contentArea}>
        {renderSection()}
      </View>
      </View>
    </ScrollView>
  );
}

function AIToolsSection({ subscriptionTier, isGuest }: { subscriptionTier: string; isGuest: boolean }) {
  const [availableTools, setAvailableTools] = useState<any[]>([]);
  const [selectedTool, setSelectedTool] = useState<string | null>(null);
  const isPremium = subscriptionTier === 'premium';
  const isGO = subscriptionTier === 'go' || isPremium;

  useEffect(() => {
    setAvailableTools(aiTutorTools.getAllTools());
  }, []);

  const selectedToolData =
    availableTools.find((tool: any) => tool.command === selectedTool) || availableTools[0] || null;

  return (
    <ScrollView style={styles.toolsScroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.toolsStrip}>
        {availableTools
          .filter((t: any) => t.command !== '/help')
          .slice(0, 6)
          .map((tool: any) => {
            const active = selectedTool === tool.command;
            return (
              <TouchableOpacity
                key={tool.command}
                style={[styles.toolCard, active && styles.toolCardActive]}
                onPress={() => setSelectedTool(tool.command)}
              >
                <View style={styles.toolCardTop}>
                  <View style={[styles.toolIconBox, active && styles.toolIconBoxActive]}>
                    <TerminalIcon size={12} color={active ? '#10b981' : '#6b7280'} />
                  </View>
                  <Text style={[styles.toolCardTitle, active && styles.toolCardTitleActive]}>{tool.label}</Text>
                </View>
                <Text style={styles.toolCardDesc}>{tool.description}</Text>
                <Text style={styles.toolCardCmd}>{tool.command}</Text>
              </TouchableOpacity>
            );
          })}
      </ScrollView>

      <View style={styles.premiumFeatureCard}>
        <Text style={styles.premiumFeatureIcon}>📹</Text>
        <View style={styles.premiumFeatureBody}>
          <Text style={styles.premiumFeatureTitle}>Video Conference</Text>
        </View>
        {isGO || isPremium ? (
          <TouchableOpacity style={styles.premiumFeatureBtn} onPress={() => Alert.alert('Video Conference', 'Google Meet integration coming soon.')}>
            <Text style={styles.premiumFeatureBtnText}>Launch</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.premiumFeatureBadge}><Text style={styles.premiumFeatureBadgeText}>GO+</Text></View>
        )}
      </View>

      <View style={styles.premiumFeatureCard}>
        <Text style={styles.premiumFeatureIcon}>🖊️</Text>
        <View style={styles.premiumFeatureBody}>
          <Text style={styles.premiumFeatureTitle}>AI Blackboard</Text>
        </View>
        {isPremium ? (
          <TouchableOpacity style={styles.premiumFeatureBtn} onPress={() => Alert.alert('Blackboard', 'Coming soon.')}>
            <Text style={styles.premiumFeatureBtnText}>Open</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.premiumFeatureBadge}><Text style={styles.premiumFeatureBadgeText}>PREMIUM</Text></View>
        )}
      </View>

      <View style={styles.premiumFeatureCard}>
        <Text style={styles.premiumFeatureIcon}>🎙️</Text>
        <View style={styles.premiumFeatureBody}>
          <Text style={styles.premiumFeatureTitle}>AI Transcription</Text>
        </View>
        {isPremium ? (
          <TouchableOpacity style={styles.premiumFeatureBtn} onPress={() => Alert.alert('Transcription', 'Coming soon.')}>
            <Text style={styles.premiumFeatureBtnText}>Start</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.premiumFeatureBadge}><Text style={styles.premiumFeatureBadgeText}>PREMIUM</Text></View>
        )}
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
  toolsScroll: { flex: 1 },
  toolsStrip: { marginBottom: 12, paddingHorizontal: 0 },
  toolCard: { width: 140, backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#161616', padding: 12, marginRight: 8 },
  toolCardActive: { borderColor: 'rgba(16,185,129,0.35)', backgroundColor: '#0c1110' },
  toolCardTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  toolIconBox: { width: 24, height: 24, borderRadius: 6, backgroundColor: '#111111', borderWidth: 1, borderColor: '#1e1e1e', alignItems: 'center', justifyContent: 'center' },
  toolIconBoxActive: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.3)' },
  toolCardTitle: { color: '#ffffff', fontSize: 11, fontWeight: '700', flex: 1 },
  toolCardTitleActive: { color: '#d1fae5' },
  toolCardDesc: { color: '#6b7280', fontSize: 9, lineHeight: 12, marginBottom: 6 },
  toolCardCmd: { color: '#4b5563', fontSize: 8, fontFamily: 'monospace' },
  premiumFeatureCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#080808', borderRadius: 12, borderWidth: 1, borderColor: '#161616', padding: 12, marginBottom: 8 },
  premiumFeatureIcon: { fontSize: 16 },
  premiumFeatureBody: { flex: 1 },
  premiumFeatureTitle: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  premiumFeatureBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)' },
  premiumFeatureBtnText: { color: '#10b981', fontSize: 9, fontWeight: '800' },
  premiumFeatureBadge: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, backgroundColor: 'rgba(16,185,129,0.08)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)' },
  premiumFeatureBadgeText: { color: '#10b981', fontSize: 7, fontWeight: '800', letterSpacing: 0.5 },
});

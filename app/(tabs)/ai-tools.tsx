import { NotesOrganizer } from '@/components/notes/notes-organizer';
import { StudyToolsPanel } from '@/components/study-hub/study-tools-panel';
import { StreakDisplay } from '@/components/gamification/streak-display';
import { IconSymbol, IconSymbolName } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useEntitlements } from '@/hooks/use-entitlements';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ExamSourcePicker } from '@/components/study-hub/exam-source-picker';
import { NotesSummaryPicker } from '@/components/study-hub/notes-summary-picker';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

const ChevronLeft = ({ size = 16, color = '#059669' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M15 18l-6-6 6-6" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);


type SectionKey = 'organizer' | 'tools';

const SECTIONS: { key: SectionKey; label: string; icon: IconSymbolName }[] = [
  { key: 'organizer', label: 'My Notes', icon: 'doc.text.fill' },
  { key: 'tools', label: 'Study Tools', icon: 'wand.and.stars' },
];

export default function StudyHubScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const isGuest = !user;
  const entitlements = useEntitlements(user?.id);
  const [activeSection, setActiveSection] = useState<SectionKey>('organizer');
  const [showExamPicker, setShowExamPicker] = useState(false);
  const [showNotesSummaryPicker, setShowNotesSummaryPicker] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const requireAuthForStudyTool = (section: SectionKey) => {
    if (!isGuest || section === 'organizer' || section === 'tools') {
      setActiveSection(section);
      return;
    }
    Alert.alert(
      'Save your study magic',
      'Flashcard generation needs an account so Semestra can protect your AI credits, keep your progress, and bring your decks back when you return.',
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
      case 'tools':
        return <StudyToolsPanel isGuest={isGuest} />;
      default:
        return null;
    }
  };

  return (
    <ScrollView ref={scrollRef} style={[styles.root, { paddingTop: insets.top }]} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={16} color="#059669" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>STUDY HUB</Text>
          <Text style={styles.headerTitle}>{SECTIONS.find(s => s.key === activeSection)?.label ?? 'Study Hub'}</Text>
        </View>
      </View>

      <View style={styles.streakArea}>
        <StreakDisplay />
      </View>

      {/* Primary navigation — first thing users see, not buried under tools */}
      <View style={styles.tabBar}>
        {SECTIONS.map((section) => {
          const active = activeSection === section.key;
          return (
            <TouchableOpacity
              key={section.key}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => requireAuthForStudyTool(section.key)}
              activeOpacity={0.8}
            >
              <IconSymbol name={section.icon} size={16} color={active ? '#10b981' : '#7a7a7a'} />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{section.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.contentArea}>
        {renderSection()}
      </View>

      {/* Quick-access tools — demoted below the active section so My Notes
          is what users land on instead of a wall of cards */}
      <View style={styles.toolsSection}>
        <Text style={styles.toolsEyebrow}>QUICK ACCESS</Text>
        <Text style={styles.toolsTitle}>More tools to keep your study loop moving</Text>
        <View style={styles.toolsGrid}>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push('/progress')} activeOpacity={0.8}>
            <IconSymbol name="chart.line.uptrend.xyaxis" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>MY PROGRESS</Text>
            <Text style={styles.toolHint}>See your momentum</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push('/study-timer')} activeOpacity={0.8}>
            <IconSymbol name="timer" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>STUDY TIMER</Text>
            <Text style={styles.toolHint}>Start a focused session</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push('/planner')} activeOpacity={0.8}>
            <IconSymbol name="calendar" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>WEEK PLAN</Text>
            <Text style={styles.toolHint}>Class + personal, one view</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push('/ai-tutor')} activeOpacity={0.8}>
            <IconSymbol name="sparkles" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>AI TUTOR</Text>
            <Text style={styles.toolHint}>Ask, revise, understand</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push('/flashcards')} activeOpacity={0.8}>
            <IconSymbol name="rectangle.stack.fill" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>FLASHCARDS</Text>
            <Text style={styles.toolHint}>Review due cards</Text>
          </TouchableOpacity>
          {/* MathGPT — disabled until video mode is production-ready
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push({ pathname: '/ai-tutor', params: { selectedTool: 'mathgpt' } })} activeOpacity={0.8}>
            <Text style={styles.toolGlyph}>ƒ</Text>
            <Text style={styles.toolLabel}>MATHGPT</Text>
            <Text style={styles.toolHint}>Step-by-step math solver with video</Text>
          </TouchableOpacity>
          */}
          <TouchableOpacity style={styles.toolCard} onPress={() => setShowExamPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="graduationcap.fill" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>MOCK EXAM{entitlements.isFree ? ' • 1/MO' : ''}</Text>
            <Text style={styles.toolHint}>Timed practice exams</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => setShowNotesSummaryPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="doc.text.fill" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>NOTES SUMMARY</Text>
            <Text style={styles.toolHint}>Summarize to any length</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => {
            if (entitlements.isFree) { entitlements.showPaywall(); return; }
            router.push('/podcast');
          }} activeOpacity={0.8}>
            <IconSymbol name="mic.fill" size={22} color={entitlements.isFree ? '#6b7280' : '#10b981'} style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>PODCAST{entitlements.isFree ? ' 🔒' : ' • BETA'}</Text>
            <Text style={styles.toolHint}>Notes → 15-min episode</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push({ pathname: '/ai-tutor', params: { selectedTool: '/guided' } })} activeOpacity={0.8}>
            <IconSymbol name="book.fill" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>GUIDED LEARNING</Text>
            <Text style={styles.toolHint}>Socratic study sessions</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push('/progress')} activeOpacity={0.8}>
            <IconSymbol name="flame.fill" size={22} color="#059669" style={styles.toolGlyph} />
            <Text style={styles.toolLabel}>STREAKS</Text>
            <Text style={styles.toolHint}>Daily goal momentum</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ExamSourcePicker visible={showExamPicker} onClose={() => setShowExamPicker(false)} />
      <NotesSummaryPicker visible={showNotesSummaryPicker} onClose={() => setShowNotesSummaryPicker(false)} />

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  pageContent: { paddingBottom: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1FAE5',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: '#059669', letterSpacing: 2, fontWeight: '700' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#11181C' },
  streakArea: { paddingHorizontal: 20, marginTop: 12 },
  toolsSection: {
    marginHorizontal: 20,
    marginTop: 20,
    marginBottom: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: '#D1FAE5',
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.035)',
  },
  toolsEyebrow: { color: '#059669', fontSize: 9, fontWeight: '800', letterSpacing: 1.8 },
  toolsTitle: { color: '#11181C', fontSize: 18, fontWeight: '800', marginTop: 5, marginBottom: 14 },
  toolsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toolCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 96,
    padding: 11,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  toolGlyph: { color: '#059669', fontSize: 20, marginBottom: 10 },
  toolLabel: { color: '#047857', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.8 },
  toolHint: { color: '#1F2937', fontSize: 11.5, fontWeight: '600', lineHeight: 16, marginTop: 5 },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  tierText: { color: '#059669', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  tabBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginTop: 14 },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  tabActive: { backgroundColor: 'rgba(16,185,129,0.1)', borderColor: '#D1FAE5' },
  tabLabel: { color: '#4B5563', fontSize: 10, fontWeight: '700' },
  tabLabelActive: { color: '#059669' },
  contentArea: { paddingHorizontal: 16, paddingTop: 12 },
});

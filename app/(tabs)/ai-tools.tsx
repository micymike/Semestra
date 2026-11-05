import { NotesOrganizer } from '@/components/notes/notes-organizer';
import { useTheme } from '@/contexts/theme-context';
import { StudyToolsPanel } from '@/components/study-hub/study-tools-panel';
import { StreakDisplay } from '@/components/gamification/streak-display';
import { IconSymbol, IconSymbolName } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useEntitlements } from '@/hooks/use-entitlements';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ExamSourcePicker } from '@/components/study-hub/exam-source-picker';
import { NotesSummaryPicker } from '@/components/study-hub/notes-summary-picker';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

const ChevronLeft = ({ size = 16, color = '#0F766E' }) => (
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
  const { palette, isDark } = useTheme();
  // Scroll cue: bouncing "scroll down" nudge, hides once the user scrolls.
  const [showScrollCue, setShowScrollCue] = useState(true);
  const cueBounce = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(cueBounce, { toValue: 8, duration: 700, useNativeDriver: true }),
        Animated.timing(cueBounce, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [cueBounce]);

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
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <ScrollView ref={scrollRef} style={{ flex: 1, paddingTop: insets.top }} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false} scrollEventThrottle={16}
        onScroll={(e) => {
          if (e.nativeEvent.contentOffset.y > 120 && showScrollCue) setShowScrollCue(false);
        }}
      >
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <TouchableOpacity style={[styles.backBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]} onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={16} color={isDark ? palette.primary : "#0F766E"} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.eyebrow, { color: isDark ? palette.primary : "#0F766E" }]}>STUDY HUB</Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>{SECTIONS.find(s => s.key === activeSection)?.label ?? 'Study Hub'}</Text>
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
              style={[styles.tab, { backgroundColor: palette.card, borderColor: active ? palette.tintBorder : palette.border }, active && { backgroundColor: palette.primarySoft }]}
              onPress={() => requireAuthForStudyTool(section.key)}
              activeOpacity={0.8}
            >
              <IconSymbol name={section.icon} size={16} color={active ? palette.primary : palette.muted} />
              <Text style={[styles.tabLabel, { color: active ? (isDark ? palette.primary : "#0F766E") : palette.muted }]}>{section.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.contentArea}>
        {renderSection()}
      </View>

      {/* Quick-access tools — demoted below the active section so My Notes
          is what users land on instead of a wall of cards */}
      <View style={[styles.toolsSection, { borderColor: palette.tintBorder, backgroundColor: palette.tintCard }]}>
        <Text style={[styles.toolsEyebrow, { color: isDark ? palette.primary : "#0F766E" }]}>QUICK ACCESS</Text>
        <Text style={[styles.toolsTitle, { color: palette.text }]}>More tools to keep your study loop moving</Text>
        <View style={styles.toolsGrid}>
          {/* Most-used first (Nov 5): AI Tutor + Flashcards + Summary are what people open daily. Progress/Timer/Plan demoted below. */}
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]} onPress={() => router.push('/ai-tutor')} activeOpacity={0.8}>
            <IconSymbol name="sparkles" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>✦ AI TUTOR</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Ask, revise, understand</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]} onPress={() => router.push('/flashcards')} activeOpacity={0.8}>
            <IconSymbol name="rectangle.stack.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>FLASHCARDS</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Review due cards</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setShowNotesSummaryPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="doc.text.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>NOTES SUMMARY</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Summarize to any length</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setShowExamPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="graduationcap.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>MOCK EXAM{entitlements.isFree ? ' • 1/MO' : ''}</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Timed practice exams</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/study-timer')} activeOpacity={0.8}>
            <IconSymbol name="timer" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>STUDY TIMER</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Start a focused session</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/planner')} activeOpacity={0.8}>
            <IconSymbol name="calendar" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>WEEK PLAN</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Class + personal, one view</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/progress')} activeOpacity={0.8}>
            <IconSymbol name="chart.line.uptrend.xyaxis" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>MY PROGRESS</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>See your momentum</Text>
          </TouchableOpacity>
          {/* MathGPT — disabled until video mode is production-ready
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push({ pathname: '/ai-tutor', params: { selectedTool: 'mathgpt' } })} activeOpacity={0.8}>
            <Text style={styles.toolGlyph}>ƒ</Text>
            <Text style={styles.toolLabel}>MATHGPT</Text>
            <Text style={styles.toolHint}>Step-by-step math solver with video</Text>
          </TouchableOpacity>
          */}
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => {
            if (entitlements.isFree) { entitlements.showPaywall(); return; }
            router.push('/podcast');
          }} activeOpacity={0.8}>
            <IconSymbol name="mic.fill" size={22} color={entitlements.isFree ? palette.muted : palette.primary} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>PODCAST{entitlements.isFree ? ' 🔒' : ' • BETA'}</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Notes → 15-min episode</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push({ pathname: '/ai-tutor', params: { selectedTool: '/guided' } })} activeOpacity={0.8}>
            <IconSymbol name="book.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>GUIDED LEARNING</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Socratic study sessions</Text>
          </TouchableOpacity>
          {/* STREAKS hidden (Nov 5): duplicate of MY PROGRESS — both pushed /progress.
              Route kept, card hidden to reduce choice overload. Delete later if metrics confirm. */}
          {/* <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/progress')} activeOpacity={0.8}>
            <IconSymbol name="flame.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>STREAKS</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Daily goal momentum</Text>
          </TouchableOpacity> */}
        </View>
      </View>

      <ExamSourcePicker visible={showExamPicker} onClose={() => setShowExamPicker(false)} />
      <NotesSummaryPicker visible={showNotesSummaryPicker} onClose={() => setShowNotesSummaryPicker(false)} />

      </ScrollView>
      {/* Scroll-down nudge — floats until the user starts scrolling */}
      {showScrollCue && (
        <Animated.View
          style={[styles.scrollCue, { transform: [{ translateY: cueBounce }] }]}
          pointerEvents="none"
        >
          <View style={[styles.scrollCuePill, { backgroundColor: palette.card, borderColor: palette.tintBorder }]}>
            <Text style={[styles.scrollCueText, { color: palette.muted }]}>SCROLL</Text>
            <Text style={[styles.scrollCueArrow, { color: palette.primary }]}>⌄</Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  pageContent: { paddingBottom: 24 },
  scrollCue: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 5,
  },
  scrollCuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  scrollCueText: { fontSize: 9, fontWeight: '800', letterSpacing: 2 },
  scrollCueArrow: { fontSize: 16, fontWeight: '800', marginTop: -4 },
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
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: '#0F766E', letterSpacing: 2, fontWeight: '700' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#11181C' },
  streakArea: { paddingHorizontal: 20, marginTop: 12 },
  toolsSection: {
    marginHorizontal: 20,
    marginTop: 20,
    marginBottom: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 12,
    backgroundColor: 'rgba(20,184,166,0.035)',
  },
  toolsEyebrow: { color: '#0F766E', fontSize: 9, fontWeight: '800', letterSpacing: 1.8 },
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
  toolGlyph: { color: '#0F766E', fontSize: 20, marginBottom: 10 },
  toolLabel: { color: '#0F766E', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.8 },
  toolHint: { color: '#1F2937', fontSize: 11.5, fontWeight: '600', lineHeight: 16, marginTop: 5 },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(20,184,166,0.08)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  tierText: { color: '#0F766E', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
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
  tabActive: { backgroundColor: 'rgba(20,184,166,0.1)', borderColor: '#99F6E4' },
  tabLabel: { color: '#4B5563', fontSize: 10, fontWeight: '700' },
  tabLabelActive: { color: '#0F766E' },
  contentArea: { paddingHorizontal: 16, paddingTop: 12 },
});

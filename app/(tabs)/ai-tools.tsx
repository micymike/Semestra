import { NotesOrganizer } from '@/components/notes/notes-organizer';
import { useTheme } from '@/contexts/theme-context';
import { StreakDisplay } from '@/components/gamification/streak-display';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useEntitlements } from '@/hooks/use-entitlements';
import { FlashcardService } from '@/lib/flashcard-service';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ExamSourcePicker } from '@/components/study-hub/exam-source-picker';
import { NotesSummaryPicker } from '@/components/study-hub/notes-summary-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';


export default function StudyHubScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const isGuest = !user;
  const entitlements = useEntitlements(user?.id);
  const [showExamPicker, setShowExamPicker] = useState(false);
  const [showNotesSummaryPicker, setShowNotesSummaryPicker] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [dueCount, setDueCount] = useState(0);
  const [deckCount, setDeckCount] = useState(0);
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

  const requireAuth = (label: string) => {
    if (!isGuest) return true;
    Alert.alert(
      'Save your study magic',
      `${label} needs an account so Semestra can protect your AI credits, keep your progress, and bring your work back when you return.`,
      [
        { text: 'Keep browsing', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ]
    );
    return false;
  };

  // Hero data: due cards right now (refreshes every visit to the hub).
  useFocusEffect(
    useCallback(() => {
      let live = true;
      (async () => {
        try {
          const decks = isGuest ? [] : await FlashcardService.getDecks();
          if (!live) return;
          const now = new Date();
          const due = decks.reduce(
            (s: number, d: any) =>
              s + d.cards.filter((c: any) => !c.nextReview || new Date(c.nextReview) <= now).length,
            0
          );
          setDueCount(due);
          setDeckCount(decks.length);
        } catch {
          if (live) {
            setDueCount(0);
            setDeckCount(0);
          }
        }
      })();
      return () => {
        live = false;
      };
    }, [isGuest])
  );

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <ScrollView ref={scrollRef} style={{ flex: 1, paddingTop: insets.top }} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false} scrollEventThrottle={16}
        onScroll={(e) => {
          if (e.nativeEvent.contentOffset.y > 120 && showScrollCue) setShowScrollCue(false);
        }}
      >
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <View style={styles.headerText}>
          <Text style={[styles.eyebrow, { color: isDark ? palette.primary : "#0F766E" }]}>STUDY HUB</Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>What do you want to do today?</Text>
        </View>
      </View>

      <View style={styles.streakArea}>
        <StreakDisplay />
      </View>

      {/* Hero: one contextual action. Due cards win, then first deck, else continue. */}
      <View style={[styles.heroCard, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
        <Text style={[styles.heroTitle, { color: palette.text }]}>
          {isGuest
            ? "Studying starts with a free account"
            : dueCount > 0
              ? `${dueCount} card${dueCount === 1 ? "" : "s"} due right now`
              : deckCount === 0
                ? "Turn your notes into flashcards"
                : "Keep the streak alive"}
        </Text>
        <Text style={[styles.heroSub, { color: palette.muted }]}>
          {isGuest
            ? "Sign up to generate flashcards, quizzes and mock exams from your notes."
            : dueCount > 0
              ? "Quick review — a few minutes keeps everything fresh."
              : deckCount === 0
                ? "Upload a note and get your first deck in under a minute."
                : "Pick up where you left off."}
        </Text>
        <TouchableOpacity
          style={[styles.heroBtn, { backgroundColor: "#14B8A6" }]}
          activeOpacity={0.85}
          onPress={() => {
            if (isGuest) {
              requireAuth("Studying");
              return;
            }
            router.push(dueCount > 0 || deckCount > 0 ? "/flashcards" : "/flashcards?create=1");
          }}
        >
          <Text style={styles.heroBtnText}>
            {isGuest ? "Create free account" : dueCount > 0 ? "Review now" : deckCount === 0 ? "Create my first set" : "Continue studying"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Make row — the 4 things people open daily */}
      <View style={[styles.toolsSection, { borderColor: palette.tintBorder, backgroundColor: palette.tintCard }]}>
        <Text style={[styles.toolsEyebrow, { color: isDark ? palette.primary : "#0F766E" }]}>MAKE</Text>
        <Text style={[styles.toolsTitle, { color: palette.text }]}>Turn notes into study material</Text>
        <View style={styles.toolsGrid}>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]} onPress={() => router.push('/flashcards')} activeOpacity={0.8}>
            <IconSymbol name="rectangle.stack.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>FLASHCARDS</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>{dueCount > 0 ? `${dueCount} due` : "Review + create"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setShowExamPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="graduationcap.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>MOCK EXAM{entitlements.isFree ? ' • 1/MO' : ''}</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Timed practice exams</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setShowNotesSummaryPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="doc.text.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>NOTES SUMMARY</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Summarize to any length</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]} onPress={() => router.push('/ai-tutor')} activeOpacity={0.8}>
            <IconSymbol name="sparkles" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>✦ AI TUTOR</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Ask, revise, understand</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* My notes, inline — no tab switch */}
      <View style={[styles.toolsSection, { borderColor: palette.border, backgroundColor: palette.card }]}>
        <Text style={[styles.toolsEyebrow, { color: isDark ? palette.primary : "#0F766E" }]}>MY NOTES</Text>
        <NotesOrganizer isGuest={isGuest} />
      </View>

      {/* Quick-access tools — demoted below the active section so My Notes
          is what users land on instead of a wall of cards */}
      <TouchableOpacity
        style={[styles.moreRow, { borderColor: palette.border, backgroundColor: palette.card }]}
        onPress={() => setShowMoreTools((v) => !v)}
        activeOpacity={0.8}
      >
        <Text style={[styles.moreLabel, { color: palette.text }]}>More tools</Text>
        <Text style={[styles.moreChevron, { color: palette.primary }]}>{showMoreTools ? "▴" : "▾"}</Text>
      </TouchableOpacity>
      {showMoreTools && (
      <View style={[styles.toolsSection, { borderColor: palette.border, backgroundColor: palette.card, marginTop: 8 }]}>
        <View style={styles.toolsGrid}>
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
      )}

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
  heroCard: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  heroTitle: { fontSize: 19, fontWeight: '900', marginBottom: 6 },
  heroSub: { fontSize: 13, lineHeight: 19, marginBottom: 14 },
  heroBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  heroBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  moreRow: {
    marginHorizontal: 20,
    marginTop: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  moreLabel: { fontSize: 14, fontWeight: '800' },
  moreChevron: { fontSize: 14, fontWeight: '800' },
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

import { useTheme } from '@/contexts/theme-context';
import { StreakDisplay } from '@/components/gamification/streak-display';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useEntitlements } from '@/hooks/use-entitlements';
import { FlashcardService } from '@/lib/flashcard-service';
import { Alert } from '@/lib/alert';
import { supabase } from '@/lib/supabase-client';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Animated, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ExamSourcePicker } from '@/components/study-hub/exam-source-picker';
import { NotesSummaryPicker } from '@/components/study-hub/notes-summary-picker';
import { QuizSourcePicker } from '@/components/study-hub/quiz-source-picker';
import { CommunityNotesSheet } from '@/components/study-hub/community-notes-sheet';
import { StudySessionPill } from '@/components/study-session-pill';
import { StudySessionSheet } from '@/components/study-session-sheet';
import { useStudyHall } from '@/lib/study-hall';
import { isChristmasSeason } from '@/lib/christmas';
import FestiveGarland from '@/components/christmas/festive-garland';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WrapEntry } from '@/components/study-hub/wrap-entry';


export default function StudyHubScreen() {
  const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029VbDnYapInlqWn91kQq3Q';
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const isGuest = !user;
  const entitlements = useEntitlements(user?.id);
  const [showExamPicker, setShowExamPicker] = useState(false);
  const [showNotesSummaryPicker, setShowNotesSummaryPicker] = useState(false);
  const [showQuizPicker, setShowQuizPicker] = useState(false);
  const [showCommunityNotes, setShowCommunityNotes] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [dueCount, setDueCount] = useState(0);
  const [deckCount, setDeckCount] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const displayName = (user as any)?.user_metadata?.full_name || user?.email?.split('@')[0] || 'there';
  const firstName = String(displayName).split(' ')[0];
  const festive = isChristmasSeason();
  const scrollRef = useRef<ScrollView>(null);
  const { palette, isDark } = useTheme();
  const hall = useStudyHall({ enabled: true });
  const [showHall, setShowHall] = useState(false);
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
        // Profile pic for the greeting header (same source as Settings).
        if (!isGuest && user?.id) {
          try {
            const { data } = await supabase
              .from('users')
              .select('avatar_url')
              .eq('id', user.id)
              .maybeSingle();
            if (live && data?.avatar_url) setAvatarUrl(data.avatar_url);
          } catch {
            // Non-critical — fallback initial below covers it.
          }
        }
      })();
      return () => {
        live = false;
      };
    }, [isGuest, user?.id])
  );

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <ScrollView ref={scrollRef} style={{ flex: 1, paddingTop: insets.top }} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false} scrollEventThrottle={16}
        onScroll={(e) => {
          if (e.nativeEvent.contentOffset.y > 120 && showScrollCue) setShowScrollCue(false);
        }}
      >
      <View style={styles.homeHead}>
        <TouchableOpacity onPress={() => router.push('/(tabs)/settings')} activeOpacity={0.8} hitSlop={10}>
          <View style={styles.avatarWrap}>
            {avatarUrl ? (
              <Image source={avatarUrl} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: palette.primarySoft }]}>
                <Text style={[styles.avatarFallbackText, { color: palette.primary }]}>
                  {(firstName || '?').charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            {festive && <Text style={styles.avatarBadge}>🎄</Text>}
          </View>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.homeEyebrow, { color: isDark ? palette.primary : "#0F766E" }]}>
            {(() => { const h = new Date().getHours(); return h < 12 ? "GOOD MORNING" : h < 17 ? "GOOD AFTERNOON" : "GOOD EVENING"; })()}
          </Text>
          <Text style={[styles.homeTitle, { color: palette.text }]} numberOfLines={1}>
            {isGuest ? "Ready to study?" : `Hey ${firstName} ${festive ? '🎄' : '👋'}`}
          </Text>
        </View>
        <View style={[styles.streakPill, { backgroundColor: palette.card, borderColor: palette.tintBorder }]}>
          <StreakDisplay compact />
        </View>
        <StudySessionPill count={hall.peerCount + 1} onPress={() => setShowHall(true)} dark={isDark} />
      </View>
      <StudySessionSheet
        visible={showHall}
        onClose={() => setShowHall(false)}
        nickname={hall.nickname}
        peers={hall.peers}
        dms={hall.dms}
        sendDM={hall.sendDM}
        mySentTo={hall.mySentTo}
        dark={isDark}
      />

      <WrapEntry />

      {/* Hero: one contextual action. Due cards win, then first deck, else continue. */}
      <LinearGradient colors={['#0B3B36', '#0F766E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
        {festive && <FestiveGarland />}
        <Text style={styles.heroKicker}>PICK UP WHERE YOU LEFT OFF</Text>
        <Text style={[styles.heroTitle, { color: '#FFFFFF' }]}>
          {isGuest
            ? "Studying starts with a free account"
            : dueCount > 0
              ? `${dueCount} card${dueCount === 1 ? "" : "s"} due right now`
              : deckCount === 0
                ? "Turn your notes into flashcards"
                : "Keep the streak alive"}
        </Text>
        <Text style={[styles.heroSub, { color: 'rgba(255,255,255,0.82)' }]}>
          {isGuest
            ? "Sign up to generate flashcards, quizzes and mock exams from your notes."
            : dueCount > 0
              ? "Quick review — a few minutes keeps everything fresh."
              : deckCount === 0
                ? "Upload a note and get your first deck in under a minute."
                : "Pick up where you left off."}
        </Text>
        <TouchableOpacity
          style={styles.heroBtn}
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
      </LinearGradient>

      {/* Make row — the 4 things people open daily */}
      <View style={[styles.toolsSection, { borderColor: palette.tintBorder, backgroundColor: palette.tintCard }]}>
        <Text style={[styles.toolsEyebrow, { color: isDark ? palette.primary : "#0F766E" }]}>MAKE</Text>
        <Text style={[styles.toolsTitle, { color: palette.text }]}>Turn notes into study material</Text>
        <View style={styles.toolsGrid}>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/study-together')} activeOpacity={0.8}>
            <IconSymbol name="person.2.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>STUDY ROOM</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Invite friends · browser video</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]} onPress={() => router.push('/flashcards')} activeOpacity={0.8}>
            <IconSymbol name="rectangle.stack.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>FLASHCARDS</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>{dueCount > 0 ? `${dueCount} due` : "Turn notes into flashcards to review and remember"}</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quiz-tool-card" style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setShowQuizPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="questionmark.circle.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>QUIZ</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Upload your notes to generate quizzes</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setShowExamPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="graduationcap.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>MOCK EXAM{entitlements.isFree ? ' • 1/MO' : ''}</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Upload material to generate timed practice exams</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setShowNotesSummaryPicker(true)} activeOpacity={0.8}>
            <IconSymbol name="doc.text.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>NOTES SUMMARY</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Upload notes to summarize to any length</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]} onPress={() => router.push('/ai-tutor')} activeOpacity={0.8}>
            <IconSymbol name="sparkles" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>✦ AI TUTOR</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Ask questions and get explained answers</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => { if (!requireAuth("Image generation")) return; router.push('/course-visuals'); }} activeOpacity={0.8}>
            <IconSymbol name="photo.fill" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>VISUALS</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Generate AI images to help you study</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]} onPress={() => { if (!requireAuth("Humanizer")) return; router.push('/humanizer'); }} activeOpacity={0.8}>
            <IconSymbol name="pencil" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>HUMANIZER</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Check your AI score, then sound like you</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* My Notes lives on its own screen so organizing never fights the hub.
          One button here, the full shelf over there. */}
      <TouchableOpacity
        style={[styles.toolsSection, { borderColor: palette.border, backgroundColor: palette.card }]}
        onPress={() => router.push('/my-notes')}
        activeOpacity={0.8}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconSymbol name="doc.text.fill" size={26} color={isDark ? palette.primary : '#0F766E'} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.toolsEyebrow, { color: isDark ? palette.primary : '#0F766E' }]}>STUDY DOCS</Text>
            <Text style={[styles.toolsTitle, { color: palette.text, marginTop: 2, marginBottom: 0 }]}>Study My Docs</Text>
            <Text style={[styles.heroSub, { color: palette.muted, marginBottom: 0 }]}>Private — only you can see these. Tap to open your doc shelf.</Text>
          </View>
          <Text style={[styles.moreChevron, { color: palette.primary, fontSize: 20 }]}>›</Text>
        </View>
      </TouchableOpacity>

      {/* Community Notes — shared notes & past papers, searchable, tap to summarize */}
      <TouchableOpacity
        style={[styles.toolsSection, { borderColor: palette.border, backgroundColor: palette.card }]}
        onPress={() => setShowCommunityNotes(true)}
        activeOpacity={0.8}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconSymbol name="globe" size={26} color={isDark ? palette.primary : '#3b82f6'} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.toolsEyebrow, { color: isDark ? palette.primary : '#3b82f6' }]}>COMMUNITY NOTES</Text>
            <Text style={[styles.toolsTitle, { color: palette.text, marginTop: 2, marginBottom: 0 }]}>Community Notes</Text>
            <Text style={[styles.heroSub, { color: palette.muted, marginBottom: 0 }]}>Shared notes & past papers. Tap to browse and summarize.</Text>
          </View>
          <Text style={[styles.moreChevron, { color: palette.primary, fontSize: 20 }]}>›</Text>
        </View>
      </TouchableOpacity>

      {/* Community — WhatsApp channel for study tips, feature drops & announcements */}
      <TouchableOpacity
        style={[styles.toolsSection, { borderColor: palette.border, backgroundColor: palette.card }]}
        onPress={() => Linking.openURL(WHATSAPP_CHANNEL_URL).catch(() => {})}
        activeOpacity={0.8}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconSymbol name="megaphone.fill" size={26} color="#25D366" />
          <View style={{ flex: 1 }}>
            <Text style={[styles.toolsEyebrow, { color: '#25D366' }]}>COMMUNITY</Text>
            <Text style={[styles.toolsTitle, { color: palette.text, marginTop: 2, marginBottom: 0 }]}>WhatsApp Channel</Text>
            <Text style={[styles.heroSub, { color: palette.muted, marginBottom: 0 }]}>Study tips, feature drops & announcements.</Text>
          </View>
          <Text style={[styles.moreChevron, { color: '#25D366', fontSize: 20 }]}>›</Text>
        </View>
      </TouchableOpacity>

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
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => { if (!requireAuth('Deep research')) return; router.push('/deep-research'); }} activeOpacity={0.8}>
            <IconSymbol name="magnifyingglass" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>DEEP RESEARCH</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Multi-source investigation</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => { if (!requireAuth('Diagnostics')) return; router.push('/diagnostic'); }} activeOpacity={0.8}>
            <IconSymbol name="stethoscope" size={22} color={isDark ? palette.primary : "#0F766E"} style={styles.toolGlyph} />
            <Text style={[styles.toolLabel, { color: isDark ? palette.primary : "#0F766E" }]}>DIAGNOSTIC</Text>
            <Text style={[styles.toolHint, { color: palette.muted }]}>Find knowledge gaps</Text>
          </TouchableOpacity>
          {/* STUDY DOCS removed (Nov 27): My Notes + per-note AI Chat + tutor
              attachments/RAG cover "chat with a document" — one library, not two. */}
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
      <QuizSourcePicker visible={showQuizPicker} onClose={() => setShowQuizPicker(false)} />
      <CommunityNotesSheet visible={showCommunityNotes} onClose={() => setShowCommunityNotes(false)} />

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
  homeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 12,
  },
  homeEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  homeTitle: { fontSize: 24, fontWeight: '900', letterSpacing: -0.3, marginTop: 2 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  avatarWrap: { position: 'relative' },
  avatarBadge: {
    position: 'absolute',
    top: -10,
    right: -8,
    fontSize: 20,
  },
  avatarFallback: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarFallbackText: { fontSize: 19, fontWeight: '900' },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: '#0F766E', letterSpacing: 2, fontWeight: '700' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#11181C' },
  streakArea: { paddingHorizontal: 20, marginTop: 12 },
  heroCard: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 18,
    borderRadius: 18,
    overflow: 'hidden',
  },
  heroKicker: { color: '#5EEAD9', fontSize: 10, fontWeight: '900', letterSpacing: 1.6, marginBottom: 6 },
  heroTitle: { fontSize: 21, fontWeight: '900', letterSpacing: -0.3, marginBottom: 6 },
  heroSub: { fontSize: 13, lineHeight: 19, marginBottom: 14 },
  heroBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  heroBtnText: { color: '#0B3B36', fontSize: 14, fontWeight: '800' },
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

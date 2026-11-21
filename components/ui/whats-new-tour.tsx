import { storage } from '@/lib/storage';
import { useRouter } from 'expo-router';
import { useTheme } from '@/contexts/theme-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const TOUR_STORAGE_KEY = '@semestra_whats_new_v3';

// Theme-aware text colors for the modal body (the hero stays dark-brand in
// both modes). Hardcoded dark text on a dark card was the white-on-dark bug.
function useTourColors() {
  const { palette, isDark } = useTheme();
  return {
    card: { backgroundColor: palette.card, borderColor: palette.border },
    title: { color: palette.text },
    body: { color: isDark ? '#CBD5D1' : '#4B5563' },
    kicker: { color: '#14B8A6' },
  };
}

const changes = [
  'Study Hub is now the home screen — your study tools greet you on open.',
  'Flashcards open straight into study the second they are generated.',
  'New: ask the AI tutor to generate images, diagrams and posters.',
  'New: Deep Research, Diagnostic checkups, and a dedicated My Notes shelf.',
  'Voice notes fixed — tap the mic and just talk.',
  'New: "How to use Semestra" help button, start-here cards, and a welcome tour for new students.',
];

const tourCards = [
  {
    kicker: 'New',
    title: 'Study Hub is home',
    body: 'Open the app and you land where the studying happens: flashcards due, one-tap mock exams, summaries, and your notes.',
  },
  {
    kicker: 'New',
    title: 'Flashcards that start instantly',
    body: 'Generate a set from any note and you drop straight into the study session — no hunting for what you just made.',
  },
  {
    kicker: 'New',
    title: 'Ask AI for images',
    body: 'Pick the Image model in AI Chat, or just say "generate a diagram of…" — posters, diagrams and art, right in the chat.',
  },
  {
    kicker: 'New',
    title: 'Help is one tap away',
    body: 'Lost? The "How to use Semestra" button and the start-here cards on Home walk you through everything.',
  },
];

export function WhatsNewTour() {
  const tourColors = useTourColors();
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const current = tourCards[index];
  const isLast = index === tourCards.length - 1;

  useEffect(() => {
    let mounted = true;
    // Never stack on top of the first-run welcome: newcomers get the tour
    // first, this changelog on a later launch.
    Promise.all([
      storage.getRawData<boolean>(TOUR_STORAGE_KEY),
      storage.getRawData<boolean>(FIRST_RUN_STORAGE_KEY),
    ]).then(([seen, welcomed]) => {
      if (mounted && !seen && welcomed) setVisible(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const progress = useMemo(() => `${index + 1}/${tourCards.length}`, [index]);

  const close = async () => {
    await storage.saveRawData(TOUR_STORAGE_KEY, true);
    setVisible(false);
  };

  const next = () => {
    if (isLast) {
      close();
      return;
    }
    setIndex((value) => value + 1);
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={[styles.card, tourColors.card]}>
          <LinearGradient colors={['#07140e', '#020403']} style={styles.hero}>
            <View style={styles.heroTop}>
              <Text style={styles.eyebrow}>WHAT&apos;S NEW</Text>
              <TouchableOpacity onPress={close} hitSlop={10}>
                <Text style={styles.closeText}>SKIP</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.title}>Semestra has a new shape</Text>
            <Text style={styles.subtitle}>
              Class tools are still here, but the app is now built around studying, partners, AI practice, and flexible accounts.
            </Text>
          </LinearGradient>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <View style={styles.changeBlock}>
              <Text style={[styles.sectionTitle, tourColors.title]}>Highlights</Text>
              {changes.map((change, itemIndex) => (
                <View key={change} style={styles.changeRow}>
                  <Text style={styles.changeNumber}>{String(itemIndex + 1).padStart(2, '0')}</Text>
                  <Text style={[styles.changeText, tourColors.body]}>{change}</Text>
                </View>
              ))}
            </View>

            <View style={styles.tourBlock}>
              <View style={styles.tourTop}>
                <Text style={[styles.sectionTitle, tourColors.title]}>How it works</Text>
                <Text style={[styles.progress, tourColors.kicker]}>{progress}</Text>
              </View>
              <View style={styles.tourCard}>
                <Text style={[styles.tourKicker, tourColors.kicker]}>{current.kicker}</Text>
                <Text style={[styles.tourTitle, tourColors.title]}>{current.title}</Text>
                <Text style={[styles.tourBody, tourColors.body]}>{current.body}</Text>
              </View>
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.secondaryBtn, index === 0 && styles.secondaryBtnDisabled]}
              disabled={index === 0}
              onPress={() => setIndex((value) => Math.max(0, value - 1))}
            >
              <Text style={[styles.secondaryText, index === 0 && styles.secondaryTextDisabled]}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.primaryBtn} onPress={next}>
              <Text style={styles.primaryText}>{isLast ? 'Start using Semestra' : 'Next card'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// FirstRunTour — 3 action cards for brand-new users. Reuses this file's modal
// + card styles. Fires once (own storage key), each card drops the student
// straight into the flow — no docs, no coachmarks.
// ---------------------------------------------------------------------------

export const FIRST_RUN_STORAGE_KEY = '@semestra_first_run_v1';
export const SMART_DEFAULT_KEY = '@semestra_smart_default_v1';

const firstRunCards = [
  {
    kicker: 'Step 1 of 3',
    title: 'Add your first note',
    body: 'Upload a PDF, DOCX or photo of your class notes. Semestra reads it, organises it, and keeps it searchable.',
    cta: 'Add a note',
    route: '/(tabs)/ai-tools' as const,
  },
  {
    kicker: 'Step 2 of 3',
    title: 'Turn it into flashcards',
    body: 'One tap turns any note into flashcards, a quiz, or a full mock exam — with instant marking.',
    cta: 'Try study tools',
    route: '/(tabs)/ai-tools' as const,
  },
  {
    kicker: 'Step 3 of 3',
    title: 'Ask AI anything',
    body: 'Stuck on a concept? The AI tutor explains using YOUR notes and units as context — even from a photo.',
    cta: 'Ask AI',
    route: '/(tabs)/ai-tutor' as const,
  },
];

export function FirstRunTour() {
  const router = useRouter();
  const tourColors = useTourColors();
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const current = firstRunCards[index];
  const isLast = index === firstRunCards.length - 1;

  useEffect(() => {
    let mounted = true;
    storage.getRawData<boolean>(FIRST_RUN_STORAGE_KEY).then((seen) => {
      if (mounted && !seen) setVisible(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const close = async () => {
    await storage.saveRawData(FIRST_RUN_STORAGE_KEY, true);
    setVisible(false);
  };

  const go = () => {
    close();
    router.push(current.route);
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={[styles.card, tourColors.card]}>
          <LinearGradient colors={['#07140e', '#020403']} style={styles.hero}>
            <View style={styles.heroTop}>
              <Text style={styles.eyebrow}>WELCOME TO SEMESTRA</Text>
              <TouchableOpacity onPress={close} hitSlop={10}>
                <Text style={styles.closeText}>SKIP</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.title}>Study in 3 steps</Text>
            <Text style={styles.subtitle}>
              {index + 1}/{firstRunCards.length} — {current.title}. {current.body}
            </Text>
          </LinearGradient>
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.secondaryBtn, index === 0 && styles.secondaryBtnDisabled]}
              disabled={index === 0}
              onPress={() => setIndex((value) => Math.max(0, value - 1))}
            >
              <Text style={[styles.secondaryText, index === 0 && styles.secondaryTextDisabled]}>Back</Text>
            </TouchableOpacity>
            {!isLast ? (
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setIndex((v) => v + 1)}>
                <Text style={styles.primaryText}>Next</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.primaryBtn} onPress={go}>
                <Text style={styles.primaryText}>{current.cta}</Text>
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity onPress={go} style={{ alignItems: 'center', paddingBottom: 14 }}>
            <Text style={[styles.secondaryText, tourColors.kicker]}>{isLast ? 'Or explore on my own' : current.cta + ' now'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    maxHeight: '88%',
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  hero: {
    padding: 22,
    borderBottomWidth: 1,
    borderBottomColor: '#99F6E4',
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  eyebrow: {
    color: '#5EEAD4',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 2.5,
  },
  closeText: {
    color: '#4B5563',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 31,
    fontWeight: '900',
    letterSpacing: -1,
    lineHeight: 34,
    marginBottom: 10,
  },
  subtitle: {
    color: '#CBD5D1',
    fontSize: 13,
    lineHeight: 20,
  },
  body: {
    paddingHorizontal: 18,
  },
  changeBlock: {
    paddingTop: 18,
    paddingBottom: 14,
  },
  sectionTitle: {
    color: '#11181C',
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 12,
  },
  changeRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  changeNumber: {
    color: '#14B8A6',
    fontSize: 11,
    fontWeight: '900',
    width: 24,
  },
  changeText: {
    flex: 1,
    color: '#4B5563',
    fontSize: 12,
    lineHeight: 18,
  },
  tourBlock: {
    paddingTop: 12,
    paddingBottom: 18,
  },
  tourTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progress: {
    color: '#0F766E',
    fontSize: 11,
    fontWeight: '800',
  },
  tourCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.07)',
    padding: 18,
  },
  tourKicker: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    marginBottom: 8,
  },
  tourTitle: {
    color: '#11181C',
    fontSize: 21,
    fontWeight: '900',
    marginBottom: 8,
  },
  tourBody: {
    color: '#a7f3d0',
    fontSize: 13,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  secondaryBtn: {
    flex: 0.8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingVertical: 13,
    alignItems: 'center',
  },
  secondaryBtnDisabled: {
    opacity: 0.35,
  },
  secondaryText: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '800',
  },
  secondaryTextDisabled: {
    color: '#4B5563',
  },
  primaryBtn: {
    flex: 1.2,
    borderRadius: 14,
    backgroundColor: '#14B8A6',
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
});

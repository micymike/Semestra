import { storage } from '@/lib/storage';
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

const TOUR_STORAGE_KEY = '@semestra_whats_new_mobile_redesign_v1';

const changes = [
  'Home is now the launch pad for the whole app, not just class work.',
  'Class Management is optional and lives in its own tab.',
  'Study Hub now handles device note uploads, flashcards, and quiz generation.',
  'Social now focuses on study partners, requests, chat, and streaks.',
  'Account now shows plan status, subscriptions, and class/account tools.',
  'Guests can browse before signing in.',
  'Free, Pro, and Premium plans now control cloud sync and AI tools.',
];

const tourCards = [
  {
    kicker: 'Step 1',
    title: 'Start anywhere',
    body: 'You can browse as a guest, create a normal account, or connect a class later. A class is no longer required to use Semestra.',
  },
  {
    kicker: 'Step 2',
    title: 'Upload study files',
    body: 'In Study Hub, add PDFs or DOCX files from your phone. Free users keep notes local; Pro and Premium can use cloud sync and sharing.',
  },
  {
    kicker: 'Step 3',
    title: 'Turn notes into practice',
    body: 'Generate flashcards or exam-style quizzes after signing in. Semestra tracks usage fairly and saves your study progress.',
  },
  {
    kicker: 'Step 4',
    title: 'Use class tools only when needed',
    body: 'Open Class Management to join with a class code, create a class with an admin-issued code, view units, and manage class materials.',
  },
  {
    kicker: 'Step 5',
    title: 'Study with people',
    body: 'Use Social to find study partners, send requests, chat, share notes where allowed, and build daily study streaks.',
  },
];

export function WhatsNewTour() {
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const current = tourCards[index];
  const isLast = index === tourCards.length - 1;

  useEffect(() => {
    let mounted = true;
    storage.getRawData<boolean>(TOUR_STORAGE_KEY).then((seen) => {
      if (mounted && !seen) setVisible(true);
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
        <View style={styles.card}>
          <LinearGradient colors={['#07140e', '#020403']} style={styles.hero}>
            <View style={styles.heroTop}>
              <Text style={styles.eyebrow}>WHAT'S NEW</Text>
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
              <Text style={styles.sectionTitle}>Highlights</Text>
              {changes.map((change, itemIndex) => (
                <View key={change} style={styles.changeRow}>
                  <Text style={styles.changeNumber}>{String(itemIndex + 1).padStart(2, '0')}</Text>
                  <Text style={styles.changeText}>{change}</Text>
                </View>
              ))}
            </View>

            <View style={styles.tourBlock}>
              <View style={styles.tourTop}>
                <Text style={styles.sectionTitle}>How it works</Text>
                <Text style={styles.progress}>{progress}</Text>
              </View>
              <View style={styles.tourCard}>
                <Text style={styles.tourKicker}>{current.kicker}</Text>
                <Text style={styles.tourTitle}>{current.title}</Text>
                <Text style={styles.tourBody}>{current.body}</Text>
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
    backgroundColor: '#050505',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.22)',
  },
  hero: {
    padding: 22,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(16,185,129,0.16)',
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  eyebrow: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 2.5,
  },
  closeText: {
    color: '#6b7280',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    color: '#ffffff',
    fontSize: 31,
    fontWeight: '900',
    letterSpacing: -1,
    lineHeight: 34,
    marginBottom: 10,
  },
  subtitle: {
    color: '#9ca3af',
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
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 12,
  },
  changeRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#101010',
  },
  changeNumber: {
    color: '#10b981',
    fontSize: 11,
    fontWeight: '900',
    width: 24,
  },
  changeText: {
    flex: 1,
    color: '#d1d5db',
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
    color: '#10b981',
    fontSize: 11,
    fontWeight: '800',
  },
  tourCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.24)',
    backgroundColor: 'rgba(16,185,129,0.07)',
    padding: 18,
  },
  tourKicker: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    marginBottom: 8,
  },
  tourTitle: {
    color: '#ffffff',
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
    borderTopColor: '#101010',
  },
  secondaryBtn: {
    flex: 0.8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1f2937',
    paddingVertical: 13,
    alignItems: 'center',
  },
  secondaryBtnDisabled: {
    opacity: 0.35,
  },
  secondaryText: {
    color: '#d1d5db',
    fontSize: 12,
    fontWeight: '800',
  },
  secondaryTextDisabled: {
    color: '#4b5563',
  },
  primaryBtn: {
    flex: 1.2,
    borderRadius: 14,
    backgroundColor: '#10b981',
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryText: {
    color: '#03140d',
    fontSize: 12,
    fontWeight: '900',
  },
});

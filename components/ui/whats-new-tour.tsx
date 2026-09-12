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

const TOUR_STORAGE_KEY = '@semestra_whats_new_v2';

const changes = [
  'Import units from a timetable photo — AI reads the codes and names.',
  'Add many units at once and confirm them together before creating.',
  'Explore courses: search any subject and open real MIT, Coursera, edX and Khan courses inside Semestra.',
  'Vault documents are now readable: ask questions and get answers from the actual file content.',
  'Uploads self-heal — missed AI processing retries automatically when you open a document.',
  'A cleaner Study Hub focused on notes and flashcards.',
];

const tourCards = [
  {
    kicker: 'Step 1',
    title: 'Start anywhere',
    body: 'Browse as a guest, create an account, or connect a class with a code. A class is never required to use Semestra.',
  },
  {
    kicker: 'Step 2',
    title: 'Snap your timetable',
    body: 'Adding a new semester is fast: upload a timetable photo, check the extracted units, then create them all in one tap.',
  },
  {
    kicker: 'Step 3',
    title: 'Explore beyond the catalog',
    body: 'Looking for a course Semestra does not have yet? Search any subject and open real open courses from MIT, Coursera, edX and Khan Academy right in the app.',
  },
  {
    kicker: 'Step 4',
    title: 'Ask your documents',
    body: 'PDFs and DOCX files in your vault are read and indexed automatically. Ask questions about them and get answers grounded in the actual content.',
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

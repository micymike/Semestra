import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ExamSimulator } from '@/components/exam/exam-simulator';
import { ExamSimulatorService } from '@/lib/exam-simulator-service';
import { clearStashedExamSource, getStashedExamSource, ExamSource } from '@/lib/exam-source-stash';

/**
 * Full-page Exam Simulator screen.
 *
 * The source material is handed over in-memory via exam-source-stash (too big
 * for router params). If the stash is empty (e.g. hard refresh on web) we can
 * still resume an in-progress exam from AsyncStorage; otherwise send the user
 * back to pick a source.
 */
export default function ExamSimulatorScreen() {
  const router = useRouter();
  const [source, setSource] = useState<ExamSource | null>(null);
  const [hasActiveExam, setHasActiveExam] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSource(getStashedExamSource());
    ExamSimulatorService.getActiveExam()
      .then((active) => setHasActiveExam(!!active && active.status === 'in-progress'))
      .catch(() => {})
      .finally(() => setReady(true));
    return () => clearStashedExamSource();
  }, []);

  const handleBack = () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); };

  if (!ready) {
    return (
      <View style={styles.root}>
        <ActivityIndicator size="large" color="#0F766E" />
      </View>
    );
  }

  if (!source && !hasActiveExam) {
    return (
      <View style={styles.root}>
        <Text style={styles.title}>No exam source</Text>
        <Text style={styles.subtitle}>
          The exam material expired or wasn&apos;t loaded. Go back and pick study material or describe a topic to generate an exam from.
        </Text>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ExamSimulator
      variant="page"
      visible
      onClose={handleBack}
      sourceId={source?.sourceId ?? ''}
      sourceTitle={source?.sourceTitle ?? ''}
      sourceContent={source?.sourceContent ?? ''}
      mode={source?.mode}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  title: { color: '#11181C', fontSize: 18, fontWeight: '800' },
  subtitle: { color: '#4B5563', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  backBtn: { marginTop: 8, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 10, backgroundColor: '#14B8A6' },
  backBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});

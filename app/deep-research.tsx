import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { MathMarkdownText } from '@/components/math-markdown';
import { useTheme } from '@/contexts/theme-context';
import { useAuth } from '@/contexts/auth-context';
import {
  DeepResearchService,
  type ResearchDepth,
  type ResearchReport,
  type ResearchReportSummary,
  type ResearchSource,
} from '@/lib/deep-research-service';

const DEPTHS: { id: ResearchDepth; label: string; hint: string }[] = [
  { id: 'quick', label: 'Quick', hint: '~30s · 6 sources' },
  { id: 'standard', label: 'Standard', hint: '~1 min · 10 sources' },
  { id: 'deep', label: 'Deep', hint: '~2 min · 12 sources' },
];

const QUALITY_COLORS: Record<ResearchSource['quality'], string> = {
  academic: '#10b981',
  official: '#3b82f6',
  reputable: '#8b5cf6',
  general: '#6b7280',
};

/**
 * Deep Research: multi-query web research synthesized into one cited
 * markdown report, with a persisted per-user history.
 */
export default function DeepResearchScreen() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const [topic, setTopic] = useState('');
  const [depth, setDepth] = useState<ResearchDepth>('standard');
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<ResearchReport | null>(null);
  const [history, setHistory] = useState<ResearchReportSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const loadHistory = useCallback(async () => {
    if (!user) {
      setLoadingHistory(false);
      return;
    }
    try {
      setHistory(await DeepResearchService.list());
    } catch {
      // History is a nicety; the composer still works when it fails.
    } finally {
      setLoadingHistory(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [loadHistory]),
  );

  const promptGuest = () => {
    Alert.alert('Sign in required', 'Deep Research needs an account so reports save to your history.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
    ]);
  };

  const handleRun = async () => {
    if (!user) {
      promptGuest();
      return;
    }
    const clean = topic.trim();
    if (clean.length < 3) {
      Alert.alert('Topic too short', 'Tell me what to research.');
      return;
    }
    setRunning(true);
    setReport(null);
    try {
      const result = await DeepResearchService.run(clean, depth);
      setReport(result);
      loadHistory();
    } catch (e: any) {
      Alert.alert('Research failed', e?.message || 'Please try again.');
    } finally {
      setRunning(false);
    }
  };

  const openReport = async (id: string) => {
    try {
      setReport(await DeepResearchService.get(id));
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not load this report.');
    }
  };

  const renderSource = (s: ResearchSource) => (
    <TouchableOpacity
      key={s.id}
      style={[styles.sourceCard, { backgroundColor: palette.card, borderColor: palette.border }]}
      onPress={() => Linking.openURL(s.url).catch(() => {})}
      activeOpacity={0.7}
    >
      <View style={[styles.sourceId, { backgroundColor: palette.primarySoft }]}>
        <Text style={[styles.sourceIdText, { color: palette.primary }]}>{s.id}</Text>
      </View>
      <View style={styles.sourceBody}>
        <Text style={[styles.sourceTitle, { color: palette.text }]} numberOfLines={2}>
          {s.title}
        </Text>
        <Text style={[styles.sourceMeta, { color: palette.muted }]} numberOfLines={1}>
          {s.domain} ·{' '}
          <Text style={{ color: QUALITY_COLORS[s.quality], fontWeight: '700' }}>{s.quality}</Text>
        </Text>
      </View>
      <IconSymbol name="link" size={14} color={palette.muted} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backBtn, { borderColor: palette.border, backgroundColor: palette.card }]}
          onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }}
          hitSlop={10}
        >
          <IconSymbol name="chevron.left" size={16} color={palette.text} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: palette.text }]}>Deep Research</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Cited reports from the web</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <TextInput
          style={[
            styles.input,
            { color: palette.text, borderColor: palette.border, backgroundColor: palette.card },
          ]}
          value={topic}
          onChangeText={setTopic}
          placeholder="e.g. Causes of the 2008 financial crisis"
          placeholderTextColor={palette.muted}
          multiline
          editable={!running}
        />

        <View style={styles.depthRow}>
          {DEPTHS.map((d) => {
            const active = depth === d.id;
            return (
              <TouchableOpacity
                key={d.id}
                style={[
                  styles.depthCard,
                  {
                    borderColor: active ? palette.primary : palette.border,
                    backgroundColor: active ? palette.primarySoft : palette.card,
                  },
                ]}
                onPress={() => setDepth(d.id)}
                disabled={running}
              >
                <Text style={[styles.depthLabel, { color: active ? palette.primary : palette.text }]}>
                  {d.label}
                </Text>
                <Text style={[styles.depthHint, { color: palette.muted }]}>{d.hint}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.runBtn, { backgroundColor: palette.primary }, running && styles.runOff]}
          onPress={handleRun}
          disabled={running}
        >
          {running ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <IconSymbol name="magnifyingglass" size={16} color="#FFFFFF" />
          )}
          <Text style={styles.runText}>{running ? 'Researching…' : 'Run research'}</Text>
        </TouchableOpacity>

        {running && (
          <Text style={[styles.progressNote, { color: palette.muted }]}>
            Searching the web, reading sources, writing your report — this takes a minute or two.
          </Text>
        )}

        {report && (
          <View style={styles.reportWrap}>
            <Text style={[styles.reportTitle, { color: palette.text }]}>{report.topic}</Text>
            <View style={[styles.reportCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <MathMarkdownText
                text={report.report}
                fontSize={14.5}
                color={palette.text}
                lineHeight={23}
                fontWeight="400"
              />
            </View>
            <Text style={[styles.sectionHead, { color: palette.text }]}>
              Sources ({report.sources.length})
            </Text>
            {report.sources.map(renderSource)}
            {report.subQuestions.length > 0 && (
              <>
                <Text style={[styles.sectionHead, { color: palette.text }]}>Angles covered</Text>
                {report.subQuestions.map((q, i) => (
                  <Text key={i} style={[styles.subQ, { color: palette.muted }]}>
                    • {q}
                  </Text>
                ))}
              </>
            )}
          </View>
        )}

        {!report && !running && (
          <>
            <Text style={[styles.sectionHead, { color: palette.text }]}>History</Text>
            {loadingHistory ? (
              <ActivityIndicator size="small" color={palette.primary} style={styles.historyLoader} />
            ) : history.length === 0 ? (
              <Text style={[styles.emptyHint, { color: palette.muted }]}>
                {user ? 'No reports yet — run your first one above.' : 'Sign in to save reports here.'}
              </Text>
            ) : (
              <FlatList
                data={history}
                keyExtractor={(h) => h.id}
                scrollEnabled={false}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[styles.historyRow, { backgroundColor: palette.card, borderColor: palette.border }]}
                    onPress={() => openReport(item.id)}
                  >
                    <View style={styles.historyBody}>
                      <Text style={[styles.historyTopic, { color: palette.text }]} numberOfLines={1}>
                        {item.topic}
                      </Text>
                      <Text style={[styles.historyMeta, { color: palette.muted }]}>
                        {item.depth} · {new Date(item.created_at).toLocaleDateString()}
                      </Text>
                    </View>
                    <IconSymbol name="chevron.right" size={15} color={palette.muted} />
                  </TouchableOpacity>
                )}
              />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 12.5, marginTop: 1 },
  body: { paddingHorizontal: 20, paddingBottom: 32 },
  input: {
    borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, minHeight: 56, textAlignVertical: 'top',
  },
  depthRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  depthCard: { flex: 1, borderWidth: 1.5, borderRadius: 12, padding: 10, alignItems: 'center' },
  depthLabel: { fontSize: 14, fontWeight: '800' },
  depthHint: { fontSize: 10.5, marginTop: 2, textAlign: 'center' },
  runBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderRadius: 14, paddingVertical: 14, marginTop: 12,
  },
  runOff: { opacity: 0.6 },
  runText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  progressNote: { fontSize: 12.5, textAlign: 'center', marginTop: 10, lineHeight: 18 },
  reportWrap: { marginTop: 18, gap: 10 },
  reportTitle: { fontSize: 18, fontWeight: '800' },
  reportCard: { borderWidth: 1, borderRadius: 14, padding: 14 },
  sectionHead: { fontSize: 15, fontWeight: '800', marginTop: 8 },
  sourceCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderRadius: 12, padding: 10,
  },
  sourceId: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  sourceIdText: { fontSize: 12, fontWeight: '800' },
  sourceBody: { flex: 1 },
  sourceTitle: { fontSize: 13.5, fontWeight: '700' },
  sourceMeta: { fontSize: 11.5, marginTop: 2 },
  subQ: { fontSize: 12.5, lineHeight: 19 },
  historyLoader: { marginTop: 12 },
  emptyHint: { fontSize: 13, marginTop: 6 },
  historyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 8,
  },
  historyBody: { flex: 1 },
  historyTopic: { fontSize: 14, fontWeight: '700' },
  historyMeta: { fontSize: 11.5, marginTop: 2 },
});

import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Alert } from '@/lib/alert';
import { HUMANIZE_MAX_CHARS, HUMANIZE_MIN_CHARS, HumanizeResult, HumanizeService, DetectResult } from '@/lib/humanize-service';
import { extractTextFromFile } from '@/lib/extract-text';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Phase = 'idle' | 'detecting' | 'humanizing';

const CONTRIBUTION_LABELS: Record<string, string> = {
  llm_judge: 'Judge',
  perplexity_model: 'Perplexity',
  linguistics: 'Style',
};

function scoreColor(score: number, isDark: boolean): string {
  if (score < 15) return isDark ? '#2DD4BF' : '#0F766E';
  if (score < 40) return '#D97706';
  if (score < 70) return '#EA580C';
  return '#DC2626';
}

export default function HumanizerScreen() {
  const { user } = useAuth();
  const { palette, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [uploading, setUploading] = useState(false);
  const [detectResult, setDetectResult] = useState<DetectResult | null>(null);
  const [humanizeResult, setHumanizeResult] = useState<HumanizeResult | null>(null);

  const busy = phase !== 'idle';
  const tooShort = text.trim().length > 0 && text.trim().length < HUMANIZE_MIN_CHARS;
  const overLimit = text.length > HUMANIZE_MAX_CHARS;
  const canRun = !busy && text.trim().length >= HUMANIZE_MIN_CHARS && !overLimit;

  const needAuth = () => {
    if (user) return true;
    Alert.alert(
      'Create a free account',
      'Humanizer needs an account so Semestra can protect your AI credits.',
      [
        { text: 'Keep browsing', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ]
    );
    return false;
  };

  const runDetect = async () => {
    if (!needAuth() || !canRun) return;
    setPhase('detecting');
    setHumanizeResult(null);
    try {
      const result = await HumanizeService.detect(text.trim());
      setDetectResult(result);
    } catch (e) {
      Alert.alert('Could not score', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setPhase('idle');
    }
  };

  const runHumanize = async () => {
    if (!needAuth() || !canRun) return;
    setPhase('humanizing');
    setDetectResult(null);
    try {
      const result = await HumanizeService.humanize(text.trim(), 5, 3);
      setHumanizeResult(result);
      setDetectResult({
        score: result.finalScore,
        band: result.finalScore < 15 ? 'likely_human' : result.finalScore < 40 ? 'mixed_or_uncertain' : result.finalScore < 70 ? 'likely_ai_assisted' : 'likely_ai',
        label: result.metTarget ? 'Humanized — reads like you wrote it' : 'Best effort — review the rounds below',
        confidence: result.confidence,
        confidenceNote: '',
        contributions: [],
        evidence: [],
        sentenceFlags: result.sentenceFlags,
        model: result.model,
        generatedAt: result.generatedAt,
        cached: false,
      });
    } catch (e) {
      Alert.alert('Could not humanize', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setPhase('idle');
    }
  };

  const copyText = async (value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      Alert.alert('Copied', 'Pasted into your clipboard — give it one last read before submitting.');
    } catch {
      Alert.alert('Copy failed', 'Long-press the text to copy it manually.');
    }
  };

  const pasteText = async () => {
    try {
      const value = await Clipboard.getStringAsync();
      if (value) setText((prev) => (prev ? prev + '\n' + value : value).slice(0, HUMANIZE_MAX_CHARS));
    } catch {
      Alert.alert('Paste failed', 'Copy your text, then tap the box and paste.');
    }
  };

  const handleUpload = async () => {
    if (busy || uploading) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'text/plain',
          'text/markdown',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      setUploading(true);
      const { text: extracted } = await extractTextFromFile(
        asset.uri,
        asset.name || 'document',
        asset.mimeType || '',
        (asset as any).file ? { webFile: (asset as any).file } : {},
      );
      const trimmed = extracted.trim();
      if (trimmed.length < HUMANIZE_MIN_CHARS) {
        Alert.alert('Not enough text', `Only ${trimmed.length} characters could be read — scoring needs ${HUMANIZE_MIN_CHARS}+ to mean anything.`);
        return;
      }
      if (trimmed.length > HUMANIZE_MAX_CHARS) {
        setText(trimmed.slice(0, HUMANIZE_MAX_CHARS));
        Alert.alert('Document truncated', `The document is ${trimmed.length.toLocaleString()} characters — the scan covers the first ${HUMANIZE_MAX_CHARS.toLocaleString()}.`);
      } else {
        setText(trimmed);
      }
    } catch (e) {
      Alert.alert('Upload failed', e instanceof Error ? e.message : 'Could not read that file.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: palette.bg }]}>
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <TouchableOpacity style={[styles.backBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }} hitSlop={10}>
          <IconSymbol name="chevron.left" size={18} color={palette.primary} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.eyebrow, { color: isDark ? palette.primary : '#0F766E' }]}>HUMANIZER</Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>Humanizer</Text>
          <Text style={[styles.headerSub, { color: palette.muted }]}>Check your AI footprint, then sound like you</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.note, { color: palette.muted }]}>
            Estimates only — never proof. Check <Text style={{ fontWeight: '700' }}>your own draft</Text> before you submit it.
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: palette.input, borderColor: palette.border, color: palette.text }]}
            placeholder={`Paste or upload your paragraph or essay (${HUMANIZE_MIN_CHARS}–${HUMANIZE_MAX_CHARS.toLocaleString()} characters)…`}
            placeholderTextColor={palette.placeholder}
            multiline
            textAlignVertical="top"
            value={text}
            onChangeText={setText}
            maxLength={HUMANIZE_MAX_CHARS + 200}
            editable={!busy && !uploading}
          />
          <View style={styles.inputRow}>
            <Text style={[styles.count, { color: tooShort || overLimit ? '#DC2626' : palette.faint }]}>
              {text.trim().length}/{HUMANIZE_MAX_CHARS}{tooShort ? ` — need ${HUMANIZE_MIN_CHARS}+` : ''}
            </Text>
            <View style={styles.inputActions}>
              <TouchableOpacity onPress={handleUpload} disabled={busy || uploading} hitSlop={8}>
                {uploading ? (
                  <ActivityIndicator size="small" color={palette.primary} />
                ) : (
                  <Text style={[styles.linkBtn, { color: palette.primary }]}>Upload</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={pasteText} disabled={busy || uploading} hitSlop={8}>
                <Text style={[styles.linkBtn, { color: palette.primary }]}>Paste</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setText('')} disabled={busy || uploading || !text} hitSlop={8}>
                <Text style={[styles.linkBtn, { color: palette.faint }]}>Clear</Text>
              </TouchableOpacity>
            </View>
          </View>
          {overLimit && (
            <Text style={[styles.overLimit, { color: '#DC2626' }]}>
              Over the {HUMANIZE_MAX_CHARS.toLocaleString()}-character scan limit — trim the box or split the document and scan each part.
            </Text>
          )}

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.secondaryBtn, { borderColor: palette.tintBorder, opacity: canRun ? 1 : 0.5 }]}
              onPress={runDetect}
              disabled={!canRun}
              activeOpacity={0.85}
            >
              <Text style={[styles.secondaryBtnText, { color: isDark ? palette.primary : '#0F766E' }]}>Check AI score</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: palette.primary, opacity: canRun ? 1 : 0.5 }]}
              onPress={runHumanize}
              disabled={!canRun}
              activeOpacity={0.85}
            >
              <Text style={[styles.primaryBtnText, { color: isDark ? '#06201D' : '#FFFFFF' }]}>Humanize to ≤5%</Text>
            </TouchableOpacity>
          </View>
          {busy && (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={palette.primary} />
              <Text style={[styles.loadingText, { color: palette.muted }]}>
                {phase === 'detecting' ? 'Scoring — judge ×3, perplexity, style checks…' : 'Rewriting and re-scoring — up to 3 rounds…'}
              </Text>
            </View>
          )}
        </View>

        {detectResult && (
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]}>
            <View style={styles.scoreRow}>
              <Text style={[styles.scoreNumber, { color: scoreColor(detectResult.score, isDark) }]}>
                {Math.round(detectResult.score)}%
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.scoreLabel, { color: palette.text }]}>{detectResult.label}</Text>
                <Text style={[styles.confidence, { color: palette.muted }]}>
                  {detectResult.confidence === 'high' ? 'High confidence' : detectResult.confidence === 'medium' ? 'Medium confidence' : 'Low confidence — treat as a rough hint'}
                  {detectResult.cached ? ' · cached' : ''}
                </Text>
              </View>
            </View>
            {detectResult.confidenceNote ? (
              <Text style={[styles.note, { color: palette.muted }]}>{detectResult.confidenceNote}</Text>
            ) : null}
            {detectResult.contributions.length > 0 && (
              <View style={styles.contribRow}>
                {detectResult.contributions.map((c) => (
                  <View key={c.signal} style={[styles.contribChip, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                    <Text style={[styles.contribText, { color: palette.muted }]}>
                      {CONTRIBUTION_LABELS[c.signal] || c.signal} {Math.round(c.score)}%
                    </Text>
                  </View>
                ))}
              </View>
            )}
            {detectResult.evidence.slice(0, 5).map((e, i) => (
              <Text key={i} style={[styles.evidence, { color: palette.muted }]}>• {e}</Text>
            ))}
            {detectResult.sentenceFlags.length > 0 && (
              <View style={[styles.flagsBox, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                <Text style={[styles.flagsTitle, { color: isDark ? palette.primary : '#0F766E' }]}>Flagged sentences — rewrite these first</Text>
                {detectResult.sentenceFlags.map((f) => (
                  <View key={f.index} style={styles.flagRow}>
                    <Text style={[styles.flagIndex, { color: isDark ? palette.primary : '#0F766E' }]}>{f.index + 1}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.flagText, { color: palette.text }]} numberOfLines={4}>{f.text}</Text>
                      {f.reasons.map((r, j) => (
                        <Text key={j} style={[styles.flagReason, { color: palette.muted }]}>↳ {r}</Text>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {humanizeResult && (
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              {humanizeResult.metTarget ? '✓ Down to ' : 'Best effort: '}{Math.round(humanizeResult.finalScore)}% AI
            </Text>
            <View style={styles.roundsRow}>
              {humanizeResult.rounds.map((r, i) => (
                <View key={r.round} style={styles.roundWrap}>
                  <View style={[styles.roundChip, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                    <Text style={[styles.roundChipText, { color: isDark ? palette.primary : '#0F766E' }]}>
                      R{r.round} {Math.round(r.score)}%
                    </Text>
                  </View>
                  {i < humanizeResult.rounds.length - 1 && <Text style={[styles.roundArrow, { color: palette.faint }]}>→</Text>}
                </View>
              ))}
            </View>
            <Text style={[styles.finalText, { color: palette.text }]} selectable>{humanizeResult.finalText}</Text>
            <View style={styles.resultBtnRow}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: palette.tintBorder }]}
                onPress={() => copyText(humanizeResult.finalText)}
                activeOpacity={0.85}
              >
                <Text style={[styles.secondaryBtnText, { color: isDark ? palette.primary : '#0F766E' }]}>Copy result</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: palette.tintBorder }]}
                onPress={() => {
                  setText(humanizeResult.finalText.slice(0, HUMANIZE_MAX_CHARS));
                  setHumanizeResult(null);
                  setDetectResult(null);
                }}
                activeOpacity={0.85}
              >
                <Text style={[styles.secondaryBtnText, { color: isDark ? palette.primary : '#0F766E' }]}>Use in editor</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  headerTitle: { fontSize: 22, fontWeight: '800' },
  headerSub: { fontSize: 13, marginTop: 2 },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  note: { fontSize: 13, lineHeight: 19, marginBottom: 12 },
  input: {
    minHeight: 150,
    maxHeight: 320,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    lineHeight: 22,
  },
  inputRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  count: { fontSize: 12 },
  inputActions: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  linkBtn: { fontSize: 13, fontWeight: '700' },
  overLimit: { fontSize: 12.5, lineHeight: 18, marginTop: 6 },
  contribRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4, marginBottom: 6 },
  contribChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  contribText: { fontSize: 12, fontWeight: '700' },
  resultBtnRow: { flexDirection: 'row', gap: 10 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  primaryBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 15, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1.5,
    paddingVertical: 11,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '800' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  loadingText: { fontSize: 13, flex: 1 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 8 },
  scoreNumber: { fontSize: 56, fontWeight: '900', minWidth: 120 },
  scoreLabel: { fontSize: 16, fontWeight: '700' },
  confidence: { fontSize: 13, marginTop: 2 },
  evidence: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  flagsBox: { borderRadius: 10, borderWidth: 1, padding: 12, marginTop: 12, gap: 10 },
  flagsTitle: { fontSize: 13, fontWeight: '800' },
  flagRow: { flexDirection: 'row', gap: 10 },
  flagIndex: { fontSize: 14, fontWeight: '800', minWidth: 18, textAlign: 'center' },
  flagText: { fontSize: 13, lineHeight: 19 },
  flagReason: { fontSize: 12, lineHeight: 18, marginTop: 2 },
  sectionTitle: { fontSize: 17, fontWeight: '800', marginBottom: 10 },
  roundsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 },
  roundWrap: { flexDirection: 'row', alignItems: 'center' },
  roundChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  roundChipText: { fontSize: 12, fontWeight: '800' },
  roundArrow: { fontSize: 14, marginHorizontal: 4, fontWeight: '700' },
  finalText: { fontSize: 15, lineHeight: 23, marginBottom: 12 },
});

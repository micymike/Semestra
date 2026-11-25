import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { MathMarkdownText } from '@/components/math-markdown';
import { useTheme } from '@/contexts/theme-context';
import { storage } from '@/lib/storage';
import { StudyDocsService, type StudyCitation } from '@/lib/study-docs-service';

interface DocChatMessage {
  role: 'user' | 'ai';
  content: string;
  citations?: StudyCitation[];
}

/**
 * Grounded Q&A over one study document. Answers cite the excerpts used;
 * the thread persists on-device per document.
 */
export default function StudyDocChatScreen() {
  const { palette, isDark } = useTheme();
  const { id, title } = useLocalSearchParams<{ id: string; title: string }>();
  const [messages, setMessages] = useState<DocChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [openCitation, setOpenCitation] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const threadKey = `study_doc_chat_${id}`;

  useEffect(() => {
    storage
      .getData<DocChatMessage[]>(threadKey)
      .then((saved) => {
        if (Array.isArray(saved)) setMessages(saved);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const persist = useCallback(
    (next: DocChatMessage[]) => {
      setMessages(next);
      storage.saveData(threadKey, next).catch(() => {});
    },
    [threadKey],
  );

  const scrollEnd = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
  };

  const send = async () => {
    const question = input.trim();
    if (!question || asking || !id) return;
    setInput('');
    const withUser = [...messages, { role: 'user' as const, content: question }];
    persist(withUser);
    scrollEnd();
    setAsking(true);
    try {
      const { answer, citations } = await StudyDocsService.ask(id, question);
      persist([...withUser, { role: 'ai' as const, content: answer, citations }]);
    } catch (e: any) {
      persist([
        ...withUser,
        { role: 'ai' as const, content: `Sorry — ${e?.message || 'I could not answer that. Please try again.'}` },
      ]);
    } finally {
      setAsking(false);
      scrollEnd();
    }
  };

  const renderCitations = (msg: DocChatMessage, msgIndex: number) => {
    if (!msg.citations || msg.citations.length === 0) return null;
    return (
      <View style={styles.citeWrap}>
        <View style={styles.citeChips}>
          {msg.citations.map((c) => {
            const key = `${msgIndex}-${c.n}`;
            const open = openCitation === key;
            return (
              <TouchableOpacity
                key={key}
                style={[
                  styles.citeChip,
                  { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft },
                ]}
                onPress={() => setOpenCitation(open ? null : key)}
              >
                <Text style={[styles.citeChipText, { color: palette.primary }]}>[{c.n}]</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {msg.citations.map((c) => {
          const key = `${msgIndex}-${c.n}`;
          if (openCitation !== key) return null;
          return (
            <View
              key={key}
              style={[styles.citeCard, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}
            >
              <MathMarkdownText
                text={`…${c.excerpt}…`}
                fontSize={12}
                color={palette.muted}
                lineHeight={17}
                fontWeight="400"
              />
            </View>
          );
        })}
      </View>
    );
  };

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
          <Text style={[styles.title, { color: palette.text }]} numberOfLines={1}>
            {title || 'Document chat'}
          </Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Answers cite your document</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.thread}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 && (
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>Ask anything in here</Text>
              <Text style={[styles.emptySub, { color: palette.muted }]}>
                Every answer quotes the exact part of the document it came from.
              </Text>
            </View>
          )}
          {messages.map((msg, i) =>
            msg.role === 'user' ? (
              <View key={i} style={[styles.userBubble, { backgroundColor: palette.primary }]}>
                <Text style={styles.userText}>{msg.content}</Text>
              </View>
            ) : (
              <View key={i} style={[styles.aiBubble, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <MathMarkdownText
                  text={msg.content}
                  fontSize={14.5}
                  color={palette.text}
                  lineHeight={23}
                  fontWeight="400"
                />
                {renderCitations(msg, i)}
              </View>
            ),
          )}
          {asking && (
            <View style={[styles.aiBubble, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <ActivityIndicator size="small" color={palette.primary} />
            </View>
          )}
        </ScrollView>

        <View style={[styles.composer, { borderTopColor: palette.border, backgroundColor: palette.bg }]}>
          <TextInput
            style={[
              styles.input,
              {
                color: palette.text,
                borderColor: palette.border,
                backgroundColor: isDark ? palette.card : '#FFFFFF',
              },
            ]}
            value={input}
            onChangeText={setInput}
            placeholder="Ask about this document…"
            placeholderTextColor={palette.muted}
            multiline
            returnKeyType="send"
            blurOnSubmit={false}
            onSubmitEditing={send}
          />
          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: palette.primary }, (!input.trim() || asking) && styles.sendOff]}
            onPress={send}
            disabled={!input.trim() || asking}
          >
            <IconSymbol name="arrow.up" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800' },
  subtitle: { fontSize: 12, marginTop: 1 },
  thread: { paddingHorizontal: 20, paddingBottom: 16, gap: 10 },
  empty: { alignItems: 'center', paddingTop: 80, gap: 6, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  userBubble: {
    alignSelf: 'flex-end', maxWidth: '85%',
    borderRadius: 16, borderBottomRightRadius: 5,
    paddingHorizontal: 14, paddingVertical: 10,
  },
  userText: { color: '#FFFFFF', fontSize: 14.5, lineHeight: 21 },
  aiBubble: {
    alignSelf: 'flex-start', maxWidth: '92%',
    borderRadius: 16, borderBottomLeftRadius: 5, borderWidth: 1,
    paddingHorizontal: 14, paddingVertical: 11,
  },
  citeWrap: { marginTop: 10, gap: 8 },
  citeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  citeChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 },
  citeChipText: { fontSize: 12, fontWeight: '800' },
  citeCard: { borderWidth: 1, borderRadius: 10, padding: 10 },
  citeText: { fontSize: 12, lineHeight: 17, fontStyle: 'italic' },
  composer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1,
  },
  input: {
    flex: 1, borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 13, paddingVertical: 10,
    fontSize: 14.5, maxHeight: 110,
  },
  sendBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  sendOff: { opacity: 0.4 },
});

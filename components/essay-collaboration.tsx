import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Modal,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { simpleFreeAI } from '@/lib/simple-free-ai';
import { applyEssayEdits, parseEssayEditResponse } from '@/lib/essay-editing';
import { exportEssayPdf } from '@/lib/essay-export';
import { colors } from '@/constants/design-system-simple';
import { Alert } from '@/lib/alert';

interface ChatMsg {
  id: string;
  role: 'user' | 'ai';
  text: string;
}

interface EssayCollaborationProps {
  visible: boolean;
  essayText: string;
  essayTopic: string;
  essayPages: number;
  onClose: () => void;
}

function splitTitleAndBody(text: string): { title: string; body: string } {
  const lines = text.split('\n');
  const titleLines: string[] = [];
  let i = 0;
  for (; i < lines.length; i++) {
    if (!lines[i].trim()) break;
    titleLines.push(lines[i]);
  }
  const title = titleLines.join(' ').trim();
  const body = lines.slice(i + 1).join('\n').trim();
  return { title, body };
}

interface EssaySnapshot {
  title: string;
  bodyText: string;
}

const EDIT_SYSTEM_PROMPT =
  'You are an expert academic essay editor. The user gives an edit instruction for their essay.\n' +
  'You will receive the essay with numbered paragraphs in the format [1] text, [2] text, etc.\n' +
  'Return ONLY one JSON object in this exact shape: {"edits": [<edits>], "message": "<short follow-up>"}. Do not use Markdown or add any other text.\n\n' +
  'Three edit actions are supported:\n' +
  '1. EDIT an existing paragraph: {"action": "edit", "paragraph": <1-based number>, "text": "<full revised paragraph>"}\n' +
  '2. ADD a new paragraph: {"action": "add", "paragraph": <insert AFTER this 1-based number, omit to append at end>, "text": "<new paragraph>"}\n\n' +
  '3. Change the title: {"action": "title", "text": "<new title>"}\n\n' +
  'You decide WHERE to add or insert content based on the essay context — the user does not need to specify a paragraph number.\n' +
  'Only include paragraphs that actually change or need to be added. If no change is needed, return {"edits": [], "message": "<a helpful, natural response>"}.\n' +
  'The message must briefly say what you changed in a warm, professional way and ask one helpful follow-up question. Write it naturally for this specific edit; do not use a fixed template.\n' +
  'Use clear, simple wording and a professional academic tone. Preserve the student\'s meaning and voice. Do not add unsupported facts, quotations, statistics, or citations.\n' +
  'For evidence review requests, keep supported claims intact and add [source needed] after a specific claim only when the essay provides no evidence for it. Never invent a source.\n\n' +
  'Example — user says "add a conclusion about LLMs":\n' +
  '{"edits": [{"action": "add", "text": "In conclusion, large language models represent ..."}], "message": "I added a conclusion that links the main argument to the wider impact of LLMs. Would you like it to be more concise or more critical?"}\n\n' +
  'Example — user says "make paragraph 2 more analytical":\n' +
  '{"edits": [{"action": "edit", "paragraph": 2, "text": "The revised second paragraph text..."}], "message": "I made the second paragraph more analytical by explaining why the evidence matters. Is there another paragraph you would like me to strengthen?"}';

const EDIT_REPAIR_PROMPT =
  'Your prior response did not follow the required edit JSON protocol. Return only a valid JSON object with edits and message fields. ' +
  'Use only these actions: add, edit, title. Every edit needs text. An edit needs a 1-based paragraph number. ' +
  'The message must describe the applied edit and ask one natural follow-up question. Do not use Markdown.';

function modelText(response: unknown): string {
  if (typeof response === 'string') return response;
  if (response && typeof response === 'object') {
    const value = response as { choices?: { message?: { content?: string } }[]; content?: string };
    return value.choices?.[0]?.message?.content || value.content || '';
  }
  return '';
}

const SHORTCUTS = [
  { label: 'Fix grammar', instruction: 'Fix any grammar, spelling, or punctuation errors in the essay.' },
  { label: 'Simplify wording', instruction: 'Rewrite only wording that is unnecessarily complex or unclear. Keep the meaning, key terms, and professional academic tone.' },
  { label: 'Review thesis', instruction: 'Review whether the thesis is clear and focused. If needed, revise the thesis and only the paragraphs that must change to support it.' },
  { label: 'Check evidence', instruction: 'Review the essay for claims that need stronger evidence. Do not create citations or sources. Add [source needed] after a specific unsupported claim, and leave supported text unchanged.' },
  { label: 'Shorten', instruction: 'Shorten the essay while keeping all key points and arguments.' },
  { label: 'Polish', instruction: 'Improve clarity, flow, and consistency without adding filler, stock transitions, or inflated wording.' },
];

let msgCounter = 0;
function nextMsgId(): string {
  msgCounter += 1;
  return `msg-${msgCounter}`;
}

export function EssayCollaboration({
  visible,
  essayText,
  essayTopic,
  essayPages,
  onClose,
}: EssayCollaborationProps) {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const [title, setTitle] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMsg[]>([]);
  const [instruction, setInstruction] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isHighlighted, setIsHighlighted] = useState(false);
  const [highlightedParagraphs, setHighlightedParagraphs] = useState<number[]>([]);
  const [titleHighlighted, setTitleHighlighted] = useState(false);
  const [showChangePreview, setShowChangePreview] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<EssaySnapshot | null>(null);
  const [aiEditCount, setAiEditCount] = useState(0);
  const [showSourceWarning, setShowSourceWarning] = useState(true);

  const chatScrollRef = useRef<ScrollView>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (essayText) {
      const { title: t, body: b } = splitTitleAndBody(essayText);
      setTitle(t);
      setBodyText(b);
      setUndoSnapshot(null);
      setHighlightedParagraphs([]);
      setTitleHighlighted(false);
      setShowChangePreview(false);
    }
  }, [essayText]);

  useEffect(() => {
    if (!visible) {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
      setIsEditing(false);
      setIsExporting(false);
      setIsHighlighted(false);
      setHighlightedParagraphs([]);
      setTitleHighlighted(false);
      setShowChangePreview(false);
      setShowSourceWarning(true);
      setInstruction('');
    }
  }, [visible]);

  useEffect(() => {
    if (aiEditCount > 0) setShowSourceWarning(true);
  }, [aiEditCount]);

  useEffect(() => () => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
  }, []);

  const wordCount = (title + ' ' + bodyText).split(/\s+/).filter(Boolean).length;
  const sourceNeededCount = (bodyText.match(/\[source needed\]/gi) || []).length;

  const runEdit = useCallback(
    async (userMsg: string) => {
      if (!userMsg.trim() || isEditing) return;

      setChatHistory((prev) => [...prev, { id: nextMsgId(), role: 'user', text: userMsg }]);
      setIsEditing(true);

      try {
        const paragraphs = bodyText
          .split(/\n\n+/)
          .filter((p) => p.trim().length > 0)
          .map((p) => p.trim());

        const numberedEssay = paragraphs
          .map((p, idx) => `[${idx + 1}] ${p}`)
          .join('\n\n');

        const userContent = `Instruction: ${userMsg}\n\nCurrent title: ${title || '(untitled)'}\n\nEssay:\n${numberedEssay}`;

        const editMessages = [
          { role: 'system', content: EDIT_SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ];
        let streamed = '';
        let responseText = '';
        try {
          const streamResult = await simpleFreeAI.chatStream(
            editMessages,
            'general',
            { temperature: 0.5, maxTokens: 4000 },
            (chunk) => {
              if (!chunk.done && chunk.data) streamed += chunk.data;
            },
          );
          responseText = streamResult || streamed;
        } catch (streamError) {
          console.warn('[EssayCollaboration] Edit stream failed; using completion fallback.', streamError);
        }

        if (!responseText.trim()) {
          const fallback = await simpleFreeAI.chatCompletion(
            editMessages,
            'general',
            { temperature: 0.2, maxTokens: 4000 },
          );
          responseText = modelText(fallback);
        }

        let editResponse = parseEssayEditResponse(responseText);

        // Providers occasionally add a sentence before JSON. A repair pass makes
        // the feature reliable without ever applying unstructured text to a draft.
        if ((!editResponse || !editResponse.message) && responseText.trim()) {
          const repaired = await simpleFreeAI.chatCompletion(
            [
              { role: 'system', content: EDIT_SYSTEM_PROMPT },
              { role: 'user', content: userContent },
              { role: 'assistant', content: responseText },
              { role: 'user', content: EDIT_REPAIR_PROMPT },
            ],
            'general',
            { temperature: 0, maxTokens: 4000 },
          );
          editResponse = parseEssayEditResponse(modelText(repaired));
        }

        if (!editResponse || !editResponse.message) {
          setChatHistory((prev) => [
            ...prev,
            {
              id: nextMsgId(),
              role: 'ai',
              text: 'No safe edit could be applied. Try a focused request such as “add a conclusion” or “rewrite paragraph 2 in simpler words.”',
            },
          ]);
          return;
        }

        if (editResponse.edits.length === 0) {
          setChatHistory((prev) => [...prev, { id: nextMsgId(), role: 'ai', text: editResponse.message }]);
          return;
        }

        const result = applyEssayEdits(title, bodyText, editResponse.edits);
        if (result.applied.length === 0) {
          setChatHistory((prev) => [
            ...prev,
            { id: nextMsgId(), role: 'ai', text: 'The response did not contain an edit that fits this draft, so I left it unchanged.' },
          ]);
          return;
        }
        setUndoSnapshot({ title, bodyText });
        setTitle(result.title);
        setBodyText(result.bodyText);
        setAiEditCount((c) => c + 1);

        if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
        setHighlightedParagraphs(result.highlightedParagraphs);
        setTitleHighlighted(result.titleChanged);
        setShowChangePreview(result.highlightedParagraphs.length > 0 || result.titleChanged);
        setIsHighlighted(true);
        previewTimerRef.current = setTimeout(() => {
          setIsHighlighted(false);
          setHighlightedParagraphs([]);
          setTitleHighlighted(false);
          setShowChangePreview(false);
        }, 30000);

        setChatHistory((prev) => [...prev, { id: nextMsgId(), role: 'ai', text: editResponse.message }]);
      } catch (error) {
        console.error('[EssayCollaboration] Edit failed:', error);
        setChatHistory((prev) => [
          ...prev,
          {
            id: nextMsgId(),
            role: 'ai',
            text: 'Sorry, I could not process that edit. Please try again.',
          },
        ]);
      } finally {
        setIsEditing(false);
      }
    },
    [isEditing, bodyText, title],
  );

  const undoLastEdit = useCallback(() => {
    if (!undoSnapshot) return;
    setTitle(undoSnapshot.title);
    setBodyText(undoSnapshot.bodyText);
    setUndoSnapshot(null);
    setHighlightedParagraphs([]);
    setTitleHighlighted(false);
    setShowChangePreview(false);
    setIsHighlighted(true);
    setTimeout(() => setIsHighlighted(false), 1500);
  }, [undoSnapshot]);

  const submitInstruction = useCallback(() => {
    const msg = instruction.trim();
    if (!msg) return;
    setInstruction('');
    runEdit(msg);
  }, [instruction, runEdit]);

  const handleExport = useCallback(async () => {
    setIsExporting(true);
    try {
      const finalText = [title, bodyText].filter(Boolean).join('\n\n');
      const exportTitle = title || essayTopic || 'Semestra Essay';
      await exportEssayPdf(exportTitle, finalText, essayPages);
    } catch (error) {
      console.error('[EssayCollaboration] Export failed:', error);
      Alert.alert('Export Failed', 'Could not export the essay. Please try again.');
    } finally {
      setIsExporting(false);
    }
  }, [title, bodyText, essayTopic, essayPages]);

  const dismissHighlight = useCallback(() => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    setIsHighlighted(false);
    setHighlightedParagraphs([]);
    setTitleHighlighted(false);
    setShowChangePreview(false);
  }, []);

  const renderEssayDocument = () => {
    const previewParagraphs = bodyText.split(/\n\n+/).filter(Boolean);
    return (
    <View
      style={s.docContainer}
      onStartShouldSetResponder={() => {
        if (isHighlighted || showChangePreview) dismissHighlight();
        return false;
      }}
    >
      {sourceNeededCount > 0 && showSourceWarning && (
        <View style={s.sourceWarning}>
          <Ionicons name="warning-outline" size={16} color="#f59e0b" />
          <Text style={s.sourceWarningText}>
            {sourceNeededCount} claim{sourceNeededCount > 1 ? 's' : ''} marked [source needed] — review before submitting.
          </Text>
          <TouchableOpacity
            onPress={() => setShowSourceWarning(false)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={14} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}
      {showChangePreview ? (
        <ScrollView style={s.changePreview} showsVerticalScrollIndicator={false}>
          <Text style={[s.previewTitle, titleHighlighted && s.previewChanged]}>{title}</Text>
          {previewParagraphs.map((paragraph, index) => (
            <Text key={`${index}-${paragraph.slice(0, 24)}`} style={[s.previewParagraph, highlightedParagraphs.includes(index + 1) && s.previewChanged]}>
              {paragraph}
            </Text>
          ))}
          <TouchableOpacity
            style={s.editNowBtn}
            onPress={() => {
              if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
              setIsHighlighted(false);
              setHighlightedParagraphs([]);
              setTitleHighlighted(false);
              setShowChangePreview(false);
            }}
          >
            <Text style={s.editNowText}>Continue editing</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : (
        <>
      <TextInput
        style={s.docTitle}
        value={title}
        onChangeText={(value) => { setTitle(value); setUndoSnapshot(null); }}
        placeholder="Essay title"
        placeholderTextColor={colors.textMuted}
        multiline
        editable={!isEditing}
      />
      <TextInput
        key={`body-${aiEditCount}`}
        style={[s.docBody, isHighlighted && s.docHighlighted]}
        value={bodyText}
        onChangeText={(value) => { setBodyText(value); setUndoSnapshot(null); }}
        placeholder="Essay body..."
        placeholderTextColor={colors.textMuted}
        multiline
        textAlignVertical="top"
        editable={!isEditing}
        scrollEnabled
      />
        </>
      )}
    </View>
    );
  };

  const renderChatPanel = () => (
    <View style={[s.chatPanel, isWide ? s.chatPanelDesktop : s.chatPanelMobile]}>
      <ScrollView
        ref={chatScrollRef}
        style={[s.chatScroll, !isWide && s.chatScrollMobile]}
        contentContainerStyle={s.chatContent}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() =>
          chatScrollRef.current?.scrollToEnd({ animated: true })
        }
      >
        {chatHistory.length === 0 && (
          <View style={s.chatIntro}>
            <Ionicons name="sparkles" size={16} color={colors.primary} />
            <Text style={s.chatIntroText}>
              Ask for a focused edit, or review the thesis, wording, and evidence. Check source details yourself before submitting.
            </Text>
          </View>
        )}
        {chatHistory.map((msg) => (
          <View
            key={msg.id}
            style={[s.chatBubble, msg.role === 'user' ? s.chatBubbleUser : s.chatBubbleAi]}
          >
            <Text
              style={[
                s.chatText,
                msg.role === 'user' ? s.chatTextUser : s.chatTextAi,
              ]}
            >
              {msg.text}
            </Text>
          </View>
        ))}
        {undoSnapshot && !isEditing && (
          <TouchableOpacity style={s.undoBtn} onPress={undoLastEdit} activeOpacity={0.7}>
            <Ionicons name="arrow-undo-outline" size={14} color={colors.primary} />
            <Text style={s.undoText}>Undo last AI edit</Text>
          </TouchableOpacity>
        )}
        {isEditing && (
          <View style={[s.chatBubble, s.chatBubbleAi]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={s.chatTextAi}>Editing…</Text>
          </View>
        )}
      </ScrollView>

      <View style={s.shortcutsRow}>
        {SHORTCUTS.map((sc) => (
          <TouchableOpacity
            key={sc.label}
            style={s.shortcutChip}
            onPress={() => runEdit(sc.instruction)}
            disabled={isEditing}
            activeOpacity={0.7}
          >
            <Text style={s.shortcutText}>{sc.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={s.inputBar}>
        <TextInput
          style={s.instructionInput}
          value={instruction}
          onChangeText={setInstruction}
          placeholder="e.g. Make paragraph 2 more analytical"
          placeholderTextColor={colors.textMuted}
          multiline
          editable={!isEditing}
        />
        <TouchableOpacity
          style={[s.sendBtn, (!instruction.trim() || isEditing) && s.sendBtnDisabled]}
          onPress={submitInstruction}
          disabled={!instruction.trim() || isEditing}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-up" size={18} color="#000" />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.container}>
        <View style={s.header}>
          <TouchableOpacity style={s.closeBtn} onPress={onClose} activeOpacity={0.7}>
            <Ionicons name="close" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Essay Editor</Text>
          <View style={s.headerRight}>
            <Text style={s.wordCount}>{wordCount} words</Text>
            <TouchableOpacity
              style={[s.exportBtn, isExporting && s.exportBtnDisabled]}
              onPress={handleExport}
              disabled={isExporting}
              activeOpacity={0.8}
            >
              {isExporting ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <Ionicons name="download-outline" size={16} color="#000" />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {isWide ? (
          <View style={s.splitBody}>
            {renderChatPanel()}
            <View style={s.docPanel}>{renderEssayDocument()}</View>
          </View>
        ) : (
          <View style={s.verticalSplit}>
            <View style={s.docPanelMobile}>{renderEssayDocument()}</View>
            {renderChatPanel()}
          </View>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderDefault,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: 0.5,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  wordCount: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
  },
  exportBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportBtnDisabled: {
    opacity: 0.5,
  },
  splitBody: {
    flex: 1,
    flexDirection: 'row',
  },
  verticalSplit: {
    flex: 1,
  },
  docPanelMobile: {
    flex: 1,
  },
  chatPanel: {
    borderRightWidth: 1,
    borderRightColor: colors.borderDefault,
  },
  chatPanelDesktop: {
    width: 320,
  },
  chatPanelMobile: {
    flex: 0,

    borderRightWidth: 0,
    borderTopWidth: 1,
    borderTopColor: colors.borderDefault,
  },
  docPanel: {
    flex: 1,
  },
  chatScroll: {
    flex: 1,
  },
  chatScrollMobile: {
    flex: 0,
    maxHeight: 120,
  },
  chatContent: {
    padding: 16,
    gap: 10,
  },
  chatIntro: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderSecondary,
    backgroundColor: colors.overlayTertiary,
    marginBottom: 6,
  },
  chatIntroText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
    flex: 1,
  },
  chatBubble: {
    maxWidth: '90%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatBubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
  },
  chatBubbleAi: {
    alignSelf: 'flex-start',
    backgroundColor: colors.backgroundSecondary,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  chatText: {
    fontSize: 13,
    lineHeight: 19,
    flexShrink: 1,
  },
  chatTextUser: {
    color: '#000',
    fontWeight: '600',
  },
  chatTextAi: {
    color: colors.textPrimary,
  },
  undoBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  undoText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  shortcutsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  shortcutChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.borderSecondary,
    backgroundColor: colors.overlayTertiary,
  },
  shortcutText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderDefault,
    backgroundColor: colors.backgroundSecondary,
  },
  instructionInput: {
    flex: 1,
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 19,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    backgroundColor: colors.background,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
  docContainer: {
    flex: 1,
    padding: 24,
  },
  docTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: -0.5,
    lineHeight: 30,
    textAlign: 'center',
    marginBottom: 24,
    padding: 8,
  },
  docBody: {
    flex: 1,
    fontSize: 15,
    color: colors.textPrimary,
    lineHeight: 24,
    padding: 8,
    textAlign: 'justify',
    textAlignVertical: 'top',
  },
  changePreview: {
    flex: 1,
  },
  previewTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: -0.5,
    lineHeight: 30,
    textAlign: 'center',
    marginBottom: 24,
    padding: 8,
  },
  previewParagraph: {
    fontSize: 15,
    color: colors.textPrimary,
    lineHeight: 24,
    marginBottom: 16,
    padding: 8,
  },
  previewChanged: {
    backgroundColor: 'rgba(16,185,129,0.3)',
    borderLeftWidth: 3,
    borderLeftColor: '#10b981',
    borderRadius: 6,
  },
  editNowBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  editNowText: {
    color: '#000',
    fontSize: 12,
    fontWeight: '800',
  },
  docHighlighted: {
    backgroundColor: 'rgba(16,185,129,0.22)',
    borderLeftWidth: 3,
    borderLeftColor: '#10b981',
    borderRadius: 4,
  },
  sourceWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.4)',
    backgroundColor: 'rgba(245,158,11,0.12)',
    marginBottom: 16,
  },
  sourceWarningText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#fbbf24',
    lineHeight: 17,
  },
});

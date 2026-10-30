import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  IMPORT_PROMPT,
  loadCustomInstructions,
  loadMemory,
  loadPersona,
  parseImportedProfile,
  saveMemoryContext,
  clearAllMemory,
} from '@/lib/ai-memory-import';
import { Alert as SemAlert } from '@/lib/alert';
import { IconSymbol } from '@/components/ui/icon-symbol';
import type { AIConversation } from '@/lib/ai-conversation-service';

interface AITutorSidebarProps {
  isVisible: boolean;
  onClose: () => void;
  conversations: AIConversation[];
  activeConversationId: string | null;
  onNewChat: () => void | Promise<void>;
  onSelectConversation: (conversationId: string) => void | Promise<void>;
  onDeleteConversation: (conversationId: string) => void | Promise<void>;
}

type SidebarPage = 'home' | 'persona' | 'import';

export function AITutorSidebar({
  isVisible,
  onClose,
  conversations,
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
}: AITutorSidebarProps) {
  const [page, setPage] = useState<SidebarPage>('home');
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drawerWidth = Math.min(windowWidth * 0.9, 360);
  const drawerTranslateX = useRef(new Animated.Value(-drawerWidth)).current;
  const [persona, setPersona] = useState('');
  const [memory, setMemory] = useState('');
  const [customInstructions, setCustomInstructions] = useState('');
  const [importText, setImportText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    if (isVisible) {
      setPage('home');
      loadData();
      drawerTranslateX.setValue(-drawerWidth);
      Animated.timing(drawerTranslateX, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [isVisible, drawerTranslateX, drawerWidth]);

  const loadData = async () => {
    setLoading(true);
    const [p, m, c] = await Promise.all([loadPersona(), loadMemory(), loadCustomInstructions()]);
    setPersona(p);
    setMemory(m);
    setCustomInstructions(c);
    setLoading(false);
  };

  const handleSave = async () => {
    setSaving(true);
    await saveMemoryContext(persona, memory, customInstructions);
    setSaving(false);
    SemAlert.alert('Saved', 'Your AI settings have been updated.');
  };

  const handleClear = () => {
    SemAlert.alert(
      'Clear AI Memory',
      'This will remove all imported memory and personality settings. The AI will no longer reference your preferences.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await clearAllMemory();
            setPersona('');
            setMemory('');
            setCustomInstructions('');
            setImportText('');
          },
        },
      ],
    );
  };

  const handleCopyPrompt = async () => {
    await Clipboard.setStringAsync(IMPORT_PROMPT);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleImport = () => {
    if (!importText.trim()) {
      SemAlert.alert('Empty', 'Paste the AI response first.');
      return;
    }

    const parsed = parseImportedProfile(importText);
    if (!parsed) {
      SemAlert.alert(
        'Could not parse',
        'Make sure you pasted the full response with ---START PROFILE--- and ---END PROFILE--- markers.',
      );
      return;
    }

    // Merge with existing
    const newPersona = parsed.persona || persona;
    const newMemory = parsed.memory || memory;

    setPersona(newPersona);
    setMemory(newMemory);
    setImportText('');
    setPage('persona');

    SemAlert.alert(
      'Imported!',
      'Your personality profile has been imported. Tap Save to keep it.',
    );
  };

  const startNewChat = async () => {
    onClose();
    await onNewChat();
  };

  const openConversation = async (conversationId: string) => {
    onClose();
    await onSelectConversation(conversationId);
  };

  const confirmDeleteConversation = (conversation: AIConversation) => {
    SemAlert.alert(
      'Delete conversation?',
      `“${conversation.title}” will be permanently removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => { void onDeleteConversation(conversation.id); } },
      ],
    );
  };

  return (
    <Modal
      visible={isVisible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={s.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close AI settings"
        />
        <Animated.View style={[
          s.drawer,
          {
            width: drawerWidth,
            paddingTop: Math.max(insets.top, 12),
            paddingBottom: insets.bottom,
            transform: [{ translateX: drawerTranslateX }],
          },
        ]}>
          <View style={s.header}>
            {page !== 'home' ? (
              <TouchableOpacity
                style={s.headerBack}
                onPress={() => setPage('home')}
                accessibilityRole="button"
                accessibilityLabel="Back to tutor sidebar"
              >
                <IconSymbol name="chevron.left" size={17} color="#d1d5db" />
              </TouchableOpacity>
            ) : null}
            <View style={s.headerTitleWrap}>
              <Text style={s.eyebrow}>{page === 'home' ? 'SEMESTRA' : 'AI TUTOR SETTINGS'}</Text>
              <Text style={s.title} numberOfLines={1}>
                {page === 'home' ? 'AI Tutor' : page === 'persona' ? 'Personality' : 'Import memory'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={s.closeBtn} accessibilityLabel="Close AI Tutor sidebar">
              <IconSymbol name="xmark" size={17} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={s.loadingBox}>
              <ActivityIndicator size="large" color="#10b981" />
            </View>
          ) : page === 'home' ? (
            <View style={s.homePage}>
              <TouchableOpacity
                style={s.newChatButton}
                onPress={startNewChat}
                activeOpacity={0.78}
                accessibilityRole="button"
                accessibilityLabel="Start a new chat"
              >
                <IconSymbol name="plus" size={17} color="#f3f4f6" />
                <Text style={s.newChatText}>New chat</Text>
              </TouchableOpacity>

              <View style={s.navigationGroup}>
                <TouchableOpacity
                  style={s.navigationItem}
                  onPress={() => setPage('persona')}
                  accessibilityRole="button"
                >
                  <View style={s.navigationIcon}><IconSymbol name="gearshape" size={16} color="#a7b0aa" /></View>
                  <Text style={s.navigationText}>Personality</Text>
                  <IconSymbol name="chevron.right" size={14} color="#59635d" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.navigationItem}
                  onPress={() => setPage('import')}
                  accessibilityRole="button"
                >
                  <View style={s.navigationIcon}><IconSymbol name="square.and.arrow.down" size={16} color="#a7b0aa" /></View>
                  <Text style={s.navigationText}>Import memory</Text>
                  <IconSymbol name="chevron.right" size={14} color="#59635d" />
                </TouchableOpacity>
              </View>

              <View style={s.recentsHeader}>
                <Text style={s.recentsTitle}>Recents</Text>
              </View>
              <ScrollView style={s.recentsList} contentContainerStyle={s.recentsContent}>
                {conversations.length === 0 ? (
                  <Text style={s.recentsEmpty}>Your saved chats will appear here.</Text>
                ) : conversations.map((conversation) => (
                  <View
                    key={conversation.id}
                    style={[
                      s.recentRow,
                      conversation.id === activeConversationId && s.recentRowActive,
                    ]}
                  >
                    <TouchableOpacity
                      style={s.recentChatButton}
                      onPress={() => { void openConversation(conversation.id); }}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Open chat ${conversation.title}`}
                    >
                      <Text style={s.recentChatTitle} numberOfLines={1}>{conversation.title}</Text>
                      {conversation.summary ? (
                        <Text style={s.recentChatSummary} numberOfLines={1}>{conversation.summary}</Text>
                      ) : null}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={s.deleteRecentButton}
                      onPress={() => confirmDeleteConversation(conversation)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete chat ${conversation.title}`}
                    >
                      <IconSymbol name="trash" size={14} color="#64706a" />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
              <Text style={s.sidebarFooter}>Your study chats, together.</Text>
            </View>
          ) : (
            <ScrollView style={s.body} keyboardShouldPersistTaps="handled">
              {page === 'persona' ? (
                <View style={s.sectionBody}>
                  <Text style={s.label}>AI Personality</Text>
                  <Text style={s.hint}>
                    Describe how you want the AI to talk to you. This overrides the default personality.
                  </Text>
                  <TextInput
                    style={s.textArea}
                    value={persona}
                    onChangeText={setPersona}
                    placeholder='e.g. Be casual and direct. Use Kenyan examples. Keep answers short unless I ask for detail.'
                    placeholderTextColor="#374151"
                    multiline
                    numberOfLines={5}
                    textAlignVertical="top"
                  />

                  <Text style={[s.label, { marginTop: 20 }]}>Imported Memory</Text>
                  <Text style={s.hint}>
                    The AI will reference this to remember your learning style, strengths, weaknesses, and goals.
                  </Text>
                  <TextInput
                    style={s.textArea}
                    value={memory}
                    onChangeText={setMemory}
                    placeholder="Your imported memory will appear here..."
                    placeholderTextColor="#374151"
                    multiline
                    numberOfLines={8}
                    textAlignVertical="top"
                  />

                  <Text style={[s.label, { marginTop: 20 }]}>Custom Instructions</Text>
                  <Text style={s.hint}>
                    Tell the AI exactly how to behave — e.g. quiz you after every topic, always use simple language, never give full answers.
                  </Text>
                  <TextInput
                    style={s.textArea}
                    value={customInstructions}
                    onChangeText={setCustomInstructions}
                    placeholder='e.g. Always end with a practice question. Be strict and challenge me. Prefer Kenyan examples.'
                    placeholderTextColor="#374151"
                    multiline
                    numberOfLines={5}
                    textAlignVertical="top"
                  />

                  <View style={s.btnRow}>
                    <TouchableOpacity style={[s.btn, s.btnSecondary]} onPress={handleClear}>
                      <Text style={s.btnSecondaryText}>Clear All</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.btn, s.btnPrimary, saving && s.btnDisabled]}
                      onPress={handleSave}
                      disabled={saving}
                    >
                      <Text style={s.btnPrimaryText}>{saving ? 'Saving...' : 'Save'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={s.sectionBody}>
                  <Text style={s.stepNumber}>Step 1</Text>
                  <Text style={s.label}>Copy this prompt</Text>
                  <Text style={s.hint}>Paste it into ChatGPT, Gemini, Claude, or any AI chatbot you use.</Text>
                  <TouchableOpacity style={s.copyPromptBox} onPress={handleCopyPrompt}>
                    <Text style={s.copyPromptText} numberOfLines={6}>{IMPORT_PROMPT}</Text>
                    <View style={s.copyBadge}>
                      <Text style={s.copyBadgeText}>{copiedPrompt ? 'Copied!' : 'Tap to copy'}</Text>
                    </View>
                  </TouchableOpacity>

                  <Text style={[s.stepNumber, { marginTop: 24 }]}>Step 2</Text>
                  <Text style={s.label}>Paste the AI response here</Text>
                  <Text style={s.hint}>
                    Copy the full response (including the ---START PROFILE--- markers) and paste it below.
                  </Text>
                  <TextInput
                    style={[s.textArea, { height: 140 }]}
                    value={importText}
                    onChangeText={setImportText}
                    placeholder="Paste the AI's response here..."
                    placeholderTextColor="#374151"
                    multiline
                    textAlignVertical="top"
                  />
                  <TouchableOpacity
                    style={[s.btn, s.btnPrimary, { marginTop: 12 }]}
                    onPress={handleImport}
                  >
                    <Text style={s.btnPrimaryText}>Import Profile</Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.56)',
  },
  drawer: {
    height: '100%',
    backgroundColor: '#080b0a',
    borderRightWidth: 1,
    borderRightColor: 'rgba(16,185,129,0.18)',
    shadowColor: '#000',
    shadowOffset: { width: 12, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    elevation: 18,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#15201b',
  },
  headerBack: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    backgroundColor: '#111613',
  },
  headerTitleWrap: { flex: 1 },
  eyebrow: { color: '#10b981', fontSize: 9, fontWeight: '700', letterSpacing: 1.6, marginBottom: 4 },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#f9fafb',
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  homePage: { flex: 1, paddingTop: 16, paddingHorizontal: 12 },
  newChatButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#252c28',
    backgroundColor: '#111513',
  },
  newChatText: { color: '#f3f4f6', fontSize: 13, fontWeight: '600' },
  navigationGroup: { marginTop: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#1b211d' },
  navigationItem: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 10,
    borderRadius: 8,
  },
  navigationIcon: { width: 23, alignItems: 'center' },
  navigationText: { flex: 1, color: '#d1d5db', fontSize: 12, fontWeight: '500' },
  recentsHeader: { paddingHorizontal: 8, paddingTop: 18, paddingBottom: 8 },
  recentsTitle: { color: '#a7b0aa', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  recentsList: { flex: 1 },
  recentsContent: { paddingBottom: 12, gap: 3 },
  recentsEmpty: { paddingHorizontal: 8, paddingTop: 8, color: '#68736c', fontSize: 11, lineHeight: 17 },
  recentRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    paddingLeft: 9,
    paddingRight: 5,
  },
  recentRowActive: { backgroundColor: '#1a1d1b' },
  recentChatButton: { flex: 1, justifyContent: 'center', minHeight: 40, gap: 2 },
  recentChatTitle: { color: '#d1d5db', fontSize: 12 },
  recentChatSummary: { color: '#6b7280', fontSize: 10 },
  deleteRecentButton: { width: 30, height: 34, alignItems: 'center', justifyContent: 'center' },
  sidebarFooter: { color: '#4b554e', fontSize: 10, paddingTop: 10, paddingHorizontal: 8 },
  sectionBody: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 22, borderBottomWidth: 1, borderBottomColor: '#18211c' },
  loadingBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: {
    flex: 1,
  },
  stepNumber: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  label: {
    color: '#f9fafb',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  hint: {
    color: '#6b7280',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 10,
  },
  textArea: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 12,
    padding: 14,
    color: '#f9fafb',
    fontSize: 13,
    lineHeight: 20,
    minHeight: 100,
  },
  copyPromptBox: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 12,
    padding: 14,
    position: 'relative',
  },
  copyPromptText: {
    color: '#6b7280',
    fontSize: 12,
    lineHeight: 18,
  },
  copyBadge: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: '#10b981',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  copyBadgeText: {
    color: '#000',
    fontSize: 11,
    fontWeight: '700',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 24,
  },
  btn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  btnPrimary: {
    backgroundColor: '#10b981',
  },
  btnPrimaryText: {
    color: '#000',
    fontSize: 13,
    fontWeight: '700',
  },
  btnSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#ef4444',
  },
  btnSecondaryText: {
    color: '#ef4444',
    fontSize: 13,
    fontWeight: '600',
  },
  btnDisabled: {
    opacity: 0.5,
  },
});

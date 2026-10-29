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
  loadMemory,
  loadPersona,
  parseImportedProfile,
  saveMemoryContext,
  clearAllMemory,
} from '@/lib/ai-memory-import';
import { Alert as SemAlert } from '@/lib/alert';

interface AISettingsModalProps {
  isVisible: boolean;
  onClose: () => void;
}

type SettingsSection = 'persona' | 'import';

export function AISettingsModal({ isVisible, onClose }: AISettingsModalProps) {
  const [expandedSection, setExpandedSection] = useState<SettingsSection | null>('persona');
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drawerWidth = Math.min(windowWidth * 0.9, 360);
  const drawerTranslateX = useRef(new Animated.Value(-drawerWidth)).current;
  const [persona, setPersona] = useState('');
  const [memory, setMemory] = useState('');
  const [importText, setImportText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    if (isVisible) {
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
    const [p, m] = await Promise.all([loadPersona(), loadMemory()]);
    setPersona(p);
    setMemory(m);
    setLoading(false);
  };

  const handleSave = async () => {
    setSaving(true);
    await saveMemoryContext(persona, memory);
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
    setExpandedSection('persona');

    SemAlert.alert(
      'Imported!',
      'Your personality profile has been imported. Tap Save to keep it.',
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
            <View>
              <Text style={s.eyebrow}>TUTOR PREFERENCES</Text>
              <Text style={s.title}>AI Settings</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={s.closeBtn} accessibilityLabel="Close AI settings">
              <Text style={s.closeBtnText}>Done</Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={s.loadingBox}>
              <ActivityIndicator size="large" color="#10b981" />
            </View>
          ) : (
            <ScrollView style={s.body} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={[s.sectionHeader, expandedSection === 'persona' && s.sectionHeaderOpen]}
                onPress={() => setExpandedSection(expandedSection === 'persona' ? null : 'persona')}
                accessibilityRole="button"
                accessibilityState={{ expanded: expandedSection === 'persona' }}
              >
                <View style={s.sectionIcon}><Text style={s.sectionIconText}>A</Text></View>
                <View style={s.sectionTitleWrap}>
                  <Text style={s.sectionTitle}>Personality</Text>
                  <Text style={s.sectionSubtitle}>How your tutor communicates</Text>
                </View>
                <Text style={s.chevron}>{expandedSection === 'persona' ? '−' : '+'}</Text>
              </TouchableOpacity>
              {expandedSection === 'persona' && (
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
              )}

              <TouchableOpacity
                style={[s.sectionHeader, expandedSection === 'import' && s.sectionHeaderOpen]}
                onPress={() => setExpandedSection(expandedSection === 'import' ? null : 'import')}
                accessibilityRole="button"
                accessibilityState={{ expanded: expandedSection === 'import' }}
              >
                <View style={s.sectionIcon}><Text style={s.sectionIconText}>↗</Text></View>
                <View style={s.sectionTitleWrap}>
                  <Text style={s.sectionTitle}>Import Memory</Text>
                  <Text style={s.sectionSubtitle}>Bring preferences from another AI</Text>
                </View>
                <Text style={s.chevron}>{expandedSection === 'import' ? '−' : '+'}</Text>
              </TouchableOpacity>
              {expandedSection === 'import' && (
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
  closeBtnText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
  },
  sectionHeader: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#141a17',
  },
  sectionHeaderOpen: { backgroundColor: 'rgba(16,185,129,0.045)' },
  sectionIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#101713', borderWidth: 1, borderColor: '#1c2a22' },
  sectionIconText: { color: '#10b981', fontSize: 15, fontWeight: '700' },
  sectionTitleWrap: { flex: 1, gap: 3 },
  sectionTitle: { color: '#e5e7eb', fontSize: 13, fontWeight: '700' },
  sectionSubtitle: { color: '#6b7280', fontSize: 10 },
  chevron: { color: '#10b981', fontSize: 20, width: 24, textAlign: 'center' },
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

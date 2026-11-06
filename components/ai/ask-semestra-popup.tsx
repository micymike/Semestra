import React, { useEffect } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { QUOTE_QUICK_ACTIONS } from '@/lib/ask-quote';

export interface AskPopupAnchor {
  /** Viewport coords of the selection (web only; native renders a bottom sheet). */
  x: number;
  y: number;
}

interface AskSemestraPopupProps {
  quote: string;
  anchor: AskPopupAnchor | null;
  draft: string;
  onDraftChange: (text: string) => void;
  onSend: (question: string) => void;
  onClose: () => void;
  /** True while the tutor is streaming — sending would be dropped. */
  sendDisabled?: boolean;
}

const CARD_WIDTH = 330;
const EST_CARD_HEIGHT = 270;

function clampedPosition(anchor: AskPopupAnchor): { left: number; top: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : CARD_WIDTH + 16;
  const left = Math.min(Math.max(anchor.x - CARD_WIDTH / 2, 8), Math.max(8, vw - CARD_WIDTH - 8));
  const above = anchor.y - EST_CARD_HEIGHT - 12;
  const top = above > 8 ? above : anchor.y + 20;
  return { left, top };
}

export function AskSemestraPopup(props: AskSemestraPopupProps) {
  const { palette } = useTheme();
  const { quote, anchor, draft, onDraftChange, onSend, onClose, sendDisabled } = props;
  const isWeb = Platform.OS === 'web';
  const canSend = draft.trim().length > 0 && !sendDisabled;

  // Web: Escape or any scroll dismisses (the anchor detaches once scrolled).
  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onScroll = () => onClose();
    document.addEventListener('keydown', onKey);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [isWeb, onClose]);

  const send = (question: string) => {
    const q = question.trim();
    if (!q || sendDisabled) return;
    onSend(q);
  };

  const card = (
    <View
      testID="ask-semestra-popup"
      style={[
        styles.card,
        { backgroundColor: palette.card, borderColor: palette.border },
        isWeb && anchor ? { ...styles.cardWeb, ...clampedPosition(anchor) } : styles.cardNative,
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerIcon}>
          <IconSymbol name="sparkles" size={14} color="#0F766E" />
        </View>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Ask Semestra</Text>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Close">
          <IconSymbol name="xmark" size={13} color={palette.muted} />
        </TouchableOpacity>
      </View>

      <View style={[styles.quoteBox, { backgroundColor: palette.primarySoft, borderColor: palette.border }]}>
        <Text style={[styles.quoteText, { color: palette.muted }]} numberOfLines={3}>
          “{quote}”
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {QUOTE_QUICK_ACTIONS.map((a) => (
          <TouchableOpacity
            key={a.label}
            style={[styles.chip, { borderColor: palette.border, backgroundColor: palette.card }]}
            onPress={() => send(a.question)}
            disabled={sendDisabled}
            activeOpacity={0.7}
          >
            <Text style={[styles.chipText, { color: '#0F766E' }]}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.inputRow}>
        <TextInput
          style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
          value={draft}
          onChangeText={onDraftChange}
          placeholder="Ask about this part…"
          placeholderTextColor={palette.muted}
          multiline
          autoFocus={!isWeb}
          returnKeyType="send"
          blurOnSubmit={false}
          onSubmitEditing={() => send(draft)}
          accessibilityLabel="Question about the highlighted part"
        />
        <TouchableOpacity
          style={[styles.sendBtn, !canSend && styles.sendBtnOff]}
          onPress={() => send(draft)}
          disabled={!canSend}
          accessibilityLabel="Send question"
        >
          <IconSymbol name="arrow.up" size={15} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
      {sendDisabled && (
        <Text style={[styles.hint, { color: palette.muted }]}>Wait for the current answer to finish…</Text>
      )}
    </View>
  );

  if (isWeb) {
    return (
      <TouchableOpacity
        activeOpacity={1}
        onPress={onClose}
        style={styles.webOverlay as any}
        accessibilityLabel="Dismiss"
      >
        <TouchableOpacity activeOpacity={1} onPress={() => {}}>
          {card}
        </TouchableOpacity>
      </TouchableOpacity>
    );
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.nativeWrap}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        {card}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  webOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 60,
  } as any,
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  cardWeb: {
    position: 'fixed',
    width: CARD_WIDTH,
  } as any,
  cardNative: {
    marginHorizontal: 16,
    marginBottom: 24,
  },
  nativeWrap: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  headerIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: 'rgba(20,184,166,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  quoteBox: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  quoteText: {
    fontSize: 12,
    lineHeight: 17,
    fontStyle: 'italic',
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 10,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    maxHeight: 110,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#14B8A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnOff: {
    opacity: 0.4,
  },
  hint: {
    fontSize: 11,
    marginTop: 6,
  },
});

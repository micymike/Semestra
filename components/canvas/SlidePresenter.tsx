/**
 * SlidePresenter — fullscreen present mode: edge tap zones + arrows + dots +
 * optional speaker notes. Black stage, slide scaled up from the pager.
 */

import React, { useState } from 'react';
import { Modal, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SlideDeck } from '@/lib/slide-deck';
import { themeFor, type DeckTheme, type ThemeColors } from '@/lib/slide-theme';
import { slideViewStyles, SlideStage, type SlideFonts } from './SlideDeckView';

interface SlidePresenterProps {
  deck: SlideDeck | null;
  fonts?: SlideFonts;
  theme: DeckTheme;
  onClose: () => void;
}

export function SlidePresenter({ deck, fonts, theme, onClose }: SlidePresenterProps) {
  const [index, setIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const s = slideViewStyles;
  const t: ThemeColors = themeFor({ theme });

  if (!deck) return null;
  const slide = deck.slides[Math.min(index, deck.slides.length - 1)];
  const go = (next: number) => {
    setIndex(Math.min(deck.slides.length - 1, Math.max(0, next)));
    setShowNotes(false);
  };

  return (
    <Modal visible animationType="fade" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={p.root}>
        <View style={p.topBar}>
          <Text style={p.counter}>
            {index + 1} / {deck.slides.length}
          </Text>
          <Text style={p.deckTitle} numberOfLines={1}>
            {deck.title}
          </Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={24} color="#e5e7eb" />
          </TouchableOpacity>
        </View>

        <View style={p.stageWrap}>
          <View style={[p.stage, { backgroundColor: t.bg, borderColor: t.line }]}>
            <SlideStage slide={slide} s={s} fonts={fonts} large t={t} />
          </View>
          {/* Edge tap zones */}
          <TouchableOpacity style={p.tapLeft} onPress={() => go(index - 1)} activeOpacity={1} />
          <TouchableOpacity style={p.tapRight} onPress={() => go(index + 1)} activeOpacity={1} />
        </View>

        {!!slide.notes && showNotes && (
          <View style={p.notesBox}>
            <Text style={p.notesLabel}>SPEAKER NOTES</Text>
            <Text style={[p.notesText, fonts?.body ? { fontFamily: fonts.body } : null]}>
              {slide.notes}
            </Text>
          </View>
        )}

        <View style={p.bottomBar}>
          <TouchableOpacity
            style={[p.arrow, index === 0 && p.arrowOff]}
            onPress={() => go(index - 1)}
            disabled={index === 0}
          >
            <Ionicons name="chevron-back" size={22} color="#e5e7eb" />
          </TouchableOpacity>
          <View style={p.dots}>
            {deck.slides.map((_, i) => (
              <TouchableOpacity key={i} onPress={() => go(i)} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}>
                <View style={[s.dot, p.dotBig, i === index && s.dotOn]} />
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            style={[p.arrow, index === deck.slides.length - 1 && p.arrowOff]}
            onPress={() => go(index + 1)}
            disabled={index === deck.slides.length - 1}
          >
            <Ionicons name="chevron-forward" size={22} color="#e5e7eb" />
          </TouchableOpacity>
        </View>

        {!!slide.notes && (
          <TouchableOpacity style={p.notesToggle} onPress={() => setShowNotes((v) => !v)}>
            <Ionicons name="mic-outline" size={14} color="#6b7280" />
            <Text style={p.notesToggleText}>{showNotes ? 'Hide notes' : 'Notes'}</Text>
          </TouchableOpacity>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const p = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  counter: { color: '#6b7280', fontSize: 12, minWidth: 44 },
  deckTitle: { flex: 1, color: '#e5e7eb', fontSize: 14, textAlign: 'center' },
  stageWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 12, position: 'relative' },
  stage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderWidth: 1,
    borderRadius: 14,
    padding: 26,
    overflow: 'hidden',
  },
  tapLeft: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '22%' },
  tapRight: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '22%' },
  bottomBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: '#262626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowOff: { opacity: 0.3 },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  dotBig: { width: 9, height: 9, borderRadius: 4.5 },
  notesBox: {
    marginHorizontal: 16,
    backgroundColor: '#0b0b0b',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 10,
    padding: 12,
    maxHeight: 140,
  },
  notesLabel: { color: '#10b981', fontSize: 9, letterSpacing: 1 },
  notesText: { color: '#d1d5db', fontSize: 13, marginTop: 4, lineHeight: 19 },
  notesToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  notesToggleText: { color: '#6b7280', fontSize: 12 },
});

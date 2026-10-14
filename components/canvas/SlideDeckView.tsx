/**
 * SlideDeckView — in-Canvas slide pager: 16:9 stage, arrows, dots, counter,
 * speaker-notes toggle, and a Present button. One renderer per layout so the
 * in-app slides match the exported .pptx structure.
 */

import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { DeckSlide, SlideDeck } from '@/lib/slide-deck';

export interface SlideFonts {
  body?: string;
  bold?: string;
}

interface SlideDeckViewProps {
  deck: SlideDeck;
  fonts?: SlideFonts;
  onPresent: () => void;
}

function famStyle(fam: string | undefined, bold: boolean): any {
  if (fam) return { fontFamily: fam };
  return bold ? { fontWeight: '700' as const } : {};
}

export function renderSlideBody(
  slide: DeckSlide,
  s: any,
  fonts: SlideFonts | undefined,
  large: boolean,
) {
  const titleSize = large ? 30 : 21;
  const bodySize = large ? 18 : 13.5;
  const smallSize = large ? 15 : 11.5;

  switch (slide.layout) {
    case 'title':
      return (
        <View style={s.centerWrap}>
          <View style={s.accentBar} />
          <Text style={[s.slideTitle, { fontSize: titleSize + 6 }, famStyle(fonts?.bold, true)]}>
            {slide.title}
          </Text>
          {!!slide.subtitle && (
            <Text style={[s.slideSub, { fontSize: bodySize }, famStyle(fonts?.body, false)]}>
              {slide.subtitle}
            </Text>
          )}
        </View>
      );
    case 'section':
      return (
        <View style={s.centerWrap}>
          <View style={s.accentBarCenter} />
          <Text style={[s.slideTitle, { fontSize: titleSize + 4, textAlign: 'center' }, famStyle(fonts?.bold, true)]}>
            {slide.title}
          </Text>
          {!!slide.subtitle && (
            <Text style={[s.slideSub, { fontSize: bodySize, textAlign: 'center' }, famStyle(fonts?.body, false)]}>
              {slide.subtitle}
            </Text>
          )}
        </View>
      );
    case 'two-column':
      return (
        <View style={{ flex: 1 }}>
          <Text style={[s.slideTitle, { fontSize: titleSize }, famStyle(fonts?.bold, true)]}>
            {slide.title}
          </Text>
          <View style={s.columns}>
            <View style={s.column}>
              {!!slide.leftTitle && (
                <Text style={[s.colTitle, { fontSize: smallSize }, famStyle(fonts?.bold, true)]}>
                  {slide.leftTitle}
                </Text>
              )}
              {(slide.leftBullets ?? []).map((b, i) => (
                <Text key={i} style={[s.bullet, { fontSize: bodySize }, famStyle(fonts?.body, false)]}>
                  {'•  '}{b}
                </Text>
              ))}
            </View>
            <View style={s.column}>
              {!!slide.rightTitle && (
                <Text style={[s.colTitle, { fontSize: smallSize }, famStyle(fonts?.bold, true)]}>
                  {slide.rightTitle}
                </Text>
              )}
              {(slide.rightBullets ?? []).map((b, i) => (
                <Text key={i} style={[s.bullet, { fontSize: bodySize }, famStyle(fonts?.body, false)]}>
                  {'•  '}{b}
                </Text>
              ))}
            </View>
          </View>
        </View>
      );
    case 'quote':
      return (
        <View style={s.centerWrap}>
          <Text style={[s.quoteMark, famStyle(fonts?.bold, true)]}>{'\u201C'}</Text>
          <Text style={[s.quote, { fontSize: titleSize - 2 }, famStyle(fonts?.body, false)]}>
            {slide.quote || (slide.bullets ?? []).join(' ') || slide.title}
          </Text>
          {!!slide.author && (
            <Text style={[s.quoteAuthor, { fontSize: smallSize }, famStyle(fonts?.body, false)]}>
              {'\u2014 '}{slide.author}
            </Text>
          )}
        </View>
      );
    case 'bullets':
    default:
      return (
        <View style={{ flex: 1 }}>
          {!!slide.subtitle && (
            <Text style={[s.kicker, { fontSize: smallSize }, famStyle(fonts?.bold, true)]}>
              {slide.subtitle.toUpperCase()}
            </Text>
          )}
          <Text style={[s.slideTitle, { fontSize: titleSize }, famStyle(fonts?.bold, true)]}>
            {slide.title}
          </Text>
          {(slide.bullets ?? []).map((b, i) => (
            <Text key={i} style={[s.bullet, { fontSize: bodySize }, famStyle(fonts?.body, false)]}>
              {'•  '}{b}
            </Text>
          ))}
        </View>
      );
  }
}

export const slideViewStyles = StyleSheet.create({
  stage: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#060606',
    borderWidth: 1,
    borderColor: '#1c1c1c',
    borderRadius: 12,
    padding: 18,
    overflow: 'hidden',
  },
  centerWrap: { flex: 1, alignItems: 'flex-start', justifyContent: 'center' },
  accentBar: { width: 44, height: 4, borderRadius: 2, backgroundColor: '#10b981', marginBottom: 12 },
  accentBarCenter: { width: 44, height: 4, borderRadius: 2, backgroundColor: '#10b981', marginBottom: 12, alignSelf: 'center' },
  slideTitle: { color: '#ffffff' },
  slideSub: { color: '#9ca3af', marginTop: 8 },
  kicker: { color: '#10b981', letterSpacing: 1, marginBottom: 6 },
  bullet: { color: '#e5e7eb', marginTop: 7, lineHeight: 20 },
  columns: { flex: 1, flexDirection: 'row', gap: 12, marginTop: 10 },
  column: {
    flex: 1,
    backgroundColor: '#0b0b0b',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 10,
    padding: 12,
  },
  colTitle: { color: '#10b981', marginBottom: 6 },
  quoteMark: { fontSize: 44, color: '#10b981', marginBottom: -8 },
  quote: { color: '#ffffff', fontStyle: 'italic' },
  quoteAuthor: { color: '#9ca3af', marginTop: 10 },
  navRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 8 },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#101010',
    borderWidth: 1,
    borderColor: '#222',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnOff: { opacity: 0.35 },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6, flexWrap: 'wrap' },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#2a2a2a' },
  dotOn: { backgroundColor: '#10b981', width: 18 },
  counter: { color: '#6b7280', fontSize: 11, minWidth: 44, textAlign: 'center' },
  notesToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  notesToggleText: { color: '#6b7280', fontSize: 11 },
  notesBox: {
    backgroundColor: '#0b0b0b',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
  },
  notesLabel: { color: '#10b981', fontSize: 9, letterSpacing: 1 },
  notesText: { color: '#d1d5db', fontSize: 12, marginTop: 4, lineHeight: 18 },
  presentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#10b981',
    borderRadius: 10,
    paddingVertical: 12,
    marginTop: 12,
  },
  presentText: { color: '#000', fontSize: 14 },
});

export function SlideDeckView({ deck, fonts, onPresent }: SlideDeckViewProps) {
  const [index, setIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const slide = deck.slides[Math.min(index, deck.slides.length - 1)];
  const s = slideViewStyles;

  const go = (next: number) => {
    setIndex(Math.min(deck.slides.length - 1, Math.max(0, next)));
    setShowNotes(false);
  };

  return (
    <View>
      <View style={s.stage}>{renderSlideBody(slide, s, fonts, false)}</View>
      <View style={s.navRow}>
        <TouchableOpacity
          style={[s.navBtn, index === 0 && s.navBtnOff]}
          onPress={() => go(index - 1)}
          disabled={index === 0}
        >
          <Ionicons name="chevron-back" size={18} color="#e5e7eb" />
        </TouchableOpacity>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.dots}>
          {deck.slides.map((_, i) => (
            <TouchableOpacity key={i} onPress={() => go(i)} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}>
              <View style={[s.dot, i === index && s.dotOn]} />
            </TouchableOpacity>
          ))}
        </ScrollView>
        <TouchableOpacity
          style={[s.navBtn, index === deck.slides.length - 1 && s.navBtnOff]}
          onPress={() => go(index + 1)}
          disabled={index === deck.slides.length - 1}
        >
          <Ionicons name="chevron-forward" size={18} color="#e5e7eb" />
        </TouchableOpacity>
        <Text style={s.counter}>
          {index + 1} / {deck.slides.length}
        </Text>
      </View>
      {!!slide.notes && (
        <>
          <TouchableOpacity style={s.notesToggle} onPress={() => setShowNotes((v) => !v)}>
            <Ionicons name={showNotes ? 'chevron-up' : 'mic-outline'} size={13} color="#6b7280" />
            <Text style={s.notesToggleText}>{showNotes ? 'Hide speaker notes' : 'Speaker notes'}</Text>
          </TouchableOpacity>
          {showNotes && (
            <View style={s.notesBox}>
              <Text style={s.notesLabel}>SAY THIS</Text>
              <Text style={[s.notesText, fonts?.body ? { fontFamily: fonts.body } : null]}>
                {slide.notes}
              </Text>
            </View>
          )}
        </>
      )}
      <TouchableOpacity style={s.presentBtn} onPress={onPresent} activeOpacity={0.85}>
        <Ionicons name="play" size={16} color="#000" />
        <Text style={[s.presentText, fonts?.bold ? { fontFamily: fonts.bold } : { fontWeight: '700' }]}>
          Present
        </Text>
      </TouchableOpacity>
    </View>
  );
}

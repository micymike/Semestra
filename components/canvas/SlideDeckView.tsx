/**
 * SlideDeckView — in-Canvas slide pager: theme picker, 16:9 stage, arrows,
 * dots, counter, speaker-notes toggle, and a Present button.
 *
 * Professional system: light default (white + user accent), centered heroes /
 * dividers / quotes, left-aligned body, kickers, accent-word highlights,
 * generous whitespace. Colors come from lib/slide-theme so export matches.
 */

import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { DeckSlide, SlideDeck } from '@/lib/slide-deck';
import { defaultSlideAlign } from '@/lib/slide-deck';
import {
  THEME_PRESETS,
  splitHighlight,
  themeFor,
  type DeckTheme,
  type ThemeColors,
} from '@/lib/slide-theme';

export interface SlideFonts {
  body?: string;
  bold?: string;
}

interface SlideDeckViewProps {
  deck: SlideDeck;
  fonts?: SlideFonts;
  theme: DeckTheme;
  onThemeChange: (theme: DeckTheme) => void;
  onPresent: () => void;
}

function famStyle(fam: string | undefined, bold: boolean): any {
  if (fam) return { fontFamily: fam };
  return bold ? { fontWeight: '700' as const } : {};
}

/** Title with the highlight phrase in accent ("Welcome to Semestra"). */
function TitleText({
  title,
  highlight,
  style,
  accent,
  fonts,
  bold = true,
}: {
  title: string;
  highlight?: string;
  style: any;
  accent: string;
  fonts?: SlideFonts;
  bold?: boolean;
}) {
  const [before, match, after] = splitHighlight(title, highlight);
  if (!match) {
    return <Text style={[style, famStyle(fonts?.bold, bold)]}>{title}</Text>;
  }
  return (
    <Text style={[style, famStyle(fonts?.bold, bold)]}>
      {before}
      <Text style={{ color: accent }}>{match}</Text>
      {after}
    </Text>
  );
}

export function renderSlideBody(
  slide: DeckSlide,
  s: any,
  fonts: SlideFonts | undefined,
  large: boolean,
  t: ThemeColors,
) {
  const titleSize = large ? 30 : 21;
  const bodySize = large ? 18 : 13.5;
  const smallSize = large ? 15 : 11.5;
  const align = slide.align ?? defaultSlideAlign(slide.layout);
  const centered = align === 'center';

  const bullet = (b: string, i: number) => (
    <Text key={i} style={[s.bullet, { fontSize: bodySize, color: t.ink, textAlign: align }]}>
      <Text style={{ color: t.accent }}>{'\u2022  '}</Text>
      <Text style={famStyle(fonts?.body, false)}>{b}</Text>
    </Text>
  );

  const kicker = (text?: string, fallback?: string) => {
    const k = text ?? fallback;
    if (!k) return null;
    return (
      <Text style={[s.kicker, { fontSize: smallSize, color: t.accent, textAlign: align }, famStyle(fonts?.bold, true)]}>
        {k.toUpperCase()}
      </Text>
    );
  };

  switch (slide.layout) {
    case 'title':
      return (
        <View style={[s.centerWrap, centered && s.centered]}>
          {kicker(slide.eyebrow, slide.subtitle ?? 'Semestra  Study  Deck')}
          <TitleText
            title={slide.title}
            highlight={slide.highlight}
            style={[s.heroTitle, { fontSize: titleSize + 10, color: t.ink, textAlign: align }]}
            accent={t.accent}
            fonts={fonts}
          />
          <View style={[s.accentBar, centered && s.accentCenter, { backgroundColor: t.accent }]} />
        </View>
      );
    case 'section':
      return (
        <View style={[s.centerWrap, s.centered]}>
          <View style={[s.accentBarCenter, { backgroundColor: t.accent }]} />
          <TitleText
            title={slide.title}
            highlight={slide.highlight}
            style={[s.heroTitle, { fontSize: titleSize + 6, color: t.ink, textAlign: 'center' }]}
            accent={t.accent}
            fonts={fonts}
          />
          {!!slide.subtitle && (
            <Text style={[s.slideSub, { fontSize: bodySize, color: t.muted, textAlign: 'center' }, famStyle(fonts?.body, false)]}>
              {slide.subtitle}
            </Text>
          )}
        </View>
      );
    case 'two-column':
      return (
        <View style={{ flex: 1 }}>
          {kicker(slide.eyebrow, 'Comparison')}
          <TitleText
            title={slide.title}
            highlight={slide.highlight}
            style={[s.slideTitle, { fontSize: titleSize, color: t.ink, textAlign: align }]}
            accent={t.accent}
            fonts={fonts}
          />
          <View style={s.columns}>
            <View style={[s.column, { backgroundColor: t.bgDim, borderColor: t.line }]}>
              {!!slide.leftTitle && (
                <Text style={[s.colTitle, { fontSize: smallSize, color: t.accent, textAlign: align }, famStyle(fonts?.bold, true)]}>
                  {slide.leftTitle}
                </Text>
              )}
              {(slide.leftBullets ?? []).map((b, i) => bullet(b, i))}
            </View>
            <View style={[s.column, { backgroundColor: t.bgDim, borderColor: t.line }]}>
              {!!slide.rightTitle && (
                <Text style={[s.colTitle, { fontSize: smallSize, color: t.accent, textAlign: align }, famStyle(fonts?.bold, true)]}>
                  {slide.rightTitle}
                </Text>
              )}
              {(slide.rightBullets ?? []).map((b, i) => bullet(b, i))}
            </View>
          </View>
        </View>
      );
    case 'quote':
      return (
        <View style={[s.centerWrap, s.centered]}>
          <Text style={[s.quoteMark, { color: t.accent }, famStyle(fonts?.bold, true)]}>{'\u201C'}</Text>
          <Text style={[s.quote, { fontSize: titleSize - 2, color: t.ink }, famStyle(fonts?.body, false)]}>
            {slide.quote || (slide.bullets ?? []).join(' ') || slide.title}
          </Text>
          {!!slide.author && (
            <Text style={[s.quoteAuthor, { fontSize: smallSize, color: t.muted }, famStyle(fonts?.body, false)]}>
              {'\u2014 '}{slide.author}
            </Text>
          )}
        </View>
      );
    case 'stats':
      return (
        <View style={{ flex: 1 }}>
          {kicker(slide.eyebrow, 'By the numbers')}
          <TitleText
            title={slide.title}
            highlight={slide.highlight}
            style={[s.slideTitle, { fontSize: titleSize, color: t.ink, textAlign: align }]}
            accent={t.accent}
            fonts={fonts}
          />
          <View style={s.statsRow}>
            {(slide.stats ?? []).map((st, i) => (
              <View key={i} style={[s.statCard, { backgroundColor: t.bgDim, borderColor: t.line }]}>
                <Text style={[s.statValue, { fontSize: titleSize + 2, color: t.accent }, famStyle(fonts?.bold, true)]}>
                  {st.value}
                </Text>
                <Text style={[s.statLabel, { fontSize: smallSize, color: t.muted }, famStyle(fonts?.body, false)]}>
                  {st.label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      );
    case 'steps':
      return (
        <View style={{ flex: 1 }}>
          {kicker(slide.eyebrow, 'How it happens')}
          <TitleText
            title={slide.title}
            highlight={slide.highlight}
            style={[s.slideTitle, { fontSize: titleSize, color: t.ink, textAlign: align }]}
            accent={t.accent}
            fonts={fonts}
          />
          <View style={s.stepsCol}>
            {(slide.steps ?? []).map((st, i) => (
              <View key={i} style={s.stepRow}>
                <View style={[s.stepNum, { backgroundColor: t.accent }]}>
                  <Text style={[s.stepNumText, famStyle(fonts?.bold, true)]}>{i + 1}</Text>
                </View>
                <View style={s.stepBody}>
                  <Text style={[s.stepTitle, { fontSize: bodySize, color: t.ink }, famStyle(fonts?.bold, true)]}>
                    {st.title}
                  </Text>
                  {!!st.desc && (
                    <Text style={[s.stepDesc, { fontSize: smallSize, color: t.muted }, famStyle(fonts?.body, false)]}>
                      {st.desc}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </View>
        </View>
      );
    case 'bullets':
    default:
      return (
        <View style={{ flex: 1 }}>
          {kicker(slide.eyebrow, slide.subtitle)}
          <TitleText
            title={slide.title}
            highlight={slide.highlight}
            style={[s.slideTitle, { fontSize: titleSize, color: t.ink, textAlign: align }]}
            accent={t.accent}
            fonts={fonts}
          />
          <View style={[s.titleRule, centered && s.ruleCenter, { backgroundColor: t.accent }]} />
          {(slide.bullets ?? []).map((b, i) => bullet(b, i))}
        </View>
      );
  }
}

export function makeSlideStyles() {
  return StyleSheet.create({
    stage: {
      width: '100%',
      aspectRatio: 16 / 9,
      borderWidth: 1,
      borderRadius: 12,
      padding: 18,
      overflow: 'hidden',
    },
    imgSplit: { flex: 1, flexDirection: 'row', gap: 14 },
    imgText: { flex: 1.12, justifyContent: 'center', minWidth: 0 },
    imgPanel: { flex: 1, borderRadius: 10 },
    centerWrap: { flex: 1, alignItems: 'flex-start', justifyContent: 'center' },
    centered: { alignItems: 'center' },
    accentBar: { width: 52, height: 5, borderRadius: 3, marginTop: 14 },
    accentCenter: { alignSelf: 'center' },
    accentBarCenter: { width: 52, height: 5, borderRadius: 3, marginBottom: 14 },
    heroTitle: {},
    slideTitle: { marginTop: 4 },
    slideSub: { marginTop: 8 },
    kicker: { letterSpacing: 1.4, marginBottom: 6 },
    titleRule: { width: 40, height: 3, borderRadius: 2, marginTop: 10, marginBottom: 2 },
    ruleCenter: { alignSelf: 'center' },
    bullet: { marginTop: 8, lineHeight: 21 },
    columns: { flex: 1, flexDirection: 'row', gap: 12, marginTop: 12 },
    column: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 12 },
    colTitle: { marginBottom: 6 },
    quoteMark: { fontSize: 46, marginBottom: -10 },
    quote: { fontStyle: 'italic', textAlign: 'center' },
    quoteAuthor: { marginTop: 10 },
    statsRow: { flex: 1, flexDirection: 'row', gap: 10, marginTop: 12 },
    statCard: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 10, alignItems: 'center', justifyContent: 'center' },
    statValue: { textAlign: 'center' },
    statLabel: { textAlign: 'center', marginTop: 4 },
    stepsCol: { flex: 1, marginTop: 10, gap: 8, justifyContent: 'center' },
    stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    stepNum: {
      width: 24, height: 24, borderRadius: 12,
      alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1,
    },
    stepNumText: { color: '#fff', fontSize: 13 },
    stepBody: { flex: 1 },
    stepTitle: {},
    stepDesc: { marginTop: 2, lineHeight: 17 },
    navRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 8 },
    navBtn: {
      width: 36, height: 36, borderRadius: 18,
      backgroundColor: '#101010', borderWidth: 1, borderColor: '#222',
      alignItems: 'center', justifyContent: 'center',
    },
    navBtnOff: { opacity: 0.35 },
    dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6, flexWrap: 'wrap' },
    dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#2a2a2a' },
    dotOn: { backgroundColor: '#10b981', width: 18 },
    counter: { color: '#6b7280', fontSize: 11, minWidth: 44, textAlign: 'center' },
    notesToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, alignSelf: 'flex-start', paddingVertical: 4 },
    notesToggleText: { color: '#6b7280', fontSize: 11 },
    notesBox: { backgroundColor: '#0b0b0b', borderWidth: 1, borderColor: '#1a1a1a', borderRadius: 10, padding: 10, marginTop: 6 },
    notesLabel: { color: '#10b981', fontSize: 9, letterSpacing: 1 },
    notesText: { color: '#d1d5db', fontSize: 12, marginTop: 4, lineHeight: 18 },
    presentBtn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      backgroundColor: '#10b981', borderRadius: 10, paddingVertical: 12, marginTop: 12,
    },
    presentText: { color: '#000', fontSize: 14 },
    themeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
    themeLabel: { color: '#6b7280', fontSize: 11, letterSpacing: 0.6 },
    swatch: {
      width: 26, height: 26, borderRadius: 13,
      borderWidth: 2, borderColor: 'transparent',
      alignItems: 'center', justifyContent: 'center',
    },
    swatchOn: { borderColor: '#e5e7eb' },
    swatchDot: { width: 14, height: 14, borderRadius: 7 },
  });
}

/** Back-compat static styles (unthemed structural use). */
export const slideViewStyles = makeSlideStyles();

export function ThemePicker({
  theme,
  onThemeChange,
}: {
  theme: DeckTheme;
  onThemeChange: (theme: DeckTheme) => void;
}) {
  const s = slideViewStyles;
  return (
    <View style={s.themeRow}>
      <Text style={s.themeLabel}>THEME</Text>
      {THEME_PRESETS.map((p) => {
        const selected =
          theme.mode === p.mode && theme.accent.toUpperCase() === p.accent.toUpperCase();
        return (
          <TouchableOpacity
            key={p.name}
            style={[s.swatch, selected && s.swatchOn, { backgroundColor: p.mode === 'dark' ? '#111' : '#fff', borderColor: selected ? p.accent : '#2a2a2a' }]}
            onPress={() => onThemeChange({ mode: p.mode, accent: p.accent, name: p.name })}
            accessibilityLabel={`${p.name} theme`}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <View style={[s.swatchDot, { backgroundColor: p.accent }]} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Stage content with an optional side image panel (title + body layouts). */
export function SlideStage({
  slide,
  s,
  fonts,
  large,
  t,
}: {
  slide: DeckSlide;
  s: any;
  fonts?: SlideFonts;
  large: boolean;
  t: ThemeColors;
}) {
  const img =
    slide.image?.url && (slide.layout === 'title' || slide.layout === 'bullets')
      ? slide.image
      : null;
  if (!img) return <>{renderSlideBody(slide, s, fonts, large, t)}</>;
  return (
    <View style={s.imgSplit}>
      <View style={s.imgText}>{renderSlideBody(slide, s, fonts, large, t)}</View>
      <Image
        source={{ uri: img.url }}
        style={[s.imgPanel, { backgroundColor: t.bgDim }]}
        resizeMode="cover"
        accessibilityLabel={img.alt}
      />
    </View>
  );
}

export function SlideDeckView({ deck, fonts, theme, onThemeChange, onPresent }: SlideDeckViewProps) {
  const [index, setIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const slide = deck.slides[Math.min(index, deck.slides.length - 1)];
  const s = slideViewStyles;
  const t = themeFor({ theme });

  const go = (next: number) => {
    setIndex(Math.min(deck.slides.length - 1, Math.max(0, next)));
    setShowNotes(false);
  };

  return (
    <View>
      <ThemePicker theme={theme} onThemeChange={onThemeChange} />
      <View style={[s.stage, { backgroundColor: t.bg, borderColor: t.line }]}>
        <SlideStage slide={slide} s={s} fonts={fonts} large={false} t={t} />
      </View>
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

/**
 * theme.ts — deck theming: topic-based palettes, safe fonts, and
 * slide-master definitions.
 *
 * Palette is chosen by TOPIC (biology = greens, chemistry = teal/coral, …),
 * never a generic blue. Dark surfaces for title + summary slides, light for
 * content. One visual motif (accent disc behind every icon) across the deck.
 */
import PptxGenJS from 'pptxgenjs';
import type { DeckTheme } from './slide-spec';

export const LAYOUT_W = 10;
export const LAYOUT_H = 5.625;
export const MARGIN = 0.5;
export const CONTENT_W = LAYOUT_W - MARGIN * 2;

export const HEAD_FONT = 'Cambria';
export const BODY_FONT = 'Calibri';

interface TopicPalette {
  match: RegExp;
  dark: string;
  light: string;
  primary: string;
  secondary: string;
  accent: string;
}

const FALLBACK = {
  dark: '#0F172A',
  light: '#FFFFFF',
  primary: '#0F766E',
  secondary: '#115E59',
  accent: '#F59E0B',
};

const TOPIC_THEMES: TopicPalette[] = [
  { match: /biolog|photosynth|cell|ecolog|anatom|botan|zoolog/i, dark: '#052E16', light: '#FFFFFF', primary: '#15803D', secondary: '#166534', accent: '#84CC16' },
  { match: /chemis|reaction|acid|molecul|organic|periodic/i, dark: '#042F2E', light: '#FFFFFF', primary: '#0D9488', secondary: '#0F766E', accent: '#FB7185' },
  { match: /histor|revolution|empire|colonial|independence|war\b|civilization/i, dark: '#431407', light: '#FFFFFF', primary: '#C2410C', secondary: '#9A3412', accent: '#FBBF24' },
  { match: /physic|mechanic|quantum|electric|magnet|thermo|optic/i, dark: '#1E1B4B', light: '#FFFFFF', primary: '#4F46E5', secondary: '#3730A3', accent: '#38BDF8' },
  { match: /math|algebra|geometr|calcul|statistic|probab|trigonometr/i, dark: '#0F172A', light: '#FFFFFF', primary: '#059669', secondary: '#065F46', accent: '#34D399' },
  { match: /literature|poetry|novel|shakespeare|essay|grammar|language/i, dark: '#3B0764', light: '#FFFFFF', primary: '#9333EA', secondary: '#6B21A8', accent: '#F0ABFC' },
  { match: /geograph|climate|erosion|map\b|river|volcano/i, dark: '#082F49', light: '#FFFFFF', primary: '#0284C7', secondary: '#075985', accent: '#FDE047' },
  { match: /econom|business|market|finance|entrepreneur/i, dark: '#111827', light: '#FFFFFF', primary: '#1D4ED8', secondary: '#1E3A8A', accent: '#F59E0B' },
  { match: /computer|program|algorithm|data\b|software|network/i, dark: '#020617', light: '#FFFFFF', primary: '#0891B2', secondary: '#155E75', accent: '#22D3EE' },
];

const HEX = /^#[0-9A-Fa-f]{6}$/;

function cleanHex(v: string, fallback: string): string {
  return HEX.test(v) ? v.toUpperCase() : fallback;
}

/** Topic palette, overridden by any valid model-supplied theme colors. */
export function themeForTopic(topic: string, modelTheme?: DeckTheme): Required<DeckTheme> {
  const found = TOPIC_THEMES.find((t) => t.match.test(topic || ''));
  const base = found ?? { ...FALLBACK, match: /$^/ };
  const m = modelTheme?.colors;
  return {
    name: modelTheme?.name || 'Semestra Topic',
    head_font: modelTheme?.head_font || HEAD_FONT,
    body_font: modelTheme?.body_font || BODY_FONT,
    colors: {
      dark: cleanHex(m?.dark || '', base.dark),
      light: cleanHex(m?.light || '', base.light),
      primary: cleanHex(m?.primary || '', base.primary),
      secondary: cleanHex(m?.secondary || '', base.secondary),
      accent: cleanHex(m?.accent || '', base.accent),
    },
  };
}

/** Hex without '#' — pptxgenjs rejects '#' prefixes and 8-digit hex. */
export function hx(hex: string): string {
  return hex.replace('#', '').toUpperCase();
}

/**
 * Define one master per slide frame. (pptxgenjs v4 masters carry no custom
 * scheme table, so every painter uses explicit theme hex instead — the
 * visual result is identical and never depends on host theme resolution.)
 */
export function defineMasters(pres: PptxGenJS, theme: Required<DeckTheme>): void {
  const c = theme.colors;
  pres.defineLayout({ name: 'WIDE169', width: LAYOUT_W, height: LAYOUT_H });
  pres.layout = 'WIDE169';

  pres.defineSlideMaster({
    title: 'TITLE_COVER',
    background: { color: hx(c.dark) },
    objects: [
      {
        placeholder: {
          options: { name: 'title', type: 'title', x: MARGIN, y: 1.5, w: CONTENT_W, h: 1.6 },
          text: '',
        },
      },
    ],
  });

  pres.defineSlideMaster({
    title: 'CONTENT_LIGHT',
    background: { color: hx(c.light) },
    objects: [
      {
        placeholder: {
          options: { name: 'title', type: 'title', x: MARGIN, y: 0.35, w: CONTENT_W, h: 0.8 },
          text: '',
        },
      },
      {
        placeholder: {
          options: { name: 'body', type: 'body', x: MARGIN, y: 1.35, w: CONTENT_W, h: 3.6 },
          text: '',
        },
      },
    ],
  });

  pres.defineSlideMaster({
    title: 'SECTION_DIVIDER',
    background: { color: hx(c.dark) },
    objects: [
      {
        placeholder: {
          options: { name: 'title', type: 'title', x: 1.0, y: 2.2, w: 8.0, h: 1.2 },
          text: '',
        },
      },
    ],
  });
}

export { PptxGenJS };

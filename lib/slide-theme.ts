/**
 * slide-theme.ts — single source of truth for slide design.
 *
 * Professional rules encoded (pitch/deck research):
 * - ONE dominant surface + ONE accent, consistent across the deck (3-4
 *   colors max; accent on <=2 elements per slide).
 * - Light default (dark ink on white); dark reserved for covers/dividers
 *   or explicit user choice.
 * - Contrast-first: body text always ink-on-paper, never mid-tone on mid-tone.
 *
 * The user picks the accent (default: blue on white). Both the in-app
 * renderer and the .pptx exporter read the same theme, so export matches
 * Canvas 1:1. Mirrors the industry pattern (Gamma cards, Claude artifacts):
 * one rich design, converted to PPTX on export.
 */

export type SlideThemeMode = 'light' | 'dark';

export interface DeckTheme {
  mode: SlideThemeMode;
  /** Hex accent, e.g. '#2563EB'. Applied to markers, keywords, numbers. */
  accent: string;
  name?: string;
}

export interface ThemePreset extends Required<Pick<DeckTheme, 'mode' | 'accent'>> {
  name: string;
}

export const DEFAULT_ACCENT = '#2563EB'; // blue

export const THEME_PRESETS: ThemePreset[] = [
  { name: 'Blue', mode: 'light', accent: '#2563EB' },
  { name: 'Emerald', mode: 'light', accent: '#10B981' },
  { name: 'Violet', mode: 'light', accent: '#7C3AED' },
  { name: 'Amber', mode: 'light', accent: '#D97706' },
  { name: 'Midnight', mode: 'dark', accent: '#38BDF8' },
  { name: 'Semestra', mode: 'dark', accent: '#10B981' },
];

export const DEFAULT_THEME: DeckTheme = {
  mode: THEME_PRESETS[0].mode,
  accent: THEME_PRESETS[0].accent,
  name: THEME_PRESETS[0].name,
};

/** Resolved surface colors for a theme (app + pptx share these). */
export interface ThemeColors {
  bg: string;
  bgDim: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
}

const LIGHT: Omit<ThemeColors, 'accent'> = {
  bg: '#FFFFFF',
  bgDim: '#F1F5F9',
  ink: '#0F172A',
  muted: '#64748B',
  line: '#E2E8F0',
};

const DARK: Omit<ThemeColors, 'accent'> = {
  bg: '#060606',
  bgDim: '#0E0E0E',
  ink: '#FFFFFF',
  muted: '#9CA3AF',
  line: '#1F1F1F',
};

function validHex(v: unknown, fallback: string): string {
  return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : fallback;
}

/** Resolve a deck's theme (or the default white+blue) to concrete colors. */
export function themeFor(deck: { theme?: DeckTheme | null }): ThemeColors {
  const mode: SlideThemeMode = deck.theme?.mode === 'dark' ? 'dark' : 'light';
  const base = mode === 'dark' ? DARK : LIGHT;
  return { ...base, accent: validHex(deck.theme?.accent, DEFAULT_ACCENT) };
}

/** Sanitize a model- or user-supplied theme; null when unusable. */
export function sanitizeTheme(raw: any): DeckTheme | null {
  if (!raw || typeof raw !== 'object') return null;
  const mode: SlideThemeMode = raw.mode === 'dark' ? 'dark' : 'light';
  const accent = validHex(raw.accent, '');
  if (!accent) return null;
  const theme: DeckTheme = { mode, accent };
  if (typeof raw.name === 'string' && raw.name.trim()) theme.name = raw.name.trim().slice(0, 24);
  return theme;
}

/**
 * Split a title into [before, match, after] on the first occurrence of the
 * highlight phrase (case-insensitive) — the "Welcome to Semestra" effect.
 * Used by both renderers so emphasis matches everywhere.
 */
export function splitHighlight(title: string, highlight?: string): [string, string, string] {
  if (!title) return ['', '', ''];
  if (!highlight || !highlight.trim()) return [title, '', ''];
  const idx = title.toLowerCase().indexOf(highlight.trim().toLowerCase());
  if (idx === -1) return [title, '', ''];
  const end = idx + highlight.trim().length;
  return [title.slice(0, idx), title.slice(idx, end), title.slice(end)];
}

/** Strip the leading '#' for pptxgenjs color fields. */
export function pptxColor(hex: string): string {
  return hex.replace('#', '');
}

// Legacy paper/ink constants kept for non-slide surfaces.
export const PAPER = LIGHT.bg;
export const PAPER_DIM = LIGHT.bgDim;
export const INK = LIGHT.ink;
export const MUTED = LIGHT.muted;
export const LINE = LIGHT.line;
export const EMERALD = '#10B981';

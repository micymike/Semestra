/**
 * Slide deck themes — single source of truth for Canvas slide colors so the
 * in-app renderer and the exporters always match.
 *
 * A DeckTheme is a user-pickable design (light/dark + accent). themeFor()
 * resolves it to concrete ThemeColors for the current mode.
 */

export type SlideThemeMode = 'light' | 'dark';

export interface DeckTheme {
  mode: SlideThemeMode;
  /** Accent hex color, e.g. "#2563EB". */
  accent: string;
  /** Preset display name, e.g. "Ocean". */
  name?: string;
}

export interface ThemeColors {
  /** Stage background. */
  bg: string;
  /** Dim panel background (columns, stat cards, image panels). */
  bgDim: string;
  /** Hairline borders. */
  line: string;
  /** Primary text. */
  ink: string;
  /** Secondary text (subtitles, labels, authors). */
  muted: string;
  /** Accent (kickers, bullets, highlights, rules). */
  accent: string;
}

export interface ThemePreset {
  name: string;
  mode: SlideThemeMode;
  accent: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  { name: 'Ocean', mode: 'light', accent: '#2563EB' },
  { name: 'Forest', mode: 'light', accent: '#0F766E' },
  { name: 'Sunset', mode: 'light', accent: '#EA580C' },
  { name: 'Berry', mode: 'light', accent: '#DB2777' },
  { name: 'Royal', mode: 'dark', accent: '#818CF8' },
  { name: 'Mint', mode: 'dark', accent: '#34D399' },
];

const DEFAULT_THEME: DeckTheme = { mode: 'light', accent: '#2563EB', name: 'Ocean' };

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function normalizeAccent(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (HEX_COLOR.test(trimmed)) return trimmed.toUpperCase();
  // Tolerate 3-digit shorthand.
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

/**
 * Validate untrusted theme input (e.g. model-generated deck JSON).
 * Returns undefined when there is no usable theme (caller keeps default).
 */
export function sanitizeTheme(raw: unknown): DeckTheme | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const mode = obj.mode === 'dark' ? 'dark' : obj.mode === 'light' ? 'light' : null;
  const accent = normalizeAccent(obj.accent);
  if (!mode || !accent) return undefined;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 40) : undefined;
  return name ? { mode, accent, name } : { mode, accent };
}

export function themeFor({ theme }: { theme?: DeckTheme }): ThemeColors {
  const t = theme && theme.mode && normalizeAccent(theme.accent)
    ? theme
    : DEFAULT_THEME;
  const accent = normalizeAccent(t.accent) ?? DEFAULT_THEME.accent;
  if (t.mode === 'dark') {
    return {
      bg: '#0B0B0C',
      bgDim: '#151517',
      line: '#26262A',
      ink: '#F4F4F5',
      muted: '#A1A1AA',
      accent,
    };
  }
  return {
    bg: '#FFFFFF',
    bgDim: '#F4F4F5',
    line: '#E4E4E7',
    ink: '#111113',
    muted: '#63636B',
    accent,
  };
}

/**
 * Split a title around its highlight phrase for accent-word rendering.
 * Returns [before, match, after]; match is "" when nothing highlights.
 */
export function splitHighlight(
  title: string,
  highlight?: string,
): [string, string, string] {
  const text = title || '';
  const phrase = (highlight || '').trim();
  if (!phrase) return [text, '', ''];
  const idx = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (idx === -1) return [text, '', ''];
  return [text.slice(0, idx), text.slice(idx, idx + phrase.length), text.slice(idx + phrase.length)];
}

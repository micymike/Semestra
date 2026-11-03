/**
 * Single source of truth for Semestra light/dark palettes.
 * Light  = white + turquoise (default).
 * Dark   = black + turquoise (opt-in via Settings → Appearance).
 *
 * Screens should read these via `useTheme()` (isDark) + `AppColors[theme]`
 * instead of hardcoding '#FFFFFF' / '#000000' so the switcher actually works.
 */

export const AppColors = {
  light: {
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    tintCard: '#F0FDFA',
    card: '#FFFFFF',
    text: '#11181C',
    muted: '#4B5563',
    faint: '#6B7280',
    border: '#E5E7EB',
    tintBorder: '#99F6E4',
    primary: '#14B8A6',
    primaryDark: '#0F766E',
    primarySoft: 'rgba(20,184,166,0.08)',
    input: '#FFFFFF',
    placeholder: '#6B7280',
  },
  dark: {
    bg: '#060D0C',
    surface: '#0B1413',
    tintCard: 'rgba(20,184,166,0.08)',
    card: '#0B1413',
    text: '#F0FDFA',
    muted: '#9CA3AF',
    faint: '#6B7280',
    border: '#1E2E2C',
    tintBorder: 'rgba(20,184,166,0.30)',
    primary: '#2DD4BF',
    primaryDark: '#14B8A6',
    primarySoft: 'rgba(45,212,191,0.12)',
    input: '#0B1413',
    placeholder: '#6B7280',
  },
} as const;

export type AppThemeName = keyof typeof AppColors;

import {
  sanitizeTheme,
  splitHighlight,
  THEME_PRESETS,
  themeFor,
} from '@/lib/slide-theme';

describe('THEME_PRESETS', () => {
  it('offers light and dark presets with valid accents', () => {
    expect(THEME_PRESETS.length).toBeGreaterThan(0);
    expect(THEME_PRESETS.some((p) => p.mode === 'light')).toBe(true);
    expect(THEME_PRESETS.some((p) => p.mode === 'dark')).toBe(true);
    for (const preset of THEME_PRESETS) {
      expect(preset.accent).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
});

describe('themeFor', () => {
  it('resolves light and dark palettes', () => {
    const light = themeFor({ theme: { mode: 'light', accent: '#2563EB' } });
    expect(light.bg).toBe('#FFFFFF');
    expect(light.accent).toBe('#2563EB');
    const dark = themeFor({ theme: { mode: 'dark', accent: '#818CF8' } });
    expect(dark.bg).toBe('#0B0B0C');
    expect(dark.accent).toBe('#818CF8');
  });

  it('falls back to the default on garbage input', () => {
    const fallback = themeFor({ theme: { mode: 'light', accent: 'not-a-color' } });
    expect(fallback.accent).toBe('#2563EB');
    expect(themeFor({}).bg).toBe('#FFFFFF');
  });
});

describe('sanitizeTheme', () => {
  it('accepts valid themes and normalizes accents', () => {
    expect(sanitizeTheme({ mode: 'dark', accent: '#abc', name: 'Custom' })).toEqual({
      mode: 'dark',
      accent: '#AABBCC',
      name: 'Custom',
    });
  });

  it('rejects invalid themes', () => {
    expect(sanitizeTheme(undefined)).toBeUndefined();
    expect(sanitizeTheme(null)).toBeUndefined();
    expect(sanitizeTheme({ mode: 'light' })).toBeUndefined();
    expect(sanitizeTheme({ mode: 'sepia', accent: '#FFFFFF' })).toBeUndefined();
    expect(sanitizeTheme({ mode: 'light', accent: 'blue' })).toBeUndefined();
  });
});

describe('splitHighlight', () => {
  it('splits around the highlight phrase', () => {
    expect(splitHighlight('Welcome to Semestra', 'Semestra')).toEqual(['Welcome to ', 'Semestra', '']);
  });

  it('is case-insensitive and safe on misses', () => {
    expect(splitHighlight('Welcome to Semestra', 'semestra')).toEqual(['Welcome to ', 'Semestra', '']);
    expect(splitHighlight('Hello', 'xyz')).toEqual(['Hello', '', '']);
    expect(splitHighlight('Hello', '')).toEqual(['Hello', '', '']);
    expect(splitHighlight('Hello')).toEqual(['Hello', '', '']);
  });
});

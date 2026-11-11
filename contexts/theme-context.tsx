import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { DarkTheme, DefaultTheme } from '@react-navigation/native';
import { storage } from '@/lib/storage';
import { AppColors, type AppThemeName } from '@/lib/app-theme';

export type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: Theme;
  isDark: boolean;
  palette: (typeof AppColors)[AppThemeName];
  navigationTheme: typeof DarkTheme | typeof DefaultTheme;
  setTheme: (theme: Theme) => void;
}

const THEME_STORAGE_KEY = '@semestra_theme_choice_v1';

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemTheme = useColorScheme();
  // White is the default (Mkuu's call) — black+turquoise is opt-in.
  const [theme, setThemeState] = useState<Theme>('light');

  useEffect(() => {
    let cancelled = false;
    storage.getRawData<Theme>(THEME_STORAGE_KEY).then((saved) => {
      if (cancelled) return;
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        setThemeState(saved);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const setTheme = (t: Theme) => {
    setThemeState(t);
    storage.saveRawData(THEME_STORAGE_KEY, t).catch(() => {});
  };

  const isDark = theme === 'system' ? systemTheme === 'dark' : theme === 'dark';

  const navigationTheme = useMemo(() => {
    if (!isDark) {
      return {
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          background: AppColors.light.bg,
          primary: AppColors.light.primaryDark,
        },
      };
    }
    return {
      ...DarkTheme,
      colors: {
        ...DarkTheme.colors,
        background: AppColors.dark.bg,
        primary: AppColors.dark.primary,
      },
    };
  }, [isDark]);

  const value = useMemo(() => ({
    theme,
    isDark,
    palette: isDark ? AppColors.dark : AppColors.light,
    navigationTheme,
    setTheme,
  }), [theme, isDark, navigationTheme]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

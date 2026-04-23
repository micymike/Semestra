import React, { createContext, useContext, useState, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { DarkTheme, DefaultTheme } from '@react-navigation/native';

type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: Theme;
  isDark: boolean;
  navigationTheme: typeof DarkTheme | typeof DefaultTheme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemTheme = useColorScheme();
  const [theme, setTheme] = useState<Theme>('dark'); // Default to dark for existing users
  
  const isDark = theme === 'system' ? systemTheme === 'dark' : theme === 'dark';
  const navigationTheme = isDark ? DarkTheme : DefaultTheme;

  // Load saved theme preference
  useEffect(() => {
    // You can add AsyncStorage here to persist theme choice
    // For now, default to dark to maintain current experience
  }, []);

  const value = {
    theme,
    isDark,
    navigationTheme,
    setTheme,
  };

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

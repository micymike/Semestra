import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/theme-context';

export function ThemeToggle() {
  const { theme, setTheme, isDark } = useTheme();

  const handleToggle = () => {
    if (theme === 'dark') {
      setTheme('light');
    } else if (theme === 'light') {
      setTheme('system');
    } else {
      setTheme('dark');
    }
  };

  const getThemeLabel = () => {
    switch (theme) {
      case 'dark': return 'Dark';
      case 'light': return 'Light';
      case 'system': return 'System';
      default: return 'Dark';
    }
  };

  const getThemeIcon = () => {
    switch (theme) {
      case 'dark': return 'Moon';
      case 'light': return 'Sun';
      case 'system': return 'Auto';
      default: return 'Moon';
    }
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity 
        style={[styles.toggleButton, isDark && styles.toggleButtonDark]}
        onPress={handleToggle}
      >
        <Text style={[styles.toggleText, isDark && styles.toggleTextDark]}>
          {getThemeIcon()}: {getThemeLabel()}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  toggleButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e5e5e5',
    backgroundColor: '#f8f9fa',
  },
  toggleButtonDark: {
    borderColor: '#333',
    backgroundColor: '#1a1a1a',
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#333',
  },
  toggleTextDark: {
    color: '#fff',
  },
});

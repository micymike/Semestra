import { StyleSheet } from 'react-native';

// Color Palette
export const colors = {
  primary: '#14B8A6',
  primaryDark: '#0F766E',
  background: '#FFFFFF',
  backgroundSecondary: '#F0FDFA',
  textPrimary: '#11181C',
  textSecondary: '#4B5563',
  textMuted: '#4B5563',
  textDisabled: '#4B5563',
  borderPrimary: '#99F6E4',
  borderSecondary: '#99F6E4',
  borderDefault: '#E5E7EB',
  overlayPrimary: 'rgba(20,184,166,0.07)',
  overlaySecondary: 'rgba(20,184,166,0.06)',
  overlayTertiary: 'rgba(20,184,166,0.04)',
};

// Typography
export const typography = {
  hero: {
    fontSize: 52,
    fontWeight: '900' as const,
    color: colors.textPrimary,
    letterSpacing: -1.5,
    lineHeight: 56,
  },
  title: {
    fontSize: 26,
    fontWeight: '800' as const,
    color: colors.textPrimary,
    letterSpacing: -0.5,
    lineHeight: 30,
  },
  subtitle: {
    fontSize: 18,
    fontWeight: '800' as const,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  label: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: colors.textSecondary,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  caption: {
    fontSize: 13,
    color: colors.textMuted,
    letterSpacing: 0.3,
    lineHeight: 20,
  },
  micro: {
    fontSize: 10,
    fontWeight: '700' as const,
    letterSpacing: 2.5,
  },
  small: {
    fontSize: 11,
    color: colors.textDisabled,
    letterSpacing: 0.3,
  },
  number: {
    fontSize: 30,
    fontWeight: '900' as const,
    color: colors.textPrimary,
    letterSpacing: -1,
  },
  button: {
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 2,
  },
};

// Spacing
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
  massive: 56,
};

// Component Styles
export const components = StyleSheet.create({
  // Screen wrapper
  screenContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
  
  // Section header
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.borderSecondary,
  },
  
  // Card
  card: {
    borderRadius: 2,
    borderWidth: 1,
    borderColor: colors.borderSecondary,
    backgroundColor: colors.backgroundSecondary,
    overflow: 'hidden',
  },
  
  cardGradient: {
    padding: spacing.xxl,
  },
  
  // Input
  input: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 2,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  
  // Buttons
  buttonPrimary: {
    borderRadius: 2,
    overflow: 'hidden',
  },
  
  buttonPrimaryGradient: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  
  buttonSecondary: {
    borderRadius: 2,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.textDisabled,
    backgroundColor: 'transparent',
  },
  
  // Stats card
  statsCard: {
    flex: 1,
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 2,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  
  // Activity item
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 2,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    gap: 14,
  },
  
  // Icon wrapper
  iconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: colors.borderSecondary,
    backgroundColor: colors.overlaySecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  // Checkbox
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.backgroundSecondary,
  },
  
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
});

// Gradients
export const gradients = {
  background: ['#FFFFFF', '#F0FDFA', '#FFFFFF'] as const,
  primary: ['#14B8A6', '#0F766E'] as const,
  card: ['rgba(20,184,166,0.08)', 'rgba(20,184,166,0.02)'] as const,
};

export default {
  colors,
  typography,
  spacing,
  components,
  gradients,
};

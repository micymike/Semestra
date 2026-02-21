import { StyleSheet } from 'react-native';

// Color Palette
export const colors = {
  // Primary
  primary: '#10b981',
  primaryDark: '#059669',
  
  // Backgrounds
  background: '#000000',
  backgroundSecondary: '#080808',
  backgroundTertiary: '#0a0a0a',
  
  // Gradients
  gradientBackground: ['#000000', '#050f05', '#000000'] as const,
  gradientPrimary: ['#10b981', '#059669'] as const,
  gradientCard: ['rgba(16,185,129,0.08)', 'rgba(16,185,129,0.02)'] as const,
  
  // Text
  textPrimary: '#ffffff',
  textSecondary: '#e0e0e0',
  textTertiary: '#cccccc',
  textMuted: '#6a6a6a',
  textDisabled: '#4a4a4a',
  textPlaceholder: '#3a3a3a',
  textFaint: '#2a2a2a',
  
  // Borders
  borderPrimary: 'rgba(16,185,129,0.4)',
  borderSecondary: 'rgba(16,185,129,0.3)',
  borderTertiary: 'rgba(16,185,129,0.12)',
  borderDefault: '#222222',
  borderLight: '#181818',
  borderLighter: '#141414',
  borderDisabled: '#1e1e1e',
  
  // Overlays
  overlayPrimary: 'rgba(16,185,129,0.07)',
  overlaySecondary: 'rgba(16,185,129,0.06)',
  overlayTertiary: 'rgba(16,185,129,0.04)',
  overlayQuaternary: 'rgba(16,185,129,0.02)',
};

// Typography
export const typography = {
  // Headers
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
  
  // Labels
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
  
  // Small text
  small: {
    fontSize: 11,
    color: colors.textDisabled,
    letterSpacing: 0.3,
  },
  
  // Micro text
  micro: {
    fontSize: 10,
    fontWeight: '700' as const,
    letterSpacing: 2.5,
  },
  
  // Numbers
  number: {
    fontSize: 30,
    fontWeight: '900' as const,
    color: colors.textPrimary,
    letterSpacing: -1,
  },
  
  // Button text
  button: {
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 2,
  },
  
  buttonSecondary: {
    fontSize: 10,
    fontWeight: '700' as const,
    letterSpacing: 1.5,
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

// Border Radius
export const borderRadius = {
  none: 0,
  sm: 2,
  md: 4,
  lg: 8,
  xl: 12,
  full: 9999,
};

// Layout Patterns
export const layout = {
  // Container
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  
  // Safe area wrapper
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  
  // Gradient background
  gradientBackground: {
    flex: 1,
  },
  
  // Grid overlay
  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  } as const,
  
  // Grid line
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: colors.overlayTertiary,
  } as const,
  
  // Glow orb
  glowOrb: (position: 'top' | 'bottom' | 'right' = 'top', size: number = 280) => ({
    position: 'absolute',
    ...(position === 'top' && { top: -100 }),
    ...(position === 'bottom' && { bottom: -80 }),
    ...(position === 'right' && { right: -60 }),
    ...(position !== 'right' && { left: -60 }),
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: colors.overlayPrimary,
    zIndex: 0,
  }) as const,
  
  // Scroll content
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    zIndex: 1,
  },
  
  // Section header
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  } as const,
  
  // Section line
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.borderTertiary,
  },
};

// Component Patterns
export const components = {
  // Badge
  badge: {
    borderWidth: 1,
    borderColor: colors.borderPrimary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: borderRadius.sm,
  },
  
  // Card
  card: {
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.borderSecondary,
    backgroundColor: colors.backgroundSecondary,
    overflow: 'hidden' as const,
  },
  
  // Card with gradient
  cardGradient: {
    padding: spacing.xxl,
  } as const,
  
  // Input field
  input: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: borderRadius.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  } as const,
  
  // Button primary
  buttonPrimary: {
    borderRadius: borderRadius.sm,
    overflow: 'hidden' as const,
  } as const,
  
  buttonPrimaryGradient: {
    paddingVertical: spacing.lg,
    alignItems: 'center' as const,
  } as const,
  
  // Button secondary
  buttonSecondary: {
    borderRadius: borderRadius.sm,
    paddingVertical: spacing.lg,
    alignItems: 'center' as const,
    borderWidth: 1,
    borderColor: colors.borderDisabled,
    backgroundColor: 'transparent',
  } as const,
  
  // Stats card
  statsCard: {
    flex: 1,
    backgroundColor: colors.backgroundSecondary,
    borderRadius: borderRadius.sm,
    padding: 18,
    alignItems: 'center' as const,
    borderWidth: 1,
    borderColor: colors.borderLight,
  } as const,
  
  // Activity item
  activityItem: {
    flexDirection: 'row' as const,
    alignItems: 'center',
    backgroundColor: colors.backgroundSecondary,
    borderRadius: borderRadius.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderLighter,
    gap: 14,
  } as const,
  
  // Icon wrapper
  iconWrapper: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.borderSecondary,
    backgroundColor: colors.overlaySecondary,
    alignItems: 'center' as const,
    justifyContent: 'center',
  } as const,
  
  // Divider
  divider: {
    height: 1,
    backgroundColor: colors.borderTertiary,
    marginVertical: spacing.sm,
  } as const,
  
  // Checkbox
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.backgroundSecondary,
  } as const,
  
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  } as const,
};

// Animation patterns
export const animations = {
  // Fade in with slide up
  fadeInUp: (delay = 0) => ({
    opacity: 0,
    transform: [{ translateY: 20 }],
  }),
  
  // Fade in
  fadeIn: (delay = 0) => ({
    opacity: 0,
  }),
  
  // Scale
  scale: (delay = 0) => ({
    transform: [{ scale: 0.9 }],
  }),
  
  // Durations
  duration: {
    fast: 200,
    normal: 600,
    slow: 900,
  },
  
  // Easings
  easing: {
    ease: 'ease' as const,
    easeIn: 'ease-in' as const,
    easeOut: 'ease-out' as const,
    easeInOut: 'ease-in-out' as const,
  },
};

// Utility functions
export const utils = {
  // Create responsive spacing
  responsive: (base: number, scale: number = 1) => base * scale,
  
  // Create opacity variant
  opacity: (color: string, alpha: number) => {
    const hex = color.replace('#', '');
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  },
  
  // Create gradient colors
  createGradient: (start: string, end: string, steps = 2) => {
    if (steps === 2) return [start, end];
    // For more complex gradients, interpolate between colors
    return [start, end];
  },
};

// Combined styles for common use cases
export const presets = {
  // Screen wrapper
  screen: StyleSheet.create({
    container: layout.container,
    safeArea: layout.safeArea,
    gradient: layout.gradientBackground,
    gridOverlay: layout.gridOverlay,
    scrollContent: layout.scrollContent,
  }),
  
  // Header section
  header: StyleSheet.create({
    container: {
      paddingTop: spacing.huge,
      paddingBottom: spacing.xxxl,
    },
    topRow: {
      flexDirection: 'row' as const,
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.xxl,
    },
    title: typography.hero,
    subtitle: typography.caption,
    underline: {
      width: 48,
      height: 2,
      backgroundColor: colors.primary,
      marginBottom: spacing.lg,
    },
  }),
  
  // Form section
  form: StyleSheet.create({
    section: {
      marginBottom: spacing.lg,
    },
    label: {
      ...typography.micro,
      color: colors.primary,
      marginBottom: spacing.sm,
    },
    input: components.input,
    checkboxContainer: {
      flexDirection: 'row' as const,
      alignItems: 'center',
      marginBottom: spacing.xxl,
      gap: spacing.md,
    },
  }),
  
  // Button section
  buttons: StyleSheet.create({
    container: {
      paddingBottom: spacing.xl,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
    primary: components.buttonPrimary,
    secondary: components.buttonSecondary,
    disabled: {
      opacity: 0.4,
    },
  }),
};

export default {
  colors,
  typography,
  spacing,
  borderRadius,
  layout,
  components,
  animations,
  utils,
  presets,
};

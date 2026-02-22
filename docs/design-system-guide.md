# Semestra Design System Guide

This guide covers the comprehensive design system created for Semestra, based on the styling patterns from the index page and course selection screen.

## Overview

The design system is built around a dark, academic theme with emerald green accents, featuring:
- Dark backgrounds with subtle gradients
- Emerald green (#10b981) as the primary brand color
- Geometric symbols and clean typography
- Consistent spacing and component patterns
- Smooth animations and micro-interactions

## Color Palette

### Primary Colors
- **Primary**: `#10b981` (emerald green)
- **Primary Dark**: `#059669` (darker emerald)

### Background Colors
- **Background**: `#000000` (pure black)
- **Background Secondary**: `#080808` (very dark gray)
- **Background Tertiary**: `#0a0a0a` (dark gray)

### Text Colors
- **Primary**: `#ffffff` (white)
- **Secondary**: `#e0e0e0` (light gray)
- **Tertiary**: `#cccccc` (medium gray)
- **Muted**: `#6a6a6a` (gray)
- **Disabled**: `#4a4a4a` (dark gray)
- **Placeholder**: `#3a3a3a` (darker gray)
- **Faint**: `#2a2a2a` (very dark gray)

### Border Colors
- **Primary**: `rgba(16,185,129,0.4)` (emerald with opacity)
- **Secondary**: `rgba(16,185,129,0.3)` (lighter emerald)
- **Tertiary**: `rgba(16,185,129,0.12)` (very light emerald)
- **Default**: `#222222` (dark gray)
- **Light**: `#181818` (lighter dark gray)
- **Lighter**: `#141414` (medium dark gray)
- **Disabled**: `#1e1e1e` (gray)

## Typography System

### Font Hierarchy
- **Hero**: 52px, 900 weight, -1.5 letter spacing (for main titles)
- **Title**: 26px, 800 weight, -0.5 letter spacing (for section titles)
- **Subtitle**: 18px, 800 weight, -0.3 letter spacing (for card titles)
- **Label**: 13px, 600 weight, uppercase (for section labels)
- **Caption**: 13px, normal weight (for descriptive text)
- **Small**: 11px, normal weight (for footnotes)
- **Micro**: 10px, 700 weight, 2.5 letter spacing (for badges)
- **Number**: 30px, 900 weight, -1 letter spacing (for stats)
- **Button**: 11px, 800 weight, 2 letter spacing (for primary buttons)

### Typography Usage
```tsx
import { typography } from '@/constants/design-system';

<Text style={typography.hero}>Welcome{'\n'}back.</Text>
<Text style={typography.title}>Course Name</Text>
<Text style={typography.label}>◈ PROGRESS</Text>
```

## Spacing System

### Scale (in pixels)
- **xs**: 4px
- **sm**: 8px
- **md**: 12px
- **lg**: 16px
- **xl**: 20px
- **xxl**: 24px
- **xxxl**: 32px
- **huge**: 40px
- **massive**: 56px

### Usage
```tsx
import { spacing } from '@/constants/design-system';

<View style={{ marginBottom: spacing.xxl }}>
  <Text style={{ paddingHorizontal: spacing.lg }}>Content</Text>
</View>
```

## Component Patterns

### 1. Screen Layout
Every screen should follow this structure:
```tsx
import { layout, colors } from '@/constants/design-system';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';

<SafeAreaView style={layout.safeArea}>
  {/* Grid overlay */}
  <View style={layout.gridOverlay} pointerEvents="none">
    {Array.from({ length: 8 }).map((_, i) => (
      <View key={i} style={[layout.gridLine, { left: (width / 8) * i }]} />
    ))}
  </View>

  {/* Glow orbs */}
  <View style={layout.glowOrb('top', 280)} pointerEvents="none" />
  <View style={layout.glowOrb('bottom', 240)} pointerEvents="none" />

  <LinearGradient colors={colors.gradientBackground} style={layout.gradientBackground}>
    {/* Content */}
  </LinearGradient>
</SafeAreaView>
```

### 2. Section Header
```tsx
import { layout, typography, colors } from '@/constants/design-system';

<View style={layout.sectionHeader}>
  <Text style={[typography.micro, { color: colors.primary }]}>◈ SECTION</Text>
  <View style={layout.sectionLine} />
</View>
```

### 3. Cards
```tsx
import { components, colors } from '@/constants/design-system';

// Basic card
<View style={components.card}>
  <Text>Card content</Text>
</View>

// Card with gradient
<View style={components.card}>
  <LinearGradient colors={colors.gradientCard} style={components.cardGradient}>
    <Text>Card content</Text>
  </LinearGradient>
</View>
```

### 4. Buttons
```tsx
import { components, colors, typography } from '@/constants/design-system';

// Primary button
<TouchableOpacity style={components.buttonPrimary}>
  <LinearGradient colors={colors.gradientPrimary} style={components.buttonPrimaryGradient}>
    <Text style={[typography.button, { color: colors.background }]}>BUTTON TEXT →</Text>
  </LinearGradient>
</TouchableOpacity>

// Secondary button
<TouchableOpacity style={components.buttonSecondary}>
  <Text style={[typography.buttonSecondary, { color: colors.textDisabled }]}>CANCEL</Text>
</TouchableOpacity>
```

### 5. Input Fields
```tsx
import { components, typography, colors } from '@/constants/design-system';

<View style={components.input}>
  <Text style={[typography.label, { color: colors.primary, marginBottom: spacing.sm }]}>◇ LABEL</Text>
  <Text style={[typography.body, { color: colors.textSecondary }]}>Input content</Text>
</View>
```

### 6. Stats Cards
```tsx
import { components, typography, colors } from '@/constants/design-system';

<View style={components.statsCard}>
  <Text style={[typography.micro, { color: colors.primary, marginBottom: spacing.sm }]}>◈</Text>
  <Text style={typography.number}>42</Text>
  <Text style={[typography.micro, { color: colors.textDisabled, textAlign: 'center' }]}>STATS</Text>
</View>
```

### 7. Activity Items
```tsx
import { components, typography, colors } from '@/constants/design-system';

<View style={components.activityItem}>
  <View style={components.iconWrapper}>
    <Text style={[typography.micro, { color: colors.primary }]}>!</Text>
  </View>
  <View style={{ flex: 1 }}>
    <Text style={typography.caption}>Activity title</Text>
    <Text style={[typography.small, { color: colors.textDisabled }]}>2h ago</Text>
  </View>
  <Text style={[typography.title, { color: colors.textFaint }]}>›</Text>
</View>
```

## Animation Patterns

### Fade In with Slide Up
```tsx
import { animations } from '@/constants/design-system';

const fadeAnim = useRef(new Animated.Value(0)).current;
const translateY = useRef(new Animated.Value(20)).current;

useEffect(() => {
  Animated.parallel([
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: animations.duration.normal,
      delay,
      useNativeDriver: true,
    }),
    Animated.timing(translateY, {
      toValue: 0,
      duration: animations.duration.normal,
      delay,
      useNativeDriver: true,
    }),
  ]).start();
}, []);

return (
  <Animated.View style={[style, { opacity: fadeAnim, transform: [{ translateY }] }]}>
    {children}
  </Animated.View>
);
```

### Pulsing Animation
```tsx
const scale = useRef(new Animated.Value(1)).current;
const opacity = useRef(new Animated.Value(0.4)).current;

useEffect(() => {
  Animated.loop(
    Animated.parallel([
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.6, duration: animations.duration.slow, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: animations.duration.slow, useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0, duration: animations.duration.slow, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: animations.duration.slow, useNativeDriver: true }),
      ]),
    ])
  ).start();
}, []);
```

## Presets

### Screen Preset
```tsx
import { presets } from '@/constants/design-system';

<View style={presets.screen.container}>
  <View style={presets.screen.gridOverlay} />
  <LinearGradient style={presets.screen.gradient}>
    <ScrollView contentContainerStyle={presets.screen.scrollContent}>
      {/* Content */}
    </ScrollView>
  </LinearGradient>
</View>
```

### Header Preset
```tsx
<View style={presets.header.container}>
  <Text style={presets.header.title}>Title</Text>
  <View style={presets.header.underline} />
  <Text style={presets.header.subtitle}>Subtitle</Text>
</View>
```

## Symbols and Icons

### Geometric Symbols
- **◈** Diamond (primary sections, badges)
- **◉** Circle (activity, notifications)
- **◇** Hollow diamond (labels, inputs)
- **◎** Hollow circle (empty states)
- **✓** Checkmark (success states)
- **›** Arrow (navigation)

### Usage Guidelines
- Use ◈ for primary section headers and important badges
- Use ◉ for activity feeds and notifications
- Use ◇ for form labels and secondary indicators
- Use ◎ for empty states and placeholders
- Use ✓ for success states and selections
- Use › for navigation arrows

## Best Practices

### 1. Consistency
- Always use the design system values instead of hardcoding
- Maintain consistent spacing using the spacing scale
- Use the typography hierarchy correctly

### 2. Accessibility
- Ensure sufficient contrast (minimum 4.5:1 for normal text)
- Use appropriate font sizes for readability
- Provide clear visual feedback for interactions

### 3. Performance
- Use `useNativeDriver: true` for animations when possible
- Avoid unnecessary re-renders by memoizing styles
- Use `flexGrow: 1` instead of `flex: 1` in ScrollViews

### 4. Dark Mode Considerations
- The design system is built for dark mode by default
- All colors are optimized for dark backgrounds
- Avoid using pure white (#ffffff) for large text areas

## Migration Guide

### From Existing Styles
1. Replace hardcoded colors with `colors` from the design system
2. Update font sizes and weights to use `typography`
3. Replace spacing values with `spacing` scale
4. Use component patterns instead of custom styles

### Example Migration
```tsx
// Before
const styles = StyleSheet.create({
  container: {
    backgroundColor: '#000000',
    padding: 20,
  },
  title: {
    fontSize: 52,
    fontWeight: '900',
    color: '#ffffff',
  },
});

// After
import { colors, typography, spacing } from '@/constants/design-system';

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.xl,
  },
  title: typography.hero,
});
```

## File Structure

```
constants/
├── design-system.ts    # Main design system file
├── courses.ts         # Course-specific constants
└── theme.ts          # Legacy theme (to be deprecated)

docs/
├── design-system-guide.md  # This guide
└── component-library.md     # Component documentation (future)
```

## Contributing

When adding new components or patterns:
1. Follow the existing naming conventions
2. Add the pattern to the design system file
3. Update this documentation
4. Test across different screen sizes
5. Ensure accessibility compliance

This design system ensures consistency across the entire Semestra application while maintaining the dark, academic aesthetic with emerald accents.

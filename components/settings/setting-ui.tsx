import React from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, type Theme } from '@/contexts/theme-context';

export function SectionLabel({ text }: { text: string }) {
  const { palette } = useTheme();
  return (
    <View style={ui.sectionLabelRow}>
      <Text style={[ui.sectionLabel, { color: palette.primary }]}>{text}</Text>
      <View style={[ui.sectionLabelLine, { backgroundColor: palette.border }]} />
    </View>
  );
}

export function SettingRow({
  glyph,
  label,
  sub,
  right,
  onPress,
  danger,
  last,
}: {
  glyph: string;
  label: string;
  sub?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
}) {
  const Wrapper: any = onPress ? TouchableOpacity : View;
  const { palette } = useTheme();
  return (
    <Wrapper
      style={[ui.row, !last && [ui.rowBorder, { borderBottomColor: palette.border }]]}
      onPress={onPress}
      activeOpacity={0.65}
    >
      <View style={[ui.rowGlyph, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }, danger && ui.rowGlyphDanger]}>
        <Text style={[ui.rowGlyphText, { color: palette.primary }, danger && ui.rowGlyphTextDanger]}>{glyph}</Text>
      </View>
      <View style={ui.rowContent}>
        <Text style={[ui.rowLabel, { color: palette.text }, danger && ui.rowLabelDanger]}>{label}</Text>
        {sub && <Text style={[ui.rowSub, { color: palette.muted }]}>{sub}</Text>}
      </View>
      {right && <View style={ui.rowRight}>{right}</View>}
    </Wrapper>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  const { palette } = useTheme();
  return <View style={[ui.card, { backgroundColor: palette.card, borderColor: palette.border }]}>{children}</View>;
}

export function AppearancePicker() {
  const { theme, setTheme, palette, isDark } = useTheme();
  const options: { key: Theme; label: string }[] = [
    { key: 'light', label: 'White' },
    { key: 'dark', label: 'Black' },
    { key: 'system', label: 'Auto' },
  ];
  return (
    <View style={ui.appearanceRow}>
      {options.map((o) => {
        const active = theme === o.key;
        return (
          <TouchableOpacity
            key={o.key}
            onPress={() => setTheme(o.key)}
            activeOpacity={0.7}
            style={[ui.appearanceChip, { backgroundColor: palette.card, borderColor: active ? palette.tintBorder : palette.border }, active && { backgroundColor: palette.primarySoft }]}
          >
            <Text style={[ui.appearanceChipText, { color: palette.muted }, active && { color: isDark ? palette.primary : '#0F766E' }]}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function FadeIn({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const opacity = React.useRef(new Animated.Value(0)).current;
  const ty = React.useRef(new Animated.Value(14)).current;
  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(ty, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return (
    <Animated.View style={{ opacity, transform: [{ translateY: ty }] }}>
      {children}
    </Animated.View>
  );
}

export const ui = StyleSheet.create({
  sectionLabelRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 10, color: '#0F766E', fontWeight: '700', letterSpacing: 2.5,
  },
  sectionLabelLine: {
    flex: 1, height: 1, backgroundColor: 'rgba(20,184,166,0.1)',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 2, borderWidth: 1, borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 16, gap: 14,
  },
  rowBorder: {
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  rowGlyph: {
    width: 34, height: 34, borderRadius: 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E5E7EB',
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  rowGlyphDanger: {
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderColor: 'rgba(239,68,68,0.2)',
  },
  rowGlyphText: {
    fontSize: 16, color: '#0F766E',
  },
  rowGlyphTextDanger: {
    color: '#ef4444',
  },
  rowContent: { flex: 1 },
  rowLabel: {
    fontSize: 14, fontWeight: '600', color: '#4B5563',
    marginBottom: 2,
  },
  rowLabelDanger: { color: '#ef4444' },
  rowSub: {
    fontSize: 11, color: '#4B5563',
    textTransform: 'uppercase', letterSpacing: 0.4,
  },
  rowRight: { flexShrink: 0 },
  appearanceRow: { flexDirection: 'row', gap: 6 },
  appearanceChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20,
    borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF',
  },
  appearanceChipActive: {
    borderColor: '#99F6E4', backgroundColor: 'rgba(20,184,166,0.12)',
  },
  appearanceChipText: { fontSize: 11.5, color: '#4B5563', fontWeight: '700' },
  appearanceChipTextActive: { color: '#0F766E' },
  arrow: {
    fontSize: 22, color: '#4B5563', fontWeight: '300',
  },
  metaValue: {
    fontSize: 12, color: '#4B5563',
    fontWeight: '600', letterSpacing: 0.5,
  },
});

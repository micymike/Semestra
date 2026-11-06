import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { IconSymbol, type IconSymbolName } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';

/**
 * Calm grouped-settings kit for the Account tab + App Settings screen.
 * Same palette as the rest of the app (teal primary, semantic surfaces),
 * but soft rounded cards and icon tiles instead of the old glyph boxes.
 * The legacy kit in setting-ui.tsx is untouched — other screens keep it.
 */

export function ACard({ children, style }: { children: React.ReactNode; style?: any }) {
  const { palette } = useTheme();
  return (
    <View style={[ak.card, { backgroundColor: palette.card, borderColor: palette.border }, style]}>
      {children}
    </View>
  );
}

export function ASection({ title, children }: { title: string; children: React.ReactNode }) {
  const { palette } = useTheme();
  return (
    <View style={ak.section}>
      <Text style={[ak.sectionTitle, { color: palette.muted }]}>{title}</Text>
      <ACard>{children}</ACard>
    </View>
  );
}

export function ARow({
  icon,
  iconColor,
  tileColor,
  label,
  sub,
  right,
  onPress,
  danger,
  last,
  chevron,
}: {
  icon?: IconSymbolName;
  iconColor?: string;
  tileColor?: string;
  label: string;
  sub?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
  /** Show a chevron when tappable and no custom right node. Defaults to true. */
  chevron?: boolean;
}) {
  const Wrapper: any = onPress ? TouchableOpacity : View;
  const { palette } = useTheme();
  const showChevron = onPress && right === undefined && chevron !== false;
  return (
    <Wrapper
      style={[ak.row, !last && [ak.rowBorder, { borderBottomColor: palette.border }]]}
      onPress={onPress}
      activeOpacity={0.65}
    >
      {icon && (
        <View
          style={[
            ak.tile,
            { backgroundColor: tileColor ?? palette.primarySoft },
            danger && ak.tileDanger,
          ]}
        >
          <IconSymbol
            name={icon}
            size={17}
            color={danger ? '#ef4444' : iconColor ?? palette.primary}
          />
        </View>
      )}
      <View style={ak.rowContent}>
        <Text style={[ak.rowLabel, { color: palette.text }, danger && ak.dangerText]}>{label}</Text>
        {sub ? <Text style={[ak.rowSub, { color: palette.muted }]}>{sub}</Text> : null}
      </View>
      {right ? <View style={ak.rowRight}>{right}</View> : null}
      {showChevron ? <IconSymbol name="chevron.right" size={14} color={palette.muted} /> : null}
    </Wrapper>
  );
}

const ak = StyleSheet.create({
  section: { marginBottom: 18 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 15,
    gap: 13,
  },
  rowBorder: { borderBottomWidth: 1 },
  tile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  tileDanger: { backgroundColor: 'rgba(239,68,68,0.08)' },
  dangerText: { color: '#ef4444' },
  rowContent: { flex: 1 },
  rowLabel: { fontSize: 15, fontWeight: '600', marginBottom: 1 },
  rowSub: { fontSize: 12.5, lineHeight: 17 },
  rowRight: { flexShrink: 0, marginLeft: 4 },
});

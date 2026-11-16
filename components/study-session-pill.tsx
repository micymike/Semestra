/**
 * StudySessionPill — "🟢 5 studying" count button for the top of
 * Study Hub / AI chat. Opens the live session sheet on tap.
 */
import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';

interface Props {
  count: number;
  onPress: () => void;
  dark?: boolean;
}

export function StudySessionPill({ count, onPress, dark }: Props) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityLabel={`${count} people studying now. Tap to view.`}
      style={[styles.pill, dark ? styles.pillDark : styles.pillLight]}
    >
      <Text style={styles.dot}>🟢</Text>
      <Text style={[styles.text, dark ? styles.textDark : styles.textLight]}>
        {count} studying
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillLight: { backgroundColor: '#fff', borderColor: '#99f6e4' },
  pillDark: { backgroundColor: '#122019', borderColor: '#134e4a' },
  dot: { fontSize: 10 },
  text: { fontSize: 12, fontWeight: '700' },
  textLight: { color: '#0F766E' },
  textDark: { color: '#5eead4' },
});

export default StudySessionPill;

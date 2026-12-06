import { router } from 'expo-router';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WRAP_2026_ENABLED } from '@/lib/wrap-service';

export function WrapEntry() {
  if (!WRAP_2026_ENABLED) return null;
  return <TouchableOpacity testID="wrap-2026-entry" accessibilityRole="button" accessibilityLabel="Open Semestra Wrap 2026, your year of showing up" onPress={() => router.push('/wrap/2026')} style={styles.entry} activeOpacity={0.85}>
    <View style={styles.year}><Text style={styles.yearText}>26</Text></View>
    <View style={styles.copy}><Text style={styles.kicker}>SEMESTRA WRAP 2026</Text><Text style={styles.title}>Your year of showing up.</Text><Text style={styles.subtitle}>Turn the pages. Find your story.</Text></View>
    <Text style={styles.arrow} accessibilityElementsHidden>↗</Text>
  </TouchableOpacity>;
}
const styles = StyleSheet.create({
  entry: { marginBottom: 20, padding: 18, borderRadius: 22, backgroundColor: '#F4C76A', flexDirection: 'row', alignItems: 'center', gap: 14 },
  year: { width: 52, height: 60, backgroundColor: '#073F3A', borderRadius: 12, justifyContent: 'center', alignItems: 'center', transform: [{ rotate: '-7deg' }] },
  yearText: { fontSize: 32, fontWeight: '900', color: '#F9F5E9' }, copy: { flex: 1 }, kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: '#073F3A' },
  title: { fontSize: 18, fontWeight: '800', marginTop: 5, color: '#073F3A' }, subtitle: { fontSize: 12, marginTop: 4, color: '#28493E' }, arrow: { fontSize: 30, color: '#073F3A' },
});

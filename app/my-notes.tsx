import { NotesOrganizer } from '@/components/notes/notes-organizer';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function MyNotesScreen() {
  const { user } = useAuth();
  const { palette, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const isGuest = !user;

  return (
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: palette.bg }]}>
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <TouchableOpacity style={[styles.backBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]} onPress={() => router.back()} hitSlop={10}>
          <IconSymbol name="chevron.left" size={18} color={palette.primary} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.eyebrow, { color: isDark ? palette.primary : '#0F766E' }]}>MY NOTES</Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>My Notes</Text>
          <Text style={[styles.headerSub, { color: palette.muted }]}>Private — only you can see these</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <NotesOrganizer isGuest={isGuest} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: '#0F766E', letterSpacing: 2, fontWeight: '700' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#11181C' },
  headerSub: { fontSize: 12, color: '#4B5563', marginTop: 2 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
});

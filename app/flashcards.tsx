import { FlashcardStudio } from '@/components/flashcard/flashcard-studio';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function FlashcardsScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const isGuest = !user;
  const params = useLocalSearchParams();
  const openCreate = params.create === '1';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={10}>
          <IconSymbol name="chevron.left" size={18} color="#059669" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>STUDY HUB</Text>
          <Text style={styles.headerTitle}>Flashcards</Text>
        </View>
        <TouchableOpacity
          style={styles.createBtn}
          onPress={() => router.push('/flashcards?create=1')}
          hitSlop={10}
        >
          <IconSymbol name="plus" size={16} color="#FFFFFF" />
          <Text style={styles.createText}>New set</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <FlashcardStudio isGuest={isGuest} openCreateOnMount={openCreate} key={openCreate ? 'create' : 'view'} />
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
    borderColor: '#D1FAE5',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: '#059669', letterSpacing: 2, fontWeight: '700' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#11181C' },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10b981',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  createText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
});

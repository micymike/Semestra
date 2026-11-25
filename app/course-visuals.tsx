import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { useAuth } from '@/contexts/auth-context';
import { ImageService, type GeneratedImage, type ImageSize } from '@/lib/image-service';

const SIZES: { id: ImageSize; label: string }[] = [
  { id: '1024x1024', label: 'Square' },
  { id: '1024x1792', label: 'Portrait' },
  { id: '1792x1024', label: 'Landscape' },
];

/**
 * Course Visuals: generate coursework diagrams and illustrations (FLUX),
 * persisted to the student's gallery.
 */
export default function CourseVisualsScreen() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const [prompt, setPrompt] = useState('');
  const [size, setSize] = useState<ImageSize>('1024x1024');
  const [generating, setGenerating] = useState(false);
  const [featured, setFeatured] = useState<GeneratedImage | null>(null);
  const [gallery, setGallery] = useState<GeneratedImage[]>([]);
  const [loadingGallery, setLoadingGallery] = useState(true);

  const loadGallery = useCallback(async () => {
    if (!user) {
      setLoadingGallery(false);
      return;
    }
    try {
      setGallery(await ImageService.list());
    } catch {
      // Gallery is a nicety; the composer still works when it fails.
    } finally {
      setLoadingGallery(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadGallery();
    }, [loadGallery]),
  );

  const [downloading, setDownloading] = useState(false);

  const saveImageFile = async (imageUrl: string) => {
    const ext = imageUrl.split('?')[0].endsWith('.png') ? 'png' : 'jpg';
    const dest = `${FileSystem.cacheDirectory}semestra-${Date.now()}.${ext}`;
    const dl = await FileSystem.downloadAsync(imageUrl, dest);
    if (dl.status >= 400) throw new Error(`Download failed (HTTP ${dl.status})`);
    return { uri: dl.uri, mime: ext === 'png' ? 'image/png' : 'image/jpeg' };
  };

  const handleDownload = async () => {
    if (!featured || downloading) return;
    setDownloading(true);
    try {
      const { uri, mime } = await saveImageFile(featured.imageUrl);
      if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
        await Linking.openURL(featured.imageUrl);
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: 'Save image' });
    } catch (e: any) {
      Alert.alert('Download failed', e?.message || 'Could not save this image.');
    } finally {
      setDownloading(false);
    }
  };

  const promptGuest = () => {
    Alert.alert('Sign in required', 'Course visuals need an account so your gallery saves across devices.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
    ]);
  };

  const handleGenerate = async () => {
    if (!user) {
      promptGuest();
      return;
    }
    const clean = prompt.trim();
    if (clean.length < 3) {
      Alert.alert('Describe it first', 'Tell me what image you want.');
      return;
    }
    setGenerating(true);
    try {
      const result = await ImageService.generate(clean, size);
      setFeatured(result);
      setGallery((prev) => [result, ...prev]);
    } catch (e: any) {
      Alert.alert('Generation failed', e?.message || 'Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  // The viewer shows the selected image — never duplicate it in the grid below.
  const visibleGallery = gallery.filter((g) => !featured || g.id !== featured.id);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backBtn, { borderColor: palette.border, backgroundColor: palette.card }]}
          onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }}
          hitSlop={10}
        >
          <IconSymbol name="chevron.left" size={16} color={palette.text} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: palette.text }]}>Course Visuals</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>AI diagrams for coursework</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <TextInput
          style={[
            styles.input,
            { color: palette.text, borderColor: palette.border, backgroundColor: palette.card },
          ]}
          value={prompt}
          onChangeText={setPrompt}
          placeholder="e.g. Labeled diagram of a plant cell, textbook style"
          placeholderTextColor={palette.muted}
          multiline
          editable={!generating}
        />

        <View style={styles.sizeRow}>
          {SIZES.map((s) => {
            const active = size === s.id;
            return (
              <TouchableOpacity
                key={s.id}
                style={[
                  styles.sizeCard,
                  {
                    borderColor: active ? palette.primary : palette.border,
                    backgroundColor: active ? palette.primarySoft : palette.card,
                  },
                ]}
                onPress={() => setSize(s.id)}
                disabled={generating}
              >
                <Text style={[styles.sizeLabel, { color: active ? palette.primary : palette.text }]}>
                  {s.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.genBtn, { backgroundColor: palette.primary }, generating && styles.genOff]}
          onPress={handleGenerate}
          disabled={generating}
        >
          {generating ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <IconSymbol name="photo" size={16} color="#FFFFFF" />
          )}
          <Text style={styles.genText}>{generating ? 'Drawing…' : 'Generate image'}</Text>
        </TouchableOpacity>

        {generating && (
          <Text style={[styles.progressNote, { color: palette.muted }]}>
            Painting pixels — this takes about half a minute.
          </Text>
        )}

        {featured && (
          <View style={styles.featuredWrap}>
            <Text style={[styles.featuredTag, { color: palette.primary }]}>LATEST CREATION</Text>
            <TouchableOpacity onPress={() => Linking.openURL(featured.imageUrl).catch(() => {})} activeOpacity={0.9}>
              <Image
                source={{ uri: featured.imageUrl }}
                style={[styles.featured, { borderColor: palette.border }]}
                resizeMode="contain"
              />
            </TouchableOpacity>
            <Text style={[styles.featuredPrompt, { color: palette.muted }]} numberOfLines={2}>
              {featured.prompt}
            </Text>
            <View style={styles.featuredActions}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: palette.primary }]}
                onPress={handleDownload}
                disabled={downloading}
                activeOpacity={0.85}
              >
                <Text style={styles.actionBtnText}>{downloading ? 'Saving…' : 'Download'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]}
                onPress={async () => {
                  try {
                    const { uri, mime } = await saveImageFile(featured.imageUrl);
                    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
                      await Linking.openURL(featured.imageUrl);
                      return;
                    }
                    await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: featured.prompt.slice(0, 60) });
                  } catch (e: any) {
                    Alert.alert('Share failed', e?.message || 'Could not share this image.');
                  }
                }}
                activeOpacity={0.85}
              >
                <Text style={[styles.actionBtnText, { color: palette.primary }]}>Share</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <Text style={[styles.sectionHead, { color: palette.text }]}>Gallery</Text>
        {loadingGallery ? (
          <ActivityIndicator size="small" color={palette.primary} style={styles.galleryLoader} />
        ) : visibleGallery.length === 0 ? (
          <Text style={[styles.emptyHint, { color: palette.muted }]}>
            {gallery.length === 0
              ? user ? 'No visuals yet — generate your first one above.' : 'Sign in to save visuals here.'
              : 'Your latest creation is shown above.'}
          </Text>
        ) : (
          <FlatList
            data={visibleGallery}
            keyExtractor={(g) => g.id}
            numColumns={2}
            columnWrapperStyle={styles.galleryRow}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.thumbWrap}
                onPress={() => setFeatured(item)}
                activeOpacity={0.8}
              >
                <Image source={{ uri: item.imageUrl }} style={[styles.thumb, { borderColor: palette.border }]} />
              </TouchableOpacity>
            )}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 12.5, marginTop: 1 },
  body: { paddingHorizontal: 20, paddingBottom: 32 },
  input: {
    borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, minHeight: 56, textAlignVertical: 'top',
  },
  sizeRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  sizeCard: { flex: 1, borderWidth: 1.5, borderRadius: 12, padding: 10, alignItems: 'center' },
  sizeLabel: { fontSize: 13.5, fontWeight: '800' },
  genBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderRadius: 14, paddingVertical: 14, marginTop: 12,
  },
  genOff: { opacity: 0.6 },
  genText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  progressNote: { fontSize: 12.5, textAlign: 'center', marginTop: 10 },
  featuredWrap: { marginTop: 16, gap: 6 },
  featuredTag: { fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  featured: { width: '100%', height: 300, borderRadius: 14, borderWidth: 1 },
  featuredActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  actionBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  featuredPrompt: { fontSize: 12.5, fontStyle: 'italic' },
  sectionHead: { fontSize: 15, fontWeight: '800', marginTop: 16 },
  galleryLoader: { marginTop: 12 },
  emptyHint: { fontSize: 13, marginTop: 6 },
  galleryRow: { gap: 8, marginTop: 8 },
  thumbWrap: { flex: 1 },
  thumb: { width: '100%', height: 150, borderRadius: 12, borderWidth: 1 },
});

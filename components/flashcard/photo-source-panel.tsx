import { Image } from 'expo-image';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import type { PhotoNoteAsset } from '@/lib/study-photo-picker';

type PhotoSourcePanelProps = {
  selectedPhotos: PhotoNoteAsset[];
  maxPhotos: number;
  generating: boolean;
  onTakePhoto: () => void;
  onPickFromLibrary: () => void;
  onRemovePhoto: (index: number) => void;
};

export function PhotoSourcePanel({
  selectedPhotos,
  maxPhotos,
  generating,
  onTakePhoto,
  onPickFromLibrary,
  onRemovePhoto,
}: PhotoSourcePanelProps) {
  const { palette, isDark } = useTheme();
  const accent = isDark ? palette.primary : '#0F766E';
  const atMax = selectedPhotos.length >= maxPhotos;

  return (
    <View>
      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: palette.card, borderColor: palette.border }, atMax && { opacity: 0.5 }]}
          onPress={onTakePhoto}
          disabled={generating || atMax}
          activeOpacity={0.8}
        >
          <IconSymbol name="camera.fill" size={18} color={accent} />
          <Text style={[styles.actionBtnText, { color: accent }]}>Take photo</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: palette.card, borderColor: palette.border }, atMax && { opacity: 0.5 }]}
          onPress={onPickFromLibrary}
          disabled={generating || atMax}
          activeOpacity={0.8}
        >
          <IconSymbol name="photo.on.rectangle.angled" size={18} color={accent} />
          <Text style={[styles.actionBtnText, { color: accent }]}>Choose from library</Text>
        </TouchableOpacity>
      </View>

      {selectedPhotos.length > 0 && (
        <View style={styles.thumbGrid}>
          {selectedPhotos.map((photo, index) => (
            <View key={`${photo.uri.slice(-32)}_${index}`} style={[styles.thumbWrap, { borderColor: palette.border }]}>
              <Image source={{ uri: photo.uri }} style={styles.thumb} contentFit="cover" />
              <TouchableOpacity
                style={styles.thumbRemove}
                onPress={() => onRemovePhoto(index)}
                disabled={generating}
                activeOpacity={0.6}
                hitSlop={6}
              >
                <Text style={styles.thumbRemoveText}>×</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <View style={styles.metaRow}>
        <Text style={[styles.counterText, { color: palette.muted }]}>
          {selectedPhotos.length} of {maxPhotos} photos
        </Text>
        {atMax && (
          <Text style={[styles.maxHintText, { color: palette.muted }]}>
            You can add up to {maxPhotos} photos
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
  },
  actionBtnText: { fontSize: 12.5, fontWeight: '800' },
  thumbGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  thumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  thumb: { width: '100%', height: '100%' },
  thumbRemove: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbRemoveText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', lineHeight: 15 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  counterText: { fontSize: 11, fontWeight: '700' },
  maxHintText: { fontSize: 11, fontWeight: '700', textAlign: 'right', flex: 1 },
});
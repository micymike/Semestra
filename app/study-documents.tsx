import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { useAuth } from '@/contexts/auth-context';
import { StudyDocsService, type StudyDocument } from '@/lib/study-docs-service';
import { GOOGLE_DRIVE_ENABLED } from '@/lib/google-drive-service';

/**
 * Study Documents library: upload textbooks/notes once, then chat with them
 * (grounded Q&A with citations) from the per-document chat screen.
 */
export default function StudyDocumentsScreen() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      setDocs(await StudyDocsService.list());
    } catch (e: any) {
      if (!/authenticated/i.test(e?.message || '')) {
        Alert.alert('Error', e?.message || 'Could not load documents.');
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Poll while anything is still embedding so rows flip to Ready by themselves.
  useEffect(() => {
    const busy = docs.some((d) => d.status === 'processing');
    if (busy && !pollRef.current) {
      pollRef.current = setInterval(async () => {
        try {
          setDocs(await StudyDocsService.list());
        } catch {
          // Keep the last good list; next tick retries.
        }
      }, 3000);
    } else if (!busy && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => {
      if (pollRef.current && !docs.some((d) => d.status === 'processing')) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [docs]);

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    [],
  );

  const promptGuest = () => {
    Alert.alert('Sign in required', 'Study documents need an account so your library syncs across devices.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
    ]);
  };

  const handleUpload = async () => {
    if (!user) {
      promptGuest();
      return;
    }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'text/plain',
          'text/markdown',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      setUploading(true);
      await StudyDocsService.ingest({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        file: (asset as any).file ?? null,
      });
      await load();
    } catch (e: any) {
      Alert.alert('Upload failed', e?.message || 'Could not upload this file.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = (doc: StudyDocument) => {
    Alert.alert('Delete document?', `"${doc.title}" and its chat history will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await StudyDocsService.remove(doc.id);
            setDocs((prev) => prev.filter((d) => d.id !== doc.id));
          } catch (e: any) {
            Alert.alert('Error', e?.message || 'Could not delete this document.');
          }
        },
      },
    ]);
  };

  const renderRow = ({ item }: { item: StudyDocument }) => {
    const ready = item.status === 'ready';
    const failed = item.status === 'failed';
    const pct =
      item.chunk_count > 0 ? Math.round(((item.processed_chunks || 0) / item.chunk_count) * 100) : 0;
    return (
      <TouchableOpacity
        style={[styles.row, { backgroundColor: palette.card, borderColor: palette.border }]}
        onPress={() =>
          ready && router.push({ pathname: '/study-doc-chat', params: { id: item.id, title: item.title } })
        }
        onLongPress={() => handleDelete(item)}
        disabled={!ready}
        activeOpacity={0.7}
      >
        <View style={[styles.iconTile, { backgroundColor: palette.primarySoft }]}>
          <IconSymbol
            name={failed ? 'info.circle' : 'doc.text.fill'}
            size={18}
            color={failed ? '#ef4444' : palette.primary}
          />
        </View>
        <View style={styles.rowBody}>
          <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
            {item.title}
          </Text>
          {ready ? (
            <Text style={[styles.rowSub, { color: palette.muted }]}>
              Ready · {item.chunk_count} sections
            </Text>
          ) : failed ? (
            <Text style={[styles.rowSub, { color: '#ef4444' }]}>Couldn&apos;t read this file — tap to delete</Text>
          ) : (
            <Text style={[styles.rowSub, { color: palette.muted }]}>
              Reading… {item.processed_chunks || 0}/{item.chunk_count} · {pct}%
            </Text>
          )}
          {!ready && !failed && (
            <View style={[styles.progressTrack, { backgroundColor: palette.border }]}>
              <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: palette.primary }]} />
            </View>
          )}
        </View>
        {ready ? (
          <IconSymbol name="chevron.right" size={15} color={palette.muted} />
        ) : failed ? (
          <TouchableOpacity onPress={() => handleDelete(item)} hitSlop={10}>
            <IconSymbol name="trash" size={16} color="#ef4444" />
          </TouchableOpacity>
        ) : (
          <ActivityIndicator size="small" color={palette.primary} />
        )}
      </TouchableOpacity>
    );
  };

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
          <Text style={[styles.title, { color: palette.text }]}>Study Documents</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Upload once, ask anything</Text>
        </View>
        <TouchableOpacity
          style={[styles.uploadBtn, { backgroundColor: palette.primary }]}
          onPress={() => {
            if (!user) {
              Alert.alert('Sign in required', 'Study documents need an account so your library syncs across devices.', [
                { text: 'Not now', style: 'cancel' },
                { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
              ]);
              return;
            }
            Alert.alert('Add a document', 'Upload a file or pull one straight from Google Drive.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Upload file', onPress: () => handleUpload() },
              ...(GOOGLE_DRIVE_ENABLED
                ? [{ text: 'Google Drive', onPress: () => router.push({ pathname: '/google-drive', params: { mode: 'studydocs' } }) } as const]
                : []),
            ]);
          }}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <IconSymbol name="plus" size={16} color="#FFFFFF" />
          )}
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={palette.primary} />
        </View>
      ) : !user ? (
        <View style={styles.center}>
          <Text style={[styles.emptyTitle, { color: palette.text }]}>Sign in to use Study Documents</Text>
          <Text style={[styles.emptySub, { color: palette.muted }]}>
            Your library syncs across devices.
          </Text>
          <TouchableOpacity
            style={[styles.signInBtn, { backgroundColor: palette.primary }]}
            onPress={() => router.push('/auth?mode=signup')}
          >
            <Text style={styles.signInText}>Create free account</Text>
          </TouchableOpacity>
        </View>
      ) : docs.length === 0 ? (
        <View style={styles.center}>
          <IconSymbol name="book.fill" size={40} color={palette.muted} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>No documents yet</Text>
          <Text style={[styles.emptySub, { color: palette.muted }]}>
            Upload a textbook or notes PDF, then chat with it.
          </Text>
        </View>
      ) : (
        <FlatList
          data={docs}
          keyExtractor={(d) => d.id}
          renderItem={renderRow}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 12.5, marginTop: 1 },
  uploadBtn: {
    width: 40, height: 40, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '800', marginTop: 8 },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  signInBtn: { borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, marginTop: 8 },
  signInText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  list: { paddingHorizontal: 20, paddingBottom: 24, gap: 10 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderWidth: 1, borderRadius: 14, padding: 14,
  },
  iconTile: {
    width: 42, height: 42, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  rowBody: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  rowSub: { fontSize: 12.5 },
  progressTrack: { height: 5, borderRadius: 3, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: '100%', borderRadius: 3 },
});

import { useCallback, useState } from 'react';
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
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { GoogleDriveService, type DriveFile } from '@/lib/google-drive-service';
import { StudyDocsService } from '@/lib/study-docs-service';
import { NoteOrganizerService } from '@/lib/note-organizer-service';
import { BACKEND_URL } from '@/lib/api-config';
import { appendFileToFormData } from '@/lib/form-data-file';
import { useAuth } from '@/contexts/auth-context';
import { useEntitlements } from '@/hooks/use-entitlements';

function formatSize(bytes: number): string {
  if (!bytes) return 'Google Doc';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Google Drive import: connect once (OAuth PKCE), browse documents, import
 * them straight into the current unit's vault.
 */
export default function GoogleDriveScreen() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const entitlements = useEntitlements(user?.id);
  const { unitId, unitName, mode } = useLocalSearchParams<{ unitId: string; unitName: string; mode: string }>();
  const studyDocsMode = mode === 'studydocs';
  const [email, setEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const tokens = await GoogleDriveService.status();
      setEmail(tokens?.email ?? (tokens ? 'Connected' : null));
      if (tokens) {
        setLoadingFiles(true);
        try {
          setFiles(await GoogleDriveService.listFiles());
        } catch (e: any) {
          handleDriveError(e);
        } finally {
          setLoadingFiles(false);
        }
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const result = await GoogleDriveService.connect();
      if ('redirecting' in result) {
        // Web full-page redirect: the page unloads to Google from here.
        return;
      }
      setEmail(result.email ?? 'Connected');
      setLoadingFiles(true);
      try {
        setFiles(await GoogleDriveService.listFiles());
      } finally {
        setLoadingFiles(false);
      }
    } catch (e: any) {
      Alert.alert('Sign-in failed', e?.message || 'Please try again.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDriveError = (e: any) => {
    const msg = e?.message || 'Could not list your Drive files.';
    if (/reconnect/i.test(msg)) {
      Alert.alert('Session expired', msg, [
        { text: 'Later', style: 'cancel' },
        { text: 'Reconnect', onPress: handleConnect },
      ]);
      return;
    }
    Alert.alert('Drive error', msg);
  };

  const handleDisconnect = async () => {
    Alert.alert('Disconnect Drive?', 'You can reconnect any time.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Disconnect',
        style: 'destructive',
        onPress: async () => {
          await GoogleDriveService.disconnect();
          setEmail(null);
          setFiles([]);
          setImportedIds(new Set());
        },
      },
    ]);
  };

  const extractDriveText = async (uri: string | undefined, blob: Blob | undefined, name: string, mime: string): Promise<string> => {
    const formData = new FormData();
    if (blob) {
      await appendFileToFormData(formData, 'file', blob as any, name, mime);
    } else if (uri) {
      await appendFileToFormData(formData, 'file', uri, name, mime);
    } else {
      throw new Error('Nothing to extract.');
    }
    const res = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, { method: 'POST', body: formData });
    if (!res.ok) throw new Error('Could not read text from this file.');
    const payload = await res.json().catch(() => ({}));
    const text = String(payload?.data?.extractedText || '').trim();
    if (text.length < 80) throw new Error('Could not read enough text from this file.');
    return text;
  };

  const importToPersonalNotes = async (file: DriveFile) => {
    const got = await GoogleDriveService.fetchBytes(file);
    try {
      const text = await extractDriveText(got.uri, got.blob, got.name, got.mime);
      const note = NoteOrganizerService.organizeFromText({
        title: got.name.replace(/\.(pdf|docx?)$/i, '') || 'Drive note',
        body: text,
        folder: 'General',
        label: 'Study',
        tags: ['google-drive'],
        source: 'device',
        uploadType: 'text',
      });
      const savedList = await NoteOrganizerService.saveLocalNote(note);
      const saved = Array.isArray(savedList) ? savedList[0] : savedList;
      if (user?.id && entitlements.isPro) {
        await NoteOrganizerService.syncNoteToCloud(saved, user.id).catch(() => {});
      }
    } finally {
      got.cleanup();
    }
  };

  const handleImport = async (file: DriveFile) => {
    if (importingId) return;
    setImportingId(file.id);
    try {
      if (studyDocsMode) {
        if (!user) {
          Alert.alert('Sign in required', 'Study documents need an account so your library syncs across devices.', [
            { text: 'Not now', style: 'cancel' },
            { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
          ]);
          return;
        }
        const got = await GoogleDriveService.fetchBytes(file);
        try {
          await StudyDocsService.ingest({
            uri: got.uri ?? '',
            name: got.name,
            mimeType: got.mime,
            file: (got.blob as any) ?? null,
          });
        } finally {
          got.cleanup();
        }
        Alert.alert('Added to Study Documents', `"${file.name}" is ready — open Study Documents to chat with it.`, [
          { text: 'Open it', onPress: () => { if (router.canGoBack()) router.back(); else router.replace('/study-documents'); } },
        ]);
        setImportedIds((prev) => new Set(prev).add(file.id));
        return;
      }
      if (unitId) {
        await GoogleDriveService.importFile(unitId, file);
      } else {
        if (!user) {
          Alert.alert('Sign in required', 'Personal notes need an account so they follow you across devices.', [
            { text: 'Not now', style: 'cancel' },
            { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
          ]);
          return;
        }
        await importToPersonalNotes(file);
        Alert.alert('Saved', `"${file.name}" is now in your notes.`);
      }
      setImportedIds((prev) => new Set(prev).add(file.id));
    } catch (e: any) {
      Alert.alert('Import failed', e?.message || 'Please try again.');
    } finally {
      setImportingId(null);
    }
  };

  const renderRow = ({ item }: { item: DriveFile }) => {
    const done = importedIds.has(item.id);
    const busy = importingId === item.id;
    return (
      <View style={[styles.row, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={[styles.iconTile, { backgroundColor: palette.primarySoft }]}>
          <IconSymbol name="doc.text.fill" size={18} color={palette.primary} />
        </View>
        <View style={styles.rowBody}>
          <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={[styles.rowSub, { color: palette.muted }]}>
            {item.kind === 'binary' ? formatSize(item.size) : 'Google Doc · converts to Word'} ·{' '}
            {item.modifiedTime ? new Date(item.modifiedTime).toLocaleDateString() : ''}
          </Text>
          {item.tooLarge && (
            <Text style={styles.tooLarge}>Over 100MB — too large to import</Text>
          )}
        </View>
        {done ? (
          <IconSymbol name="checkmark.circle.fill" size={22} color="#10b981" />
        ) : busy ? (
          <ActivityIndicator size="small" color={palette.primary} />
        ) : (
          <TouchableOpacity
            style={[styles.importBtn, { backgroundColor: palette.primary }, item.tooLarge && styles.importOff]}
            onPress={() => handleImport(item)}
            disabled={item.tooLarge || !!importingId}
          >
            <Text style={styles.importText}>Import</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backBtn, { borderColor: palette.border, backgroundColor: palette.card }]}
          onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/unit-dashboard'); }}
          hitSlop={10}
        >
          <IconSymbol name="chevron.left" size={16} color={palette.text} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: palette.text }]}>Google Drive</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]} numberOfLines={1}>
            {unitName ? `Importing into ${unitName}` : mode === 'studydocs' ? 'For chatting in Study Documents' : 'For your personal notes'}
          </Text>
        </View>
      </View>

      {checking ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={palette.primary} />
        </View>
      ) : !email ? (
        <View style={styles.center}>
          <IconSymbol name="link" size={40} color={palette.muted} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>Connect Google Drive</Text>
          <Text style={[styles.emptySub, { color: palette.muted }]}>
            Browse your documents and import them straight into this unit&apos;s vault. Read-only access — Semestra never modifies your Drive.
          </Text>
          <TouchableOpacity
            style={[styles.connectBtn, { backgroundColor: palette.primary }]}
            onPress={handleConnect}
            disabled={connecting}
          >
            {connecting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.connectText}>Connect Drive</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={styles.accountBar}>
            <Text style={[styles.accountText, { color: palette.muted }]} numberOfLines={1}>
              {email}
            </Text>
            <TouchableOpacity onPress={handleDisconnect} hitSlop={10}>
              <Text style={styles.disconnectText}>Disconnect</Text>
            </TouchableOpacity>
          </View>
          {loadingFiles ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={palette.primary} />
            </View>
          ) : files.length === 0 ? (
            <View style={styles.center}>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>No importable files</Text>
              <Text style={[styles.emptySub, { color: palette.muted }]}>
                PDFs, Word, PowerPoint, text files and Google Docs show up here.
              </Text>
            </View>
          ) : (
            <FlatList
              data={files}
              keyExtractor={(f) => f.id}
              renderItem={renderRow}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
            />
          )}
        </>
      )}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 36 },
  emptyTitle: { fontSize: 16, fontWeight: '800', marginTop: 8, textAlign: 'center' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  connectBtn: { borderRadius: 12, paddingHorizontal: 24, paddingVertical: 13, marginTop: 8, minWidth: 170, alignItems: 'center' },
  connectText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  accountBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 10,
  },
  accountText: { fontSize: 12.5, flex: 1 },
  disconnectText: { fontSize: 12.5, fontWeight: '700', color: '#ef4444' },
  list: { paddingHorizontal: 20, paddingBottom: 24, gap: 10 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderWidth: 1, borderRadius: 14, padding: 12,
  },
  iconTile: {
    width: 42, height: 42, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  rowBody: { flex: 1 },
  rowTitle: { fontSize: 14.5, fontWeight: '700', marginBottom: 2 },
  rowSub: { fontSize: 12 },
  tooLarge: { fontSize: 11.5, color: '#ef4444', marginTop: 2 },
  importBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  importOff: { opacity: 0.4 },
  importText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});

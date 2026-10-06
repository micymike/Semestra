import { useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { appendFileToFormData } from '@/lib/form-data-file';
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { NotesSummaryGenerator } from '@/components/summary/notes-summary-generator';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { apiErrorMessage } from '@/lib/api-error';
import { useAuth } from '@/contexts/auth-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

type Step = 'options' | 'list';

interface StudySource {
  id: string;
  title: string;
  content: string;
  meta: string;
  fileUrl?: string;
}

interface NotesSummaryPickerProps {
  visible: boolean;
  onClose: () => void;
}

export function NotesSummaryPicker({ visible, onClose }: NotesSummaryPickerProps) {
  const { user } = useAuth();
  const isGuest = !user;
  const [step, setStep] = useState<Step>('options');
  const [sources, setSources] = useState<StudySource[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSource, setSelectedSource] = useState<StudySource | null>(null);
  const [showSummary, setShowSummary] = useState(false);

  const promptGuest = () => {
    Alert.alert(
      'Sign in required',
      'Notes summary needs an account to generate AI-powered summaries.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
      ],
    );
  };

  const loadMyNotes = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setStep('list');
    try {
      const localNotes = await NoteOrganizerService.getLocalNotes();
      let notes = localNotes;

      if (notes.length === 0) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.id) {
          const { data, error } = await supabase
            .from('organized_notes')
            .select('id, title, body, folder, tags, label, upload_type, created_at')
            .eq('user_id', session.user.id)
            .order('created_at', { ascending: false })
            .limit(50);

          if (!error && data) {
            notes = data.map((n: any) => ({
              id: n.id,
              title: n.title || 'Untitled',
              body: n.body || '',
              folder: n.folder || 'General',
              tags: n.tags || [],
              label: n.label || 'Study',
              uploadedAt: n.created_at || '',
              source: 'cloud' as const,
              uploadType: n.upload_type,
            }));
          }
        }
      }

      setSources(notes.map((n: OrganizedNote) => ({
        id: n.id,
        title: n.title,
        content: n.body || n.title,
        meta: n.folder || 'Note',
      })));
    } catch {
      Alert.alert('Error', 'Failed to load notes.');
      setStep('options');
    } finally {
      setLoading(false);
    }
  };

  const loadSemestraNotes = async () => {
    if (isGuest) { promptGuest(); return; }
    setLoading(true);
    setStep('list');
    try {
      const { data, error } = await supabase
        .from('files')
        .select('id, title, description, file_url, category')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .not('category', 'is', null)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) throw error;

      setSources((data || []).map((item: any) => ({
        id: item.id,
        title: item.title || 'Untitled',
        content: item.description || item.title || '',
        meta: item.category || 'Semestra',
        fileUrl: item.file_url || undefined,
      })));
    } catch {
      Alert.alert('Error', 'Failed to load notes.');
      setStep('options');
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async () => {
    if (isGuest) { promptGuest(); return; }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/markdown'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      const fileName = asset.name;
      const isText = fileName.toLowerCase().endsWith('.txt') || fileName.toLowerCase().endsWith('.md');

      setLoading(true);
      let content = '';

      if (isText) {
        content = await FileSystem.readAsStringAsync(asset.uri);
      } else {
        const formData = new FormData();
        await appendFileToFormData(formData, 'file', asset.uri, fileName, asset.mimeType || 'application/pdf');

        const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          throw new Error(apiErrorMessage(errText, response.status, 'Text extraction failed'));
        }
        const data = await response.json();
        content = data.data?.extractedText || '';
      }

      if (!content.trim()) {
        Alert.alert('No content', 'Could not extract text from this file.');
        return;
      }

      setStep('list');
      setSources([{
        id: `upload-${Date.now()}`,
        title: fileName.replace(/\.(pdf|docx|txt|md)$/i, ''),
        content,
        meta: 'Uploaded',
      }]);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to upload file.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSource = async (source: StudySource) => {
    if (source.fileUrl && source.content.length < 200) {
      setLoading(true);
      try {
        const fileName = source.title.toLowerCase().endsWith('.pdf') ? source.title : `${source.title}.pdf`;
        const downloadRes = await FileSystem.downloadAsync(
          source.fileUrl,
          `${FileSystem.cacheDirectory}${Date.now()}-${fileName}`,
        );

        if (downloadRes.status >= 400) throw new Error(`Download failed (${downloadRes.status})`);

        const formData = new FormData();
        await appendFileToFormData(formData, 'file', downloadRes.uri, fileName, downloadRes.headers['content-type'] || 'application/pdf');

        const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, { method: 'POST', body: formData });

        if (response.ok) {
          const data = await response.json();
          const extracted = data.data?.extractedText || '';
          if (extracted.trim().length > 200) {
            source = { ...source, content: extracted };
          }
        }
      } catch {
        // Use whatever content we have
      } finally {
        setLoading(false);
      }
    }

    setSelectedSource(source);
    setShowSummary(true);
  };

  const handleClose = () => {
    setStep('options');
    setSources([]);
    setSelectedSource(null);
    setShowSummary(false);
    onClose();
  };

  return (
    <>
      <Modal transparent visible={visible && !showSummary} animationType="slide" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Notes Summary</Text>
                <Text style={styles.subtitle}>Choose a source to summarize</Text>
              </View>
              <TouchableOpacity onPress={handleClose} hitSlop={10}>
                <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
              </TouchableOpacity>
            </View>

            {step === 'options' && (
              <ScrollView showsVerticalScrollIndicator={false}>
                <TouchableOpacity style={styles.optionCard} onPress={loadMyNotes} disabled={loading}>
                  <IconSymbol name="doc.text.fill" size={24} color="#10b981" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Import from My Notes</Text>
                    <Text style={styles.optionSub}>Use notes saved in your Study Hub</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={loadSemestraNotes} disabled={loading}>
                  <IconSymbol name="globe" size={24} color="#3b82f6" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>From Semestra</Text>
                    <Text style={styles.optionSub}>Browse community notes and past papers</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
                </TouchableOpacity>

                <TouchableOpacity style={styles.optionCard} onPress={handleUpload} disabled={loading}>
                  <IconSymbol name="arrow.up.doc.fill" size={24} color="#f59e0b" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>Upload from Computer</Text>
                    <Text style={styles.optionSub}>Pick a PDF, DOCX, or text file</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color="#4a4a4a" />
                </TouchableOpacity>
              </ScrollView>
            )}

            {step === 'list' && (
              <View>
                <View style={styles.listHeader}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => { setStep('options'); setSources([]); }}>
                    <IconSymbol name="chevron.left" size={18} color="#10b981" />
                  </TouchableOpacity>
                  <Text style={styles.listTitle}>Select Source</Text>
                </View>

                {loading ? (
                  <View style={styles.loadingState}>
                    <ActivityIndicator size="large" color="#10b981" />
                    <Text style={styles.loadingText}>Loading...</Text>
                  </View>
                ) : sources.length === 0 ? (
                  <View style={styles.emptyState}>
                    <IconSymbol name="doc.text.fill" size={36} color="#262626" />
                    <Text style={styles.emptyTitle}>No sources found</Text>
                  </View>
                ) : (
                  <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
                    {sources.map((source) => (
                      <TouchableOpacity key={source.id} style={styles.sourceCard} onPress={() => handleSelectSource(source)}>
                        <View style={styles.sourceHeader}>
                          <IconSymbol name="doc.text.fill" size={16} color="#10b981" />
                          <Text style={styles.sourceTitle} numberOfLines={1}>{source.title}</Text>
                          <Text style={styles.sourceMeta}>{source.meta}</Text>
                        </View>
                        <Text style={styles.sourcePreview} numberOfLines={2}>
                          {source.content.substring(0, 120) || 'No preview available'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </View>
            )}
          </View>
        </View>
      </Modal>

      {selectedSource && (
        <NotesSummaryGenerator
          visible={showSummary}
          onClose={() => { setShowSummary(false); setSelectedSource(null); }}
          sourceId={selectedSource.id}
          sourceTitle={selectedSource.title}
          sourceContent={selectedSource.content}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0,
    padding: 20, paddingBottom: 40, maxHeight: '80%',
  },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  title: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  subtitle: { fontSize: 11, color: '#4b5563', marginTop: 2 },
  optionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616',
    padding: 16, marginBottom: 10,
  },
  optionTitle: { color: '#ffffff', fontSize: 15, fontWeight: '700', marginBottom: 2 },
  optionSub: { color: '#6b7280', fontSize: 12 },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  backBtn: {
    width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)',
    backgroundColor: 'rgba(16,185,129,0.06)', alignItems: 'center', justifyContent: 'center',
  },
  listTitle: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  loadingState: { alignItems: 'center', paddingVertical: 48, gap: 12 },
  loadingText: { color: '#6b7280', fontSize: 13 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
  sourceCard: {
    backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616',
    padding: 14, marginBottom: 10,
  },
  sourceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  sourceTitle: { flex: 1, color: '#ffffff', fontSize: 14, fontWeight: '700' },
  sourceMeta: { color: '#4a4a4a', fontSize: 11, fontWeight: '600' },
  sourcePreview: { color: '#6b7280', fontSize: 11, lineHeight: 16 },
});
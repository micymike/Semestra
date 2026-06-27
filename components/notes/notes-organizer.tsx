import { useAuth } from '@/contexts/auth-context';
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BookmarkTagManager, CardView, MockExamGenerator } from './premium-notes-features';

interface SectionProps {
  subscriptionTier: string;
  isGuest: boolean;
}

const FOLDERS = ['General', 'Lecture Notes', 'Revision', 'Assignments', 'Past Papers', 'Reference'];
const LABELS = ['Study', 'Important', 'Review Later', 'Archived'];
const UPLOAD_TYPES = ['pdf', 'docx', 'image', 'audio', 'text'] as const;

function FadeIn({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 400, delay, useNativeDriver: true }).start();
  }, []);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

export function NotesOrganizer({ subscriptionTier, isGuest }: SectionProps) {
  const { user } = useAuth();
  const [notes, setNotes] = useState<OrganizedNote[]>([]);
  const [filteredNotes, setFilteredNotes] = useState<OrganizedNote[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFolder, setActiveFolder] = useState('All');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [folder, setFolder] = useState('General');
  const [label, setLabel] = useState('Study');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extractionProgress, setExtractionProgress] = useState('');

  const isCloud = subscriptionTier === 'go' || subscriptionTier === 'premium';
  const isPremium = subscriptionTier === 'premium';
  const [showCardView, setShowCardView] = useState(false);
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [showBookmarkTagManager, setShowBookmarkTagManager] = useState(false);
  const [showMockExam, setShowMockExam] = useState(false);

  useEffect(() => {
    loadNotes();
  }, []);

  useEffect(() => {
    let result = notes;
    if (activeFolder !== 'All') {
      result = result.filter((n) => n.folder === activeFolder);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    setFilteredNotes(result);
  }, [notes, activeFolder, searchQuery]);

  const loadNotes = async () => {
    const localNotes = await NoteOrganizerService.getLocalNotes();
    setNotes(localNotes);
    setFilteredNotes(localNotes);
  };

  const handleCreateTextNote = async () => {
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    try {
      const note = NoteOrganizerService.organizeFromText({
        title: title.trim(),
        body: body.trim(),
        folder: folder,
        label: label,
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
        source: isCloud ? 'cloud' : 'device',
        uploadType: 'text',
      });
      const next = await NoteOrganizerService.saveLocalNote(note);
      setNotes(next);
      setTitle('');
      setBody('');
      setTags('');
      setShowCreateModal(false);

      if (isCloud && user?.id) {
        try {
          await supabase.from('organized_notes').insert({
            id: note.id,
            user_id: user.id,
            title: note.title,
            body: note.body,
            folder: note.folder,
            tags: note.tags,
            label: note.label,
            source: 'cloud',
            upload_type: 'text',
            created_at: note.uploadedAt,
          });
        } catch (e) {
          console.error('[NotesOrganizer] Cloud sync failed:', e);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  /**
   * Extract text from a document via the backend extraction service
   */
  const extractDocumentContent = async (fileUri: string, fileName: string, mimeType: string): Promise<string> => {
    try {
      setExtractionProgress('Extracting text from document...');

      const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:3001';
      const extractUrl = `${backendUrl}/file-extraction/extract-text`;

      const formData = new FormData();
      formData.append('file', {
        uri: fileUri,
        name: fileName,
        type: mimeType,
      } as any);

      const response = await fetch(extractUrl, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn('[NotesOrganizer] Extraction failed:', response.status, errorText);
        return '';
      }

      const result = await response.json();
      const extractedText = result.data?.extractedText?.trim();

      if (extractedText && extractedText.length > 100) {
        setExtractionProgress(`Extracted ${extractedText.length} characters`);
        console.log('[NotesOrganizer] Successfully extracted', extractedText.length, 'chars from', fileName);
        return extractedText;
      }

      return '';
    } catch (error) {
      console.warn('[NotesOrganizer] Extraction error:', error);
      setExtractionProgress('');
      return '';
    }
  };

  const handleUploadFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;

      setUploading(true);
      const asset = result.assets[0];

      // Try to extract actual text content from the document
      let documentBody = `[File: ${asset.name}]\nType: ${asset.mimeType || 'unknown'}\nSize: ${(asset.size || 0) / 1024}KB`;

      const isExtractableDoc = asset.mimeType?.includes('pdf') || 
        asset.mimeType?.includes('openxmlformats') ||
        asset.mimeType?.includes('document');

      if (isExtractableDoc && asset.uri) {
        const extractedText = await extractDocumentContent(asset.uri, asset.name || 'document', asset.mimeType || 'application/pdf');
        if (extractedText) {
          documentBody = extractedText;
        }
      }

      const note = NoteOrganizerService.organizeFromText({
        title: asset.name || 'Uploaded File',
        body: documentBody,
        folder: folder,
        label: 'Study',
        tags: ['uploaded', asset.mimeType?.split('/')[0] || 'file'].filter(Boolean),
        source: 'device',
        uploadType: asset.mimeType?.includes('pdf') ? 'pdf' : asset.mimeType?.includes('image') ? 'image' : 'text',
      });
      const next = await NoteOrganizerService.saveLocalNote(note);
      setNotes(next);
      setExtractionProgress('');
      Alert.alert('Uploaded', `"${asset.name}" saved to your notes.`);
    } catch (e) {
      console.error('[NotesOrganizer] Upload failed:', e);
      Alert.alert('Error', 'Failed to upload file.');
    } finally {
      setUploading(false);
      setExtractionProgress('');
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const next = await NoteOrganizerService.deleteLocalNote(noteId);
    setNotes(next);
    if (isCloud && user?.id) {
      try {
        await supabase.from('organized_notes').delete().eq('id', noteId).eq('user_id', user.id);
      } catch (e) {
        console.error('[NotesOrganizer] Cloud delete failed:', e);
      }
    }
  };

  const folderCounts: Record<string, number> = {};
  notes.forEach((n) => {
    folderCounts[n.folder] = (folderCounts[n.folder] || 0) + 1;
  });

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerTitle}>Notes Organizer</Text>
          <Text style={styles.headerSub}>
            {isCloud ? 'Cloud-ready file imports •' : 'Device-only file imports •'} {notes.length} files
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.uploadBtn} onPress={handleUploadFile} disabled={uploading}>
            <Text style={styles.uploadBtnText}>{uploading ? (extractionProgress ? '📄' : '...') : '📁'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.addBtn} onPress={handleUploadFile} disabled={uploading}>
            <Text style={styles.addBtnText}>⇪</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Extraction progress */}
      {uploading && extractionProgress ? (
        <View style={styles.extractionBanner}>
          <ActivityIndicator size="small" color="#10b981" />
          <Text style={styles.extractionText}>{extractionProgress}</Text>
        </View>
      ) : null}

      {/* Search */}
      <View style={styles.searchRow}>
        <Text style={{ color: '#4a4a4a', fontSize: 14 }}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Search notes..."
          placeholderTextColor="#4a4a4a"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Text style={{ color: '#6a6a6a', fontSize: 16 }}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Folder tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderScroll}>
        <View style={styles.folderRow}>
          {['All', ...FOLDERS].map((f) => {
            const count = f === 'All' ? notes.length : folderCounts[f] || 0;
            const active = activeFolder === f;
            return (
              <TouchableOpacity
                key={f}
                style={[styles.folderChip, active && styles.folderChipActive]}
                onPress={() => setActiveFolder(f)}
              >
                <Text style={[styles.folderChipText, active && styles.folderChipTextActive]}>{f}</Text>
                <Text style={[styles.folderChipCount, active && styles.folderChipCountActive]}>{count}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Premium toolbar */}
      {isPremium && (
        <View style={styles.premiumToolbar}>
          <TouchableOpacity
            style={[styles.premiumToolBtn, selectionMode && styles.premiumToolBtnActive]}
            onPress={() => setSelectionMode(!selectionMode)}
          >
            <Text style={styles.premiumToolIcon}>📌</Text>
            <Text style={styles.premiumToolText}>{selectionMode ? 'Done' : 'Select'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.premiumToolBtn}
            onPress={() => setShowCardView(!showCardView)}
          >
            <Text style={styles.premiumToolIcon}>{showCardView ? '📋' : '📇'}</Text>
            <Text style={styles.premiumToolText}>{showCardView ? 'List' : 'Cards'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.premiumToolBtn, (!selectionMode || selectedNotes.length === 0) && { opacity: 0.4 }]}
            disabled={!selectionMode || selectedNotes.length === 0}
            onPress={() => setShowBookmarkTagManager(true)}
          >
            <Text style={styles.premiumToolIcon}>🏷️</Text>
            <Text style={styles.premiumToolText}>Tag</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.premiumToolBtn, (!selectionMode || selectedNotes.length === 0) && { opacity: 0.4 }]}
            disabled={!selectionMode || selectedNotes.length === 0}
            onPress={() => setShowMockExam(true)}
          >
            <Text style={styles.premiumToolIcon}>📝</Text>
            <Text style={styles.premiumToolText}>Exam</Text>
          </TouchableOpacity>
        </View>
      )}

      {!isPremium && subscriptionTier !== 'free' && (
        <View style={styles.upgradeBanner}>
          <Text style={styles.upgradeBannerIcon}>⭐</Text>
          <Text style={styles.upgradeBannerText}>
            Premium: bookmark tags, card view, and mock exam generator
          </Text>
        </View>
      )}

      {/* Card View vs List View */}
      {showCardView && isPremium ? (
        <ScrollView style={styles.notesList} showsVerticalScrollIndicator={false}>
          <CardView notes={filteredNotes} onNotePress={(note) => {}} />
        </ScrollView>
      ) : (
        <ScrollView style={styles.notesList} showsVerticalScrollIndicator={false}>
          {filteredNotes.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📝</Text>
              <Text style={styles.emptyTitle}>No files imported yet</Text>
              <Text style={styles.emptySub}>Import a PDF or DOCX from your device to start organizing study material</Text>
              <TouchableOpacity style={styles.emptyBtn} onPress={handleUploadFile}>
                <Text style={styles.emptyBtnText}>Import a study file</Text>
              </TouchableOpacity>
            </View>
          ) : (
            filteredNotes.map((note) => (
              <FadeIn key={note.id}>
                <View style={styles.noteCard}>
                {selectionMode && (
                  <TouchableOpacity
                    style={styles.selectionCheck}
                    onPress={() => {
                      setSelectedNotes((prev) =>
                        prev.includes(note.id) ? prev.filter((id) => id !== note.id) : [...prev, note.id]
                      );
                    }}
                  >
                    <View style={[styles.checkCircle, selectedNotes.includes(note.id) && styles.checkCircleActive]}>
                      {selectedNotes.includes(note.id) && <Text style={{ color: '#000', fontSize: 10, fontWeight: '800' }}>✓</Text>}
                    </View>
                  </TouchableOpacity>
                )}
                <View style={styles.noteTop}>
                  <View style={styles.noteFolder}>
                    <Text style={styles.noteFolderText}>{note.folder}</Text>
                    <View style={[styles.sourceDot, { backgroundColor: note.source === 'cloud' ? '#10b981' : '#6b7280' }]} />
                  </View>
                  <TouchableOpacity onPress={() => handleDeleteNote(note.id)}>
                    <Text style={{ color: '#4a4a4a', fontSize: 14 }}>✕</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.noteTitle}>{note.title}</Text>
                <Text style={styles.noteBody} numberOfLines={3}>
                  {note.body}
                </Text>
                {note.tags.length > 0 && (
                  <View style={styles.noteTags}>
                    {note.tags.slice(0, 4).map((tag) => (
                      <View key={tag} style={styles.tag}>
                        <Text style={styles.tagText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <Text style={styles.noteMeta}>
                  {note.label} • {new Date(note.uploadedAt).toLocaleDateString()}
                </Text>
              </View>
            </FadeIn>
          ))
        )}
      </ScrollView>
      )}

      {/* Import Files Modal */}
      {/* Premium Modals */}
      {showBookmarkTagManager && (
        <BookmarkTagManager
          visible={showBookmarkTagManager}
          onClose={() => { setShowBookmarkTagManager(false); setSelectionMode(false); setSelectedNotes([]); }}
          selectedNoteIds={selectedNotes}
          onTagApplied={() => { loadNotes(); }}
        />
      )}
      {showMockExam && (
        <MockExamGenerator
          visible={showMockExam}
          onClose={() => { setShowMockExam(false); setSelectionMode(false); setSelectedNotes([]); }}
          notes={filteredNotes.filter((n) => selectedNotes.includes(n.id))}
        />
      )}

      <Modal transparent visible={showCreateModal} animationType="slide" onRequestClose={() => setShowCreateModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Import Files</Text>
            <Text style={styles.emptySub}>Use the folder button to pick PDFs, DOCX, or images from your device.</Text>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreateModal(false)}>
                <Text style={styles.cancelBtnText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={() => {
                  setShowCreateModal(false);
                  handleUploadFile();
                }}
              >
                <Text style={styles.saveBtnText}>{uploading ? 'Uploading...' : 'Pick File'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  headerSub: { fontSize: 11, color: '#4a4a4a', marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 8 },
  uploadBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1e1e1e', alignItems: 'center', justifyContent: 'center' },
  addBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(16,185,129,0.15)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)', alignItems: 'center', justifyContent: 'center' },
  addBtnText: { color: '#10b981', fontSize: 22, fontWeight: '300', marginTop: -2 },
  uploadBtnText: { fontSize: 18 },
  extractionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0a1a12',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1c2e27',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  extractionText: {
    color: '#10b981',
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0a0a0a', borderRadius: 12, borderWidth: 1, borderColor: '#1e1e1e', paddingHorizontal: 12, marginBottom: 12, gap: 8 },
  searchInput: { flex: 1, paddingVertical: 11, color: '#ffffff', fontSize: 13 },
  folderScroll: { marginBottom: 14, marginHorizontal: -20, paddingHorizontal: 20 },
  folderRow: { flexDirection: 'row', gap: 8 },
  folderChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: '#1e1e1e', backgroundColor: '#0a0a0a' },
  folderChipActive: { backgroundColor: 'rgba(16,185,129,0.12)', borderColor: 'rgba(16,185,129,0.35)' },
  folderChipText: { color: '#7a7a7a', fontSize: 11, fontWeight: '700' },
  folderChipTextActive: { color: '#10b981' },
  folderChipCount: { color: '#4a4a4a', fontSize: 10, fontWeight: '600' },
  folderChipCountActive: { color: '#10b981' },
  notesList: { flex: 1, marginBottom: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
  emptySub: { fontSize: 12, color: '#4a4a4a', textAlign: 'center' },
  emptyBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  emptyBtnText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  noteCard: { backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616', padding: 14, marginBottom: 10 },
  noteTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  noteFolder: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteFolderText: { color: '#10b981', fontSize: 10, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  sourceDot: { width: 6, height: 6, borderRadius: 3 },
  noteTitle: { color: '#ffffff', fontSize: 15, fontWeight: '700', marginBottom: 6 },
  noteBody: { color: '#9ca3af', fontSize: 12, lineHeight: 17, marginBottom: 10 },
  noteTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 },
  tag: { backgroundColor: 'rgba(16,185,129,0.1)', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  tagText: { color: '#10b981', fontSize: 9, fontWeight: '600' },
  noteMeta: { color: '#4a4a4a', fontSize: 10 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0, padding: 24, paddingBottom: 40, maxHeight: '85%' },
  modalHandle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 16 },
  modalInput: { backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#ffffff', marginBottom: 12 },
  modalBodyInput: { minHeight: 100, textAlignVertical: 'top' },
  modalRow: { marginBottom: 16 },
  modalPicker: { gap: 8 },
  pickerLabel: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 1, marginBottom: 4 },
  pickerChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#1e1e1e', backgroundColor: '#080808', marginRight: 6 },
  pickerChipActive: { borderColor: 'rgba(16,185,129,0.4)', backgroundColor: 'rgba(16,185,129,0.1)' },
  pickerChipText: { color: '#7a7a7a', fontSize: 11, fontWeight: '600' },
  pickerChipTextActive: { color: '#10b981' },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: '#111111', alignItems: 'center', borderWidth: 1, borderColor: '#1f1f1f' },
  cancelBtnText: { color: '#7a7a7a', fontSize: 13, fontWeight: '700' },
  saveBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center' },
  saveBtnText: { color: '#04130d', fontSize: 13, fontWeight: '900' },
  premiumToolbar: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  premiumToolBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1a1a1a' },
  premiumToolBtnActive: { borderColor: 'rgba(16,185,129,0.3)', backgroundColor: 'rgba(16,185,129,0.06)' },
  premiumToolIcon: { fontSize: 12 },
  premiumToolText: { color: '#6b7280', fontSize: 10, fontWeight: '700' },
  upgradeBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.04)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.12)', marginBottom: 12 },
  upgradeBannerIcon: { fontSize: 12 },
  upgradeBannerText: { color: '#6b7280', fontSize: 11, fontWeight: '500', flex: 1 },
  selectionCheck: { marginBottom: 8 },
  checkCircle: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#3a3a3a', alignItems: 'center', justifyContent: 'center' },
  checkCircleActive: { borderColor: '#10b981', backgroundColor: '#10b981' },
});
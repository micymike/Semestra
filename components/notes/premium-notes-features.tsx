import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service';
import { storage } from '@/lib/storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const BOOKMARK_TAGS_KEY = '@semestra_bookmark_tags';
const CARD_VIEW_SETTINGS_KEY = '@semestra_card_view_settings';

interface BookmarkTag {
  id: string;
  name: string;
  color: string;
}

const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#84cc16'];

export function BookmarkTagManager({
  visible,
  onClose,
  selectedNoteIds,
  onTagApplied,
}: {
  visible: boolean;
  onClose: () => void;
  selectedNoteIds: string[];
  onTagApplied: () => void;
}) {
  const [tags, setTags] = useState<BookmarkTag[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(COLORS[0]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    loadTags();
  }, []);

  const loadTags = async () => {
    const stored = await storage.getRawData<BookmarkTag[]>(BOOKMARK_TAGS_KEY);
    setTags(stored || []);
  };

  const saveTags = async (next: BookmarkTag[]) => {
    await storage.saveRawData(BOOKMARK_TAGS_KEY, next);
    setTags(next);
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim()) return;
    const tag: BookmarkTag = {
      id: `tag-${Date.now()}`,
      name: newTagName.trim(),
      color: newTagColor,
    };
    await saveTags([...tags, tag]);
    setNewTagName('');
    setCreating(false);
  };

  const handleDeleteTag = async (tagId: string) => {
    await saveTags(tags.filter((t) => t.id !== tagId));
  };

  const handleApplyTag = async (tagId: string) => {
    const tag = tags.find((t) => t.id === tagId);
    if (!tag) return;
    const notes = await NoteOrganizerService.getLocalNotes();
    for (const noteId of selectedNoteIds) {
      const note = notes.find((n) => n.id === noteId);
      if (note) {
        if (!note.tags.includes(tag.name)) {
          note.tags.push(tag.name);
          await NoteOrganizerService.saveLocalNote(note);
        }
      }
    }
    onTagApplied();
    onClose();
  };

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.handle} />
          <Text style={styles.title}>Bookmark Tags</Text>
          <Text style={styles.subtitle}>
            Apply tags to {selectedNoteIds.length} note{selectedNoteIds.length !== 1 ? 's' : ''}
          </Text>

          {/* Existing Tags */}
          <ScrollView style={styles.tagList} showsVerticalScrollIndicator={false}>
            {tags.map((tag) => (
              <View key={tag.id} style={styles.tagRow}>
                <TouchableOpacity
                  style={[styles.tagChip, { borderLeftColor: tag.color, borderLeftWidth: 3 }]}
                  onPress={() => handleApplyTag(tag.id)}
                >
                  <Text style={styles.tagChipText}>{tag.name}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteTag(tag.id)}>
                  <Text style={{ color: '#4a4a4a', fontSize: 14 }}>✕</Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>

          {/* Create new tag */}
          {creating ? (
            <View style={styles.createArea}>
              <TextInput
                style={styles.input}
                placeholder="Tag name"
                placeholderTextColor="#4a4a4a"
                value={newTagName}
                onChangeText={setNewTagName}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {COLORS.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.colorDot, { backgroundColor: c }, newTagColor === c && styles.colorDotActive]}
                    onPress={() => setNewTagColor(c)}
                  />
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setCreating(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.createBtn} onPress={handleCreateTag}>
                  <Text style={styles.createBtnText}>Create Tag</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity style={styles.newTagBtn} onPress={() => setCreating(true)}>
              <Text style={styles.newTagBtnText}>+ New Tag</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ─── Card View for Notes ─────────────────────────────────────────────────────

export function CardView({
  notes,
  onNotePress,
}: {
  notes: OrganizedNote[];
  onNotePress?: (note: OrganizedNote) => void;
}) {
  return (
    <View style={cv.container}>
      <Text style={cv.label}>CARD VIEW</Text>
      <View style={cv.grid}>
        {notes.map((note) => (
          <TouchableOpacity
            key={note.id}
            style={cv.card}
            onPress={() => onNotePress?.(note)}
            activeOpacity={0.8}
          >
            <View style={[cv.cardColor, { backgroundColor: note.folder === 'General' ? '#10b981' : note.folder === 'Lecture Notes' ? '#3b82f6' : note.folder === 'Revision' ? '#8b5cf6' : note.folder === 'Assignments' ? '#f59e0b' : note.folder === 'Past Papers' ? '#ef4444' : '#6b7280' }]} />
            <Text style={cv.cardFolder}>{note.folder}</Text>
            <Text style={cv.cardTitle} numberOfLines={2}>{note.title}</Text>
            <Text style={cv.cardBody} numberOfLines={3}>{note.body}</Text>
            {note.tags.length > 0 && (
              <View style={cv.cardTags}>
                {note.tags.slice(0, 2).map((t) => (
                  <View key={t} style={cv.tag}>
                    <Text style={cv.tagText}>{t}</Text>
                  </View>
                ))}
              </View>
            )}
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

// ─── Mock Exam Generator ─────────────────────────────────────────────────────

export function MockExamGenerator({
  visible,
  onClose,
  notes,
}: {
  visible: boolean;
  onClose: () => void;
  notes: OrganizedNote[];
}) {
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [duration, setDuration] = useState('60');
  const [examTitle, setExamTitle] = useState('');

  const handleGenerate = async () => {
    if (!examTitle.trim() || selectedNotes.length === 0) return;
    const selectedContent = notes
      .filter((n) => selectedNotes.includes(n.id))
      .map((n) => `${n.title}:\n${n.body}`)
      .join('\n\n---\n\n');

    // Navigate to quiz studio with the content
    onClose();
  };

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.handle} />
          <Text style={styles.title}>Mock Exam Generator</Text>
          <Text style={styles.subtitle}>Select notes to generate a comprehensive mock exam</Text>

          <TextInput
            style={styles.input}
            placeholder="Exam title (e.g., Midterm Mock)"
            placeholderTextColor="#4a4a4a"
            value={examTitle}
            onChangeText={setExamTitle}
          />

          <TextInput
            style={styles.input}
            placeholder="Duration in minutes"
            placeholderTextColor="#4a4a4a"
            value={duration}
            onChangeText={setDuration}
            keyboardType="numeric"
          />

          <Text style={styles.sectionLabel}>Select notes to include:</Text>
          <ScrollView style={{ maxHeight: 200, marginBottom: 16 }}>
            {notes.map((note) => {
              const selected = selectedNotes.includes(note.id);
              return (
                <TouchableOpacity
                  key={note.id}
                  style={[styles.noteRow, selected && styles.noteRowSelected]}
                  onPress={() => {
                    setSelectedNotes((prev) =>
                      prev.includes(note.id)
                        ? prev.filter((id) => id !== note.id)
                        : [...prev, note.id]
                    );
                  }}
                >
                  <View style={[styles.checkbox, selected && styles.checkboxActive]}>
                    {selected && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.noteRowTitle}>{note.title}</Text>
                    <Text style={styles.noteRowMeta}>{note.folder}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            style={[styles.generateBtn, (selectedNotes.length === 0 || !examTitle.trim()) && { opacity: 0.4 }]}
            disabled={selectedNotes.length === 0 || !examTitle.trim()}
            onPress={handleGenerate}
          >
            <Text style={styles.generateBtnText}>
              Generate Mock Exam ({selectedNotes.length} notes)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: '#1b1b1b', borderBottomWidth: 0, padding: 24, paddingBottom: 40, maxHeight: '85%' },
  handle: { width: 36, height: 4, backgroundColor: '#1e1e1e', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  title: { fontSize: 20, fontWeight: '800', color: '#ffffff', marginBottom: 4 },
  subtitle: { fontSize: 12, color: '#6b7280', marginBottom: 16 },
  tagList: { maxHeight: 160, marginBottom: 12, gap: 8 },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  tagChip: { flex: 1, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#080808', borderWidth: 1, borderColor: '#1a1a1a' },
  tagChipText: { color: '#e5e7eb', fontSize: 13, fontWeight: '600' },
  createArea: { marginBottom: 12 },
  input: { backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#ffffff', marginBottom: 12 },
  colorDot: { width: 28, height: 28, borderRadius: 14, marginRight: 8, borderWidth: 2, borderColor: 'transparent' },
  colorDotActive: { borderColor: '#ffffff' },
  newTagBtn: { paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: '#1e1e1e', backgroundColor: '#080808', alignItems: 'center', marginBottom: 12 },
  newTagBtnText: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: '#111111', alignItems: 'center', borderWidth: 1, borderColor: '#1f1f1f' },
  cancelBtnText: { color: '#6b7280', fontSize: 12, fontWeight: '600' },
  createBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)', alignItems: 'center' },
  createBtnText: { color: '#10b981', fontSize: 12, fontWeight: '700' },
  closeBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f', alignItems: 'center', marginTop: 8 },
  closeBtnText: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  sectionLabel: { color: '#10b981', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 8 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#111111' },
  noteRowSelected: { backgroundColor: 'rgba(16,185,129,0.05)' },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#3a3a3a', alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { borderColor: '#10b981', backgroundColor: '#10b981' },
  checkmark: { color: '#000000', fontSize: 12, fontWeight: '800' },
  noteRowTitle: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  noteRowMeta: { color: '#4a4a4a', fontSize: 11, marginTop: 2 },
  generateBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', marginBottom: 8 },
  generateBtnText: { color: '#04130d', fontSize: 13, fontWeight: '900' },
});

const cv = StyleSheet.create({
  container: { marginBottom: 16 },
  label: { color: '#4b5563', fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '48%', backgroundColor: '#080808', borderRadius: 14, borderWidth: 1, borderColor: '#161616', padding: 12, overflow: 'hidden' },
  cardColor: { height: 3, borderRadius: 2, marginBottom: 8, marginHorizontal: -12, marginTop: -12 },
  cardFolder: { color: '#10b981', fontSize: 9, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 4 },
  cardTitle: { color: '#ffffff', fontSize: 13, fontWeight: '700', marginBottom: 4, lineHeight: 17 },
  cardBody: { color: '#6b7280', fontSize: 11, lineHeight: 15, marginBottom: 8 },
  cardTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { backgroundColor: 'rgba(16,185,129,0.1)', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  tagText: { color: '#10b981', fontSize: 8, fontWeight: '600' },
});

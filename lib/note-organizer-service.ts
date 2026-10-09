import { storage } from './storage';
import { supabase } from './supabase-client';

export type NoteStorageMode = 'local' | 'cloud';

export interface OrganizedNote {
  id: string;
  title: string;
  body: string;
  folder: string;
  tags: string[];
  label: string;
  uploadedAt: string;
  source: 'device' | 'cloud';
  unitId?: string | null;
  classId?: string | null;
  uploadType?: 'pdf' | 'docx' | 'image' | 'audio' | 'text';
  fileId?: string | null;
  fileUrl?: string | null;
}

const LOCAL_NOTES_KEY = '@semestra_local_notes';

export const NoteOrganizerService = {
  getMode(): NoteStorageMode {
    return 'local';
  },

  async getLocalNotes(): Promise<OrganizedNote[]> {
    return (await storage.getRawData<OrganizedNote[]>(LOCAL_NOTES_KEY)) ?? [];
  },

  async saveLocalNote(note: OrganizedNote): Promise<OrganizedNote[]> {
    const current = await this.getLocalNotes();
    const next = [note, ...current.filter((item) => item.id !== note.id)];
    await storage.saveRawData(LOCAL_NOTES_KEY, next);
    return next;
  },

  async deleteLocalNote(noteId: string): Promise<OrganizedNote[]> {
    const current = await this.getLocalNotes();
    const next = current.filter((item) => item.id !== noteId);
    await storage.saveRawData(LOCAL_NOTES_KEY, next);
    return next;
  },

  /** Replace the whole local note list in one write (used by desktop sync). */
  async replaceLocalNotes(notes: OrganizedNote[]): Promise<OrganizedNote[]> {
    await storage.saveRawData(LOCAL_NOTES_KEY, notes);
    return notes;
  },

  /** Push a single note to Supabase (cloud sync). */
  async syncNoteToCloud(note: OrganizedNote, userId: string): Promise<void> {
    try {
      await supabase.from('organized_notes').upsert({
        id: note.id,
        user_id: userId,
        title: note.title,
        body: note.body,
        folder: note.folder,
        tags: note.tags,
        label: note.label,
        uploaded_at: note.uploadedAt,
        source: note.source,
        unit_id: note.unitId ?? null,
        class_id: note.classId ?? null,
        upload_type: note.uploadType ?? 'text',
        file_id: note.fileId ?? null,
        file_url: note.fileUrl ?? null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'id' });
    } catch (e) {
      console.warn('[NoteOrganizer] Cloud sync failed:', e);
    }
  },

  /** Delete a note from Supabase. */
  async deleteNoteFromCloud(noteId: string): Promise<void> {
    try {
      await supabase.from('organized_notes').delete().eq('id', noteId);
    } catch (e) {
      console.warn('[NoteOrganizer] Cloud delete failed:', e);
    }
  },

  /** Pull all notes from Supabase and merge with local (cloud wins on conflict). */
  async pullFromCloud(userId: string): Promise<OrganizedNote[]> {
    try {
      const { data, error } = await supabase
        .from('organized_notes')
        .select('*')
        .eq('user_id', userId)
        .order('uploaded_at', { ascending: false });

      if (error || !data) return await this.getLocalNotes();

      const cloudNotes: OrganizedNote[] = data.map((row: any) => ({
        id: row.id,
        title: row.title,
        body: row.body || '',
        folder: row.folder || 'General',
        tags: row.tags || [],
        label: row.label || 'Study',
        uploadedAt: row.uploaded_at || row.created_at,
        source: row.source || 'cloud',
        unitId: row.unit_id ?? null,
        classId: row.class_id ?? null,
        uploadType: row.upload_type ?? 'text',
        fileId: row.file_id ?? null,
        fileUrl: row.file_url ?? null,
      }));

      const localNotes = await this.getLocalNotes();
      const localIds = new Set(localNotes.map(n => n.id));
      const merged = [...cloudNotes, ...localNotes.filter(n => !localIds.has(n.id) || cloudNotes.some(c => c.id === n.id))];
      const seen = new Set<string>();
      const deduped = merged.filter(n => {
        if (seen.has(n.id)) return false;
        seen.add(n.id);
        return true;
      });

      await storage.saveRawData(LOCAL_NOTES_KEY, deduped);
      return deduped;
    } catch (e) {
      console.warn('[NoteOrganizer] Cloud pull failed:', e);
      return await this.getLocalNotes();
    }
  },

  organizeFromText(input: {
    title: string;
    body: string;
    tags?: string[];
    folder?: string;
    label?: string;
    unitId?: string | null;
    classId?: string | null;
    uploadType?: OrganizedNote['uploadType'];
    source?: OrganizedNote['source'];
  }): OrganizedNote {
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: input.title.trim(),
      body: input.body.trim(),
      folder: input.folder?.trim() || 'General',
      tags: Array.from(new Set((input.tags || []).map((tag) => tag.trim()).filter(Boolean))),
      label: input.label?.trim() || 'Study',
      uploadedAt: new Date().toISOString(),
      source: input.source || 'device',
      unitId: input.unitId ?? null,
      classId: input.classId ?? null,
      uploadType: input.uploadType || 'text',
    };
  },
};

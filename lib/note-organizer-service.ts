import { storage } from './storage';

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

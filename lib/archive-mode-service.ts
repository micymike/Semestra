import { storage } from "./storage";

export type ArchiveMode = {
  periodId: string;
  periodName: string;
  classId: string;
  enteredAt: string;
};

const ARCHIVE_MODE_KEY = "@semestra_archive_mode";

export const ArchiveModeService = {
  async enter(mode: Omit<ArchiveMode, "enteredAt">): Promise<void> {
    await storage.saveData<ArchiveMode>(ARCHIVE_MODE_KEY, {
      ...mode,
      enteredAt: new Date().toISOString(),
    });
  },

  async get(): Promise<ArchiveMode | null> {
    return storage.getData<ArchiveMode>(ARCHIVE_MODE_KEY);
  },

  async exit(): Promise<void> {
    await storage.saveData(ARCHIVE_MODE_KEY, null);
  },
};

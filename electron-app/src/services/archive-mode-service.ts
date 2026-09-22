// ═══════════════════════════════════════════════════════════════════════════
// Archive Mode Service — Desktop (localStorage wrapper)
// Mirrors lib/archive-mode-service.ts from mobile
// ═══════════════════════════════════════════════════════════════════════════

export type ArchiveMode = {
  periodId: string
  periodName: string
  classId: string
  enteredAt: string
}

const ARCHIVE_MODE_KEY = 'semestra_archive_mode'

export const ArchiveModeService = {
  async enter(mode: Omit<ArchiveMode, 'enteredAt'>): Promise<void> {
    const data: ArchiveMode = { ...mode, enteredAt: new Date().toISOString() }
    localStorage.setItem(ARCHIVE_MODE_KEY, JSON.stringify(data))
  },

  async get(): Promise<ArchiveMode | null> {
    try {
      const raw = localStorage.getItem(ARCHIVE_MODE_KEY)
      if (!raw) return null
      return JSON.parse(raw) as ArchiveMode
    } catch {
      return null
    }
  },

  async exit(): Promise<void> {
    localStorage.removeItem(ARCHIVE_MODE_KEY)
  },
}

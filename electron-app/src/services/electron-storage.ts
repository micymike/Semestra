const STORAGE_KEYS = {
  SELECTED_COURSE: '@semestra_selected_course',
  AUTH_SESSION: '@semestra_auth_session',
  THEME: '@semestra_theme',
  AI_PERSONA: '@semestra_ai_persona',
  AI_MEMORY_IMPORT: '@semestra_ai_memory_import',
  CACHE_PREFIX: '@cache_',
}

const storage = {
  async getData<T>(key: string): Promise<T | null> {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : null
    } catch { return null }
  },

  async saveData<T>(key: string, data: T): Promise<void> {
    try { localStorage.setItem(key, JSON.stringify(data)) } catch (e) { console.error('[Storage] save error:', e) }
  },

  async removeData(key: string): Promise<void> {
    try { localStorage.removeItem(key) } catch (e) { console.error('[Storage] remove error:', e) }
  },

  async getSelectedCourse<T = any>(): Promise<T | null> {
    return storage.getData<T>(STORAGE_KEYS.SELECTED_COURSE)
  },

  async setSelectedCourse<T>(course: T): Promise<void> {
    return storage.saveData(STORAGE_KEYS.SELECTED_COURSE, course)
  },

  async getAIPersona(): Promise<string> {
    return (await storage.getData<string>(STORAGE_KEYS.AI_PERSONA)) || ''
  },

  async setAIPersona(persona: string): Promise<void> {
    return storage.saveData(STORAGE_KEYS.AI_PERSONA, persona)
  },

  async getAIMemoryImport(): Promise<string> {
    return (await storage.getData<string>(STORAGE_KEYS.AI_MEMORY_IMPORT)) || ''
  },

  async setAIMemoryImport(memory: string): Promise<void> {
    return storage.saveData(STORAGE_KEYS.AI_MEMORY_IMPORT, memory)
  },

  async clearCache(): Promise<void> {
    try {
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && (k.startsWith(STORAGE_KEYS.CACHE_PREFIX) || k.startsWith('@semestra_'))) keys.push(k)
      }
      keys.forEach(k => localStorage.removeItem(k))
    } catch (e) { console.error('[Storage] clearCache error:', e) }
  },

  async clearAll(): Promise<void> {
    try { localStorage.clear() } catch (e) { console.error('[Storage] clearAll error:', e) }
  },
}

export { storage as windowsStorage }
export default storage

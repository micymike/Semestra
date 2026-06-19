const prefix = '@semestra_'

function key(k: string) { return k.startsWith(prefix) ? k : prefix + k }

const AsyncStorage = {
  getItem: async (k: string): Promise<string | null> => {
    try { return localStorage.getItem(key(k)) } catch { return null }
  },
  setItem: async (k: string, v: string): Promise<void> => {
    try { localStorage.setItem(key(k), v) } catch (e) { console.error('[AsyncStorage] setItem error:', e) }
  },
  removeItem: async (k: string): Promise<void> => {
    try { localStorage.removeItem(key(k)) } catch (e) { console.error('[AsyncStorage] removeItem error:', e) }
  },
  clear: async (): Promise<void> => {
    try {
      const toRemove: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && k.startsWith(prefix)) toRemove.push(k)
      }
      toRemove.forEach(k => localStorage.removeItem(k))
    } catch (e) { console.error('[AsyncStorage] clear error:', e) }
  },
  multiRemove: async (keys: string[]): Promise<void> => {
    try { keys.forEach(k => localStorage.removeItem(key(k))) } catch (e) { console.error('[AsyncStorage] multiRemove error:', e) }
  },
  multiGet: async (keys: string[]): Promise<[string, string | null][]> => {
    return keys.map(k => [k, localStorage.getItem(key(k))] as [string, string | null])
  },
  getAllKeys: async (): Promise<string[]> => {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(prefix)) keys.push(k.slice(prefix.length))
    }
    return keys
  },
}

export default AsyncStorage

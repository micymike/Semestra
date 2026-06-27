export const Platform = {
  OS: 'windows' as const,
  select: (specs: Record<string, any>) => specs.windows ?? specs.default ?? specs.web,
  Version: 10,
}

export const Linking = {
  addEventListener: (event: string, handler: (event: { url: string }) => void) => {
    if (typeof window !== 'undefined' && window.electronAPI?.onOAuthUrl) {
      window.electronAPI.onOAuthUrl((url: string) => handler({ url }))
    }
    return { remove: () => {} }
  },
  getInitialURL: async (): Promise<string | null> => null,
  openURL: async (url: string): Promise<void> => {
    try { window.open(url, '_blank') } catch {}
  },
  canOpenURL: async (_url: string): Promise<boolean> => true,
  removeEventListener: () => {},
}

const ReactNative = { Platform, Linking }
export default ReactNative

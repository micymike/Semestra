interface ElectronAPI {
  openFileDialog: () => Promise<string[] | null>
  showNotification: (title: string, body: string) => void
  onOAuthUrl: (callback: (url: string) => void) => void
  platform: string
  isElectron: boolean
}

interface Window {
  electronAPI?: ElectronAPI
}

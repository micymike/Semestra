interface SemastraAPI {
  minimize: () => Promise<void>
  maximize: () => Promise<void>
  close: () => Promise<void>
  alwaysOnTop: (val: boolean) => Promise<boolean>
  openFileDialog: () => Promise<string[] | null>
  showNotification: (title: string, body: string) => void
  onDeepLink: (callback: (url: string) => void) => void
  platform: string
  isElectron: boolean
}

interface Window {
  semastra?: SemastraAPI
}

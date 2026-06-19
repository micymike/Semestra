import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('dialog:openFile'),
  showNotification: (title: string, body: string) => ipcRenderer.invoke('notification:show', { title, body }),
  onOAuthUrl: (callback: (url: string) => void) => {
    ipcRenderer.on('oauth-url', (_event, url) => callback(url))
  },
  platform: process.platform,
  isElectron: true,
})

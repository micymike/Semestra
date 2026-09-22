// Shim for expo-document-picker — Electron uses native file dialog via preload
export default {
  async getDocumentAsync(options?: any) {
    // @ts-ignore
    const filePaths: string[] | null = await window.semastra?.openFileDialog()
    if (!filePaths || !filePaths.length) {
      return { canceled: true, assets: [] }
    }
    return {
      canceled: false,
      assets: filePaths.map((path: string) => ({
        uri: `file://${path}`,
        name: path.split(/[/\\]/).pop() || 'file',
        mimeType: getMimeType(path),
        size: 0,
      })),
    }
  },
  async getContentUriAsync(uri: string) { return uri },
}

function getMimeType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || ''
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
  }
  return map[ext] || 'application/octet-stream'
}

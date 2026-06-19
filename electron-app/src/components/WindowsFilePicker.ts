export interface PickedFile {
  name: string
  path: string
  size: number
  mimeType: string
}

export async function pickDocument(): Promise<PickedFile[] | null> {
  const api = (window as any).electronAPI
  if (api?.openFileDialog) {
    const paths = await api.openFileDialog()
    if (!paths) return null
    return paths.map((p: string) => {
      const parts = p.replace(/\\/g, '/').split('/')
      const name = parts[parts.length - 1]
      const ext = name.split('.').pop()?.toLowerCase() || ''
      const mimeMap: Record<string, string> = {
        pdf: 'application/pdf', doc: 'application/msword',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ppt: 'application/vnd.ms-powerpoint',
        pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
        zip: 'application/zip',
      }
      return { name, path: p, size: 0, mimeType: mimeMap[ext] || 'application/octet-stream' }
    })
  }
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = '.pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.zip'
    input.onchange = () => {
      const files = Array.from(input.files || []).map(f => ({
        name: f.name, path: f.name, size: f.size, mimeType: f.type || 'application/octet-stream',
      }))
      resolve(files)
    }
    input.click()
  })
}

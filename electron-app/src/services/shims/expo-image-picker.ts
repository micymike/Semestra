// Shim for expo-image-picker — Electron uses native file dialog via preload
export default {
  async launchImageLibraryAsync(options?: any) {
    // @ts-ignore
    const filePaths: string[] | null = await window.semastra?.openFileDialog()
    if (!filePaths || !filePaths.length) {
      return { canceled: true, assets: [] }
    }
    return {
      canceled: false,
      assets: [{
        uri: `file://${filePaths[0]}`,
        width: 0,
        height: 0,
        type: 'image' as const,
      }],
    }
  },
  async launchCameraAsync(options?: any) {
    return this.launchImageLibraryAsync(options)
  },
  async getMediaLibraryPermissionsAsync() { return { granted: true, canAskAgain: false } },
  async getCameraPermissionsAsync() { return { granted: false, canAskAgain: false } },
  MediaTypeOptions: { Images: 'Images', Videos: 'Videos', All: 'All' },
}

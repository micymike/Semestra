const Linking = {
  createURL: (path: string) => `semestra://${path}`,
  openURL: async (url: string) => { try { window.open(url, '_blank') } catch {} },
  getInitialURL: async () => null,
  addEventListener: (_event: string, _handler: (event: { url: string }) => void) => ({ remove: () => {} }),
  removeEventListener: () => {},
  makeUrl: (path: string) => `semestra://${path}`,
  canOpenURL: async (_url: string) => true,
  parseInitialURLAsync: async () => ({ path: null, queryParams: {} }),
  useURL: () => null,
  useLinkingURL: () => null,
  sendURL: (url: string) => { try { window.open(url, '_blank') } catch {} },
}

export { Linking }
export default Linking
export const openURL = Linking.openURL

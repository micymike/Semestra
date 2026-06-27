const Constants = {
  expoConfig: null,
  easConfig: null,
  manifest: null,
  linkingUri: 'semestra://',
  isDevice: false,
  appOwnership: null,
  executionEnvironment: 'storeClient',
  platform: { web: null },
  sessionId: '',
  statusBarHeight: 0,
  systemFonts: [],
  systemVersion: 0,
  getWebViewUserAgentAsync: async () => '',
  methodOfGetWebViewUserAgentAsync: '',
}

export default Constants
export { Constants }

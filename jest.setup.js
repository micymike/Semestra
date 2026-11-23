/**
 * Jest setup for Semestra.
 * Only registers mocks for modules that resolve in this install.
 * Pure unit tests must run without the full RN native stack.
 */

// Jest has no native runtime, but expo-modules-core reads globalThis.expo at
// import time (EventEmitter). Without this stub, every suite that touches
// icons (directly or transitively) crashes before a single test runs.
const g = globalThis;
g.expo ??= {};
if (!g.expo.EventEmitter) {
  g.expo.EventEmitter = class {
    addListener() {
      return { remove() {} };
    }
    removeAllListeners() {}
    removeSubscription() {}
    emit() {}
  };
}

const optional = (name: string): boolean => {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
};

jest.mock('@expo/vector-icons/MaterialIcons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const MaterialIcons = ({ name, ...props }: any) =>
    React.createElement(Text, props, name);
  MaterialIcons.font = {};
  return { __esModule: true, default: MaterialIcons };
});

jest.mock('expo-device', () => ({
  isDevice: false,
  brand: 'Jest',
  manufacturer: 'Jest',
  modelName: 'Test Device',
  osName: 'test',
  osVersion: '0',
  platformApiLevel: 0,
  deviceType: 1,
  getDeviceTypeAsync: jest.fn(() => Promise.resolve(1)),
}));

jest.mock('expo-linking', () => ({
  createURL: (path = '') => `semestra://${path}`,
  openURL: jest.fn(() => Promise.resolve()),
  canOpenURL: jest.fn(() => Promise.resolve(true)),
  getInitialURL: jest.fn(() => Promise.resolve(null)),
  parse: jest.fn(() => ({ path: '', queryParams: {} })),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  removeEventListener: jest.fn(),
}));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { MAX: 5 },
  getPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true, status: 'granted' })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true, status: 'granted' })),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve()),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  removeNotificationSubscription: jest.fn(),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(() => Promise.resolve({ canceled: true, assets: [] })),
}));

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///jest-cache/',
  documentDirectory: 'file:///jest-documents/',
  downloadAsync: jest.fn(() => Promise.resolve({ uri: 'file:///jest-cache/download' })),
  deleteAsync: jest.fn(() => Promise.resolve()),
  getInfoAsync: jest.fn(() => Promise.resolve({ exists: false })),
  makeDirectoryAsync: jest.fn(() => Promise.resolve()),
  readAsStringAsync: jest.fn(() => Promise.resolve('')),
  writeAsStringAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock('expo-image', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { Image: (props: any) => React.createElement(View, props) };
});

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { LinearGradient: (props: any) => React.createElement(View, props) };
});

if (optional('@react-native-async-storage/async-storage')) {
  jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
  );
}

if (optional('react-native-gesture-handler/jestSetup')) {
  require('react-native-gesture-handler/jestSetup');
}

if (optional('expo-router')) {
  jest.mock('expo-router', () => ({
    useRouter: () => ({
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
    }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: jest.fn(),
  }));
}

if (optional('@react-navigation/native')) {
  jest.mock('@react-navigation/native', () => ({
    useFocusEffect: jest.fn(),
    useNavigation: () => ({
      navigate: jest.fn(),
      goBack: jest.fn(),
      setOptions: jest.fn(),
    }),
    useRoute: () => ({
      params: {},
    }),
  }));
}

jest.mock('@react-navigation/material-top-tabs', () => {
  const React = require('react');
  function Screen({ children }: any) {
    return typeof children === 'function' ? children() : children ?? null;
  }
  function Navigator({ children }: any) {
    return React.createElement(React.Fragment, null, children);
  }
  return { createMaterialTopTabNavigator: () => ({ Navigator, Screen }) };
});

if (optional('expo-font')) {
  // Real expo-font pulls native modules (ExpoFontLoader) at import time.
  // The app only uses loadAsync at startup; stub the rest defensively.
  jest.mock('expo-font', () => ({
    loadAsync: jest.fn(() => Promise.resolve()),
    isLoaded: jest.fn(() => true),
    isLoading: jest.fn(() => false),
    unloadAsync: jest.fn(() => Promise.resolve()),
    unloadAllAsync: jest.fn(() => Promise.resolve()),
  }));
}

if (optional('expo-symbols')) {
  jest.mock('expo-symbols', () => ({
    Symbol: ({ name, size, color }: any) => ({
      type: 'symbol',
      name,
      size,
      color,
    }),
  }));
}

if (optional('react-native-safe-area-context')) {
  jest.mock('react-native-safe-area-context', () => ({
    SafeAreaView: ({ children }: any) => children,
    useSafeAreaInsets: () => ({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    }),
  }));
}

if (optional('expo-haptics')) {
  jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: {},
    NotificationFeedbackStyle: {},
    impactAsync: jest.fn(),
    notificationAsync: jest.fn(),
  }));
}

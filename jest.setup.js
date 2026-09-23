/**
 * Jest setup for Semestra.
 * Only registers mocks for modules that resolve in this install.
 * Pure unit tests must run without the full RN native stack.
 */

const optional = (name: string): boolean => {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
};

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

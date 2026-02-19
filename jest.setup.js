import 'react-native-gesture-handler/jestSetup';

// Mock React Native modules that might cause issues in tests
jest.mock('react-native/Libraries/Animated/NativeAnimatedHelper');

// Mock expo-router
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: jest.fn(),
}));

// Mock react-navigation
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

// Mock expo-symbols
jest.mock('expo-symbols', () => ({
  Symbol: ({ name, size, color }) => ({
    name,
    size,
    color,
    type: 'symbol',
  }),
}));

// Mock safe area context
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => children,
  useSafeAreaInsets: () => ({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  }),
}));

// Mock haptics
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: {},
  NotificationFeedbackStyle: {},
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
}));

module.exports = {
  preset: 'react-native',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testMatch: [
    '**/__tests__/**/*.(test|spec).(ts|tsx|js)',
    '**/*.(test|spec).(ts|tsx|js)',
  ],
  // Keep pure unit tests (no RN components) fast
  testPathIgnorePatterns: [
    '/node_modules/',
    '/backend/',
    '__tests__/integration/',
    '__tests__/database-',
    '__tests__/fast-upload',
  ],
  transform: {
    '^.+\\.(ts|tsx)$': 'babel-jest',
    '^.+\\.(js|jsx)$': 'babel-jest',
  },
  // Expo ships ESM in virtual modules — allow transform when a suite pulls it in.
  // pnpm nests packages as node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>,
  // which defeats the usual flat-layout pattern (the whole suite then fails
  // to parse RN's ESM setup file). Two patterns: flat layout and pnpm nesting.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm/|@react-native/|@react-navigation/|react-native/|react-native-tab-view/|react-native-pager-view/|expo/|@expo/|expo-[^/]*/))',
    '\\.pnpm/[^/]+/node_modules/(?!(@react-native/|@react-navigation/|react-native/|react-native-tab-view/|react-native-pager-view/|expo/|@expo/|expo-[^/]*/))',
  ],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  moduleNameMapper: {
    '^@/components/ui/icon-symbol$': '<rootDir>/jest.icon-symbol-mock.js',
    '^@/(.*)$': '<rootDir>/$1',
    '^react-native-webview$': '<rootDir>/jest.webview-mock.js',
    '^@expo/vector-icons/MaterialIcons$': '<rootDir>/jest.material-icons-mock.js',
    // Fonts, images, and other binaries: stub them, tests assert on text.
    '\\.(ttf|otf|woff|woff2|eot|png|jpg|jpeg|gif|webp|svg|mp4|mov|mp3|wav|pdf)$':
      '<rootDir>/jest.file-mock.js',
  },
  collectCoverageFrom: [
    'lib/planner/**/*.{ts,tsx}',
    'lib/agent/**/*.{ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
  ],
};

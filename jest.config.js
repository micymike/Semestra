module.exports = {
  preset: 'react-native',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testMatch: [
    '**/__tests__/**/*.(ts|tsx|js)',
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
  // Expo ships ESM in virtual modules — allow transform when a suite pulls it in
  transformIgnorePatterns: [
    'node_modules/(?!(?:@react-native|react-native|expo|@expo|expo-.*)/)',
  ],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  collectCoverageFrom: [
    'lib/planner/**/*.{ts,tsx}',
    'lib/agent/**/*.{ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
  ],
};

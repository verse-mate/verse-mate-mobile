const app = {
  displayName: 'app',
  preset: 'jest-expo',

  // Disable Expo winter runtime in tests
  testEnvironmentOptions: {
    customExportConditions: ['node', 'require'],
  },

  // Module name mapper for path aliases
  resolver: 'react-native-reanimated/jest/resolver',

  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    '^msw/node$': '<rootDir>/node_modules/msw/lib/node/index.js',
  },

  // Test file patterns
  testMatch: ['**/__tests__/**/*.test.{ts,tsx}', '**/*.test.{ts,tsx}'],

  // Files to exclude from testing
  testPathIgnorePatterns: [
    '/node_modules/',
    '/.expo/',
    '/coverage/',
    '/agent-os/',
    '/\\.agent-os/',
  ],

  // Transform Expo, React Native, and MSW packages
  transformIgnorePatterns: [
    // Whitelist the @versemate packages — they ship .ts
    // source via a github:/file: dep, so Jest needs to run them through
    // babel-jest like any project file.
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|msw|@mswjs/.*|@bundled-es-modules/.*|until-async|standard-navigation|@versemate/(studies|visuals|red-letter|bible-search)))',
  ],

  // Ignore flow type files
  modulePathIgnorePatterns: ['<rootDir>/node_modules/.*\\.flow$'],

  // Setup files
  setupFiles: [
    '<rootDir>/node_modules/@react-native/jest-preset/jest/setup.js',
    '<rootDir>/jest-env-setup.js',
    '<rootDir>/node_modules/jest-expo/src/preset/setup.js',
  ],
  setupFilesAfterEnv: ['<rootDir>/test-setup.ts'],
};

const DOM_TESTS = '**/*.dom.test.tsx';

const web = {
  displayName: 'web',
  preset: 'jest-expo/web',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  testMatch: [DOM_TESTS],
  setupFiles: ['<rootDir>/jest-web-setup.js'],
  globals: { IS_REACT_ACT_ENVIRONMENT: true },
  testPathIgnorePatterns: app.testPathIgnorePatterns,
  transformIgnorePatterns: app.transformIgnorePatterns,
};

module.exports = {
  projects: [{ ...app, testMatch: [...app.testMatch, `!${DOM_TESTS}`] }, web],

  // Coverage configuration
  collectCoverageFrom: [
    '**/*.{ts,tsx}',
    '!**/*.d.ts',
    '!**/*.stories.{ts,tsx}',
    '!**/node_modules/**',
    '!**/.expo/**',
    '!**/coverage/**',
    '!**/agent-os/**',
    '!**/.agent-os/**',
    '!**/.rnstorybook/**',
    '!**/babel.config.js',
    '!**/jest.config.js',
    '!**/__tests__/**',
  ],

  // Coverage thresholds: Start low during infrastructure setup phase
  // TODO: Gradually increase to 60% minimum, 80% target as real tests are added
  coverageThreshold: {
    global: {
      statements: 0,
      branches: 0,
      functions: 0,
      lines: 0,
    },
  },

  // Module file extensions
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],

  // Verbose output for better debugging
  verbose: true,
};

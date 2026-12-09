/* eslint-env jest */
/**
 * Test environment setup, loaded before every suite.
 *
 * AsyncStorage is a native module, so importing it in a test run returns null
 * and the suite fails before a single assertion. The package ships a working
 * in-memory stand-in for exactly this; registering it here rather than in each
 * suite means a screen can start using AsyncStorage without every test that
 * renders it needing a new mock.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

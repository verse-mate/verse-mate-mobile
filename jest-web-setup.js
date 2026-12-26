/* eslint-disable no-undef */
window.matchMedia ??= (query) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
});

jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null }));

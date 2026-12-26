/* eslint-disable no-undef */
window.matchMedia ??= (query) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});

jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null }));
jest.mock('posthog-react-native', () => ({ PostHogMaskView: 'div' }));

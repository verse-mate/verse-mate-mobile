import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import OnboardingScreen, { ONBOARDING_KEY } from '@/app/onboarding';
import { initI18n } from '@/lib/i18n';
import { interruptByIntroduction } from '@/lib/plan-groups/invitation-link';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('@/lib/analytics', () => ({
  AnalyticsEvent: {},
  analytics: { track: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const skipIt = async () => {
  render(<OnboardingScreen />);
  fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
  return mockReplace.mock.calls[0][0];
};

beforeAll(async () => {
  await initI18n();
});

beforeEach(async () => {
  mockReplace.mockClear();
  await AsyncStorage.clear();
});

it('takes a person who opened the app for the first time from an invitation to it', async () => {
  interruptByIntroduction('/join/k7m2q9x4w8n3p5r6');

  expect(await skipIt()).toBe('/join/k7m2q9x4w8n3p5r6');
  expect(await AsyncStorage.getItem(ONBOARDING_KEY)).toBe('true');
});

it('leaves everyone else where the introduction always did', async () => {
  expect(await skipIt()).toBe('/bible/1/1');
});

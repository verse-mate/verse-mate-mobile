import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import AboutScreen from '@/app/about';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { changeLanguage, initI18n } from '@/lib/i18n';

jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockFlagsOn: string[] = [];
jest.mock('@/hooks/features/use-feature', () => ({
  ...jest.requireActual('@/hooks/features/use-feature'),
  useFeature: (key: string) => mockFlagsOn.includes(key),
}));
jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: jest.fn() }) }));

beforeAll(() => initI18n('en'));
beforeEach(() => {
  mockFlagsOn = ['plan-comments'];
});

const show = () =>
  render(
    <ThemeProvider>
      <AboutScreen />
    </ThemeProvider>
  );

it.each([
  ['Terms of Service', 'https://versemate.org/terms'],
  ['Privacy Policy', 'https://versemate.org/privacy'],
])('opens the page of the %s', async (title, url) => {
  await changeLanguage('en');
  const opened = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  show();
  await act(async () => {
    fireEvent.press(screen.getByRole('link', { name: `${title}, opens in the browser` }));
  });

  expect(opened.mock.calls).toEqual([[url]]);
  opened.mockRestore();
});

it('links to neither page until comments are on', async () => {
  mockFlagsOn = [];
  await changeLanguage('en');
  show();

  expect(screen.getByText('About')).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
});

it('names the two pages in the app’s language', async () => {
  await changeLanguage('pt');
  show();

  expect(screen.getByText('Termos de Serviço')).toBeTruthy();
  expect(screen.getByText('Política de Privacidade')).toBeTruthy();
});

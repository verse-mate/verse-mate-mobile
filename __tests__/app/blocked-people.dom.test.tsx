import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import BlockedPeopleScreen from '@/app/blocked-people';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { initI18n } from '@/lib/i18n';

jest.mock('expo-router', () => ({ router: { back: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/ui/BlurredBackdrop', () => ({ BlurredBackdrop: () => null }));
jest.mock('@/components/ui/Icon', () => ({ Icon: () => null }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ana' } }) }));
jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
jest.mock('@/src/api/generated/sdk.gen', () => {
  const person = (id: string, name: string) => ({
    id,
    first_name: name,
    full_name: name,
    picture: null,
    hidden: false,
  });
  return {
    getPeopleBlocked: async () => ({
      data: { people: [person('a', 'Bruno'), person('b', 'Clara'), person('c', 'Davi')] },
    }),
    deletePeopleByPersonIdBlock: async () => ({ data: { success: true } }),
  };
});

let root: Root;

const pause = () => act(() => new Promise((done) => setTimeout(done, 50)));
const unblock = async (id: string) => {
  await act(async () => {
    const button = document.querySelector(`[data-testid="unblock-${id}"]`) as HTMLElement;
    button.focus();
    button.click();
  });
  await pause();
};

it('moves the focus to the next person, then to the one before, then to the words left', async () => {
  await initI18n('en');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <BlockedPeopleScreen />
        </ThemeProvider>
      </QueryClientProvider>
    )
  );
  await pause();

  await unblock('a');
  expect(document.activeElement?.textContent).toBe('Clara');
  await unblock('c');
  expect(document.activeElement?.textContent).toBe('Clara');
  await unblock('b');
  expect(document.activeElement?.textContent).toBe('You haven’t blocked anyone.');
  await act(async () => root.unmount());
});

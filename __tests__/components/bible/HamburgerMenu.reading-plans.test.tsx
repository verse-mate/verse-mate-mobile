import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import i18next from 'i18next';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import es from '@/locales/es.json';
import { featuresHandler } from '../../mocks/handlers/features.handlers';
import { resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useIsFocused: () => true,
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));

const mockUseAuth = useAuth as jest.Mock;
const TODAY = '2026-12-08';

let client: QueryClient;

const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));

function openMenu(signedIn: boolean) {
  mockUseAuth.mockReturnValue({
    isAuthenticated: signedIn,
    user: signedIn ? { id: 'ana', firstName: 'A', lastName: 'B', email: 'a@b.test' } : null,
    logout: jest.fn(),
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>
        <ThemeProvider>{children}</ThemeProvider>
      </PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(<HamburgerMenu visible onClose={() => {}} />, { wrapper: Wrapper });
}

const menuOrder = () =>
  screen.getAllByTestId(/^menu-item-/).map((node) => node.props.testID as string);

const startAPlan = () =>
  fetch('http://localhost:4000/reading-plans/me', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: TODAY }),
  });

beforeEach(() => {
  resetMockReadingPlans();
});
afterEach(() => act(async () => void (await i18next.changeLanguage('en'))));

describe('HamburgerMenu Reading Plans entry', () => {
  it('is absent when the flag is off and no plan is running', async () => {
    server.use(featuresHandler({ 'reading-plans': false }));
    openMenu(true);
    await screen.findByTestId('menu-item-bookmarks');
    await waitFor(() => expect(client.getQueryCache().findAll().length).toBeGreaterThan(0));
    await settled();
    expect(screen.queryByTestId('menu-item-reading-plans')).toBeNull();
  });

  it('is absent for a signed-out reader even when the server would say on', async () => {
    let asked = 0;
    server.use(
      http.get('http://localhost:4000/features', () => {
        asked += 1;
        return HttpResponse.json({ 'reading-plans': true });
      })
    );
    openMenu(false);
    await screen.findByTestId('menu-item-bookmarks');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByTestId('menu-item-reading-plans')).toBeNull();
    expect(asked).toBe(0);
  });

  it('is absent while the flags request is still pending', async () => {
    server.use(
      http.get('http://localhost:4000/features', async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return HttpResponse.json({ 'reading-plans': true });
      })
    );
    openMenu(true);
    await screen.findByTestId('menu-item-bookmarks');
    expect(screen.queryByTestId('menu-item-reading-plans')).toBeNull();
    expect(await screen.findByTestId('menu-item-reading-plans')).toBeTruthy();
  });

  it('is shown first when the flag is on', async () => {
    server.use(featuresHandler({ 'reading-plans': true }));
    openMenu(true);
    expect(await screen.findByTestId('menu-item-reading-plans')).toBeTruthy();
    expect(menuOrder()[0]).toBe('menu-item-reading-plans');
  });

  it('leaves the other entries in the same order with or without it', async () => {
    server.use(featuresHandler({ 'reading-plans': false }));
    const off = openMenu(true);
    await screen.findByTestId('menu-item-bookmarks');
    await settled();
    const without = menuOrder();
    off.unmount();
    server.use(featuresHandler({ 'reading-plans': true }));
    openMenu(true);
    await screen.findByTestId('menu-item-reading-plans');
    expect(menuOrder().filter((id) => id !== 'menu-item-reading-plans')).toEqual(without);
  });

  it('is shown when the flag is off but a plan is running', async () => {
    server.use(featuresHandler({ 'reading-plans': false }));
    await startAPlan();
    openMenu(true);
    expect(await screen.findByTestId('menu-item-reading-plans')).toBeTruthy();
  });

  it('stays when the language changes with no connection while a plan is running', async () => {
    server.use(featuresHandler({ 'reading-plans': false }));
    await startAPlan();
    openMenu(true);
    await screen.findByTestId('menu-item-reading-plans');
    server.use(http.get('http://localhost:4000/reading-plans/*', () => HttpResponse.error()));

    i18next.addResourceBundle('es', 'translation', es);
    await act(async () => void (await i18next.changeLanguage('es')));
    await waitFor(() =>
      expect(
        client
          .getQueryCache()
          .findAll()
          .some((q) => q.state.status === 'error')
      ).toBe(true)
    );

    expect(screen.getByTestId('menu-item-reading-plans')).toBeTruthy();
  });
});

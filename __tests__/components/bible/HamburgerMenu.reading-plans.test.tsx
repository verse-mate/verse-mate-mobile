import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { featuresHandler } from '../../mocks/handlers/features.handlers';
import { resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));

const mockUseAuth = useAuth as jest.Mock;
const TODAY = '2026-12-08';

function openMenu(signedIn: boolean) {
  mockUseAuth.mockReturnValue({
    isAuthenticated: signedIn,
    user: signedIn ? { id: 'ana', firstName: 'A', lastName: 'B', email: 'a@b.test' } : null,
    logout: jest.fn(),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>
        <ThemeProvider>{children}</ThemeProvider>
      </PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(<HamburgerMenu visible onClose={() => {}} />, { wrapper: Wrapper });
}

const startAPlan = () =>
  fetch('http://localhost:4000/reading-plans/me', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: TODAY }),
  });

beforeEach(() => {
  resetMockReadingPlans();
});

describe('HamburgerMenu Reading Plans entry', () => {
  it('is absent when the flag is off and no plan is running', async () => {
    server.use(featuresHandler({ 'reading-plans': false }));
    openMenu(true);
    await screen.findByTestId('menu-item-bookmarks');
    expect(screen.queryByTestId('menu-item-reading-plans')).toBeNull();
  });

  it('is absent for a signed-out reader', async () => {
    server.use(featuresHandler({ 'reading-plans': true }));
    openMenu(false);
    await screen.findByTestId('menu-item-bookmarks');
    expect(screen.queryByTestId('menu-item-reading-plans')).toBeNull();
  });

  it('is shown first when the flag is on', async () => {
    server.use(featuresHandler({ 'reading-plans': true }));
    openMenu(true);
    expect(await screen.findByTestId('menu-item-reading-plans')).toBeTruthy();
    expect(screen.getByTestId('menu-item-bookmarks')).toBeTruthy();
  });

  it('is shown when the flag is off but a plan is running', async () => {
    server.use(featuresHandler({ 'reading-plans': false }));
    await startAPlan();
    openMenu(true);
    expect(await screen.findByTestId('menu-item-reading-plans')).toBeTruthy();
  });
});

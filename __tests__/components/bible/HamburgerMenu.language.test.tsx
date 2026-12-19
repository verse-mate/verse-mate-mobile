/**
 * The side menu speaks the reader's language: every label comes from the locale files.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18next from 'i18next';
import type { ReactNode } from 'react';
import { Share } from 'react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import pt from '@/locales/pt.json';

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

function openMenu(signedIn: boolean) {
  mockUseAuth.mockReturnValue({
    isAuthenticated: signedIn,
    user: signedIn ? { id: 'ana', firstName: 'Ana', lastName: 'Lima', email: 'ana@b.test' } : null,
    logout: jest.fn(),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ThemeProvider>{children}</ThemeProvider>
    </QueryClientProvider>
  );
  return render(<HamburgerMenu visible onClose={() => {}} />, { wrapper: Wrapper });
}

describe('HamburgerMenu in Portuguese', () => {
  beforeAll(async () => {
    i18next.addResourceBundle('pt', 'translation', pt, true, true);
    await i18next.changeLanguage('pt');
  });

  afterAll(async () => {
    await i18next.changeLanguage('en');
    i18next.removeResourceBundle('pt', 'translation');
  });

  it('shows the entries, the guest card and the sign-in row in Portuguese', async () => {
    openMenu(false);

    for (const label of [
      'Favoritos',
      'Notas',
      'Destaques',
      'Configurações',
      'Compartilhar o VerseMate',
      'Sobre',
      'Doações',
      'Ajuda',
      'Usuário convidado',
      'Entre para sincronizar seus dados',
      'Entrar',
    ]) {
      expect(await screen.findByText(label)).toBeTruthy();
    }
    expect(screen.queryByText('Bookmarks')).toBeNull();
    expect(screen.queryByText('Settings')).toBeNull();
    expect(screen.queryByText('Guest User')).toBeNull();
  });

  it('labels the log out row in Portuguese for a signed-in reader', async () => {
    openMenu(true);

    expect(await screen.findByText('Sair')).toBeTruthy();
    expect(screen.queryByText('Log Out')).toBeNull();
  });

  it('shares the app with Portuguese text and names the close button in Portuguese', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    try {
      openMenu(false);

      expect(await screen.findByLabelText('Fechar menu')).toBeTruthy();
      fireEvent.press(screen.getByTestId('menu-item-share'));

      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      const [content] = share.mock.calls[0];
      expect(content.title).toBe('Compartilhar o VerseMate');
      expect(content.message).toContain('Conheça o VerseMate!');
    } finally {
      share.mockRestore();
    }
  });
});

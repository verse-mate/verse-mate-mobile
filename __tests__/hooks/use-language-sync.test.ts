import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { chooseLanguage, useLanguageSync } from '@/hooks/use-language-sync';
import { i18n } from '@/lib/i18n';
import { patchUserPreferences } from '@/src/api/generated/sdk.gen';

jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/contexts/OfflineContext', () => ({ useOfflineContext: jest.fn() }));
jest.mock('@/src/api/generated/sdk.gen', () => ({ patchUserPreferences: jest.fn() }));

const KEY = '@versemate:preferred_language';
const patch = patchUserPreferences as unknown as jest.Mock;
const restoreSession = jest.fn();

const signedIn = (id: string | null, language: string | null = null) =>
  (useAuth as jest.Mock).mockReturnValue({
    user: id ? { id, preferred_language: language } : null,
    restoreSession,
  });
const online = (isOnline: boolean) =>
  (useOfflineContext as jest.Mock).mockReturnValue({ isOnline });
const sent = () => patch.mock.calls.map(([call]) => call.body.preferred_language);
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('useLanguageSync', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    patch.mockResolvedValue({ error: undefined });
    online(true);
    await AsyncStorage.removeItem(KEY);
    await AsyncStorage.removeItem(`${KEY}:unsent`);
    await i18n.changeLanguage('en');
  });

  it("uses the account's language on a device that has none", async () => {
    signedIn('ana', 'es-MX');
    renderHook(() => useLanguageSync());
    await waitFor(() => expect(i18n.language).toBe('es-MX'));
    expect(await AsyncStorage.getItem(KEY)).toBe('es-MX');
    expect(patch).not.toHaveBeenCalled();
  });

  it("follows the account when it changed on another device, instead of sending this device's old one", async () => {
    await AsyncStorage.setItem(KEY, 'es-MX');
    signedIn('ana', 'fr-FR');
    renderHook(() => useLanguageSync());
    await waitFor(() => expect(i18n.language).toBe('fr-FR'));
    expect(patch).not.toHaveBeenCalled();
  });

  it('keeps the language after signing out, and after signing in again', async () => {
    signedIn('ana', 'es-MX');
    const { rerender } = renderHook(() => useLanguageSync());
    await waitFor(() => expect(i18n.language).toBe('es-MX'));
    signedIn(null);
    rerender({});
    await settled();
    expect(await AsyncStorage.getItem(KEY)).toBe('es-MX');
    signedIn('ana', 'es-MX');
    rerender({});
    await settled();
    expect(i18n.language).toBe('es-MX');
  });

  it('sends a choice made signed out to the account that signs in', async () => {
    await chooseLanguage('es-MX', null);
    signedIn('ana', 'en-US');
    renderHook(() => useLanguageSync());
    await waitFor(() => expect(restoreSession).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual(['es-MX']);
    expect(i18n.language).toBe('es-MX');
  });

  it('keeps an offline choice and sends it when the connection is back', async () => {
    online(false);
    patch.mockRejectedValueOnce(new TypeError('Network request failed'));
    await chooseLanguage('es-MX', 'ana');
    signedIn('ana', 'en-US');
    const { rerender } = renderHook(() => useLanguageSync());
    await settled();
    expect(i18n.language).toBe('es-MX');
    online(true);
    rerender({});
    await waitFor(() => expect(restoreSession).toHaveBeenCalledTimes(1));
    expect(sent().at(-1)).toBe('es-MX');
    expect(await AsyncStorage.getItem(KEY)).toBe('es-MX');
  });

  it("never sends one account's unsent choice to another account", async () => {
    await chooseLanguage('es-MX', 'ana');
    signedIn('rui', 'pt-BR');
    renderHook(() => useLanguageSync());
    await waitFor(() => expect(i18n.language).toBe('pt-BR'));
    expect(patch).not.toHaveBeenCalled();
  });

  it('does not write to an account that never chose a language', async () => {
    await AsyncStorage.setItem(KEY, 'es-MX');
    signedIn('rui', null);
    renderHook(() => useLanguageSync());
    await settled();
    expect(patch).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(KEY)).toBe('es-MX');
  });
});

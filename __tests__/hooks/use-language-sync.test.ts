import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { chooseLanguage, sendUnsentLanguage, useLanguageSync } from '@/hooks/use-language-sync';
import { usePreferredLanguage } from '@/hooks/use-preferred-language';
import { getAccessToken } from '@/lib/auth/token-storage';
import { i18n } from '@/lib/i18n';
import { patchUserPreferences } from '@/src/api/generated/sdk.gen';

jest.mock('@/contexts/AuthContext', () => ({
  ...jest.requireActual('@/contexts/AuthContext'),
  useAuth: jest.fn(),
}));
jest.mock('@/contexts/OfflineContext', () => ({ useOfflineContext: jest.fn() }));
jest.mock('@/lib/auth/token-storage', () => ({
  ...jest.requireActual('@/lib/auth/token-storage'),
  getAccessToken: jest.fn(),
}));
jest.mock('@/src/api/generated/sdk.gen', () => ({ patchUserPreferences: jest.fn() }));

const KEY = '@versemate:preferred_language';
const patch = patchUserPreferences as unknown as jest.Mock;
const restoreSession = jest.fn();

const signedIn = (id: string | null, language: string | null = null) => {
  (getAccessToken as jest.Mock).mockResolvedValue(id && `token-of-${id}`);
  (useAuth as jest.Mock).mockReturnValue({
    user: id ? { id, preferred_language: language } : null,
    restoreSession,
  });
};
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
    const { result } = renderHook(() => {
      useLanguageSync();
      return usePreferredLanguage();
    });
    await waitFor(() => expect(i18n.language).toBe('es-MX'));
    await waitFor(() => expect(result.current).toBe('es-MX'));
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

  it('keeps the language after signing out, and follows the account at the next sign-in', async () => {
    signedIn('ana', 'es-MX');
    const { rerender } = renderHook(() => useLanguageSync());
    await waitFor(() => expect(i18n.language).toBe('es-MX'));
    signedIn(null);
    rerender({});
    await settled();
    expect(await AsyncStorage.getItem(KEY)).toBe('es-MX');
    signedIn('ana', 'fr-FR');
    rerender({});
    await waitFor(() => expect(i18n.language).toBe('fr-FR'));
  });

  it('sends a choice once, so a newer one from another device wins later', async () => {
    signedIn('ana', 'en-US');
    await chooseLanguage('es-MX', 'ana');
    await sendUnsentLanguage('ana');
    signedIn('ana', 'fr-FR');
    renderHook(() => useLanguageSync());
    await waitFor(() => expect(i18n.language).toBe('fr-FR'));
    expect(sent()).toEqual(['es-MX']);
  });

  it('sends a second choice made while the first is on its way, after it', async () => {
    let answer = (_: { error: undefined }) => {};
    patch.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    signedIn('ana', 'en-US');
    await chooseLanguage('es-MX', 'ana');
    const first = sendUnsentLanguage('ana');
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    await chooseLanguage('fr-FR', 'ana');
    const second = sendUnsentLanguage('ana');
    await settled();
    expect(sent()).toEqual(['es-MX']);
    answer({ error: undefined });
    await Promise.all([first, second]);
    expect(sent()).toEqual(['es-MX', 'fr-FR']);
  });

  it('keeps a sent choice when the app comes back to the front or the connection returns', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener');
    signedIn('ana', 'en-US');
    const { rerender } = renderHook(() => useLanguageSync());
    await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBe('en-US'));
    await chooseLanguage('es-MX', 'ana');
    await sendUnsentLanguage('ana');
    listen.mock.calls.at(-1)?.[1]('active');
    await settled();
    expect(i18n.language).toBe('es-MX');
    online(false);
    rerender({});
    online(true);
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
    expect(await AsyncStorage.getItem(`${KEY}:unsent`)).toBeNull();
  });

  it('keeps a sent choice when the next start only has the saved profile', async () => {
    const saved = 'versemate_cached_user';
    await AsyncStorage.setItem(saved, JSON.stringify({ id: 'ana', preferred_language: 'en-US' }));
    signedIn('ana', 'en-US');
    await chooseLanguage('es-MX', 'ana');
    await sendUnsentLanguage('ana');
    const profile = JSON.parse((await AsyncStorage.getItem(saved)) ?? '{}');
    signedIn(profile.id, profile.preferred_language);
    renderHook(() => useLanguageSync());
    await settled();
    expect(i18n.language).toBe('es-MX');
    expect(await AsyncStorage.getItem(KEY)).toBe('es-MX');
  });

  it('sends a choice that failed again when the app comes back to the front', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener');
    patch.mockResolvedValueOnce({ error: { message: 'Bad gateway' } });
    await chooseLanguage('es-MX', 'ana');
    signedIn('ana', 'en-US');
    renderHook(() => useLanguageSync());
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    await settled();
    expect(restoreSession).not.toHaveBeenCalled();
    listen.mock.calls.at(-1)?.[1]('active');
    await waitFor(() => expect(restoreSession).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual(['es-MX', 'es-MX']);
  });

  it("never sends a waiting choice with the next account's session", async () => {
    let dropConnection = (_: Error) => {};
    patch.mockReturnValueOnce(
      new Promise((_, reject) => {
        dropConnection = reject;
      })
    );
    await chooseLanguage('es-MX', 'ana');
    signedIn('ana', 'en-US');
    const { rerender } = renderHook(() => useLanguageSync());
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    online(false);
    rerender({});
    signedIn('rui', 'pt-BR');
    online(true);
    rerender({});
    dropConnection(new TypeError('Network request failed'));
    await waitFor(() => expect(i18n.language).toBe('pt-BR'));
    const sessions = patch.mock.calls.map(([call]) => call.headers.Authorization);
    expect(new Set(sessions)).toEqual(new Set(['Bearer token-of-ana']));
  });

  it.each([
    ['another account', 'rui'],
    ['nobody', null],
  ])('leaves alone a choice made after the session ended, by %s', async (_, next) => {
    let dropConnection = (_: Error) => {};
    patch.mockReturnValueOnce(
      new Promise((_, reject) => {
        dropConnection = reject;
      })
    );
    signedIn('ana', 'en-US');
    await chooseLanguage('es-MX', 'ana');
    const first = sendUnsentLanguage('ana').catch(() => 'failed');
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    const queued = sendUnsentLanguage('ana');
    signedIn(next);
    await chooseLanguage('fr-FR', next);
    dropConnection(new TypeError('Network request failed'));
    expect(await first).toBe('failed');
    expect(await queued).toBe(false);
    expect(sent()).toEqual(['es-MX']);
    signedIn('rui', 'pt-BR');
    expect(await sendUnsentLanguage('rui')).toBe(true);
    expect(sent()).toEqual(['es-MX', 'fr-FR']);
  });

  it('gives up on a send that never answers, and keeps the choice', async () => {
    jest.useFakeTimers();
    try {
      patch.mockImplementationOnce(
        ({ signal }: { signal: AbortSignal }) =>
          new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(new Error('Aborted')));
          })
      );
      signedIn('ana', 'en-US');
      await chooseLanguage('es-MX', 'ana');
      const first = sendUnsentLanguage('ana').catch((error) => error.message);
      await jest.advanceTimersByTimeAsync(20_000);
      expect(await first).toBe('Aborted');
      expect(await sendUnsentLanguage('ana')).toBe(true);
      expect(sent()).toEqual(['es-MX', 'es-MX']);
    } finally {
      jest.useRealTimers();
    }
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

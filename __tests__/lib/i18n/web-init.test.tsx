import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, waitFor } from '@testing-library/react-native';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { FALLBACK_LANGUAGE, initI18n } from '@/lib/i18n';
import { useAppLanguage } from '@/lib/i18n/app-language';
import { I18nProvider } from '@/lib/i18n/I18nProvider';

function i18nextAfterLoadingOn(os: 'web' | 'ios'): typeof i18next {
  let instance: typeof i18next | undefined;
  jest.isolateModules(() => {
    require('react-native').Platform.OS = os;
    const mod = require('i18next');
    instance = mod.default ?? mod;
    require('@/lib/i18n');
  });
  if (!instance) throw new Error('i18next not loaded');
  return instance;
}

function Title() {
  const { t } = useTranslation();
  return <Text>{t('auth.login.title')}</Text>;
}

describe('i18n start-up', () => {
  afterEach(async () => {
    await i18next.changeLanguage('en');
  });

  it('is ready in English as soon as the module loads on web, so the static render and hydration do not suspend', () => {
    const instance = i18nextAfterLoadingOn('web');
    expect(instance.isInitialized).toBe(true);
    expect(instance.language).toBe('en');
    expect(instance.t('auth.login.title')).toBe('Sign In');
  });

  it('waits for the provider on native instead of starting at module load', () => {
    expect(i18nextAfterLoadingOn('ios').isInitialized).toBeFalsy();
  });

  it('switches to the stored language after mount when i18n already started in English', async () => {
    await initI18n(FALLBACK_LANGUAGE);
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('es');
    const view = render(
      <I18nProvider>
        <Title />
      </I18nProvider>
    );
    expect(view.getByText('Sign In')).toBeTruthy();
    await waitFor(() => expect(view.getByText('Iniciar sesión')).toBeTruthy());
  });

  it('still names a language when the stored one cannot be read', async () => {
    await initI18n(FALLBACK_LANGUAGE);
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('storage is blocked'));
    let named: string | undefined;
    function Named() {
      named = useAppLanguage();
      return null;
    }
    render(
      <I18nProvider>
        <Named />
      </I18nProvider>
    );
    await waitFor(() => expect(named).toBe('en'));
  });

  it('does not name a language to ask the server for while the stored one is still being read', async () => {
    await initI18n(FALLBACK_LANGUAGE);
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('es');
    const named: (string | undefined)[] = [];
    function Named() {
      named.push(useAppLanguage());
      return null;
    }
    render(
      <I18nProvider>
        <Named />
      </I18nProvider>
    );
    await waitFor(() => expect(named.at(-1)).toBe('es'));
    expect(new Set(named)).toEqual(new Set([undefined, 'es']));
  });
});

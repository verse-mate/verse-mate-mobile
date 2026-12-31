import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, waitFor } from '@testing-library/react-native';
import i18next from 'i18next';
import { Text } from 'react-native';
import { useAppLanguage } from '@/lib/i18n/app-language';
import { I18nProvider } from '@/lib/i18n/I18nProvider';

function RootThatNamesTheLanguage() {
  return <Text>{useAppLanguage() ?? 'not known yet'}</Text>;
}

it('draws the app on a phone, where the translations load only after the first render', async () => {
  Object.assign(i18next, {
    isInitialized: false,
    initializedStoreOnce: false,
    language: undefined,
    languages: undefined,
    resolvedLanguage: undefined,
  });
  i18next.options.react = { useSuspense: true };
  jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('pt');
  const view = render(
    <I18nProvider>
      <RootThatNamesTheLanguage />
    </I18nProvider>
  );
  expect(view.getByText('not known yet')).toBeTruthy();
  await waitFor(() => expect(view.getByText('pt')).toBeTruthy());
});

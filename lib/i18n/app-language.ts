import i18next from 'i18next';
import { createContext, useContext, useSyncExternalStore } from 'react';

/** False while the reader's language is still being read: on the web the words start in English */
export const LanguageSettled = createContext(true);

/** The language the app's own words are in, which is not the phone's when the app does not have it */
export const currentAppLanguage = (): string | undefined => i18next.resolvedLanguage;

function onLanguageChange(changed: () => void): () => void {
  i18next.on('languageChanged', changed);
  return () => i18next.off('languageChanged', changed);
}

/** Not `useTranslation`: that suspends until the words load, and on phones the root layout reads the
    language before the provider that loads them has mounted, so the app would never draw */
export function useAppLanguage(): string | undefined {
  const lang = useSyncExternalStore(onLanguageChange, currentAppLanguage, currentAppLanguage);
  return useContext(LanguageSettled) ? lang : undefined;
}

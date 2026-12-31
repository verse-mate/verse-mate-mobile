import i18next from 'i18next';
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

/** False while the reader's language is still being read: on the web the words start in English */
export const LanguageSettled = createContext(true);

/** The language the app's own words are in, which is not the phone's when the app does not have it */
export const currentAppLanguage = (): string | undefined => i18next.resolvedLanguage;

export function useAppLanguage(): string | undefined {
  useTranslation();
  const settled = useContext(LanguageSettled);
  return settled ? currentAppLanguage() : undefined;
}

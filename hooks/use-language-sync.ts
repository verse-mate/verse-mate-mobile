import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { notifyLanguageChanged } from '@/hooks/use-preferred-language';
import { syncWidgetStrings } from '@/hooks/use-shared-widget-prefs';
import { changeLanguage } from '@/lib/i18n';
import { patchUserPreferences } from '@/src/api/generated/sdk.gen';

const LANGUAGE_KEY = '@versemate:preferred_language';
const UNSENT_KEY = `${LANGUAGE_KEY}:unsent`;
const SIGNED_OUT = 'signed-out';

async function applyLanguage(languageCode: string): Promise<void> {
  await AsyncStorage.setItem(LANGUAGE_KEY, languageCode);
  notifyLanguageChanged();
  await changeLanguage(languageCode);
  void syncWidgetStrings(languageCode);
}

export async function chooseLanguage(languageCode: string, userId: string | null): Promise<void> {
  await AsyncStorage.setItem(UNSENT_KEY, userId ?? SIGNED_OUT);
  await applyLanguage(languageCode);
}

let sending: Promise<unknown> = Promise.resolve();

export function sendUnsentLanguage(userId: string): Promise<boolean> {
  const send = async () => {
    const chosenBy = await AsyncStorage.getItem(UNSENT_KEY);
    if (!chosenBy) return false;
    const chosen = await AsyncStorage.getItem(LANGUAGE_KEY);
    if (!chosen || (chosenBy !== SIGNED_OUT && chosenBy !== userId)) {
      await AsyncStorage.removeItem(UNSENT_KEY);
      return false;
    }
    const { error } = await patchUserPreferences({ body: { preferred_language: chosen } });
    if (error) throw error;
    if ((await AsyncStorage.getItem(LANGUAGE_KEY)) === chosen) {
      await AsyncStorage.removeItem(UNSENT_KEY);
    }
    return true;
  };
  const turn = sending.then(send, send);
  sending = turn.catch(() => {});
  return turn;
}

export function useLanguageSync(): void {
  const { user, restoreSession } = useAuth();
  const { isOnline } = useOfflineContext();
  const userId = user?.id ?? null;
  const accountLanguage =
    typeof user?.preferred_language === 'string' ? user.preferred_language : null;
  const settledFor = useRef<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the account's language counts when its session starts; isOnline sends again what could not be sent
  useEffect(() => {
    const sessionStarts = userId !== null && settledFor.current !== userId;
    settledFor.current = userId;
    if (!userId) return;
    const settle = async () => {
      if (await sendUnsentLanguage(userId)) await restoreSession();
      else if (sessionStarts && accountLanguage) await applyLanguage(accountLanguage);
    };
    settle().catch((error) => console.warn('[language] Could not settle the language:', error));
  }, [userId, isOnline]);
}

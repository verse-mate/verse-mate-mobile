import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { cacheAccountLanguage, useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { notifyLanguageChanged } from '@/hooks/use-preferred-language';
import { syncWidgetStrings } from '@/hooks/use-shared-widget-prefs';
import { timeLimitReached } from '@/lib/analytics/app-timings';
import { getAccessToken } from '@/lib/auth/token-storage';
import { changeLanguage } from '@/lib/i18n';
import { patchUserPreferences } from '@/src/api/generated/sdk.gen';

const LANGUAGE_KEY = '@versemate:preferred_language';
const UNSENT_KEY = `${LANGUAGE_KEY}:unsent`;
const SIGNED_OUT = 'signed-out';
const REQUEST_TIMEOUT_MS = 20_000;

async function showLanguage(languageCode: string): Promise<void> {
  notifyLanguageChanged();
  await changeLanguage(languageCode);
  void syncWidgetStrings(languageCode);
}

export async function chooseLanguage(languageCode: string, userId: string | null): Promise<void> {
  await AsyncStorage.multiSet([
    [LANGUAGE_KEY, languageCode],
    [UNSENT_KEY, userId ?? SIGNED_OUT],
  ]);
  await showLanguage(languageCode);
}

export const forgetUnsentLanguage = () => AsyncStorage.removeItem(UNSENT_KEY);

async function readChoice() {
  const [[, chosen], [, chosenBy]] = await AsyncStorage.multiGet([LANGUAGE_KEY, UNSENT_KEY]);
  return { chosen, chosenBy };
}

async function saveToAccount(languageCode: string, token: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(timeLimitReached()), REQUEST_TIMEOUT_MS);
  try {
    const { error } = await patchUserPreferences({
      body: { preferred_language: languageCode },
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (error) throw error;
  } finally {
    clearTimeout(timeout);
  }
}

let sending: Promise<unknown> = Promise.resolve();

export function sendUnsentLanguage(userId: string): Promise<boolean> {
  const sessionToken = getAccessToken();
  const send = async () => {
    const token = await sessionToken;
    if (token !== (await getAccessToken())) return false;
    const { chosen, chosenBy } = await readChoice();
    if (!chosenBy) return false;
    if (!chosen || (chosenBy !== SIGNED_OUT && chosenBy !== userId)) {
      await forgetUnsentLanguage();
      return false;
    }
    if (!token) throw new Error('No session to save the language with');
    await saveToAccount(chosen, token);
    await cacheAccountLanguage(userId, chosen);
    const now = await readChoice();
    if (now.chosen === chosen && now.chosenBy === chosenBy) await forgetUnsentLanguage();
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
    const settle = async (adoptAccountLanguage: boolean) => {
      const sentNow = await sendUnsentLanguage(userId);
      if (settledFor.current !== userId) return;
      if (sentNow) {
        await restoreSession();
      } else if (adoptAccountLanguage && accountLanguage) {
        await AsyncStorage.setItem(LANGUAGE_KEY, accountLanguage);
        await showLanguage(accountLanguage);
      }
    };
    const settleAndReport = (adoptAccountLanguage: boolean) =>
      settle(adoptAccountLanguage).catch((error) =>
        console.warn('[language] Could not settle the language:', error)
      );
    void settleAndReport(sessionStarts);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void settleAndReport(false);
    });
    return () => subscription.remove();
  }, [userId, isOnline]);
}

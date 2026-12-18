/**
 * Safe wrapper for expo-speech-recognition.
 * Uses requireOptionalNativeModule to gracefully handle Expo Go
 * where the native module is unavailable (returns null instead of throwing).
 */

import { requireOptionalNativeModule } from 'expo';
import type { ExpoSpeechRecognitionOptions } from 'expo-speech-recognition';

type SpeechModuleType = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

const SpeechModule = requireOptionalNativeModule<SpeechModuleType>('ExpoSpeechRecognition');

export function isRecognitionAvailable(): boolean {
  try {
    return SpeechModule?.isRecognitionAvailable() ?? false;
  } catch {
    return false;
  }
}

export async function requestPermissions(): Promise<boolean> {
  if (!SpeechModule) return false;
  const { granted } = await SpeechModule.requestPermissionsAsync();
  return granted;
}

/**
 * The language to listen in: the first of the device's languages that the recogniser supports.
 *
 * A device's language tag pairs a language with the region the phone is set to (English in
 * Ukraine is `en-UA`), and the recogniser only knows some of those pairs. Asking for one it does
 * not know fails outright, so a tag it does not know falls back to the same language in a region
 * it does know (`en-UA` becomes `en-US`).
 *
 * `supported` is the recogniser's own list; when it is empty (it could not be read), the device's
 * first tag is used as it is.
 */
export function pickRecognitionLocale(deviceTags: string[], supported: string[]): string {
  const first = deviceTags[0] ?? 'en-US';
  if (supported.length === 0) return first;

  const languageOf = (tag: string) => tag.replace('_', '-').split('-')[0].toLowerCase();
  for (const tag of deviceTags) {
    if (supported.includes(tag)) return tag;
    const language = languageOf(tag);
    const sameLanguage = supported.filter((s) => languageOf(s) === language).sort();
    if (sameLanguage.length > 0) {
      // The language's home region when there is one (de-DE, uk-UA), American English for English
      const home = language === 'en' ? 'en-US' : `${language}-${language.toUpperCase()}`;
      return sameLanguage.includes(home) ? home : sameLanguage[0];
    }
  }
  return supported.includes('en-US') ? 'en-US' : first;
}

/** `pickRecognitionLocale` against the recogniser on this device */
export async function resolveRecognitionLocale(deviceTags: string[]): Promise<string> {
  let supported: string[] = [];
  try {
    supported = (await SpeechModule?.getSupportedLocales({}))?.locales ?? [];
  } catch {
    // Some Android recognition services cannot list their languages; ask for the device's own
  }
  return pickRecognitionLocale(deviceTags, supported);
}

export function startRecognition(options: ExpoSpeechRecognitionOptions): void {
  SpeechModule?.start(options);
}

export function stopRecognition(): void {
  SpeechModule?.stop();
}

export function abortRecognition(): void {
  SpeechModule?.abort();
}

export function getNativeModule() {
  return SpeechModule;
}

export const hasNativeModule = (): boolean => SpeechModule !== null;

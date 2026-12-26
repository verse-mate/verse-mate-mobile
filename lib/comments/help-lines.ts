import { getLocales } from 'expo-localization';

export type HelpLine = 'us' | 'br' | 'elsewhere';

export type HelpHere = { line: HelpLine; region: string | null; emergency: string | null };

const LINES: Record<string, HelpLine> = { US: 'us', BR: 'br' };

const EMERGENCY: Record<string, string> = {
  '911': 'US PR CA MX AR UY PY EC CR PA SV HN DO',
  '192': 'BR',
  '999': 'GB',
  '112': 'AT BE BG CH CY CZ DE DK EE ES FI FR GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK',
  '000': 'AU',
  '111': 'NZ',
};

const emergencyIn = (region: string) =>
  Object.keys(EMERGENCY).find((number) => EMERGENCY[number].split(' ').includes(region)) ?? null;

/** Where to find help, from the region the phone (or the browser) is set to */
export function helpHere(): HelpHere {
  const region = getLocales()[0]?.regionCode?.toUpperCase() ?? null;
  if (!region) return { line: 'elsewhere', region, emergency: null };
  return { line: LINES[region] ?? 'elsewhere', region, emergency: emergencyIn(region) };
}

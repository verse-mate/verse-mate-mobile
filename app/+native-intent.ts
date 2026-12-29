/**
 * While the app is open, the root layout alone opens a link. Expo Router would open it too, and
 * leave a second copy of the screen, or the old one with its sheet, under the one in front.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  return initial ? path : null;
}

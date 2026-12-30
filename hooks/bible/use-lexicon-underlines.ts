/**
 * useLexiconUnderlines — whether the reader draws a gold underline under words with a Greek or Hebrew entry.
 *
 * Never, now. The underline marked the words that could be defined; once every word could be (hold it,
 * then Define), it only striped the page. Its default went off first (Andy, App Store build), and the
 * Settings switch that could turn it back on went too (Andy, 2026-12-29: "no longer need this underline
 * defined words feature since we changed the UX"). The readers keep their underline plumbing, fed false
 * from here; a reader who had switched it on loses it with everyone else.
 */

export interface UseLexiconUnderlinesResult {
  /** Whether the lexicon underline hint is shown: always false. */
  showUnderlines: boolean;
}

const OFF: UseLexiconUnderlinesResult = { showUnderlines: false };

export function useLexiconUnderlines(): UseLexiconUnderlinesResult {
  return OFF;
}

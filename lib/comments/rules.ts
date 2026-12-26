export const COMMENT_LIMIT = 1000;
export const NOTE_LIMIT = 500;
export const CONTACT = 'info@versemate.org';
export const TERMS_URL = 'https://versemate.org/terms';
export const PRIVACY_URL = 'https://versemate.org/privacy';

/** Counted the way the server counts: by character, without the spaces around the text */
export const lengthOf = (text: string) => [...text.trim()].length;

export type LengthProblem = { kind: 'empty' } | { kind: 'tooLong'; written: number; over: number };

export function lengthProblem(draft: string): LengthProblem | null {
  if (draft.length === 0) return null;
  const written = lengthOf(draft);
  if (written === 0) return { kind: 'empty' };
  return written > COMMENT_LIMIT
    ? { kind: 'tooLong', written, over: written - COMMENT_LIMIT }
    : null;
}

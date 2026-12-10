// Test-only mock for @versemate/lexicon.
//
// The real package ships 38 MB of generated TypeScript + JSON via a
// `file:` symlink. Jest's babel transform tries to resolve
// `@babel/runtime/helpers/...` relative to the source file's location
// (outside the mobile repo's node_modules) and fails. Existing tests
// don't actually exercise lexicon loading — ChapterReader just imports
// from the package — so this stub keeps imports resolvable and
// `loadAlignmentFor` returns `null` (the "no alignment" branch falls
// straight through to the legacy WordDefinitionTooltip path).

export type LemmaKey = string;

export interface RelatedWord {
  lemma: string;
  translit: string;
  note: string;
}

export interface LexEntry {
  lemma: string;
  translit: string;
  pronunciation?: string;
  strongs: string;
  pos: string;
  basicGloss: string;
  semanticRange?: string[];
  ntFrequency?: number;
  otFrequency?: number;
  loaded?: boolean;
  related?: RelatedWord[];
  notes?: string;
  notesScope?: readonly string[];
}

export interface AlignedToken {
  surface: string;
  lemma: LemmaKey;
  contextual?: string;
}

export interface ChapterAlignment {
  bookId: number;
  book: string;
  chapter: number;
  version: string;
  verses: Record<number, AlignedToken[]>;
  lexicon: Record<LemmaKey, LexEntry>;
  themeLemmas?: LemmaKey[];
}

export async function loadAlignmentFor(
  _bookId: number,
  _chapter: number,
): Promise<ChapterAlignment | null> {
  return null;
}

export const BOOK_SLUGS: Record<number, string> = { 42: 'luke', 50: 'philippians', 59: 'james' };

export function getBookSlug(bookId: number): string | null {
  return BOOK_SLUGS[bookId] ?? null;
}

export function entryForBook(entry: LexEntry, bookId: number): LexEntry {
  const book = getBookSlug(bookId);
  if (!entry.notesScope || (book && entry.notesScope.includes(book))) return entry;
  const { notes: _notes, ...rest } = entry;
  return rest;
}

export async function loadStrongsIndex(): Promise<Readonly<Record<string, LexEntry>>> {
  return {};
}

export type VerseGlosses = Readonly<Record<number, Readonly<Record<string, string>>>>;

export async function loadVerseGlosses(_bookId: number, _chapter: number): Promise<VerseGlosses> {
  return {};
}

export function strongsGlossKey(strongs: string): string | null {
  const m = /^([GH])(\d+)([A-Za-z]?)$/.exec(strongs.trim());
  return m ? `${m[1]}${m[2].padStart(4, '0')}` : null;
}

export async function lookupLemma(_slug: LemmaKey, _bookId: number): Promise<LexEntry | null> {
  return null;
}

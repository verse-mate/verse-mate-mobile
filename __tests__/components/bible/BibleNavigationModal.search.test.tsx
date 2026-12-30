/**
 * Bible search in the navigation sheet: "Go to" references, verse results,
 * and search mode (the title and tabs fold away while searching).
 *
 * The verse search hook is mocked here; its service is covered by
 * __tests__/services/bible-search.test.ts.
 */

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { mockEastAndWest } from '@/__tests__/mocks/handlers/bible-search.handlers';
import { BibleNavigationModal } from '@/components/bible/BibleNavigationModal';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useRecentBooks } from '@/hooks/bible/use-recent-books';
import { useVerseSearch } from '@/hooks/bible/use-verse-search';
import type { OriginalWord, VerseSearchResult } from '@/lib/bible-search/types';
import { useBibleTestaments, useTopicsSearch } from '@/src/api';

jest.mock('@/src/api');
jest.mock('@/hooks/bible/use-recent-books');
jest.mock('@/hooks/bible/use-verse-search');
let mockBibleVersion = 'NASB1995';
jest.mock('@/hooks/use-bible-version', () => ({
  useBibleVersion: () => ({ bibleVersion: mockBibleVersion, isLoading: false }),
}));
const mockLoadStrongsIndex = jest.fn();
jest.mock('@versemate/lexicon', () => ({
  ...jest.requireActual('../../../__mocks__/@versemate/lexicon'),
  loadStrongsIndex: () => mockLoadStrongsIndex(),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
// The Define sheet looks words up in the dictionaries; here it only says which word it shows
jest.mock('@/components/bible/WordDefinitionTooltip', () => ({
  WordDefinitionTooltip: ({ visible, word }: { visible: boolean; word: string }) => {
    const { createElement } = require('react');
    const { Text } = require('react-native');
    return visible ? createElement(Text, { testID: 'definition-sheet' }, word) : null;
  },
}));
jest.mock('@/components/bible/LexiconPopover', () => ({
  LexiconPopover: ({
    visible,
    entry,
    apiLang,
  }: {
    visible: boolean;
    entry: { strongs: string; basicGloss: string };
    apiLang?: string;
  }) => {
    const { createElement } = require('react');
    const { Text } = require('react-native');
    return visible
      ? createElement(
          Text,
          { testID: 'lexicon-card' },
          `${entry.strongs} ${entry.basicGloss} ${apiLang ?? 'bundled'}`
        )
      : null;
  },
}));
jest.mock('@/services/dictionary-service', () => ({
  lookupWord: jest.fn(async (word: string) => ({
    word,
    source: word === 'east' ? 'easton' : 'none',
  })),
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

beforeAll(() => {
  const { Gesture } = require('react-native-gesture-handler');
  if (!Gesture.Simultaneous) {
    Gesture.Simultaneous = (...gestures: unknown[]) => gestures[0];
  }
});

const books = [
  { id: 19, name: 'Psalms', testament: 'OT' as const, chapterCount: 150 },
  { id: 40, name: 'Matthew', testament: 'NT' as const, chapterCount: 28 },
  { id: 43, name: 'John', testament: 'NT' as const, chapterCount: 21 },
  { id: 45, name: 'Romans', testament: 'NT' as const, chapterCount: 16 },
  { id: 62, name: '1 John', testament: 'NT' as const, chapterCount: 5 },
];

const inactiveSearch = {
  active: false,
  isPending: false,
  isError: false,
  results: [] as VerseSearchResult[],
  totals: null,
  books: null,
  source: 'online' as const,
  hasMore: false,
  isLoadingMore: false,
  loadMore: jest.fn(),
  filters: {} as { testament?: 'OT' | 'NT'; book?: number; word?: string },
  setFilters: jest.fn(),
  originalWords: [] as OriginalWord[],
  wordTotal: null as number | null,
};

const agape: OriginalWord = {
  strongs: 'G0026',
  lemma: 'ἀγάπη',
  translit: 'agapē',
  gloss: 'love',
  kjvWords: ['love', 'charity'],
  language: 'greek',
  verseCount: 106,
};

const renderSheet = (props: Partial<React.ComponentProps<typeof BibleNavigationModal>> = {}) => {
  const handlers = {
    onClose: jest.fn(),
    onSelectChapter: jest.fn(),
    onSelectVerse: jest.fn(),
  };
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ThemeProvider>
        <BibleNavigationModal
          visible
          currentBookId={43}
          currentChapter={1}
          {...handlers}
          {...props}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
  return { ...handlers, input: screen.getByTestId('books-search-input') };
};

describe('BibleNavigationModal search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBibleVersion = 'NASB1995';
    mockLoadStrongsIndex.mockReset();
    mockLoadStrongsIndex.mockReturnValue(new Promise(() => {}));
    jest.mocked(useBibleTestaments).mockReturnValue({ data: books } as never);
    jest.mocked(useTopicsSearch).mockReturnValue({ data: [] } as never);
    jest.mocked(useRecentBooks).mockReturnValue({
      recentBooks: [],
      addRecentBook: jest.fn(),
      clearRecentBooks: jest.fn(),
      isLoading: false,
    } as never);
    jest.mocked(useVerseSearch).mockReturnValue(inactiveSearch);
  });

  it('turns a typed reference into a Go to row and opens the verse', () => {
    const { input, onSelectVerse } = renderSheet();
    fireEvent.changeText(input, 'jn 3.16');

    expect(screen.getByText('John 3:16')).toBeTruthy();
    fireEvent.press(screen.getByTestId('go-to-0'));
    // A typed reference marks the verse instead of opening Verse Insight (web #324).
    expect(onSelectVerse).toHaveBeenCalledWith(43, 3, 16, undefined, { mark: true });
  });

  it('jumps to a typed reference from the keyboard Search key', () => {
    const { input, onSelectVerse } = renderSheet();
    fireEvent.changeText(input, 'Rom 8:28-39');
    fireEvent(input, 'submitEditing');
    expect(onSelectVerse).toHaveBeenCalledWith(45, 8, 28, 39, { mark: true });
  });

  it('goes to a chapter reference without a verse', () => {
    const { input, onSelectChapter, onSelectVerse } = renderSheet();
    fireEvent.changeText(input, 'Ps 23');
    fireEvent.press(screen.getByTestId('go-to-0'));
    expect(onSelectChapter).toHaveBeenCalledWith(19, 23);
    expect(onSelectVerse).not.toHaveBeenCalled();
  });

  it('does not search verse text for a reference', () => {
    const { input } = renderSheet();
    fireEvent.changeText(input, 'John 3:16');
    expect(jest.mocked(useVerseSearch)).toHaveBeenLastCalledWith(
      'John 3:16',
      'NASB1995',
      false,
      undefined
    );
  });

  it('lists verse results with the matched words in bold, exact phrase first', () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'east and west');

    expect(screen.getByText('Exact phrase')).toBeTruthy();
    expect(screen.getByText('All words')).toBeTruthy();
    expect(screen.getByText('2 verses')).toBeTruthy();
    const row = screen.getByTestId('verse-result-40-8-11');
    expect(row).toBeTruthy();
    // The three matched words render as nested bold Text.
    expect(screen.getAllByText('east').length).toBeGreaterThan(0);
  });

  it('opens a verse result in the reader', () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
    });
    const { input, onSelectVerse } = renderSheet();
    fireEvent.changeText(input, 'east and west');
    fireEvent.press(screen.getByTestId('verse-result-19-103-12'));
    // A verse-text result is marked too, no Verse Insight (Andy, #399).
    expect(onSelectVerse).toHaveBeenCalledWith(19, 103, 12, undefined, { mark: true });
  });

  it('pushes the reader route when the screen gives no verse handler', () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
    });
    const { input } = renderSheet({ onSelectVerse: undefined });
    fireEvent.changeText(input, 'east and west');
    fireEvent.press(screen.getByTestId('verse-result-40-8-11'));
    expect(router.push).toHaveBeenCalledWith('/bible/40/8?verse=11&mark=1');
  });

  it('marks a typed reference when the screen gives no verse handler', () => {
    const { input } = renderSheet({ onSelectVerse: undefined });
    fireEvent.changeText(input, 'jn 3.16');
    fireEvent.press(screen.getByTestId('go-to-0'));
    expect(router.push).toHaveBeenCalledWith('/bible/43/3?verse=16&mark=1');
  });

  describe('a book name before the words (web #324)', () => {
    const scopedResults = {
      ...inactiveSearch,
      active: true,
      results: [mockEastAndWest.results[1]] as VerseSearchResult[],
      totals: { exact: 0, words: 1 },
      books: [mockEastAndWest.books[0]] as never,
      filters: { book: 19 },
    };

    it('searches the words in that book and says so', () => {
      jest.mocked(useVerseSearch).mockReturnValue(scopedResults);
      const { input } = renderSheet();
      fireEvent.changeText(input, 'Psalms east');

      expect(jest.mocked(useVerseSearch)).toHaveBeenLastCalledWith('east', 'NASB1995', true, 19);
      expect(screen.getByTestId('verse-search-scope')).toHaveTextContent(
        /Searching “east” in Psalms/
      );
      // The scope replaces the filter chips, which would contradict it.
      expect(screen.queryByTestId('verse-filter-all')).toBeNull();
    });

    it('widens to all books from "Search all books"', () => {
      jest.mocked(useVerseSearch).mockReturnValue(scopedResults);
      const { input } = renderSheet();
      fireEvent.changeText(input, 'Psalms east');
      fireEvent.press(screen.getByTestId('verse-search-scope-all'));

      expect(jest.mocked(useVerseSearch)).toHaveBeenLastCalledWith(
        'Psalms east',
        'NASB1995',
        true,
        undefined
      );
      expect(screen.queryByTestId('verse-search-scope')).toBeNull();
    });

    it('leaves a phrase alone when its first word only looks like a book', () => {
      const { input } = renderSheet();
      fireEvent.changeText(input, 'east and west');
      expect(jest.mocked(useVerseSearch)).toHaveBeenLastCalledWith(
        'east and west',
        'NASB1995',
        true,
        undefined
      );
    });
  });

  it('filters by testament from the chips', () => {
    const setFilters = jest.fn();
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
      setFilters,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'east and west');
    fireEvent.press(screen.getByTestId('verse-filter-nt'));
    expect(setFilters).toHaveBeenCalledWith({ testament: 'NT' });
  });

  it('offers the definition of a single searched word, next to All', async () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'east');
    expect(screen.getByTestId('verse-filter-all')).toBeTruthy();
    expect(screen.queryByTestId('definition-sheet')).toBeNull();
    fireEvent.press(await screen.findByTestId('verse-filter-definition'));
    expect(screen.getByTestId('definition-sheet')).toHaveTextContent('east');
  });

  it('opens the Greek word’s lexicon card from Definition, not the English dictionary', async () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      totals: { exact: 0, words: 0 },
      books: [],
      originalWords: [agape],
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'agape');
    fireEvent.press(await screen.findByTestId('verse-filter-definition'));
    expect(screen.getByTestId('lexicon-card')).toHaveTextContent(/^G0026 /);
    expect(screen.queryByTestId('definition-sheet')).toBeNull();
  });

  it('opens the chosen Greek or Hebrew word’s card when several are offered', async () => {
    const zoe: OriginalWord = { ...agape, strongs: 'G2222', lemma: 'ζωή', translit: 'zōē' };
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      totals: { exact: 0, words: 0 },
      books: [],
      originalWords: [agape, zoe],
      filters: { word: 'G2222' },
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'zoe');
    fireEvent.press(await screen.findByTestId('verse-filter-definition'));
    expect(screen.getByTestId('lexicon-card')).toHaveTextContent(/^G2222 /);
  });

  it('fills the card from the bundled lexicon, and a late load never lands on another word', async () => {
    const zoe: OriginalWord = { ...agape, strongs: 'G2222', lemma: 'ζωή', translit: 'zōē' };
    let resolveIndex: (index: Record<string, unknown>) => void = () => {};
    mockLoadStrongsIndex.mockReturnValue(
      new Promise((resolve) => {
        resolveIndex = resolve;
      })
    );
    const search = {
      ...inactiveSearch,
      active: true,
      totals: { exact: 0, words: 0 },
      books: [],
      originalWords: [agape, zoe],
      filters: { word: 'G0026' },
    };
    jest.mocked(useVerseSearch).mockReturnValue(search);
    const { input } = renderSheet();
    fireEvent.changeText(input, 'agape');
    fireEvent.press(await screen.findByTestId('verse-filter-definition'));
    jest.mocked(useVerseSearch).mockReturnValue({ ...search, filters: { word: 'G2222' } });
    fireEvent.changeText(input, 'zoe');
    fireEvent.press(await screen.findByTestId('verse-filter-definition'));
    await act(async () => {
      resolveIndex({
        G0026: { ...agape, strongs: 'G0026', pos: 'Noun', basicGloss: 'divine love' },
        G2222: { ...zoe, strongs: 'G2222', pos: 'Noun', basicGloss: 'life itself' },
      });
    });
    expect(screen.getByTestId('lexicon-card')).toHaveTextContent('G2222 life itself bundled');
  });

  it('asks for the card in the reader’s language for a non-English Bible', async () => {
    mockBibleVersion = 'LSG';
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      totals: { exact: 0, words: 0 },
      books: [],
      originalWords: [agape],
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'agape');
    fireEvent.press(await screen.findByTestId('verse-filter-definition'));
    expect(screen.getByTestId('lexicon-card')).toHaveTextContent('G0026 love fr');
    expect(mockLoadStrongsIndex).not.toHaveBeenCalled();
  });

  it('offers no definition for a word no dictionary has and no Greek or Hebrew word matches', async () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'eastward');
    await screen.findByTestId('verse-filter-all');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(screen.queryByTestId('verse-filter-definition')).toBeNull();
  });

  it('offers no definition for a phrase', () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'east and west');
    expect(screen.getByTestId('verse-filter-all')).toBeTruthy();
    expect(screen.queryByTestId('verse-filter-definition')).toBeNull();
  });

  it('offers the Greek word a search names, and its verses on a tap', () => {
    const setFilters = jest.fn();
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
      originalWords: [agape],
      setFilters,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'agape');
    const chip = screen.getByTestId('verse-filter-word-G0026');
    expect(chip).toHaveTextContent('agapē · Greek 106');
    fireEvent.press(chip);
    expect(setFilters).toHaveBeenCalledWith({ word: 'G0026' });
  });

  it('lists the Greek word’s verses by itself when no English verse has the word', () => {
    const setFilters = jest.fn();
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      totals: { exact: 0, words: 0 },
      books: [],
      originalWords: [agape],
      setFilters,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'agape');
    expect(setFilters).toHaveBeenCalledWith({ word: 'G0026' });
  });

  it('chooses the word again after the text changed and came back', () => {
    // Found on the Galaxy: "agape", then "agapeh", then "agape" again chose nothing
    const setFilters = jest.fn();
    const answers = new Map<string, ReturnType<typeof useVerseSearch>>();
    // Only "agape" names a Greek word, as the server answers; one answer object per text
    jest.mocked(useVerseSearch).mockImplementation((query: string) => {
      const text = query.trim();
      if (!answers.has(text)) {
        answers.set(text, {
          ...inactiveSearch,
          active: true,
          totals: { exact: 0, words: 0 },
          books: [],
          originalWords: text === 'agape' ? [agape] : [],
          setFilters,
        });
      }
      return answers.get(text) as ReturnType<typeof useVerseSearch>;
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'agape');
    fireEvent.changeText(input, 'agapeh');
    fireEvent.changeText(input, 'agape');
    expect(setFilters).toHaveBeenCalledTimes(2);
    expect(setFilters).toHaveBeenLastCalledWith({ word: 'G0026' });
  });

  it('shows the chosen word with its English, and leaves out the text search’s book chips', () => {
    jest.mocked(useVerseSearch).mockReturnValue({
      ...inactiveSearch,
      active: true,
      results: mockEastAndWest.results as VerseSearchResult[],
      totals: mockEastAndWest.totals,
      books: mockEastAndWest.books as never,
      originalWords: [agape],
      filters: { word: 'G0026' },
      wordTotal: 106,
    });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'agape');
    expect(screen.getByTestId('verse-search-word')).toHaveTextContent(
      'ἀγάπηagapē · G26 — KJV: love, charity'
    );
    expect(screen.getByTestId('verse-search-header')).toHaveTextContent(/106 verses/);
    expect(screen.queryByTestId('verse-filter-nt')).toBeNull();
    expect(screen.getByTestId('verse-filter-all')).toHaveTextContent('All 2');
  });

  it('says so when nothing matches', () => {
    jest.mocked(useVerseSearch).mockReturnValue({ ...inactiveSearch, active: true });
    const { input } = renderSheet();
    fireEvent.changeText(input, 'zzqx');
    expect(screen.getByTestId('verse-search-status')).toHaveTextContent(
      'No verses match "zzqx". Try fewer words or check the spelling.'
    );
  });

  it('enters search mode when the field is focused, and its arrow leaves it, clearing the text', () => {
    // The arrow is hidden from accessibility until search mode, and the title
    // and tabs are hidden in it; RNTL skips hidden elements by default.
    const hidden = { includeHiddenElements: true };
    const { input } = renderSheet();
    expect(screen.getByTestId('search-chrome')).toBeTruthy();
    expect(screen.queryByTestId('search-mode-back')).toBeNull();

    fireEvent(input, 'focus');
    expect(screen.queryByTestId('search-chrome')).toBeNull();
    expect(screen.getByTestId('search-chrome', hidden).props.pointerEvents).toBe('none');

    fireEvent.changeText(input, 'love');
    fireEvent.press(screen.getByTestId('search-mode-back'));
    expect(screen.getByTestId('search-chrome')).toBeTruthy();
    expect(screen.queryByTestId('search-mode-back')).toBeNull();
    expect(screen.getByTestId('books-search-input').props.value).toBe('');
  });
});

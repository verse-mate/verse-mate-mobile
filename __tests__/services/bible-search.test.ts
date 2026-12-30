import { HttpResponse, http } from 'msw';
import { mockEastAndWest } from '@/__tests__/mocks/handlers/bible-search.handlers';
import { server } from '@/__tests__/mocks/server';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import { findOriginalWords, searchOriginalWordVerses, searchVerses } from '@/services/bible-search';
import { hasOfflineVerses, searchVersesOffline } from '@/services/offline/verse-search';

jest.mock('@/services/offline/verse-search', () => ({
  hasOfflineVerses: jest.fn(),
  searchVersesOffline: jest.fn(),
}));

const SEARCH_URL = `${resolveApiBaseUrl()}/bible/search`;
const offlinePage = {
  results: [],
  nextCursor: null,
  totals: { exact: 0, words: 0 },
  books: [],
  source: 'offline' as const,
};

const request = (overrides: Partial<Parameters<typeof searchVerses>[0]> = {}) => ({
  q: 'east and west',
  versionKey: 'NASB1995',
  filters: {},
  cursor: null,
  isOnline: true,
  ...overrides,
});

describe('searchVerses', () => {
  beforeEach(() => {
    jest.mocked(hasOfflineVerses).mockReset();
    jest.mocked(searchVersesOffline).mockReset().mockResolvedValue(offlinePage);
  });

  it('asks the API, with the version, filters and cursor, and marks the page online', async () => {
    let seen = new URLSearchParams();
    server.use(
      http.get(SEARCH_URL, ({ request: req }) => {
        seen = new URL(req.url).searchParams;
        return HttpResponse.json(mockEastAndWest);
      })
    );

    const page = await searchVerses(
      request({ filters: { testament: 'NT', book: 40 }, cursor: '20' })
    );

    expect(page.source).toBe('online');
    expect(page.results[0].bookName).toBe('Matthew');
    expect(Object.fromEntries(seen)).toEqual({
      q: 'east and west',
      bible_version: 'NASB1995',
      limit: '20',
      testament: 'NT',
      book: '40',
      cursor: '20',
    });
    expect(searchVersesOffline).not.toHaveBeenCalled();
  });

  it('falls back to the device when the request fails and the version is downloaded', async () => {
    server.use(http.get(SEARCH_URL, () => HttpResponse.error()));
    jest.mocked(hasOfflineVerses).mockResolvedValue(true);

    const page = await searchVerses(request());

    expect(page.source).toBe('offline');
    expect(searchVersesOffline).toHaveBeenCalled();
  });

  it('fails when the request fails and nothing is on the device', async () => {
    server.use(http.get(SEARCH_URL, () => new HttpResponse(null, { status: 503 })));
    jest.mocked(hasOfflineVerses).mockResolvedValue(false);

    await expect(searchVerses(request())).rejects.toThrow('HTTP 503');
  });

  it('goes straight to the device when offline', async () => {
    jest.mocked(hasOfflineVerses).mockResolvedValue(true);

    const page = await searchVerses(request({ isOnline: false }));

    expect(page.source).toBe('offline');
  });

  it('does not fall back for a search the user typed past', async () => {
    server.use(
      http.get(SEARCH_URL, async () => {
        await new Promise((r) => setTimeout(r, 50));
        return HttpResponse.json(mockEastAndWest);
      })
    );
    jest.mocked(hasOfflineVerses).mockResolvedValue(true);
    const controller = new AbortController();

    const pending = searchVerses(request({ signal: controller.signal }));
    controller.abort();

    await expect(pending).rejects.toThrow();
    expect(searchVersesOffline).not.toHaveBeenCalled();
  });
});

describe('Greek and Hebrew words', () => {
  it('asks for the words a search names', async () => {
    let asked = '';
    server.use(
      http.get(`${SEARCH_URL}/original-words`, ({ request: req }) => {
        asked = new URL(req.url).searchParams.get('q') ?? '';
        return HttpResponse.json({
          words: [
            {
              strongs: 'G0026',
              lemma: 'ἀγάπη',
              translit: 'agapē',
              gloss: 'love',
              kjvWords: ['love', 'charity'],
              language: 'greek',
              verseCount: 106,
            },
          ],
        });
      })
    );
    const words = await findOriginalWords('agape');
    expect(asked).toBe('agape');
    expect(words.map((w) => w.strongs)).toEqual(['G0026']);
  });

  it('turns a word’s verses into a search page, leaving out verses the version lacks', async () => {
    let url = new URL('http://x');
    server.use(
      http.get(`${SEARCH_URL}/original-words/:strongs`, ({ request: req }) => {
        url = new URL(req.url);
        return HttpResponse.json({
          strongs: 'G0026',
          total: 106,
          results: [
            { bookId: 40, bookName: 'Matthew', chapter: 24, verse: 12, text: 'the love of many' },
            { bookId: 45, bookName: 'Romans', chapter: 16, verse: 24, text: null },
          ],
          nextCursor: '45.16.24',
        });
      })
    );
    const page = await searchOriginalWordVerses({
      strongs: 'G0026',
      versionKey: 'NASB1995',
      cursor: '40.1.1',
    });
    expect(url.pathname).toMatch(/\/bible\/search\/original-words\/G0026$/);
    expect(url.searchParams.get('bible_version')).toBe('NASB1995');
    expect(url.searchParams.get('cursor')).toBe('40.1.1');
    expect(page).toEqual({
      results: [
        {
          match: 'words',
          bookId: 40,
          bookName: 'Matthew',
          chapter: 24,
          verse: 12,
          text: 'the love of many',
          highlights: [],
        },
      ],
      nextCursor: '45.16.24',
      totals: { exact: 0, words: 106 },
      books: null,
      source: 'online',
    });
  });
});

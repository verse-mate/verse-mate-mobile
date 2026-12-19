import { HttpResponse, http } from 'msw';
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import * as syncService from '@/services/offline/offline-sync-service';
import * as sqliteManager from '@/services/offline/sqlite-manager';
import type { SyncProgress } from '@/services/offline/types';
import { advanceUserDataEpoch, currentUserDataEpoch } from '@/services/offline/user-data-epoch';
import { server } from '../../mocks/server';

const API_URL = resolveApiBaseUrl();

// Mock dependencies
jest.mock('@/lib/api/authenticated-fetch', () => ({
  authenticatedFetch: jest.fn(),
}));

jest.mock('@/services/offline/sqlite-manager', () => {
  const getPendingSyncActions = jest.fn();
  const deleteSyncAction = jest.fn();
  const queued = async (): Promise<{ id: number }[]> => (await getPendingSyncActions()) ?? [];
  return {
    getPendingSyncActions,
    nextSyncAction: jest.fn(
      async (afterId: number) => (await queued()).find((row) => row.id > afterId) ?? null
    ),
    startSyncAction: jest.fn(
      async (id: number) => (await queued()).find((row) => row.id === id) ?? null
    ),
    finishSyncAction: jest.fn(async (action: { id: number }) => deleteSyncAction(action.id)),
    updateSyncActionStatus: jest.fn(),
    parkSyncAction: jest.fn(),
    getUserDataOwner: jest.fn().mockResolvedValue(null),
    deleteSyncAction,
    addSyncAction: jest.fn(),
    insertBibleVerses: jest.fn(),
    saveMetadata: jest.fn(),
    isBibleVersionDownloaded: jest.fn(),
    isCommentaryDownloaded: jest.fn(),
    isTopicsDownloaded: jest.fn(),
    insertCommentaries: jest.fn(),
    insertTopics: jest.fn(),
    insertUserNotes: jest.fn(),
    insertUserHighlights: jest.fn(),
    insertUserBookmarks: jest.fn(),
    getLastSyncTime: jest.fn(),
    getTotalStorageUsed: jest.fn(),
    initDatabase: jest.fn().mockResolvedValue({}),
    downloadUserData: jest.fn().mockResolvedValue(undefined),
    deleteCommentaries: jest.fn(),
    deleteTopics: jest.fn(),
    deleteBibleVersion: jest.fn(),
    deleteBibleBook: jest.fn(),
    insertBibleVersesForBook: jest.fn(),
    getAllMetadata: jest.fn(),
    getMetadata: jest.fn(),
    settleSyncedLocalHighlight: jest.fn(),
    storeDownloadedUserData: jest.fn(),
  };
});

// Mock global fetch
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

const mockManifest = {
  bible_versions: [
    {
      key: 'en-KJV',
      language: 'en',
      name: 'KJV',
      size_bytes: 1000,
      url: 'http://test/kjv',
      updated_at: '2024-01-01',
    },
    {
      key: 'pt-ACF',
      language: 'pt',
      name: 'ACF',
      size_bytes: 2000,
      url: 'http://test/acf',
      updated_at: '2024-01-01',
    },
  ],
  commentary_languages: [
    {
      code: 'en',
      name: 'English',
      size_bytes: 500,
      url: 'http://test/commentary-en',
      updated_at: '2024-01-01',
    },
  ],
  topic_languages: [
    {
      code: 'en',
      name: 'English',
      size_bytes: 300,
      url: 'http://test/topics-en',
      updated_at: '2024-01-01',
    },
  ],
};

describe('OfflineSyncService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (authenticatedFetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
      text: () => Promise.resolve('{}'),
    });
  });

  describe('processSyncQueue', () => {
    it('does nothing if queue is empty', async () => {
      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([]);

      const result = await syncService.processSyncQueue();

      expect(authenticatedFetch).not.toHaveBeenCalled();
      expect(result).toEqual({ total: 0, succeeded: 0, failed: 0, rejected: 0, nextRetryAt: null });
    });

    it('stops replaying the queue once the user data is forgotten by a sign out', async () => {
      const note = (id: number) => ({
        id,
        type: 'NOTE',
        action: 'CREATE',
        payload: JSON.stringify({ book_id: 1, chapter_number: 1, content: `Note ${id}` }),
        retry_count: 0,
      });
      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([note(1), note(2)]);
      (authenticatedFetch as jest.Mock).mockImplementationOnce(async () => {
        advanceUserDataEpoch();
        return { ok: true, status: 200 };
      });

      await syncService.processSyncQueue();

      expect(authenticatedFetch).toHaveBeenCalledTimes(1);
      expect(sqliteManager.updateSyncActionStatus).not.toHaveBeenCalledWith(2, 'SYNCING');
      expect(sqliteManager.deleteSyncAction).not.toHaveBeenCalled();
    });

    it('leaves the queue rows alone when a sign out lands while an action fails', async () => {
      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([
        {
          id: 3,
          type: 'NOTE',
          action: 'CREATE',
          payload: JSON.stringify({ book_id: 1, chapter_number: 1, content: 'Note 3' }),
          retry_count: 0,
        },
      ]);
      (authenticatedFetch as jest.Mock).mockImplementationOnce(async () => {
        advanceUserDataEpoch();
        throw new TypeError('Network request failed');
      });

      await syncService.processSyncQueue();

      expect(sqliteManager.updateSyncActionStatus).not.toHaveBeenCalledWith(3, 'FAILED', 1);
    });

    it('processes a pending note creation', async () => {
      const mockAction = {
        id: 1,
        type: 'NOTE',
        action: 'CREATE',
        payload: JSON.stringify({ book_id: 1, chapter_number: 1, content: 'Test Note' }),
        retry_count: 0,
      };

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([mockAction]);

      await syncService.processSyncQueue();

      expect(sqliteManager.startSyncAction).toHaveBeenCalledWith(1);
      expect(authenticatedFetch).toHaveBeenCalledWith(
        expect.stringContaining('/bible/book/note/add'),
        expect.objectContaining({
          method: 'POST',
          body: mockAction.payload,
        })
      );
      expect(sqliteManager.deleteSyncAction).toHaveBeenCalledWith(1);
    });

    describe('a highlight created offline', () => {
      const queued = (id: number) => ({
        id,
        type: 'HIGHLIGHT',
        action: 'CREATE',
        payload: JSON.stringify({
          user_id: 'u',
          book_id: 10,
          chapter_number: 9,
          start_verse: 11,
          end_verse: 12,
          start_char: 90,
          end_char: 12,
          color: 'yellow',
        }),
        retry_count: 0,
      });
      const serverRow = {
        highlight_id: 501,
        book_id: 10,
        chapter_number: 9,
        start_verse: 11,
        end_verse: 12,
        start_char: 90,
        end_char: 12,
        color: 'yellow',
        updated_at: '2026-10-29T00:00:00Z',
      };

      it('replaces its temporary local row and any merged ones with the server row', async () => {
        (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([queued(7)]);
        (authenticatedFetch as jest.Mock).mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              highlight: serverRow,
              merged_highlight_ids: [40, 41],
            }),
        });

        const result = await syncService.processSyncQueue();

        expect(sqliteManager.settleSyncedLocalHighlight).toHaveBeenCalledWith(
          serverRow,
          [40, 41],
          currentUserDataEpoch()
        );
        expect(sqliteManager.deleteSyncAction).toHaveBeenCalledWith(7);
        expect(result).toEqual({
          total: 1,
          succeeded: 1,
          failed: 0,
          rejected: 0,
          nextRetryAt: null,
        });
      });

      it('counts a refusal (HTTP 200, success: false) as rejected, not a sync', async () => {
        (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([queued(8)]);
        (authenticatedFetch as jest.Mock).mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: false, error: 'Highlight overlaps' }),
        });

        const result = await syncService.processSyncQueue();

        expect(sqliteManager.parkSyncAction).toHaveBeenCalledWith(8, 1, 'refused');
        expect(sqliteManager.deleteSyncAction).not.toHaveBeenCalled();
        expect(sqliteManager.settleSyncedLocalHighlight).not.toHaveBeenCalled();
        expect(result).toEqual({
          total: 1,
          succeeded: 0,
          failed: 0,
          rejected: 1,
          nextRetryAt: null,
        });
      });
    });

    it('processes a pending highlight deletion', async () => {
      const mockAction = {
        id: 2,
        type: 'HIGHLIGHT',
        action: 'DELETE',
        payload: JSON.stringify({ highlight_id: 123 }),
        retry_count: 0,
      };

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([mockAction]);

      await syncService.processSyncQueue();

      expect(authenticatedFetch).toHaveBeenCalledWith(
        expect.stringContaining('/bible/highlight/123'),
        expect.objectContaining({ method: 'DELETE' })
      );
      expect(sqliteManager.deleteSyncAction).toHaveBeenCalledWith(2);
    });

    it('handles bookmark deletion with query params', async () => {
      const mockAction = {
        id: 3,
        type: 'BOOKMARK',
        action: 'DELETE',
        payload: JSON.stringify({ book_id: 1, chapter_number: 1 }),
        retry_count: 0,
      };

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([mockAction]);

      await syncService.processSyncQueue();

      expect(authenticatedFetch).toHaveBeenCalledWith(
        expect.stringContaining('/bible/book/bookmark/remove?book_id=1&chapter_number=1'),
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('increments retry count on failure', async () => {
      const mockAction = {
        id: 4,
        type: 'NOTE',
        action: 'UPDATE',
        payload: JSON.stringify({ note_id: 'abc', content: 'Updated' }),
        retry_count: 1,
      };

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([mockAction]);
      (authenticatedFetch as jest.Mock).mockRejectedValueOnce(new Error('Network error'));

      await syncService.processSyncQueue();

      expect(sqliteManager.updateSyncActionStatus).toHaveBeenCalledWith(
        4,
        'FAILED',
        2,
        expect.any(Number)
      );
      expect(sqliteManager.deleteSyncAction).not.toHaveBeenCalled();
    });

    it('keeps a change the server refused instead of deleting it', async () => {
      const mockAction = {
        id: 5,
        type: 'NOTE',
        action: 'CREATE',
        payload: JSON.stringify({ book_id: 1, chapter_number: 1, content: 'Test Note' }),
        retry_count: 0,
      };

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([mockAction]);
      (authenticatedFetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 422 });

      const result = await syncService.processSyncQueue();

      expect(sqliteManager.parkSyncAction).toHaveBeenCalledWith(5, 1, 'refused');
      expect(sqliteManager.deleteSyncAction).not.toHaveBeenCalled();
      expect(result).toEqual({
        total: 1,
        succeeded: 0,
        failed: 0,
        rejected: 1,
        nextRetryAt: null,
      });
    });

    it('treats a delete of something already gone (404) as synced', async () => {
      const mockAction = {
        id: 6,
        type: 'HIGHLIGHT',
        action: 'DELETE',
        payload: JSON.stringify({ highlight_id: 456 }),
        retry_count: 0,
      };

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue([mockAction]);
      (authenticatedFetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 404 });

      await syncService.processSyncQueue();

      expect(sqliteManager.deleteSyncAction).toHaveBeenCalledWith(6);
    });

    it('[T-004] returns { total, succeeded, failed } with correct counts on success', async () => {
      const actions = [
        {
          id: 10,
          type: 'NOTE',
          action: 'CREATE',
          payload: JSON.stringify({ book_id: 1, chapter_number: 1, content: 'A' }),
          retry_count: 0,
        },
        {
          id: 11,
          type: 'HIGHLIGHT',
          action: 'CREATE',
          payload: JSON.stringify({ book_id: 1, start_verse: 1, end_verse: 1 }),
          retry_count: 0,
        },
      ];

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue(actions);

      const result = await syncService.processSyncQueue();

      expect(result).toEqual({ total: 2, succeeded: 2, failed: 0, rejected: 0, nextRetryAt: null });
    });

    it('[T-004] returns correct counts when some actions fail', async () => {
      const actions = [
        {
          id: 20,
          type: 'NOTE',
          action: 'CREATE',
          payload: JSON.stringify({ book_id: 1, chapter_number: 1, content: 'A' }),
          retry_count: 0,
        },
        {
          id: 21,
          type: 'BOOKMARK',
          action: 'CREATE',
          payload: JSON.stringify({ book_id: 1, chapter_number: 1 }),
          retry_count: 0,
        },
      ];

      (sqliteManager.getPendingSyncActions as jest.Mock).mockResolvedValue(actions);
      // First action succeeds, second fails
      (authenticatedFetch as jest.Mock)
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) })
        .mockRejectedValueOnce(new Error('Network error'));

      const result = await syncService.processSyncQueue();

      expect(result).toEqual({
        total: 2,
        succeeded: 1,
        failed: 1,
        rejected: 0,
        nextRetryAt: expect.any(Number),
      });
    });
  });

  describe('fetchManifest', () => {
    it('fetches manifest from API', async () => {
      server.use(
        http.get(`${API_URL}/offline/manifest`, () => {
          return HttpResponse.json(mockManifest);
        })
      );

      const result = await syncService.fetchManifest();
      expect(result).toEqual(mockManifest);
    });
  });

  describe('buildLanguageBundles', () => {
    it('groups bible versions, commentaries, and topics by language code', () => {
      const bundles = syncService.buildLanguageBundles(mockManifest);

      expect(bundles).toHaveLength(2);
      const enBundle = bundles.find((b) => b.languageCode === 'en');
      const ptBundle = bundles.find((b) => b.languageCode === 'pt');

      expect(enBundle).toBeDefined();
      expect(enBundle?.bibleVersions).toHaveLength(1);
      expect(enBundle?.hasCommentaries).toBe(true);
      expect(enBundle?.hasTopics).toBe(true);
      expect(enBundle?.totalSizeBytes).toBe(1800); // 1000 + 500 + 300

      expect(ptBundle).toBeDefined();
      expect(ptBundle?.bibleVersions).toHaveLength(1);
      expect(ptBundle?.hasCommentaries).toBe(false);
      expect(ptBundle?.hasTopics).toBe(false);
    });

    it('returns empty array for empty manifest', () => {
      const bundles = syncService.buildLanguageBundles({
        bible_versions: [],
        commentary_languages: [],
        topic_languages: [],
      });
      expect(bundles).toHaveLength(0);
    });

    it('normalizes language codes (en-US → en)', () => {
      const manifest = {
        bible_versions: [
          {
            key: 'en-US-KJV',
            language: 'en-US',
            name: 'KJV',
            size_bytes: 100,
            url: '',
            updated_at: '2024-01-01',
          },
          {
            key: 'en-GB-KJV',
            language: 'en-GB',
            name: 'KJV GB',
            size_bytes: 100,
            url: '',
            updated_at: '2024-01-01',
          },
        ],
        commentary_languages: [],
        topic_languages: [],
      };
      const bundles = syncService.buildLanguageBundles(manifest);
      expect(bundles).toHaveLength(1);
      expect(bundles[0].languageCode).toBe('en');
      expect(bundles[0].bibleVersions).toHaveLength(2);
    });
  });

  describe('downloadLanguageBundle', () => {
    beforeEach(() => {
      // Register handlers for all offline download endpoints used by the test manifest
      server.use(
        http.get(`${API_URL}/offline/bible/:versionKey`, () => HttpResponse.json([])),
        http.get(`${API_URL}/offline/commentaries/:lang`, () => HttpResponse.json([])),
        http.get(`${API_URL}/offline/topics/:lang`, () =>
          HttpResponse.json({ topics: [], references: [], explanations: [] })
        )
      );
    });

    it('downloads all components for a language bundle', async () => {
      const progressCalls: any[] = [];
      await syncService.downloadLanguageBundle('en', mockManifest, (p) => progressCalls.push(p));

      expect(progressCalls[progressCalls.length - 1].message).toBe('Complete!');
      // en has bible + commentaries + topics → 3 items
      const downloadingMessages = progressCalls.filter((p) => p.message.startsWith('Downloading'));
      expect(downloadingMessages.length).toBe(3);
    });

    it('only downloads bible version for language without commentary or topics', async () => {
      const progressCalls: any[] = [];
      await syncService.downloadLanguageBundle('pt', mockManifest, (p) => progressCalls.push(p));

      expect(progressCalls[progressCalls.length - 1].message).toBe('Complete!');
      // pt only has bible version → 1 item
      const downloadingMessages = progressCalls.filter((p) => p.message.startsWith('Downloading'));
      expect(downloadingMessages.length).toBe(1);
    });
  });

  describe('an empty download payload', () => {
    beforeEach(() => {
      server.use(
        http.get(`${API_URL}/offline/bible/:versionKey`, () => HttpResponse.json([])),
        http.get(`${API_URL}/offline/commentaries/:lang`, () => HttpResponse.json([])),
        http.get(`${API_URL}/offline/topics/:lang`, () =>
          HttpResponse.json({ topics: [], references: [], explanations: [] })
        )
      );
    });

    it('stores no metadata and removes what an earlier download left', async () => {
      await syncService.downloadLanguageBundle('en', mockManifest);

      expect(sqliteManager.saveMetadata).not.toHaveBeenCalled();
      expect(sqliteManager.deleteBibleVersion).toHaveBeenCalledWith('en-KJV');
      expect(sqliteManager.deleteCommentaries).toHaveBeenCalledWith('en');
      expect(sqliteManager.deleteTopics).toHaveBeenCalledWith('en');
    });

    it('stores no metadata for a book with no verses and removes that book', async () => {
      await syncService.downloadBibleBook('en-KJV', 1, mockManifest);

      expect(sqliteManager.saveMetadata).not.toHaveBeenCalled();
      expect(sqliteManager.deleteBibleBook).toHaveBeenCalledWith('en-KJV', 1);
    });
  });

  describe('an auto-sync that finds only empty content', () => {
    it('reports nothing updated and stores no metadata', async () => {
      server.use(
        http.get(`${API_URL}/offline/manifest`, () => HttpResponse.json(mockManifest)),
        http.get(`${API_URL}/offline/topics/:lang`, () =>
          HttpResponse.json({ topics: [], references: [], explanations: [] })
        )
      );
      (sqliteManager.getAllMetadata as jest.Mock).mockResolvedValue([
        {
          resource_key: 'commentary:en',
          last_updated_at: '2024-01-01',
          downloaded_at: '2024-01-01',
          size_bytes: 500,
          origin: 'explicit',
        },
      ]);
      const progress: SyncProgress[] = [];

      await syncService.checkAndSyncUpdates((p) => progress.push(p));

      expect(sqliteManager.saveMetadata).not.toHaveBeenCalled();
      expect(progress[progress.length - 1].message).toBe('Everything is up to date');
    });
  });

  describe('deleteLanguageBundle', () => {
    it('removes all content for a language bundle', async () => {
      await syncService.deleteLanguageBundle('en', mockManifest);

      expect(sqliteManager.deleteBibleVersion).toHaveBeenCalledWith('en-KJV');
      expect(sqliteManager.deleteCommentaries).toHaveBeenCalledWith('en');
      expect(sqliteManager.deleteTopics).toHaveBeenCalledWith('en');
    });

    it('skips commentary/topics removal when not present', async () => {
      await syncService.deleteLanguageBundle('pt', mockManifest);

      expect(sqliteManager.deleteBibleVersion).toHaveBeenCalledWith('pt-ACF');
      expect(sqliteManager.deleteCommentaries).not.toHaveBeenCalled();
      expect(sqliteManager.deleteTopics).not.toHaveBeenCalled();
    });
  });

  describe('downloadUserData', () => {
    it('stores notes, highlights, and bookmarks on success', async () => {
      const mockData = {
        notes: [
          {
            note_id: 'n1',
            book_id: 1,
            chapter_number: 1,
            verse_number: 1,
            content: 'Test',
            updated_at: '',
          },
        ],
        highlights: [
          {
            highlight_id: 1,
            book_id: 1,
            chapter_number: 1,
            start_verse: 1,
            end_verse: 2,
            color: 'yellow',
            start_char: null,
            end_char: null,
            updated_at: '',
          },
        ],
        bookmarks: [
          {
            favorite_id: 1,
            book_id: 1,
            chapter_number: 1,
            created_at: '',
            insight_type: undefined,
          },
        ],
      };

      (authenticatedFetch as jest.Mock).mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(mockData)),
      });

      (sqliteManager.storeDownloadedUserData as jest.Mock).mockResolvedValue(true);

      const stored = await syncService.downloadUserData();

      expect(stored).toBe(true);
      expect(sqliteManager.storeDownloadedUserData).toHaveBeenCalledWith(
        currentUserDataEpoch(),
        mockData,
        expect.objectContaining({ resource_key: 'user-data' })
      );
    });

    it('hands the store the epoch from before the request, so a sign out during it drops the data', async () => {
      const epochAtStart = currentUserDataEpoch();
      (authenticatedFetch as jest.Mock).mockImplementationOnce(async () => {
        advanceUserDataEpoch();
        return {
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ notes: [], highlights: [], bookmarks: [] })),
        };
      });
      (sqliteManager.storeDownloadedUserData as jest.Mock).mockImplementation(
        async (epoch) => epoch === currentUserDataEpoch()
      );

      const stored = await syncService.downloadUserData();

      expect(stored).toBe(false);
      expect((sqliteManager.storeDownloadedUserData as jest.Mock).mock.calls[0][0]).toBe(
        epochAtStart
      );
    });

    it('throws a session-expired error on 401', async () => {
      (authenticatedFetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 401,
        text: () => Promise.resolve(''),
      });

      await expect(syncService.downloadUserData()).rejects.toThrow(/session expired/i);
    });

    it('throws a generic error on other HTTP failures', async () => {
      (authenticatedFetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 503,
        text: () => Promise.resolve(''),
      });

      await expect(syncService.downloadUserData()).rejects.toThrow('503');
    });

    it('reports progress during download', async () => {
      (authenticatedFetch as jest.Mock).mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ notes: [], highlights: [], bookmarks: [] })),
      });

      const progressValues: number[] = [];
      await syncService.downloadUserData((p) => progressValues.push(p.current));

      expect(progressValues[0]).toBe(0);
      expect(progressValues[progressValues.length - 1]).toBeGreaterThan(0);
    });
  });

  // VER-87: the "Available offline" badge in useBibleChapterExplanation
  // reads from getDownloadedCommentaryLanguages. Only explicit user-initiated
  // downloads should drive it — Pass 2 auto-synced rows must not, and legacy
  // pre-migration rows (origin = NULL) must not either.
  describe('getDownloadedCommentaryLanguages (VER-87 badge filter)', () => {
    it('returns only languages with origin === "explicit"', async () => {
      (sqliteManager.getAllMetadata as jest.Mock).mockResolvedValue([
        {
          resource_key: 'commentary:en',
          last_updated_at: '2024-01-01',
          downloaded_at: '2024-01-01',
          size_bytes: 100,
          origin: 'explicit',
        },
        {
          resource_key: 'commentary:pt',
          last_updated_at: '2024-01-01',
          downloaded_at: '2024-01-01',
          size_bytes: 100,
          origin: 'auto-sync',
        },
        {
          resource_key: 'commentary:es',
          last_updated_at: '2024-01-01',
          downloaded_at: '2024-01-01',
          size_bytes: 100,
          // legacy row — origin column NULL → reads as undefined
        },
      ]);

      const result = await syncService.getDownloadedCommentaryLanguages();

      expect(result).toEqual(['en']);
    });

    it('ignores non-commentary metadata rows', async () => {
      (sqliteManager.getAllMetadata as jest.Mock).mockResolvedValue([
        {
          resource_key: 'topics:en',
          last_updated_at: '2024-01-01',
          downloaded_at: '2024-01-01',
          size_bytes: 100,
          origin: 'explicit',
        },
        {
          resource_key: 'bible:NASB1995',
          last_updated_at: '2024-01-01',
          downloaded_at: '2024-01-01',
          size_bytes: 100,
          origin: 'explicit',
        },
      ]);

      const result = await syncService.getDownloadedCommentaryLanguages();

      expect(result).toEqual([]);
    });
  });

  describe('downloadCommentaries origin tagging (VER-87)', () => {
    beforeEach(() => {
      server.use(
        http.get(`${API_URL}/offline/commentaries/:lang`, () => {
          return HttpResponse.json([
            {
              explanation_id: 1,
              language_code: 'en',
              book_id: 1,
              chapter_number: 1,
              verse_start: 1,
              verse_end: 5,
              type: 'summary',
              explanation: 'Test commentary',
            },
          ]);
        })
      );
    });

    it('defaults to origin="explicit" so user-initiated downloads light the badge', async () => {
      await syncService.downloadCommentaries('en', mockManifest as any);

      expect(sqliteManager.saveMetadata).toHaveBeenCalledWith(
        expect.objectContaining({
          resource_key: 'commentary:en',
          origin: 'explicit',
        })
      );
    });

    it('honors a caller-provided "auto-sync" origin (Pass 2 cross-populate)', async () => {
      await syncService.downloadCommentaries('en', mockManifest as any, undefined, 'auto-sync');

      expect(sqliteManager.saveMetadata).toHaveBeenCalledWith(
        expect.objectContaining({
          resource_key: 'commentary:en',
          origin: 'auto-sync',
        })
      );
    });
  });
});

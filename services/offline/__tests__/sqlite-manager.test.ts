import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import {
  closeDatabase,
  deleteAllUserData,
  deleteBibleVersion,
  deleteTopics,
  getDatabase,
  getLocalBibleChapter,
  insertBibleVerses,
  insertCommentaries,
  insertTopics,
  insertUserBookmarks,
  insertUserHighlights,
  insertUserNotes,
  settleSyncedLocalHighlight,
  storeDownloadedUserData,
} from '../sqlite-manager';
import { advanceUserDataEpoch, currentUserDataEpoch } from '../user-data-epoch';

// Mock expo-sqlite — sync API
const mockExecSync = jest.fn();
const mockRunSync = jest.fn();
const mockGetAllSync = jest.fn().mockReturnValue([]);
const mockGetFirstSync = jest.fn().mockReturnValue(null);
const mockCloseSync = jest.fn();

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => ({
    execSync: mockExecSync,
    runSync: mockRunSync,
    withTransactionSync: (work: () => void) => work(),
    getAllSync: mockGetAllSync,
    getFirstSync: mockGetFirstSync,
    closeSync: mockCloseSync,
  })),
  deleteDatabaseSync: jest.fn(),
}));

describe('SQLite Manager', () => {
  beforeEach(async () => {
    await closeDatabase();
    jest.clearAllMocks();
    mockGetAllSync.mockReturnValue([]);
    mockGetFirstSync.mockReturnValue(null);
    await getDatabase();
  });

  afterEach(async () => {
    await closeDatabase();
  });

  it('should initialize database with busy_timeout and create tables', async () => {
    expect(mockExecSync).toHaveBeenCalledWith(
      expect.stringContaining('PRAGMA busy_timeout = 5000')
    );
    expect(mockExecSync).toHaveBeenCalledWith(
      expect.stringContaining('CREATE TABLE IF NOT EXISTS offline_verses')
    );
    // Test write to validate DB is usable
    expect(mockExecSync).toHaveBeenCalledWith(expect.stringContaining('_init'));
  });

  it('forgets the user data and its pending sync actions, and keeps downloaded content', async () => {
    jest.clearAllMocks();

    await deleteAllUserData();

    const statements = [...mockExecSync.mock.calls, ...mockRunSync.mock.calls].flatMap(
      (call: any[]) =>
        String(call[0])
          .split(';')
          .map((statement) => statement.trim())
          .filter(Boolean)
    );
    expect(statements.sort()).toEqual(
      [
        'DELETE FROM offline_bookmarks',
        'DELETE FROM offline_highlights',
        "DELETE FROM offline_metadata WHERE resource_key = 'user-data'",
        'DELETE FROM offline_notes',
        'DELETE FROM offline_sync_queue',
      ].sort()
    );
  });

  describe('a sign out while user data is on its way', () => {
    const download = {
      notes: [
        {
          note_id: 'n1',
          book_id: 1,
          chapter_number: 1,
          verse_number: 1,
          content: 'A',
          updated_at: '',
        },
      ],
      highlights: [],
      bookmarks: [],
    };
    const metadata = {
      resource_key: 'user-data',
      last_updated_at: '',
      downloaded_at: '',
      size_bytes: 1,
    };
    const highlight = {
      highlight_id: 5,
      book_id: 1,
      chapter_number: 1,
      start_verse: 1,
      end_verse: 1,
      color: 'yellow',
      start_char: null,
      end_char: null,
      updated_at: '',
    };
    const writes = () =>
      [...mockExecSync.mock.calls, ...mockRunSync.mock.calls].map((call: any[]) => String(call[0]));

    it('stores a download started by the account still signed in', async () => {
      jest.clearAllMocks();

      const stored = await storeDownloadedUserData(currentUserDataEpoch(), download, metadata);

      expect(stored).toBe(true);
      expect(writes().some((sql) => sql.includes('INTO offline_notes'))).toBe(true);
      expect(writes().some((sql) => sql.includes('INTO offline_metadata'))).toBe(true);
    });

    it('drops a download started before the user data was forgotten', async () => {
      const epoch = currentUserDataEpoch();
      advanceUserDataEpoch();
      jest.clearAllMocks();

      const stored = await storeDownloadedUserData(epoch, download, metadata);

      expect(stored).toBe(false);
      expect(writes()).toEqual([]);
    });

    it('settles a synced highlight for the account still signed in', async () => {
      jest.clearAllMocks();

      await settleSyncedLocalHighlight(highlight, [], currentUserDataEpoch());

      expect(writes().some((sql) => sql.includes('INTO offline_highlights'))).toBe(true);
    });

    it('finishes a download already inside the lock before a forget deletes it', async () => {
      jest.clearAllMocks();
      const withEveryKind = {
        notes: download.notes,
        highlights: [highlight],
        bookmarks: [{ favorite_id: 9, book_id: 1, chapter_number: 1, created_at: '' }],
      };

      const storing = storeDownloadedUserData(currentUserDataEpoch(), withEveryKind, metadata);
      for (
        let tick = 0;
        tick < 50 && !writes().some((sql) => sql.includes('INTO offline_notes'));
        tick++
      ) {
        await Promise.resolve();
      }
      expect(writes().some((sql) => sql.includes('INTO offline_notes'))).toBe(true);
      advanceUserDataEpoch();
      const deleting = deleteAllUserData();
      await Promise.all([storing, deleting]);

      const order = [...mockExecSync.mock.calls, ...mockRunSync.mock.calls]
        .map((call: any[], index) => ({
          sql: String(call[0]),
          at:
            index < mockExecSync.mock.calls.length
              ? mockExecSync.mock.invocationCallOrder[index]
              : mockRunSync.mock.invocationCallOrder[index - mockExecSync.mock.calls.length],
        }))
        .sort((a, b) => a.at - b.at)
        .map(({ sql }) => sql);
      const firstDelete = order.findIndex((sql) => sql.includes('DELETE FROM offline_notes'));
      const lastInsert = order.reduce(
        (last, sql, index) =>
          /INTO offline_(notes|highlights|bookmarks|metadata)/.test(sql) ? index : last,
        -1
      );
      expect(firstDelete).toBeGreaterThan(lastInsert);
      expect(lastInsert).toBeGreaterThan(-1);
    });

    it('drops a synced highlight that settles after the user data was forgotten', async () => {
      const epoch = currentUserDataEpoch();
      advanceUserDataEpoch();
      jest.clearAllMocks();

      await settleSyncedLocalHighlight(highlight, [], epoch);

      expect(writes()).toEqual([]);
    });
  });

  it('should insert bible verses with DELETE in first chunk for atomicity', async () => {
    const verses = [
      { book_id: 1, chapter_number: 1, verse_number: 1, text: 'In the beginning' },
      { book_id: 1, chapter_number: 1, verse_number: 2, text: 'God created' },
    ];

    await insertBibleVerses('NASB1995', verses);

    // First chunk must include both DELETE and INSERT in the same transaction
    const firstChunkCall = mockExecSync.mock.calls.find(
      (call: any[]) =>
        typeof call[0] === 'string' &&
        call[0].includes('DELETE FROM offline_verses') &&
        call[0].includes('INSERT INTO offline_verses')
    );
    expect(firstChunkCall).toBeDefined();
    const sql = firstChunkCall?.[0] as string;
    expect(sql).toContain('In the beginning');
    expect(sql).toContain('God created');
    expect(sql.indexOf('DELETE FROM offline_verses')).toBeLessThan(
      sql.indexOf('INSERT INTO offline_verses')
    );
  });

  describe('an empty download leaves nothing reported as downloaded', () => {
    const deletedFrom = (table: string) =>
      mockRunSync.mock.calls
        .filter((call: any[]) => String(call[0]).includes(`DELETE FROM ${table} `))
        .map((call: any[]) => call[1]?.[0]);
    const inserted = () =>
      [...mockExecSync.mock.calls, ...mockRunSync.mock.calls].some((call: any[]) =>
        /INSERT INTO offline_(verses|explanations|topics)\b/.test(String(call[0]))
      );

    it('removes the version rows and its metadata when the verses are empty', async () => {
      await insertBibleVerses('NASB1995', []);
      expect(deletedFrom('offline_verses')).toContain('NASB1995');
      expect(deletedFrom('offline_metadata')).toContain('bible:NASB1995');
      expect(inserted()).toBe(false);
    });

    it('removes the commentary rows and metadata when the commentaries are empty', async () => {
      await insertCommentaries('en', []);
      expect(deletedFrom('offline_explanations')).toContain('en');
      expect(deletedFrom('offline_metadata')).toContain('commentary:en');
      expect(inserted()).toBe(false);
    });

    it('removes the topic rows and metadata when the topics are empty', async () => {
      await insertTopics('en', [], [], []);
      expect(deletedFrom('offline_topics')).toContain('en');
      expect(deletedFrom('offline_metadata')).toContain('topics:en');
      expect(inserted()).toBe(false);
    });
  });

  describe('removing one language of topics keeps references another language uses', () => {
    beforeEach(() => {
      mockGetAllSync.mockImplementation((sql: unknown) => {
        const query = String(sql);
        if (query.includes('FROM offline_pending_downloads'))
          return [{ resource_key: 'topics:es' }];
        if (!query.includes('FROM offline_topics')) return [];
        if (query.includes('language_code <> ?')) return [{ topic_id: 'faith' }];
        if (query.includes('language_code = ?'))
          return [{ topic_id: 'faith' }, { topic_id: 'hope' }];
        return [];
      });
    });

    const deletedReferenceSql = () =>
      [...mockExecSync.mock.calls, ...mockRunSync.mock.calls]
        .flatMap((call: any[]) => String(call[0]).split(';'))
        .filter((sql) => sql.includes('DELETE FROM offline_topic_references'));

    const faithAndHope = [
      {
        topic_id: 'faith',
        language_code: 'es',
        name: 'Fe',
        content: '',
        category: '',
        sort_order: 1,
      },
      {
        topic_id: 'hope',
        language_code: 'es',
        name: 'Esperanza',
        content: '',
        category: '',
        sort_order: 2,
      },
    ];

    it.each([
      ['an empty topics download', () => insertTopics('es', [], [], [])],
      ['an explicit delete', () => deleteTopics('es')],
      [
        'a re-download, before its references are written back',
        () => insertTopics('es', faithAndHope, [], []),
      ],
      [
        'the next launch after a killed download',
        async () => {
          await closeDatabase();
          await getDatabase();
        },
      ],
    ])('on %s', async (_label, remove) => {
      await remove();

      const deletes = deletedReferenceSql();
      expect(deletes.some((sql) => sql.includes("'hope'"))).toBe(true);
      expect(deletes.some((sql) => sql.includes("'faith'"))).toBe(false);
    });
  });

  it('should retrieve bible verses', async () => {
    mockGetAllSync.mockReturnValue([
      { book_id: 1, chapter_number: 1, verse_number: 1, text: 'In the beginning' },
    ]);

    const result = await getLocalBibleChapter('NASB1995', 1, 1);

    expect(mockGetAllSync).toHaveBeenCalledWith(
      expect.stringContaining(
        'SELECT book_id, chapter_number, verse_number, text FROM offline_verses'
      ),
      ['NASB1995', 1, 1]
    );
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe('In the beginning');
  });

  it('should delete bible version', async () => {
    await deleteBibleVersion('NASB1995');

    expect(mockRunSync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM offline_verses WHERE version_key = ?'),
      ['NASB1995']
    );
    expect(mockRunSync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM offline_metadata'),
      ['bible:NASB1995']
    );
  });

  describe('insertCommentaries', () => {
    it('includes DELETE in first chunk for atomicity', async () => {
      const commentaries = [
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
      ];

      await insertCommentaries('en', commentaries);

      const firstChunkCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' &&
          call[0].includes('DELETE FROM offline_explanations') &&
          call[0].includes('INSERT INTO offline_explanations')
      );
      expect(firstChunkCall).toBeDefined();
    });
  });

  describe('insertTopics', () => {
    it('includes DELETE in first chunk for atomicity', async () => {
      const topics = [
        {
          topic_id: 't1',
          language_code: 'en',
          name: 'Faith',
          content: 'About faith',
          category: 'theology',
          sort_order: 1,
        },
      ];

      await insertTopics('en', topics, [], []);

      const firstChunkCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' &&
          call[0].includes('DELETE FROM offline_topics') &&
          call[0].includes('INSERT INTO offline_topics')
      );
      expect(firstChunkCall).toBeDefined();
    });
  });

  describe('insertUserNotes (VER-9: merge, not wipe)', () => {
    it('merges via INSERT OR REPLACE and never deletes existing rows', async () => {
      const notes = [
        {
          note_id: 'n1',
          book_id: 1,
          chapter_number: 1,
          verse_number: 1,
          content: 'My note',
          updated_at: '2024-01-01',
        },
      ];

      await insertUserNotes(notes);

      const mergeCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' && call[0].includes('INSERT OR REPLACE INTO offline_notes')
      );
      expect(mergeCall).toBeDefined();
      expect(mergeCall?.[0]).toContain('My note');

      // Critical: no DELETE FROM offline_notes — locally-mirrored notes that
      // the server snapshot hasn't propagated yet must survive this sync.
      const deleteCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' && call[0].includes('DELETE FROM offline_notes')
      );
      expect(deleteCall).toBeUndefined();
    });

    it('is a no-op for an empty notes payload (does not wipe local rows)', async () => {
      mockExecSync.mockClear();
      await insertUserNotes([]);

      const mutatingCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' &&
          (call[0].includes('DELETE FROM offline_notes') ||
            call[0].includes('INSERT INTO offline_notes') ||
            call[0].includes('INSERT OR REPLACE INTO offline_notes'))
      );
      expect(mutatingCall).toBeUndefined();
    });
  });

  describe('insertUserHighlights (VER-9: merge, not wipe)', () => {
    it('merges via INSERT OR REPLACE and never deletes existing rows', async () => {
      const highlights = [
        {
          highlight_id: 1,
          book_id: 1,
          chapter_number: 1,
          start_verse: 1,
          end_verse: 3,
          color: 'yellow',
          start_char: null,
          end_char: null,
          updated_at: '2024-01-01',
        },
      ];

      await insertUserHighlights(highlights);

      const mergeCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' &&
          call[0].includes('INSERT OR REPLACE INTO offline_highlights')
      );
      expect(mergeCall).toBeDefined();
      expect(mergeCall?.[0]).toContain('yellow');

      const deleteCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' && call[0].includes('DELETE FROM offline_highlights')
      );
      expect(deleteCall).toBeUndefined();
    });

    it('escapes all numeric fields via escapeSQL', async () => {
      const highlights = [
        {
          highlight_id: 42,
          book_id: 7,
          chapter_number: 3,
          start_verse: 1,
          end_verse: 5,
          color: 'blue',
          start_char: null,
          end_char: null,
          updated_at: '2024-01-01',
        },
      ];

      await insertUserHighlights(highlights);

      const mergeCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' &&
          call[0].includes('INSERT OR REPLACE INTO offline_highlights')
      );
      expect(mergeCall?.[0]).toContain('42');
      expect(mergeCall?.[0]).toContain('7');
    });
  });

  describe('insertUserBookmarks (VER-9: merge, not wipe)', () => {
    it('merges via INSERT OR REPLACE and never deletes existing rows', async () => {
      const bookmarks = [
        {
          favorite_id: 10,
          book_id: 1,
          chapter_number: 2,
          created_at: '2024-01-01',
          insight_type: undefined,
        },
      ];

      await insertUserBookmarks(bookmarks);

      const mergeCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' &&
          call[0].includes('INSERT OR REPLACE INTO offline_bookmarks')
      );
      expect(mergeCall).toBeDefined();

      const deleteCall = mockExecSync.mock.calls.find(
        (call: any[]) =>
          typeof call[0] === 'string' && call[0].includes('DELETE FROM offline_bookmarks')
      );
      expect(deleteCall).toBeUndefined();
    });
  });
});

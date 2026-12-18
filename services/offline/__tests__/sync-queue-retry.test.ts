import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { processSyncQueue } from '../offline-sync-service';
import {
  addLocalHighlight,
  addSyncAction,
  closeDatabase,
  getDatabase,
  getPendingSyncActions,
  updateSyncActionStatus,
} from '../sqlite-manager';

jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = require('node:sqlite');
  const bind = (args: unknown[]) => {
    const values = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    return values.map((value: unknown) =>
      value === undefined ? null : typeof value === 'boolean' ? Number(value) : value
    );
  };
  const open = () => {
    const sqlite = new DatabaseSync(':memory:');
    return {
      execSync: (sql: string) => sqlite.exec(sql),
      runSync: (sql: string, ...args: unknown[]) => sqlite.prepare(sql).run(...bind(args)),
      getAllSync: (sql: string, ...args: unknown[]) =>
        sqlite
          .prepare(sql)
          .all(...bind(args))
          .map((row: object) => ({ ...row })),
      getFirstSync: (sql: string, ...args: unknown[]) => {
        const row = sqlite.prepare(sql).get(...bind(args));
        return row ? { ...row } : null;
      },
      withTransactionSync: (work: () => void) => {
        sqlite.exec('BEGIN');
        try {
          work();
          sqlite.exec('COMMIT');
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      },
      closeSync: () => sqlite.close(),
    };
  };
  return { openDatabaseSync: jest.fn(open), deleteDatabaseSync: jest.fn() };
});

jest.mock('@/lib/api/authenticated-fetch', () => ({
  authenticatedFetch: jest.fn(),
}));

type Outcome = 'answer' | 'drop-before' | 'drop-after' | 'server-error' | 'invalid';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const LOCAL_TEMP_HIGHLIGHT_ID = 1_700_000_000_000;

const server = {
  notes: [] as {
    note_id: string;
    book_id: number;
    chapter_number: number;
    verse_number?: number;
    content: string;
  }[],
  highlights: [] as {
    highlight_id: number;
    book_id: number;
    chapter_number: number;
    start_verse: number;
    end_verse: number;
    color: string;
    start_char: number | null;
    end_char: number | null;
    updated_at: string;
  }[],
  bookmarks: [] as { book_id: number; chapter_number: number }[],
  writes: 0,
  outcomes: [] as Outcome[],
};

const json = (body: unknown, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

function handle(url: string, init: RequestInit): Response {
  const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '');
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if ((init.method ?? 'GET') === 'GET' && path.startsWith('/bible/book/notes/')) {
    return json({ notes: server.notes });
  }
  server.writes++;
  if (path === '/bible/book/note/add') {
    const note = { note_id: `server-note-${server.notes.length + 1}`, ...body };
    server.notes.push(note);
    return json({ success: true, note });
  }
  if (path === '/bible/book/bookmark/add') {
    if (
      !server.bookmarks.some(
        (b) => b.book_id === body.book_id && b.chapter_number === body.chapter_number
      )
    ) {
      server.bookmarks.push({ book_id: body.book_id, chapter_number: body.chapter_number });
    }
    return json({ success: true });
  }
  if (path === '/bible/highlight/add') {
    const overlaps = server.highlights.filter(
      (h) =>
        h.chapter_number === body.chapter_number &&
        h.book_id === body.book_id &&
        h.start_verse <= body.end_verse &&
        h.end_verse >= body.start_verse
    );
    if (overlaps.length > 0) {
      return json({
        success: false,
        error: 'Highlight overlaps with existing highlights',
        overlaps,
      });
    }
    const highlight = {
      highlight_id: 500 + server.highlights.length,
      book_id: body.book_id,
      chapter_number: body.chapter_number,
      start_verse: body.start_verse,
      end_verse: body.end_verse,
      color: body.color ?? 'yellow',
      start_char: null,
      end_char: null,
      updated_at: '2026-12-18T10:00:00.000Z',
    };
    server.highlights.push(highlight);
    return json({ success: true, highlight });
  }
  throw new Error(`unexpected request ${init.method} ${path}`);
}

async function fakeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const isWrite = (init.method ?? 'GET') !== 'GET';
  const outcome = isWrite ? (server.outcomes.shift() ?? 'answer') : 'answer';
  if (outcome === 'drop-before') throw new TypeError('Network request failed');
  if (outcome === 'server-error') return json({ error: 'unavailable' }, 503);
  if (outcome === 'invalid') return json({ error: 'Missing required fields' }, 400);
  const response = handle(url, init);
  if (outcome === 'drop-after') throw new TypeError('Network request failed');
  return response;
}

let now = Date.parse('2026-12-18T10:00:00.000Z');
const TWO_HOURS = 2 * 60 * 60 * 1000;

const noteBody = {
  user_id: USER_ID,
  book_id: 1,
  chapter_number: 1,
  verse_number: 3,
  content: 'Let there be light',
};
const highlightBody = {
  user_id: USER_ID,
  book_id: 1,
  chapter_number: 1,
  start_verse: 2,
  end_verse: 4,
  color: 'yellow',
};
const bookmarkBody = { user_id: USER_ID, book_id: 1, chapter_number: 1 };

describe('offline sync queue retries', () => {
  beforeEach(async () => {
    server.notes = [];
    server.highlights = [];
    server.bookmarks = [];
    server.writes = 0;
    server.outcomes = [];
    now = Date.parse('2026-12-18T10:00:00.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    (authenticatedFetch as jest.Mock).mockImplementation(fakeFetch as never);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await closeDatabase();
    await getDatabase();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await closeDatabase();
  });

  it.each([
    ['a note', 'NOTE', noteBody, () => server.notes.length],
    ['a highlight', 'HIGHLIGHT', highlightBody, () => server.highlights.length],
    ['a bookmark', 'BOOKMARK', bookmarkBody, () => server.bookmarks.length],
  ] as const)(
    '%s whose send fails reaches the server on a later run',
    async (_label, type, body, count) => {
      await addSyncAction(type, 'CREATE', body);
      server.outcomes = ['server-error'];

      const first = await processSyncQueue();
      expect(first.failed).toBe(1);
      expect(count()).toBe(0);

      now += TWO_HOURS;
      await processSyncQueue();

      expect(count()).toBe(1);
      expect(await getPendingSyncActions()).toEqual([]);
    }
  );

  it('a change left mid-send by an app that was killed is sent at the next run', async () => {
    await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
    const [stranded] = await getPendingSyncActions();
    await updateSyncActionStatus(stranded.id, 'SYNCING');

    await processSyncQueue();

    expect(server.bookmarks).toHaveLength(1);
    expect(await getPendingSyncActions()).toEqual([]);
  });

  it('waits out the backoff before sending a failed change again', async () => {
    await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
    server.outcomes = ['drop-before'];
    const first = await processSyncQueue();
    const writesAfterFailure = server.writes;

    now += 1000;
    const tooSoon = await processSyncQueue();

    expect(server.writes).toBe(writesAfterFailure);
    expect(tooSoon.total).toBe(0);
    expect(first.nextRetryAt).toBeGreaterThan(now);
    now = first.nextRetryAt as number;
    await processSyncQueue();
    expect(server.bookmarks).toHaveLength(1);
  });

  it('waits longer after each failure of the same change', async () => {
    await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
    server.outcomes = ['server-error', 'server-error'];
    const start = now;
    const first = await processSyncQueue();
    now = first.nextRetryAt as number;
    const second = await processSyncQueue();

    expect((second.nextRetryAt as number) - now).toBeGreaterThan(
      (first.nextRetryAt as number) - start
    );
  });

  it('does not create a note twice when the server took it before the connection dropped', async () => {
    await addSyncAction('NOTE', 'CREATE', noteBody);
    server.outcomes = ['drop-after'];
    await processSyncQueue();
    expect(server.notes).toHaveLength(1);

    now += TWO_HOURS;
    await processSyncQueue();

    expect(server.notes).toHaveLength(1);
    expect(await getPendingSyncActions()).toEqual([]);
  });

  it('settles a whole-verse highlight the server took before the connection dropped instead of failing it forever', async () => {
    await addLocalHighlight({
      highlight_id: LOCAL_TEMP_HIGHLIGHT_ID,
      book_id: 1,
      chapter_number: 1,
      start_verse: 2,
      end_verse: 4,
      color: 'yellow',
      start_char: null,
      end_char: null,
      updated_at: '2026-12-18T10:00:00.000Z',
    });
    await addSyncAction('HIGHLIGHT', 'CREATE', highlightBody);
    server.outcomes = ['drop-after'];
    await processSyncQueue();

    now += TWO_HOURS;
    const retry = await processSyncQueue();

    expect(retry.failed).toBe(0);
    expect(server.highlights).toHaveLength(1);
    expect(await getPendingSyncActions()).toEqual([]);
    const database = await getDatabase();
    expect(database.getAllSync('SELECT highlight_id FROM offline_highlights')).toEqual([
      { highlight_id: server.highlights[0].highlight_id },
    ]);
  });

  it('sends each change once when two runs start together', async () => {
    await addSyncAction('NOTE', 'CREATE', noteBody);

    await Promise.all([processSyncQueue(), processSyncQueue()]);

    expect(server.notes).toHaveLength(1);
  });

  it('stops retrying a change the server rejects as invalid, and keeps it out of the way of the rest', async () => {
    await addSyncAction('NOTE', 'CREATE', { ...noteBody, content: '' });
    await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
    server.outcomes = ['invalid'];
    await processSyncQueue();
    const writesAfterRejection = server.writes;

    now += 30 * 24 * TWO_HOURS;
    const later = await processSyncQueue();

    expect(server.bookmarks).toHaveLength(1);
    expect(server.writes).toBe(writesAfterRejection);
    expect(later.nextRetryAt).toBeNull();
  });
});

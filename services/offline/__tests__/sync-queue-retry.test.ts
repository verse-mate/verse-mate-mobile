import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SQLite from 'expo-sqlite';
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { adoptKeptSyncQueue, forgetOfflineUserData } from '../forget-user-data';
import {
  discardUnsyncedChange,
  processSyncQueue,
  whenSyncQueueIdle,
} from '../offline-sync-service';
import * as sqliteManager from '../sqlite-manager';
import {
  addLocalBookmark,
  addLocalHighlight,
  addLocalNote,
  addSyncAction,
  closeDatabase,
  discardUnsyncedEntry,
  dropQueuedSyncChanges,
  getDatabase,
  getLocalAllNotes,
  getLocalBookmarks,
  getLocalHighlights,
  getPendingSyncActions,
  getUnsyncedSummary,
  getUserDataOwner,
  parkSyncAction,
  retryUnsyncedEntry,
  updateSyncActionStatus,
} from '../sqlite-manager';
import {
  advanceUserDataEpoch,
  currentUserDataEpoch,
  StaleUserDataWriteError,
} from '../user-data-epoch';

jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = require('node:sqlite');
  const files = new Map<string, InstanceType<typeof DatabaseSync>>();
  const bind = (args: unknown[]) => {
    const values = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    return values.map((value: unknown) =>
      value === undefined ? null : typeof value === 'boolean' ? Number(value) : value
    );
  };
  const open = (name: string) => {
    if (!files.has(name)) files.set(name, new DatabaseSync(':memory:'));
    const sqlite = files.get(name);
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
      closeSync: () => {},
    };
  };
  return {
    openDatabaseSync: jest.fn(open),
    deleteDatabaseSync: jest.fn((name: string) => files.delete(name)),
  };
});

jest.mock('@/lib/api/authenticated-fetch', () => ({
  authenticatedFetch: jest.fn(),
}));

type Outcome =
  | 'answer'
  | 'drop-before'
  | 'drop-after'
  | 'server-error'
  | 'invalid'
  | 'forbidden'
  | 'unauthorized'
  | 'rate-limited'
  | 'html'
  | 'refused';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const LOCAL_TEMP_HIGHLIGHT_ID = 1_700_000_000_000;
const DB_NAME = 'versemate_offline.db';

interface ServerHighlight {
  highlight_id: number;
  book_id: number;
  chapter_number: number;
  start_verse: number;
  end_verse: number;
  color: string;
  start_char: number | null;
  end_char: number | null;
  updated_at: string;
}

const server = {
  notes: [] as {
    note_id: string;
    book_id: number;
    chapter_number: number;
    verse_number: number | null;
    content: string;
  }[],
  highlights: [] as ServerHighlight[],
  bookmarks: [] as { book_id: number; chapter_number: number }[],
  requests: [] as string[],
  outcomes: [] as Outcome[],
  readOutcomes: [] as Outcome[],
  onRead: undefined as (() => void) | undefined,
  onWrite: undefined as (() => Promise<void>) | undefined,
};

const answer = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }) as unknown as Response;

function handle(method: string, path: string, body: Record<string, unknown>): Response {
  if (method === 'GET' && path === '/offline/user-data') {
    return answer({
      notes: server.notes.map((n) => ({ ...n, updated_at: '2026-12-18T09:00:00.000Z' })),
      highlights: server.highlights,
      bookmarks: server.bookmarks.map((b, index) => ({
        ...b,
        favorite_id: 900 + index,
        created_at: '2026-12-01T00:00:00.000Z',
      })),
    });
  }
  if (method === 'GET' && path.startsWith('/bible/book/notes/')) {
    return answer({ notes: server.notes });
  }
  if (path === '/bible/book/note/add') {
    const note = {
      note_id: `server-note-${server.notes.length + 1}`,
      book_id: body.book_id as number,
      chapter_number: body.chapter_number as number,
      verse_number: (body.verse_number as number | undefined) ?? null,
      content: String(body.content).trim(),
    };
    server.notes.push(note);
    return answer({ success: true, note });
  }
  if (path === '/bible/book/note/update') {
    const note = server.notes.find((n) => n.note_id === body.note_id);
    if (!note) return answer({ success: false });
    note.content = String(body.content);
    return answer({ success: true });
  }
  if (path.startsWith('/bible/book/note/remove')) {
    const noteId = new URLSearchParams(path.split('?')[1]).get('note_id');
    const before = server.notes.length;
    server.notes = server.notes.filter((n) => n.note_id !== noteId);
    return answer({ success: server.notes.length < before });
  }
  const highlightPath = path.match(/^\/bible\/highlight\/(\d+)$/);
  if (highlightPath) {
    const id = Number(highlightPath[1]);
    const highlight = server.highlights.find((h) => h.highlight_id === id);
    if (!highlight) return answer({ success: false });
    if (method === 'DELETE') {
      server.highlights = server.highlights.filter((h) => h !== highlight);
    } else {
      highlight.color = String(body.color);
    }
    return answer({ success: true });
  }
  if (path === '/bible/book/bookmark/add') {
    if (
      !server.bookmarks.some(
        (b) => b.book_id === body.book_id && b.chapter_number === body.chapter_number
      )
    ) {
      server.bookmarks.push({
        book_id: body.book_id as number,
        chapter_number: body.chapter_number as number,
      });
    }
    return answer({ success: true });
  }
  if (path.startsWith('/bible/book/bookmark/remove')) {
    return answer({ success: true });
  }
  if (path === '/bible/highlight/add') {
    const overlaps = server.highlights.filter(
      (h) =>
        h.chapter_number === body.chapter_number &&
        h.book_id === body.book_id &&
        h.start_verse <= (body.end_verse as number) &&
        h.end_verse >= (body.start_verse as number)
    );
    if (overlaps.length > 0) {
      return answer({
        success: false,
        error: 'Highlight overlaps with existing highlights',
        overlaps,
      });
    }
    const highlight: ServerHighlight = {
      highlight_id: 500 + server.highlights.length,
      book_id: body.book_id as number,
      chapter_number: body.chapter_number as number,
      start_verse: body.start_verse as number,
      end_verse: body.end_verse as number,
      color: (body.color as string) ?? 'yellow',
      start_char: (body.start_char as number | undefined) ?? null,
      end_char: (body.end_char as number | undefined) ?? null,
      updated_at: '2026-12-18T10:00:00.000Z',
    };
    server.highlights.push(highlight);
    return answer({ success: true, highlight });
  }
  throw new Error(`unexpected request ${method} ${path}`);
}

async function fakeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? 'GET';
  const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '');
  server.requests.push(`${method} ${path.split('?')[0]}`);
  const queue = method === 'GET' ? server.readOutcomes : server.outcomes;
  const outcome = queue.shift() ?? 'answer';
  if (method === 'GET') server.onRead?.();
  else await server.onWrite?.();
  if (outcome === 'drop-before') throw new TypeError('Network request failed');
  if (outcome === 'server-error') return answer({ error: 'unavailable' }, 503);
  if (outcome === 'invalid') return answer({ error: 'Missing required fields' }, 400);
  if (outcome === 'forbidden') return answer({ error: 'Forbidden' }, 403);
  if (outcome === 'unauthorized') return answer({ error: 'Unauthorized' }, 401);
  if (outcome === 'rate-limited') return answer({ error: 'Slow down' }, 429);
  if (outcome === 'refused') return answer({ success: false });
  if (outcome === 'html') {
    return {
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    } as unknown as Response;
  }
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const response = handle(method, path, body);
  if (outcome === 'drop-after') throw new TypeError('Network request failed');
  return response;
}

let now = Date.parse('2026-12-18T10:00:00.000Z');
const ONE_HOUR = 60 * 60 * 1000;
const LATER = 2 * ONE_HOUR;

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

async function queueRows() {
  const database = await getDatabase();
  return database.getAllSync<{
    id: number;
    type: string;
    action: string;
    payload: string;
    status: string;
    retry_count: number;
    next_attempt_at: number | null;
  }>('SELECT * FROM offline_sync_queue ORDER BY id');
}

async function localTempHighlight() {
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
}

const writes = () => server.requests.filter((r) => !r.startsWith('GET'));

describe('offline sync queue retries', () => {
  beforeEach(async () => {
    server.notes = [];
    server.highlights = [];
    server.bookmarks = [];
    server.requests = [];
    server.outcomes = [];
    server.readOutcomes = [];
    server.onRead = undefined;
    server.onWrite = undefined;
    now = Date.parse('2026-12-18T10:00:00.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    jest.spyOn(Math, 'random').mockReturnValue(1);
    (authenticatedFetch as jest.Mock).mockImplementation(fakeFetch as never);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await closeDatabase();
    SQLite.deleteDatabaseSync(DB_NAME);
    await getDatabase();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await closeDatabase();
  });

  describe('retrying', () => {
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

        now += LATER;
        await processSyncQueue();

        expect(count()).toBe(1);
        expect(await getPendingSyncActions()).toEqual([]);
      }
    );

    it('sends a change left mid-send by an app that was killed at the next run', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      const [stranded] = await getPendingSyncActions();
      await updateSyncActionStatus(stranded.id, 'SYNCING');

      await processSyncQueue();

      expect(server.bookmarks).toHaveLength(1);
      expect(await getPendingSyncActions()).toEqual([]);
    });

    it.each(['unauthorized', 'rate-limited', 'server-error', 'drop-before', 'html'] as const)(
      'keeps a change that met %s for a later retry',
      async (outcome) => {
        await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
        server.outcomes = [outcome];

        const result = await processSyncQueue();

        const [row] = await queueRows();
        expect(row.status).toBe('FAILED');
        expect(row.next_attempt_at).toBe(result.nextRetryAt);
        expect(result.nextRetryAt).toBeGreaterThan(now);
      }
    );
  });

  describe('backoff', () => {
    it('waits out the backoff before sending a failed change again', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      server.outcomes = ['drop-before'];
      const first = await processSyncQueue();
      const writesAfterFailure = writes().length;

      now += 1000;
      const tooSoon = await processSyncQueue();

      expect(writes()).toHaveLength(writesAfterFailure);
      expect(tooSoon.total).toBe(0);
      expect(tooSoon.nextRetryAt).toBe(first.nextRetryAt);
      now = first.nextRetryAt as number;
      await processSyncQueue();
      expect(server.bookmarks).toHaveLength(1);
    });

    it('waits longer after each failure of the same change, and never more than an hour', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      const delays: number[] = [];
      for (let attempt = 0; attempt < 20; attempt++) {
        server.outcomes = ['server-error'];
        const result = await processSyncQueue();
        delays.push((result.nextRetryAt as number) - now);
        now = result.nextRetryAt as number;
      }

      expect(delays[1]).toBeGreaterThan(delays[0]);
      expect(Math.max(...delays)).toBeLessThanOrEqual(ONE_HOUR);
    });

    it('sends a change whose retry time lies far ahead after the device clock moved back', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      server.outcomes = ['server-error'];
      await processSyncQueue();

      now -= 30 * 24 * ONE_HOUR;
      await processSyncQueue();

      expect(server.bookmarks).toHaveLength(1);
    });

    it('gives up on a change that keeps failing so the rest of the queue moves', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addSyncAction('NOTE', 'CREATE', noteBody);
      for (let attempt = 0; attempt < 24; attempt++) {
        server.outcomes = ['server-error'];
        await processSyncQueue();
        now += LATER;
      }

      await processSyncQueue();

      const rows = await queueRows();
      expect(rows.map((r) => [r.type, r.status])).toEqual([['BOOKMARK', 'REJECTED']]);
      expect(server.notes).toHaveLength(1);
    });
  });

  describe('order', () => {
    it('holds back later changes while an earlier one failed, then sends them in order', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addSyncAction('NOTE', 'CREATE', noteBody);
      await addSyncAction('HIGHLIGHT', 'CREATE', highlightBody);
      server.outcomes = ['server-error'];

      await processSyncQueue();
      expect(writes()).toEqual(['POST /bible/book/bookmark/add']);

      now += LATER;
      await processSyncQueue();

      expect(writes()).toEqual([
        'POST /bible/book/bookmark/add',
        'POST /bible/book/bookmark/add',
        'POST /bible/book/note/add',
        'POST /bible/highlight/add',
      ]);
    });

    it('holds back a newer change behind one still in backoff', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      server.outcomes = ['server-error'];
      const first = await processSyncQueue();
      await addSyncAction('NOTE', 'CREATE', noteBody);

      const blocked = await processSyncQueue();

      expect(server.notes).toHaveLength(0);
      expect(blocked.nextRetryAt).toBe(first.nextRetryAt);
    });

    it('sends each change once when two runs start together', async () => {
      await addSyncAction('NOTE', 'CREATE', noteBody);

      await Promise.all([processSyncQueue(), processSyncQueue()]);

      expect(server.notes).toHaveLength(1);
    });

    it('lets an online write wait until the change being sent has landed', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      let land: () => void = () => {};
      server.onWrite = () =>
        new Promise<void>((resolve) => {
          land = resolve;
        });
      const run = processSyncQueue();
      await new Promise((resolve) => setTimeout(resolve, 0));
      let idle = false;
      const waiting = whenSyncQueueIdle().then(() => {
        idle = true;
      });

      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(idle).toBe(false);
      land();
      await run;
      await waiting;

      expect(idle).toBe(true);
    });

    it('still runs after a run that failed outright', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      jest
        .spyOn(sqliteManager, 'nextSyncAction')
        .mockRejectedValueOnce(new Error('database is locked'));

      await expect(processSyncQueue()).rejects.toThrow('database is locked');
      await processSyncQueue();

      expect(server.bookmarks).toHaveLength(1);
    });
  });

  describe('changes the server refuses', () => {
    it('stops retrying a change the server rejects as invalid, and keeps it out of the way of the rest', async () => {
      await addSyncAction('NOTE', 'CREATE', { ...noteBody, content: '' });
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      server.outcomes = ['invalid'];
      const first = await processSyncQueue();
      expect(first.rejected).toBe(1);
      const writesAfterRejection = writes().length;

      now += 30 * 24 * LATER;
      const later = await processSyncQueue();

      expect(server.bookmarks).toHaveLength(1);
      expect(writes()).toHaveLength(writesAfterRejection);
      expect(later.nextRetryAt).toBeNull();
    });

    it('parks an update the server answers with success false', async () => {
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'x' });

      await processSyncQueue();

      expect((await queueRows()).map((r) => r.status)).toEqual(['REJECTED']);
    });

    it('counts a delete the server answers with success false as done', async () => {
      await addSyncAction('NOTE', 'DELETE', { note_id: 'already-gone' });

      await processSyncQueue();

      expect(await queueRows()).toEqual([]);
    });

    it('parks a queued change whose stored payload cannot be read, and sends the rest', async () => {
      const database = await getDatabase();
      database.runSync(
        "INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count) VALUES ('NOTE', 'CREATE', '{not json', '2026-12-18', 'PENDING', 0)"
      );
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);

      await processSyncQueue();

      expect((await queueRows()).map((r) => r.status)).toEqual(['REJECTED']);
      expect(server.bookmarks).toHaveLength(1);
    });
  });

  describe('a note the server may already hold', () => {
    it('does not create a note twice when the server took it before the connection dropped', async () => {
      await addSyncAction('NOTE', 'CREATE', noteBody);
      server.outcomes = ['drop-after'];
      await processSyncQueue();
      expect(server.notes).toHaveLength(1);

      now += LATER;
      await processSyncQueue();

      expect(server.notes).toHaveLength(1);
      expect(await getPendingSyncActions()).toEqual([]);
    });

    it('sends a chapter note even when a verse note in the chapter has the same text', async () => {
      server.notes.push({
        note_id: 'verse-note',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Amen',
      });
      const chapterNote = { user_id: USER_ID, book_id: 1, chapter_number: 1, content: 'Amen' };
      await addSyncAction('NOTE', 'CREATE', chapterNote);
      server.outcomes = ['drop-before'];
      await processSyncQueue();

      now += LATER;
      await processSyncQueue();

      expect(server.notes.map((n) => n.verse_number)).toEqual([3, null]);
    });

    it.each([
      ['a server error', 'server-error'],
      ['a page that is not JSON', 'html'],
    ] as const)(
      'keeps the note for a later retry when the check meets %s',
      async (_label, outcome) => {
        await addSyncAction('NOTE', 'CREATE', noteBody);
        server.outcomes = ['drop-before'];
        await processSyncQueue();
        now += LATER;
        server.readOutcomes = [outcome];

        await processSyncQueue();

        expect((await queueRows()).map((r) => r.status)).toEqual(['FAILED']);
        expect(server.notes).toHaveLength(0);
      }
    );

    it('parks the note when the server says it belongs to another account', async () => {
      await addSyncAction('NOTE', 'CREATE', noteBody);
      server.outcomes = ['drop-before'];
      await processSyncQueue();
      now += LATER;
      server.readOutcomes = ['forbidden'];

      await processSyncQueue();

      expect((await queueRows()).map((r) => r.status)).toEqual(['REJECTED']);
    });

    it('does not send the note when the account signs out during the check', async () => {
      await addSyncAction('NOTE', 'CREATE', noteBody);
      server.outcomes = ['drop-before'];
      await processSyncQueue();
      now += LATER;
      server.onRead = () => advanceUserDataEpoch();

      await processSyncQueue();

      expect(writes()).toEqual(['POST /bible/book/note/add']);
    });

    it('checks the saved notes once per run for several retried notes', async () => {
      await addSyncAction('NOTE', 'CREATE', noteBody);
      await addSyncAction('NOTE', 'CREATE', { ...noteBody, content: 'Second' });
      const database = await getDatabase();
      database.runSync("UPDATE offline_sync_queue SET status = 'SYNCING'");

      await processSyncQueue();

      expect(server.requests.filter((r) => r.startsWith('GET'))).toHaveLength(1);
      expect(server.notes).toHaveLength(2);
    });
  });

  describe('a highlight the server may already hold', () => {
    it('settles a whole-verse highlight the server took before the connection dropped instead of failing it forever', async () => {
      await localTempHighlight();
      await addSyncAction('HIGHLIGHT', 'CREATE', highlightBody, LOCAL_TEMP_HIGHLIGHT_ID);
      server.outcomes = ['drop-after'];
      await processSyncQueue();

      now += LATER;
      const retry = await processSyncQueue();

      expect(retry.failed).toBe(0);
      expect(server.highlights).toHaveLength(1);
      expect(await getPendingSyncActions()).toEqual([]);
      const database = await getDatabase();
      expect(database.getAllSync('SELECT highlight_id FROM offline_highlights')).toEqual([
        { highlight_id: server.highlights[0].highlight_id },
      ]);
    });

    it.each([
      ['another colour', { color: 'green' }],
      ['a different range', { end_verse: 3 }],
      ['character offsets', { start_char: 0, end_char: 5 }],
    ])(
      'refuses an overlap with %s and leaves the local highlight alone',
      async (_label, change) => {
        server.highlights.push({
          highlight_id: 900,
          book_id: 1,
          chapter_number: 1,
          start_verse: 2,
          end_verse: 4,
          color: 'yellow',
          start_char: null,
          end_char: null,
          updated_at: '2026-12-18T09:00:00.000Z',
        });
        await localTempHighlight();
        await addSyncAction('HIGHLIGHT', 'CREATE', { ...highlightBody, ...change });

        await processSyncQueue();

        expect((await queueRows()).map((r) => r.status)).toEqual(['REJECTED']);
        const database = await getDatabase();
        expect(database.getAllSync('SELECT highlight_id FROM offline_highlights')).toEqual([
          { highlight_id: LOCAL_TEMP_HIGHLIGHT_ID },
        ]);
      }
    );
  });

  describe('changes queued for the same item', () => {
    it('folds an offline edit of a note made offline into its queued creation', async () => {
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited' });

      await processSyncQueue();

      expect(server.notes.map((n) => n.content)).toEqual(['Edited']);
      expect(await queueRows()).toEqual([]);
    });

    it('drops a note made and deleted while offline without sending anything', async () => {
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited' });
      await addSyncAction('NOTE', 'DELETE', { note_id: 'temp-1' });

      await processSyncQueue();

      expect(server.requests).toEqual([]);
    });

    it('folds a colour change of a highlight made offline into its queued creation', async () => {
      await addSyncAction('HIGHLIGHT', 'CREATE', highlightBody, LOCAL_TEMP_HIGHLIGHT_ID);
      await addSyncAction('HIGHLIGHT', 'UPDATE', {
        color: 'green',
        highlight_id: LOCAL_TEMP_HIGHLIGHT_ID,
      });

      await processSyncQueue();

      expect(server.highlights.map((h) => h.color)).toEqual(['green']);
    });

    it('keeps only the latest offline edit of a saved note', async () => {
      server.notes.push({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: null,
        content: 'First',
      });
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Second' });
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Third' });

      await processSyncQueue();

      expect(writes()).toEqual(['PUT /bible/book/note/update']);
      expect(server.notes[0].content).toBe('Third');
    });

    it('keeps only the last of a bookmark added and removed while offline', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addSyncAction('BOOKMARK', 'DELETE', { book_id: '1', chapter_number: '1' });

      await processSyncQueue();

      expect(writes()).toEqual(['DELETE /bible/book/bookmark/remove']);
    });

    it('drops a queued edit that a later online edit of the same note replaced', async () => {
      server.notes.push({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: null,
        content: 'Online',
      });
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Offline, older' });
      server.outcomes = ['server-error'];
      await processSyncQueue();

      await dropQueuedSyncChanges('NOTE', 'UPDATE', { note_id: 'n1', content: 'Online' });
      now += LATER;
      await processSyncQueue();

      expect(server.notes[0].content).toBe('Online');
      expect(await queueRows()).toEqual([]);
    });
  });

  describe('changes made while a run is sending', () => {
    it('does not send a queued edit that an online edit replaced during the run', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Offline, older' });
      server.onWrite = async () => {
        server.onWrite = undefined;
        await dropQueuedSyncChanges('NOTE', 'UPDATE', { note_id: 'n1', content: 'Online' });
      };

      await processSyncQueue();

      expect(writes()).toEqual(['POST /bible/book/bookmark/add']);
    });

    it('sends the latest text of a note edited offline during the run', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      server.onWrite = async () => {
        server.onWrite = undefined;
        await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited' });
      };

      await processSyncQueue();

      expect(server.notes.map((n) => n.content)).toEqual(['Edited']);
      expect(await queueRows()).toEqual([]);
    });

    it('does not send a note deleted offline during the run', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      server.onWrite = async () => {
        server.onWrite = undefined;
        await addSyncAction('NOTE', 'DELETE', { note_id: 'temp-1' });
      };

      await processSyncQueue();

      expect(writes()).toEqual(['POST /bible/book/bookmark/add']);
    });

    it('sends a change queued after the run started in the same run', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      server.onWrite = async () => {
        server.onWrite = undefined;
        await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      };

      await processSyncQueue();

      expect(server.notes).toHaveLength(1);
    });
  });

  describe('edits of an item whose creation may already be on the server', () => {
    async function creationCutOff(type: 'NOTE' | 'HIGHLIGHT') {
      if (type === 'NOTE') await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      else {
        await localTempHighlight();
        await addSyncAction('HIGHLIGHT', 'CREATE', highlightBody, LOCAL_TEMP_HIGHLIGHT_ID);
      }
      server.outcomes = ['drop-after'];
      await processSyncQueue();
      now += LATER;
    }

    it('applies an offline edit to the note the server already took, without a duplicate', async () => {
      await creationCutOff('NOTE');
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited' });

      await processSyncQueue();

      expect(server.notes.map((n) => n.content)).toEqual(['Edited']);
      expect(await queueRows()).toEqual([]);
    });

    it('deletes the note the server already took when it is deleted offline', async () => {
      await creationCutOff('NOTE');
      await addSyncAction('NOTE', 'DELETE', { note_id: 'temp-1' });

      await processSyncQueue();

      expect(server.notes).toEqual([]);
    });

    it('applies an offline colour change to the highlight the server already took', async () => {
      await creationCutOff('HIGHLIGHT');
      await addSyncAction('HIGHLIGHT', 'UPDATE', {
        color: 'green',
        highlight_id: LOCAL_TEMP_HIGHLIGHT_ID,
      });

      await processSyncQueue();

      expect(server.highlights.map((h) => h.color)).toEqual(['green']);
      expect(await queueRows()).toEqual([]);
    });

    it('deletes the highlight the server already took when it is deleted offline', async () => {
      await creationCutOff('HIGHLIGHT');
      await addSyncAction('HIGHLIGHT', 'DELETE', { highlight_id: LOCAL_TEMP_HIGHLIGHT_ID });

      await processSyncQueue();

      expect(server.highlights).toEqual([]);
    });
  });

  describe('answers that do not say why the server refused', () => {
    it('retries a bookmark the server answers with success false a few times before parking it', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      const statuses: string[] = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        server.outcomes = ['refused'];
        await processSyncQueue();
        statuses.push((await queueRows())[0].status);
        now += LATER;
      }

      expect(statuses).toEqual(['FAILED', 'FAILED', 'REJECTED']);
    });

    it('retries a highlight removal the server answers with success false, then counts it done', async () => {
      await addSyncAction('HIGHLIGHT', 'DELETE', { highlight_id: 42 });
      for (let attempt = 0; attempt < 2; attempt++) {
        server.outcomes = ['refused'];
        await processSyncQueue();
        expect((await queueRows())[0].status).toBe('FAILED');
        now += LATER;
      }

      server.outcomes = ['refused'];
      await processSyncQueue();

      expect(await queueRows()).toEqual([]);
    });
  });

  describe('attempts', () => {
    it('keeps retrying past the attempt limit while the session is refused', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      const database = await getDatabase();
      database.runSync("UPDATE offline_sync_queue SET status = 'FAILED', retry_count = 30");
      server.outcomes = ['unauthorized'];

      await processSyncQueue();

      expect((await queueRows())[0].status).toBe('FAILED');
    });

    it('counts a send the app died during as an attempt', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      const database = await getDatabase();
      database.runSync("UPDATE offline_sync_queue SET status = 'SYNCING', retry_count = 23");

      await processSyncQueue();

      expect(server.requests).toEqual([]);
      expect((await queueRows())[0].status).toBe('REJECTED');
      const database2 = await getDatabase();
      expect(
        database2.getFirstSync<{ park_reason: string }>(
          'SELECT park_reason FROM offline_sync_queue'
        )?.park_reason
      ).toBe('gave_up');
    });
  });

  describe('a device upgrading from a build without retries', () => {
    async function legacyQueue(rows: [string, string, string, string, number][]) {
      await closeDatabase();
      SQLite.deleteDatabaseSync(DB_NAME);
      const raw = SQLite.openDatabaseSync(DB_NAME);
      raw.execSync(`CREATE TABLE offline_sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        action TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        retry_count INTEGER NOT NULL DEFAULT 0
      )`);
      for (const [type, action, payload, status, retries] of rows) {
        raw.runSync(
          'INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count) VALUES (?, ?, ?, ?, ?, ?)',
          [type, action, payload, '2026-06-01T00:00:00.000Z', status, retries]
        );
      }
      await getDatabase();
    }

    it('replays stranded creations and deletes by id, but parks stranded edits and bookmark removals that could overwrite newer data', async () => {
      await legacyQueue([
        ['NOTE', 'UPDATE', JSON.stringify({ note_id: 'n1', content: 'June' }), 'FAILED', 1],
        ['BOOKMARK', 'CREATE', JSON.stringify(bookmarkBody), 'FAILED', 1],
        ['HIGHLIGHT', 'DELETE', JSON.stringify({ highlight_id: 7 }), 'SYNCING', 0],
        ['BOOKMARK', 'DELETE', JSON.stringify({ book_id: 2, chapter_number: 1 }), 'FAILED', 1],
        ['NOTE', 'CREATE', JSON.stringify(noteBody), 'PENDING', 0],
      ]);
      server.highlights.push({
        highlight_id: 7,
        book_id: 1,
        chapter_number: 1,
        start_verse: 9,
        end_verse: 9,
        color: 'yellow',
        start_char: null,
        end_char: null,
        updated_at: '2026-06-01T00:00:00.000Z',
      });

      await processSyncQueue();

      expect((await queueRows()).map((r) => [r.type, r.action, r.status])).toEqual([
        ['NOTE', 'UPDATE', 'REJECTED'],
        ['BOOKMARK', 'DELETE', 'REJECTED'],
      ]);
      expect((await getUnsyncedSummary()).entries.map((e) => e.reason)).toEqual([
        'upgrade',
        'upgrade',
      ]);
      expect(writes()).toEqual([
        'POST /bible/book/bookmark/add',
        'DELETE /bible/highlight/7',
        'POST /bible/book/note/add',
      ]);
      expect(server.highlights).toEqual([]);
    });

    it('lets an online edit replace an edit queued before the upgrade', async () => {
      await legacyQueue([
        ['NOTE', 'UPDATE', JSON.stringify({ note_id: 'n1', content: 'Queued' }), 'PENDING', 0],
      ]);

      await dropQueuedSyncChanges('NOTE', 'UPDATE', { note_id: 'n1', content: 'Online' });

      expect(await queueRows()).toEqual([]);
    });

    it('records the retry time of a failure on the upgraded table', async () => {
      await legacyQueue([['BOOKMARK', 'CREATE', JSON.stringify(bookmarkBody), 'PENDING', 0]]);
      server.outcomes = ['server-error'];

      const result = await processSyncQueue();

      const [row] = await queueRows();
      expect(row.status).toBe('FAILED');
      expect(row.next_attempt_at).toBe(result.nextRetryAt);
    });
  });

  describe('changes set aside', () => {
    async function parkedRows() {
      const database = await getDatabase();
      return database.getAllSync<{ action: string; park_reason: string; superseded: number }>(
        "SELECT action, park_reason, superseded FROM offline_sync_queue WHERE status = 'REJECTED' ORDER BY id"
      );
    }

    async function onlyEntry() {
      const { entries } = await getUnsyncedSummary();
      expect(entries).toHaveLength(1);
      return entries[0];
    }

    const savedHighlight = {
      highlight_id: 7,
      book_id: 1,
      chapter_number: 1,
      start_verse: 9,
      end_verse: 9,
      color: 'yellow',
      start_char: null,
      end_char: null,
      updated_at: '2026-12-18T09:00:00.000Z',
    };

    it('records a change the server refuses as refused', async () => {
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'x' });
      await processSyncQueue();
      expect(await parkedRows()).toEqual([
        { action: 'UPDATE', park_reason: 'refused', superseded: 0 },
      ]);
    });

    it('records a change whose unclear refusals repeat as refused', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      for (let attempt = 0; attempt < 3; attempt++) {
        server.outcomes = ['refused'];
        await processSyncQueue();
        now += LATER;
      }
      expect((await parkedRows()).map((r) => r.park_reason)).toEqual(['refused']);
    });

    it('records a change that kept failing as given up', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      for (let attempt = 0; attempt < 24; attempt++) {
        server.outcomes = ['server-error'];
        await processSyncQueue();
        now += LATER;
      }
      expect((await parkedRows()).map((r) => r.park_reason)).toEqual(['gave_up']);
    });

    it('gives changes set aside by an earlier version the upgrade reason', async () => {
      await closeDatabase();
      SQLite.deleteDatabaseSync(DB_NAME);
      const raw = SQLite.openDatabaseSync(DB_NAME);
      raw.execSync(`CREATE TABLE offline_sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, action TEXT NOT NULL,
        payload TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
        retry_count INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER, entity_key TEXT)`);
      raw.runSync(
        "INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count, entity_key) VALUES ('NOTE', 'CREATE', ?, '2026-12-01', 'REJECTED', 1, 'temp-1')",
        [JSON.stringify(noteBody)]
      );
      await getDatabase();

      expect((await onlyEntry()).reason).toBe('upgrade');
    });

    it('marks a set-aside change replaced by a newer queued change or a newer online save', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await processSyncQueue();
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'blue' });
      expect((await onlyEntry()).superseded).toBe(true);

      await discardUnsyncedEntry(await onlyEntry());
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'old' });
      await processSyncQueue();
      await dropQueuedSyncChanges('NOTE', 'UPDATE', { note_id: 'n1', content: 'new' });
      expect((await getUnsyncedSummary()).entries.find((e) => e.type === 'NOTE')?.superseded).toBe(
        true
      );
    });

    it('sets an edit of a set-aside new note aside with it, without sending it', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await processSyncQueue();
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited' });
      server.requests = [];

      await processSyncQueue();

      expect(writes()).toEqual([]);
      const entry = await onlyEntry();
      expect(entry).toMatchObject({
        kind: 'CREATE',
        isNew: true,
        text: 'Edited',
        superseded: false,
      });
      expect(entry.ids).toHaveLength(2);
    });

    it('keeps two set-aside recolours of one highlight as one entry that can be retried', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await processSyncQueue();
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'blue' });
      await processSyncQueue();

      const entry = await onlyEntry();
      expect(entry).toMatchObject({ color: 'blue', superseded: false });

      server.highlights.push({ ...savedHighlight });
      expect(await retryUnsyncedEntry(entry)).toBe(true);
      await processSyncQueue();
      expect(server.highlights[0].color).toBe('blue');
    });

    it('keeps the reference after the account download has dropped the local copy', async () => {
      await addLocalHighlight(savedHighlight);
      await addLocalNote({
        note_id: 'gone',
        book_id: 1,
        chapter_number: 2,
        verse_number: 4,
        content: 'before',
        updated_at: '2026-12-18T09:00:00.000Z',
      });
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'after' });
      const database = await getDatabase();
      database.execSync('DELETE FROM offline_highlights; DELETE FROM offline_notes');
      server.outcomes = ['invalid', 'invalid'];
      await processSyncQueue();

      const { entries } = await getUnsyncedSummary();
      expect(
        entries.map((e) => [e.type, e.bookId, e.chapterNumber, e.verseStart, e.verseEnd])
      ).toEqual([
        ['HIGHLIGHT', 1, 1, 9, 9],
        ['NOTE', 1, 2, 4, 4],
      ]);
    });

    it('lists one entry per item with its reference, and counts the items still waiting', async () => {
      await addLocalHighlight(savedHighlight);
      server.outcomes = ['invalid', 'invalid'];
      await addSyncAction('HIGHLIGHT', 'DELETE', { highlight_id: 7 });
      await addSyncAction('NOTE', 'DELETE', { note_id: 'unknown' });
      await processSyncQueue();
      server.outcomes = ['server-error'];
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-2');
      await processSyncQueue();

      const { entries, waiting } = await getUnsyncedSummary();
      expect(waiting).toBe(2);
      expect(entries.map((e) => [e.type, e.kind, e.bookId, e.chapterNumber, e.verseStart])).toEqual(
        [
          ['HIGHLIGHT', 'DELETE', 1, 1, 9],
          ['NOTE', 'DELETE', null, null, null],
        ]
      );
    });

    it('sends a retried new note once when an earlier attempt reached the server', async () => {
      server.outcomes = ['drop-after'];
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await processSyncQueue();
      const database = await getDatabase();
      database.runSync(
        "UPDATE offline_sync_queue SET status = 'REJECTED', park_reason = 'gave_up'"
      );

      await retryUnsyncedEntry(await onlyEntry());
      await processSyncQueue();

      expect(server.notes).toHaveLength(1);
      expect(await queueRows()).toEqual([]);
    });

    it('does not retry an entry a newer change replaced', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await processSyncQueue();
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'blue' });
      const [parked] = (await getUnsyncedSummary()).entries;

      expect(await retryUnsyncedEntry(parked)).toBe(false);
      expect((await parkedRows()).map((r) => r.action)).toEqual(['UPDATE']);
    });

    it('saves a retried new note with the edit made while it was set aside', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await processSyncQueue();
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited' });

      await retryUnsyncedEntry(await onlyEntry());
      await processSyncQueue();

      expect(server.notes.map((n) => n.content)).toEqual(['Edited']);
      expect(await queueRows()).toEqual([]);
    });

    it('replaces a newer account version of a note with the retried edit', async () => {
      server.notes.push({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Web',
      });
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await processSyncQueue();

      await retryUnsyncedEntry(await onlyEntry());
      await processSyncQueue();

      expect(server.notes[0].content).toBe('Phone');
    });

    it('sets a retried change aside again when the server refuses it again', async () => {
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'x' });
      await processSyncQueue();

      await retryUnsyncedEntry(await onlyEntry());
      await processSyncQueue();

      expect((await onlyEntry()).reason).toBe('refused');
    });

    it('removes a discarded new note and a discarded new bookmark from the phone, and only them', async () => {
      await addLocalNote({
        note_id: 'temp-1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'x',
        updated_at: '2026-12-18',
      });
      await addLocalBookmark({
        favorite_id: 1_766_000_000_000,
        book_id: 1,
        chapter_number: 1,
        created_at: '2026-12-18',
      });
      await addLocalBookmark({
        favorite_id: 12,
        book_id: 2,
        chapter_number: 1,
        created_at: '2026-12-01',
      });
      server.outcomes = ['invalid', 'invalid'];
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await processSyncQueue();

      for (const entry of (await getUnsyncedSummary()).entries) await discardUnsyncedChange(entry);

      expect(await getLocalAllNotes()).toEqual([]);
      expect((await getLocalBookmarks()).map((b) => b.favorite_id)).toEqual([12]);
      expect(await queueRows()).toEqual([]);
    });

    it('brings back the account version of a discarded edit and a discarded removal', async () => {
      server.notes.push({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Account',
      });
      server.highlights.push({ ...savedHighlight });
      await addLocalNote({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Phone',
        updated_at: '2026-12-18',
      });
      server.outcomes = ['invalid', 'invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await addSyncAction('HIGHLIGHT', 'DELETE', { highlight_id: 7 });
      await processSyncQueue();

      for (const entry of (await getUnsyncedSummary()).entries) await discardUnsyncedChange(entry);

      expect((await getLocalAllNotes()).map((n) => n.content)).toEqual(['Account']);
      expect((await getLocalHighlights(1, 1)).map((h) => h.highlight_id)).toEqual([7]);
    });

    it('removes a discarded edit of an item the account no longer has', async () => {
      await addLocalNote({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Phone',
        updated_at: '2026-12-18',
      });
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await processSyncQueue();

      await discardUnsyncedChange(await onlyEntry());

      expect(await getLocalAllNotes()).toEqual([]);
    });

    it('discards nothing when the account cannot be read', async () => {
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'x' });
      await processSyncQueue();
      server.readOutcomes = ['drop-before'];

      await expect(discardUnsyncedChange(await onlyEntry())).rejects.toThrow();
      expect(await parkedRows()).toHaveLength(1);
    });

    it('keeps the queue of a session that expired, unsent and unlisted, until that account signs in again', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await addLocalNote({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'x',
        updated_at: '2026-12-18',
      });

      await forgetOfflineUserData({ keepQueueFor: USER_ID });
      await processSyncQueue();

      expect(await getLocalAllNotes()).toEqual([]);
      expect(server.bookmarks).toEqual([]);
      expect(await getUnsyncedSummary()).toEqual({ entries: [], waiting: 0 });

      await forgetOfflineUserData({ keepRecordedOwnersQueue: true });
      expect(await getPendingSyncActions()).toEqual([]);
      await adoptKeptSyncQueue(USER_ID);
      await processSyncQueue();

      expect(await getUserDataOwner()).toBeNull();
      expect(server.bookmarks).toHaveLength(1);
    });

    it('lists a change set aside before the session expired once the same account signs in again', async () => {
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'x' });
      await processSyncQueue();
      await forgetOfflineUserData({ keepQueueFor: USER_ID });

      await adoptKeptSyncQueue(USER_ID);

      expect((await onlyEntry()).entityKey).toBe('gone');
    });

    it('never hands a kept queue to the next account whose session expires before it signs in again', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await forgetOfflineUserData({ keepQueueFor: USER_ID });

      await forgetOfflineUserData({ keepQueueFor: 'another-account' });
      await adoptKeptSyncQueue('another-account');
      await processSyncQueue();

      expect(server.bookmarks).toEqual([]);
      expect(await queueRows()).toEqual([]);
    });

    it('sets the waiting edits of a new note aside with it when it is refused after a failed attempt', async () => {
      server.outcomes = ['server-error'];
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await processSyncQueue();
      await addSyncAction('NOTE', 'DELETE', { note_id: 'temp-1' });
      now += LATER;
      server.outcomes = ['invalid'];
      server.requests = [];

      await processSyncQueue();

      expect(writes()).toEqual(['POST /bible/book/note/add']);
      expect((await queueRows()).map((r) => [r.action, r.status])).toEqual([
        ['CREATE', 'REJECTED'],
        ['DELETE', 'REJECTED'],
      ]);
      expect((await onlyEntry()).kind).toBe('DELETE');
    });

    it('keeps Retry hidden when a change is refused while a newer one is still waiting', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await processSyncQueue();
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'blue' });
      const database = await getDatabase();
      database.runSync("UPDATE offline_sync_queue SET status = 'SYNCING' WHERE status = 'PENDING'");
      const sending = (await queueRows()).find((r) => r.status === 'SYNCING');
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'red' });

      await parkSyncAction(sending?.id ?? 0, 1, 'refused');

      const entry = await onlyEntry();
      expect(entry.superseded).toBe(true);
      expect(await retryUnsyncedEntry(entry)).toBe(false);
    });

    it('discards only the changes the reader saw, leaving one set aside since', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await processSyncQueue();
      const seen = await onlyEntry();
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'blue' });
      await processSyncQueue();

      await discardUnsyncedEntry(seen);

      expect((await onlyEntry()).color).toBe('blue');
    });

    it('leaves the waiting changes of other items alone when discarding an entry', async () => {
      server.notes.push(
        { note_id: 'n1', book_id: 1, chapter_number: 1, verse_number: 3, content: 'Account' },
        { note_id: 'n2', book_id: 1, chapter_number: 2, verse_number: 1, content: 'Removed' }
      );
      await addLocalNote({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Phone',
        updated_at: '2026-12-18',
      });
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await processSyncQueue();
      server.outcomes = ['server-error'];
      await addSyncAction('NOTE', 'DELETE', { note_id: 'n2' });
      await processSyncQueue();

      await discardUnsyncedChange(await onlyEntry());

      expect((await getLocalAllNotes()).map((n) => [n.note_id, n.content])).toEqual([
        ['n1', 'Account'],
      ]);
    });

    it('leaves the note with the newer text when discarding a replaced entry', async () => {
      server.notes.push({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Account',
      });
      await addLocalNote({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Newer',
        updated_at: '2026-12-18',
      });
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await processSyncQueue();
      server.outcomes = ['server-error'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Newer' });
      await processSyncQueue();

      await discardUnsyncedChange(await onlyEntry());

      expect((await getLocalAllNotes()).map((n) => n.content)).toEqual(['Newer']);
    });

    it('brings back the account bookmark when discarding its removal', async () => {
      server.bookmarks.push({ book_id: 1, chapter_number: 1 });
      server.outcomes = ['invalid'];
      await addSyncAction('BOOKMARK', 'DELETE', bookmarkBody);
      await processSyncQueue();

      await discardUnsyncedChange(await onlyEntry());

      expect((await getLocalBookmarks()).map((b) => [b.book_id, b.chapter_number])).toEqual([
        [1, 1],
      ]);
    });

    it('keeps a bookmark added again when discarding its replaced earlier addition', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await processSyncQueue();
      await addSyncAction('BOOKMARK', 'DELETE', bookmarkBody);
      await addLocalBookmark({
        favorite_id: 1_766_000_000_001,
        book_id: 1,
        chapter_number: 1,
        created_at: '2026-12-18',
      });
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);

      await discardUnsyncedChange(await onlyEntry());

      expect((await getLocalBookmarks()).map((b) => b.favorite_id)).toEqual([1_766_000_000_001]);
    });

    it('removes the local copy of a discarded new note an earlier version set aside without a key', async () => {
      await closeDatabase();
      SQLite.deleteDatabaseSync(DB_NAME);
      const raw = SQLite.openDatabaseSync(DB_NAME);
      raw.execSync(`CREATE TABLE offline_sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, action TEXT NOT NULL,
        payload TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
        retry_count INTEGER NOT NULL DEFAULT 0)`);
      raw.runSync(
        "INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count) VALUES ('NOTE', 'CREATE', ?, '2026-06-01', 'REJECTED', 1)",
        [JSON.stringify(noteBody)]
      );
      await getDatabase();
      await addLocalNote({
        note_id: 'temp-9',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Let there be light',
        updated_at: '2026-06-01',
      });

      await discardUnsyncedChange(await onlyEntry());

      expect(await getLocalAllNotes()).toEqual([]);
    });

    it('does not retry a new note while an edit set aside since is not on screen', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await processSyncQueue();
      const seen = await onlyEntry();
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited' });
      await processSyncQueue();

      expect(await retryUnsyncedEntry(seen)).toBe(false);
      expect((await queueRows()).map((r) => r.status)).toEqual(['REJECTED', 'REJECTED']);
    });

    it('retries nothing for an entry that was settled since it was shown', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await processSyncQueue();
      const seen = await onlyEntry();
      await discardUnsyncedEntry(seen);

      expect(await retryUnsyncedEntry(seen)).toBe(false);
    });

    it('restores nothing when the account signs out while its version is read', async () => {
      server.notes.push({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Account',
      });
      await addLocalNote({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Phone',
        updated_at: '2026-12-18',
      });
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await processSyncQueue();
      server.onRead = () => advanceUserDataEpoch();

      await discardUnsyncedChange(await onlyEntry());

      expect((await getLocalAllNotes()).map((n) => n.content)).toEqual(['Phone']);
      expect(await parkedRows()).toHaveLength(1);
    });

    it('keeps the newer note when its waiting change is sent while the account is read', async () => {
      server.notes.push({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Account',
      });
      await addLocalNote({
        note_id: 'n1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'Newer',
        updated_at: '2026-12-18',
      });
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await processSyncQueue();
      server.outcomes = ['server-error'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Newer' });
      await processSyncQueue();
      const database = await getDatabase();
      server.onRead = () => {
        database.runSync("DELETE FROM offline_sync_queue WHERE status != 'REJECTED'");
      };

      await discardUnsyncedChange(await onlyEntry());

      expect((await getLocalAllNotes()).map((n) => n.content)).toEqual(['Newer']);
    });

    it('removes a discarded edit of a highlight the account no longer has', async () => {
      await addLocalHighlight(savedHighlight);
      server.outcomes = ['invalid'];
      await addSyncAction('HIGHLIGHT', 'UPDATE', { highlight_id: 7, color: 'green' });
      await processSyncQueue();

      await discardUnsyncedChange(await onlyEntry());

      expect(await getLocalHighlights(1, 1)).toEqual([]);
    });

    it('removes only the matching local copy of a discarded new highlight set aside without a key', async () => {
      await closeDatabase();
      SQLite.deleteDatabaseSync(DB_NAME);
      const raw = SQLite.openDatabaseSync(DB_NAME);
      raw.execSync(`CREATE TABLE offline_sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, action TEXT NOT NULL,
        payload TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
        retry_count INTEGER NOT NULL DEFAULT 0)`);
      raw.runSync(
        "INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count) VALUES ('HIGHLIGHT', 'CREATE', ?, '2026-06-01', 'REJECTED', 1)",
        [JSON.stringify(highlightBody)]
      );
      await getDatabase();
      await localTempHighlight();
      await addLocalHighlight({
        highlight_id: LOCAL_TEMP_HIGHLIGHT_ID + 1,
        book_id: 1,
        chapter_number: 1,
        start_verse: 2,
        end_verse: 4,
        color: 'green',
        start_char: null,
        end_char: null,
        updated_at: '2026-12-18T10:00:00.000Z',
      });

      await discardUnsyncedChange(await onlyEntry());

      expect((await getLocalHighlights(1, 1)).map((h) => h.color)).toEqual(['green']);
    });

    it('erases everything when the kept changes of the same account cannot be handed back', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await forgetOfflineUserData({ keepQueueFor: USER_ID });
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      jest
        .spyOn(sqliteManager, 'clearUserDataOwner')
        .mockRejectedValueOnce(new Error('database is locked'));

      await adoptKeptSyncQueue(USER_ID);

      expect(await queueRows()).toEqual([]);
      expect(await getUserDataOwner()).toBeNull();
    });

    it('retries and discards nothing for a session that has ended', async () => {
      await addLocalNote({
        note_id: 'temp-1',
        book_id: 1,
        chapter_number: 1,
        verse_number: 3,
        content: 'x',
        updated_at: '2026-12-18',
      });
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'CREATE', noteBody, 'temp-1');
      await processSyncQueue();
      const seen = await onlyEntry();
      const epoch = currentUserDataEpoch();
      advanceUserDataEpoch();

      await expect(retryUnsyncedEntry(seen, epoch)).rejects.toThrow(StaleUserDataWriteError);
      await discardUnsyncedChange(seen, epoch);

      expect(await parkedRows()).toHaveLength(1);
      expect(await getLocalAllNotes()).toHaveLength(1);
    });

    it('does not read the account to discard an edit for a session that has ended', async () => {
      server.outcomes = ['invalid'];
      await addSyncAction('NOTE', 'UPDATE', { note_id: 'n1', content: 'Phone' });
      await processSyncQueue();
      const seen = await onlyEntry();
      const epoch = currentUserDataEpoch();
      advanceUserDataEpoch();
      server.requests = [];

      await discardUnsyncedChange(seen, epoch);

      expect(server.requests).toEqual([]);
      expect(await parkedRows()).toHaveLength(1);
    });

    it('erases the kept queue when another account signs in', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await forgetOfflineUserData({ keepQueueFor: USER_ID });

      await adoptKeptSyncQueue('another-account');
      await processSyncQueue();

      expect(await queueRows()).toEqual([]);
      expect(server.bookmarks).toEqual([]);
    });

    it('keeps queueing, sending and forgetting when the tracking upgrade fails', async () => {
      await closeDatabase();
      SQLite.deleteDatabaseSync(DB_NAME);
      const raw = SQLite.openDatabaseSync(DB_NAME);
      raw.execSync(`CREATE TABLE offline_sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, action TEXT NOT NULL,
        payload TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
        retry_count INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER, entity_key TEXT)`);
      raw.closeSync();
      const opener = SQLite.openDatabaseSync as unknown as jest.Mock<
        typeof SQLite.openDatabaseSync
      >;
      const open = opener.getMockImplementation();
      if (!open) throw new Error('expo-sqlite mock has no implementation');
      opener.mockImplementation((name, ...rest) => {
        const database = open(name, ...rest);
        const execSync = database.execSync;
        database.execSync = (sql: string) => {
          if (sql.includes('ADD COLUMN park_reason')) throw new Error('disk I/O error');
          return execSync(sql);
        };
        return database;
      });
      try {
        await getDatabase();

        await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
        await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'x' });
        await processSyncQueue();
        expect(server.bookmarks).toHaveLength(1);
        expect((await onlyEntry()).reason).toBe('upgrade');
        await addSyncAction('NOTE', 'UPDATE', { note_id: 'gone', content: 'y' });
        expect(await retryUnsyncedEntry(await onlyEntry())).toBe(false);

        await forgetOfflineUserData({ keepQueueFor: USER_ID });
        expect(await queueRows()).toEqual([]);
        await adoptKeptSyncQueue(USER_ID);
      } finally {
        opener.mockImplementation(open);
      }
    });

    async function launchWithFailingTrackingUpgrade() {
      await closeDatabase();
      const opener = SQLite.openDatabaseSync as unknown as jest.Mock<
        typeof SQLite.openDatabaseSync
      >;
      const open = opener.getMockImplementation();
      if (!open) throw new Error('expo-sqlite mock has no implementation');
      opener.mockImplementation((name, ...rest) => {
        const database = open(name, ...rest);
        const execSync = database.execSync;
        database.execSync = (sql: string) => {
          if (sql.startsWith('CREATE TABLE IF NOT EXISTS offline_user_data_owner')) {
            throw new Error('disk I/O error');
          }
          return execSync(sql);
        };
        return database;
      });
      await getDatabase();
      return () => opener.mockImplementation(open);
    }

    it('keeps a kept queue unsent when the tracking upgrade fails on a later launch', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await forgetOfflineUserData({ keepQueueFor: USER_ID });
      const restore = await launchWithFailingTrackingUpgrade();
      try {
        await processSyncQueue();

        expect(server.bookmarks).toEqual([]);
        expect(await getUnsyncedSummary()).toEqual({ entries: [], waiting: 0 });

        await adoptKeptSyncQueue(USER_ID);
        await processSyncQueue();
        expect(server.bookmarks).toHaveLength(1);
      } finally {
        restore();
      }
    });

    it('sends the next account changes after erasing a kept queue when the tracking upgrade fails', async () => {
      await addSyncAction('BOOKMARK', 'CREATE', bookmarkBody);
      await forgetOfflineUserData({ keepQueueFor: USER_ID });
      const restore = await launchWithFailingTrackingUpgrade();
      try {
        await adoptKeptSyncQueue('another-account');
        await addSyncAction('BOOKMARK', 'CREATE', { ...bookmarkBody, chapter_number: 2 });
        await processSyncQueue();

        expect(server.bookmarks).toEqual([{ book_id: 1, chapter_number: 2 }]);
      } finally {
        restore();
      }
    });
  });
});

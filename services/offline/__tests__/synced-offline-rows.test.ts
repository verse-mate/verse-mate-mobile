import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SQLite from 'expo-sqlite';
import {
  addLocalBookmark,
  addLocalNote,
  addSyncAction,
  closeDatabase,
  finishSyncAction,
  getDatabase,
  getLocalAllNotes,
  getLocalBookmarks,
  getPendingSyncActions,
  insertUserBookmarks,
  insertUserNotes,
} from '../sqlite-manager';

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

const DB_NAME = 'versemate_offline.db';
const WRITTEN_AT = '2026-12-18T10:00:00.000Z';

async function sendQueuedCreate(serverId?: string) {
  const [create] = await getPendingSyncActions();
  await finishSyncAction(create, serverId);
}

describe('a note or bookmark written offline, once the server has it', () => {
  beforeEach(async () => {
    await closeDatabase();
    SQLite.deleteDatabaseSync(DB_NAME);
    await getDatabase();
  });

  afterEach(async () => {
    await closeDatabase();
  });

  it('keeps one note on the phone under the id the server gave it', async () => {
    const body = { book_id: 1, chapter_number: 2, content: 'Written offline' };
    await addLocalNote({
      note_id: 'temp-1',
      book_id: 1,
      chapter_number: 2,
      verse_number: null,
      content: 'Written offline',
      updated_at: WRITTEN_AT,
    });
    await addSyncAction('NOTE', 'CREATE', body, 'temp-1');

    await sendQueuedCreate('server-note-1');
    await insertUserNotes([
      {
        note_id: 'server-note-1',
        book_id: 1,
        chapter_number: 2,
        verse_number: null,
        content: 'Written offline',
        updated_at: WRITTEN_AT,
      },
    ]);

    expect((await getLocalAllNotes()).map((note) => note.note_id)).toEqual(['server-note-1']);
  });

  it('drops a leftover offline copy of a note once the account data has the saved one', async () => {
    const offlineCopy = {
      note_id: 'temp-1',
      book_id: 1,
      chapter_number: 1,
      verse_number: null,
      content: 'Saved earlier',
      updated_at: WRITTEN_AT,
    };
    await addLocalNote(offlineCopy);
    await addLocalNote({ ...offlineCopy, note_id: 'temp-2', content: 'Still waiting to send' });
    await addSyncAction(
      'NOTE',
      'CREATE',
      { book_id: 1, chapter_number: 1, content: 'Still waiting to send' },
      'temp-2'
    );

    await insertUserNotes([
      { ...offlineCopy, note_id: 'server-note-1' },
      { ...offlineCopy, note_id: 'server-note-2', content: 'Still waiting to send' },
    ]);

    expect((await getLocalAllNotes()).map((note) => note.note_id).sort()).toEqual([
      'server-note-1',
      'server-note-2',
      'temp-2',
    ]);
  });

  it('keeps a saved note the account data does not list yet', async () => {
    const saved = {
      note_id: 'server-note-9',
      book_id: 1,
      chapter_number: 1,
      verse_number: null,
      content: 'Saved a moment ago',
      updated_at: WRITTEN_AT,
    };
    await addLocalNote(saved);

    await insertUserNotes([{ ...saved, note_id: 'server-note-1', content: 'Older note' }]);

    expect((await getLocalAllNotes()).map((note) => note.note_id).sort()).toEqual([
      'server-note-1',
      'server-note-9',
    ]);
  });

  it('keeps one bookmark per chapter on the phone once the account data arrives', async () => {
    await addLocalBookmark({
      favorite_id: 1_797_636_201_485,
      book_id: 1,
      chapter_number: 2,
      created_at: WRITTEN_AT,
    });
    await addLocalBookmark({
      favorite_id: 1_797_636_201_486,
      book_id: 1,
      chapter_number: 2,
      created_at: WRITTEN_AT,
      insight_type: 'summary',
    });

    await insertUserBookmarks([
      { favorite_id: 2, book_id: 1, chapter_number: 2, created_at: WRITTEN_AT },
    ]);

    expect(
      (await getLocalBookmarks()).map((bookmark) => [
        bookmark.favorite_id,
        bookmark.insight_type ?? null,
      ])
    ).toEqual(
      expect.arrayContaining([
        [2, null],
        [1_797_636_201_486, 'summary'],
      ])
    );
    expect(await getLocalBookmarks()).toHaveLength(2);
  });

  it('keeps a bookmark the account data does not list yet', async () => {
    await addLocalBookmark({
      favorite_id: 7,
      book_id: 1,
      chapter_number: 3,
      created_at: WRITTEN_AT,
    });

    await insertUserBookmarks([
      { favorite_id: 2, book_id: 1, chapter_number: 2, created_at: WRITTEN_AT },
    ]);

    expect((await getLocalBookmarks()).map((bookmark) => bookmark.favorite_id).sort()).toEqual([
      2, 7,
    ]);
  });
});

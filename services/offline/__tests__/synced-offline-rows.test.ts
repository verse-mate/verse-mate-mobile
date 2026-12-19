import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SQLite from 'expo-sqlite';
import {
  addLocalBookmark,
  addLocalHighlight,
  addLocalNote,
  addSyncAction,
  closeDatabase,
  deleteLocalBookmarkByChapter,
  deleteLocalHighlight,
  deleteLocalNote,
  finishSyncAction,
  getDatabase,
  getLocalAllHighlights,
  getLocalAllNotes,
  getLocalBookmarks,
  getPendingSyncActions,
  insertUserBookmarks,
  insertUserNotes,
  StaleUserDataWriteError,
  updateLocalHighlightColor,
  updateLocalNote,
  updateSyncActionStatus,
} from '../sqlite-manager';
import { advanceUserDataEpoch, currentUserDataEpoch } from '../user-data-epoch';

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

function phoneNote(noteId: string, content: string) {
  return {
    note_id: noteId,
    book_id: 1,
    chapter_number: 2,
    verse_number: null,
    content,
    updated_at: WRITTEN_AT,
  };
}

function createBody(content: string) {
  return { book_id: 1, chapter_number: 2, content };
}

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
    await addLocalNote(phoneNote('temp-1', 'Written offline'));
    await addSyncAction('NOTE', 'CREATE', createBody('Written offline'), 'temp-1');

    await sendQueuedCreate('server-note-1');

    expect((await getLocalAllNotes()).map((note) => note.note_id)).toEqual(['server-note-1']);
  });

  it('keeps the phone copy of a note whose account data arrived before its send finished', async () => {
    await addLocalNote(phoneNote('temp-1', 'Written offline'));
    await addSyncAction('NOTE', 'CREATE', createBody('Written offline'), 'temp-1');
    await insertUserNotes([phoneNote('server-note-1', 'Written offline, as the server saw it')]);

    await sendQueuedCreate('server-note-1');

    expect((await getLocalAllNotes()).map((note) => [note.note_id, note.content])).toEqual([
      ['server-note-1', 'Written offline'],
    ]);
    expect(await getPendingSyncActions()).toEqual([]);
  });

  it('points an edit made while the note was being sent at the id the server gave it', async () => {
    await addLocalNote(phoneNote('temp-1', 'Written offline'));
    await addSyncAction('NOTE', 'CREATE', createBody('Written offline'), 'temp-1');
    const [sending] = await getPendingSyncActions();
    await updateSyncActionStatus(sending.id, 'SYNCING');
    await updateLocalNote('temp-1', 'Edited while sending');
    await addSyncAction('NOTE', 'UPDATE', { note_id: 'temp-1', content: 'Edited while sending' });

    await finishSyncAction(sending, 'server-note-1');

    expect((await getLocalAllNotes()).map((note) => [note.note_id, note.content])).toEqual([
      ['server-note-1', 'Edited while sending'],
    ]);
    const [edit] = await getPendingSyncActions();
    expect([edit.action, edit.entity_key, JSON.parse(edit.payload).note_id]).toEqual([
      'UPDATE',
      'server-note-1',
      'server-note-1',
    ]);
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

  it('keeps a saved note whose text another note in the account data shares', async () => {
    await addLocalNote(phoneNote('server-note-9', 'Amen'));

    await insertUserNotes([phoneNote('server-note-1', 'Amen')]);

    expect((await getLocalAllNotes()).map((note) => note.note_id).sort()).toEqual([
      'server-note-1',
      'server-note-9',
    ]);
  });

  it('keeps an offline note the account data does not list yet', async () => {
    await addLocalNote(phoneNote('temp-5', 'Only on this phone'));

    await insertUserNotes([phoneNote('server-note-1', 'Another note')]);

    expect((await getLocalAllNotes()).map((note) => note.note_id).sort()).toEqual([
      'server-note-1',
      'temp-5',
    ]);
  });

  it('drops a leftover offline copy that differs from the saved note only in outer spaces', async () => {
    await addLocalNote(phoneNote('temp-1', '  Saved earlier\n\t'));

    await insertUserNotes([phoneNote('server-note-1', 'Saved earlier')]);

    expect((await getLocalAllNotes()).map((note) => note.note_id)).toEqual(['server-note-1']);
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

  it('keeps two saved bookmarks of one chapter that arrive in different batches', async () => {
    const filler = Array.from({ length: 199 }, (_, index) => ({
      favorite_id: 100 + index,
      book_id: 2,
      chapter_number: index + 1,
      created_at: WRITTEN_AT,
    }));

    await insertUserBookmarks([
      { favorite_id: 1, book_id: 1, chapter_number: 1, created_at: WRITTEN_AT },
      ...filler,
      { favorite_id: 2, book_id: 1, chapter_number: 1, created_at: WRITTEN_AT },
    ]);

    expect(
      (await getLocalBookmarks())
        .filter((bookmark) => bookmark.book_id === 1)
        .map((b) => b.favorite_id)
        .sort()
    ).toEqual([1, 2]);
  });
});

describe('an offline change saved after its account signed out', () => {
  beforeEach(async () => {
    await closeDatabase();
    SQLite.deleteDatabaseSync(DB_NAME);
    await getDatabase();
  });

  afterEach(async () => {
    await closeDatabase();
  });

  it('is refused, so the next account neither sees nor sends it', async () => {
    const signedInAs = currentUserDataEpoch();
    advanceUserDataEpoch();

    await expect(
      addLocalNote(phoneNote('temp-1', 'Written by the previous account'), signedInAs)
    ).rejects.toBeInstanceOf(StaleUserDataWriteError);
    await expect(
      addSyncAction(
        'NOTE',
        'CREATE',
        createBody('Written by the previous account'),
        'temp-1',
        signedInAs
      )
    ).rejects.toBeInstanceOf(StaleUserDataWriteError);

    expect(await getLocalAllNotes()).toEqual([]);
    expect(await getPendingSyncActions()).toEqual([]);
  });

  it('leaves every note, highlight and bookmark on the phone as it was', async () => {
    const signedInAs = currentUserDataEpoch();
    await addLocalNote(phoneNote('note-1', 'Kept'), signedInAs);
    const highlight = {
      highlight_id: 7,
      book_id: 1,
      chapter_number: 2,
      start_verse: 1,
      end_verse: 1,
      color: 'yellow',
      start_char: null,
      end_char: null,
      updated_at: WRITTEN_AT,
    };
    await addLocalHighlight(highlight, signedInAs);
    await addLocalBookmark(
      { favorite_id: 3, book_id: 1, chapter_number: 2, created_at: WRITTEN_AT },
      signedInAs
    );
    const before = [
      await getLocalAllNotes(),
      await getLocalAllHighlights(),
      await getLocalBookmarks(),
    ];
    advanceUserDataEpoch();

    const staleWrites = [
      () => addLocalHighlight({ ...highlight, highlight_id: 8 }, signedInAs),
      () =>
        addLocalBookmark(
          { favorite_id: 4, book_id: 1, chapter_number: 3, created_at: WRITTEN_AT },
          signedInAs
        ),
      () => updateLocalNote('note-1', 'Changed', signedInAs),
      () => deleteLocalNote('note-1', signedInAs),
      () => updateLocalHighlightColor(7, 'green', signedInAs),
      () => deleteLocalHighlight(7, signedInAs),
      () => deleteLocalBookmarkByChapter(1, 2, undefined, signedInAs),
    ];
    for (const write of staleWrites) {
      await expect(write()).rejects.toBeInstanceOf(StaleUserDataWriteError);
    }

    expect([
      await getLocalAllNotes(),
      await getLocalAllHighlights(),
      await getLocalBookmarks(),
    ]).toEqual(before);
  });

  it('is saved while the same account is still signed in', async () => {
    const signedInAs = currentUserDataEpoch();

    await addLocalNote(phoneNote('temp-1', 'Written offline'), signedInAs);
    await addSyncAction('NOTE', 'CREATE', createBody('Written offline'), 'temp-1', signedInAs);

    expect(await getLocalAllNotes()).toHaveLength(1);
    expect(await getPendingSyncActions()).toHaveLength(1);
  });
});

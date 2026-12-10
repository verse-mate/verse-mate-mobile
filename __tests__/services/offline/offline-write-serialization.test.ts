import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { __TEST_ONLY_RESET_IMPORT, importJesusSeed } from '@/services/offline/jesus-store';
import {
  closeDatabase,
  deleteBibleVersion,
  getDatabase,
  insertBibleVerses,
  isBibleVersionDownloaded,
} from '@/services/offline/sqlite-manager';
import { ensureVerseSearchIndex } from '@/services/offline/verse-search';

type Hook = (sql: string) => void;

const mockConnection = {
  open: null as null | 'sync' | 'async',
  committed: [] as string[],
  pending: [] as string[],
  conflicts: [] as string[],
  failOn: null as null | ((statement: string) => boolean),
  afterCommit: null as null | Hook,
  holdAsyncTransaction: null as null | Promise<void>,
  pendingDownloads: new Set<string>(),
  runSync: jest.fn(),
};

function mockRunSyncDefault(sql: string, params: unknown[] = []) {
  if (sql.includes('DELETE FROM offline_pending_downloads WHERE resource_key = ?')) {
    mockConnection.pendingDownloads.delete(String(params[0]));
  }
}

const pendingKeyPattern = /offline_pending_downloads.*'([^']+)'/;

function begin(kind: 'sync' | 'async') {
  if (mockConnection.open) {
    mockConnection.conflicts.push(`${kind} BEGIN while ${mockConnection.open} transaction open`);
    throw new Error('cannot start a transaction within a transaction');
  }
  mockConnection.open = kind;
  mockConnection.pending = [];
}

function commit() {
  for (const statement of mockConnection.pending) {
    const key = statement.match(pendingKeyPattern)?.[1];
    if (!key) continue;
    if (statement.startsWith('INSERT')) mockConnection.pendingDownloads.add(key);
    else mockConnection.pendingDownloads.delete(key);
  }
  const work = mockConnection.pending.join(';\n');
  mockConnection.committed.push(work);
  mockConnection.open = null;
  mockConnection.pending = [];
  mockConnection.afterCommit?.(work);
}

function execSync(sql: string) {
  for (const raw of sql.split(';\n')) {
    const statement = raw.trim();
    if (!statement) continue;
    if (statement === 'BEGIN') begin('sync');
    else if (statement === 'COMMIT') commit();
    else if (statement === 'ROLLBACK') {
      if (!mockConnection.open) throw new Error('cannot rollback - no transaction is active');
      mockConnection.open = null;
      mockConnection.pending = [];
    } else {
      if (mockConnection.failOn?.(statement)) throw new Error('disk I/O error');
      mockConnection.pending.push(statement);
    }
  }
}

async function withTransactionAsync(work: () => Promise<void>) {
  begin('async');
  try {
    await work();
    if (mockConnection.holdAsyncTransaction) await mockConnection.holdAsyncTransaction;
    if (mockConnection.open !== 'async')
      throw new Error('cannot commit - no transaction is active');
    commit();
  } catch (error) {
    if (mockConnection.open === 'async') mockConnection.open = null;
    throw error;
  }
}

function withTransactionSync(work: () => void) {
  begin('sync');
  try {
    work();
  } finally {
    mockConnection.open = null;
  }
}

const mockDatabase = {
  execSync,
  withTransactionSync,
  runSync: mockConnection.runSync,
  getAllSync: jest.fn((sql: string) =>
    sql.includes('FROM offline_pending_downloads')
      ? [...mockConnection.pendingDownloads].map((resource_key) => ({ resource_key }))
      : []
  ),
  getFirstSync: jest.fn((sql: string, params: unknown[] = []) => {
    if (sql.includes('COUNT(*) as count FROM offline_verses')) {
      return { count: verseChunks().length > 0 ? 1 : 0 };
    }
    if (sql.includes('FROM offline_pending_downloads WHERE resource_key = ?')) {
      const key = String(params[0]);
      return mockConnection.pendingDownloads.has(key) ? { resource_key: key } : null;
    }
    return null;
  }),
  closeSync: jest.fn(),
  execAsync: jest.fn(async (sql: string) => {
    if (sql.includes('CREATE VIRTUAL TABLE')) mockConnection.pending.push('CREATE VIRTUAL TABLE');
  }),
  runAsync: jest.fn(async (sql: string) => {
    mockConnection.pending.push(sql);
  }),
  getFirstAsync: jest.fn(async (sql: string) => {
    if (sql.includes("jesus_seed.jesus_meta WHERE k = 'generated_at'")) {
      return { v: '2026-09-28T18:48:37.317221+00:00' };
    }
    if (sql.includes("jesus_seed.jesus_meta WHERE k = 'language'")) return { v: 'en' };
    if (sql.includes('COUNT(*)')) return { n: 642 };
    return null;
  }),
  withTransactionAsync,
};

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => mockDatabase),
  deleteDatabaseSync: jest.fn(),
}));
jest.mock('@/services/offline/seed-manager', () => ({
  copySeedDatabaseIfNeeded: jest.fn(async () => undefined),
}));
jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: () => ({
      downloadAsync: jest.fn(async () => undefined),
      localUri: 'file:///app/jesus-seed.db',
    }),
  },
}));
jest.mock('@/assets/data/jesus-seed.db', () => 1, { virtual: true });

const mockPerfTrace = jest.fn();
jest.mock('@/lib/perf', () => ({
  perfTimer: () => () => 0,
  perfTrace: (...args: unknown[]) => mockPerfTrace(...args),
}));

function wholeBible(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    book_id: 1 + Math.floor(i / 1000),
    chapter_number: 1,
    verse_number: (i % 1000) + 1,
    text: `verse ${i}`,
  }));
}

const verseChunks = () =>
  mockConnection.committed.filter((work) => work.includes('INSERT INTO offline_verses'));
const jesusImports = () =>
  mockConnection.committed.filter((work) => work.includes('INSERT OR REPLACE INTO offline_jesus'));

describe('offline database writes on one shared connection', () => {
  beforeEach(async () => {
    await closeDatabase();
    __TEST_ONLY_RESET_IMPORT();
    mockConnection.open = null;
    mockConnection.committed = [];
    mockConnection.pending = [];
    mockConnection.conflicts = [];
    mockConnection.failOn = null;
    mockConnection.afterCommit = null;
    mockConnection.holdAsyncTransaction = null;
    mockConnection.pendingDownloads = new Set();
    mockConnection.runSync.mockReset();
    mockConnection.runSync.mockImplementation(mockRunSyncDefault);
    mockPerfTrace.mockClear();
    await getDatabase();
  });

  afterEach(async () => {
    await closeDatabase();
  });

  it('keeps the Life of Jesus import out from between two Bible chunks on a first launch', async () => {
    let releaseImport = () => {};
    mockConnection.holdAsyncTransaction = new Promise<void>((resolve) => {
      releaseImport = resolve;
    });
    let importRun: Promise<void> | null = null;
    mockConnection.afterCommit = (work) => {
      if (!importRun && work.includes('INSERT INTO offline_verses')) {
        importRun = importJesusSeed();
        setTimeout(() => releaseImport(), 20);
      }
    };

    const download = await insertBibleVerses('NASB1995', wholeBible(6000)).then(
      () => 'saved',
      (error: Error) => error.message
    );
    await importRun;

    expect(download).toBe('saved');
    expect(mockConnection.conflicts).toEqual([]);
    expect(verseChunks()).toHaveLength(2);
    expect(jesusImports()).toHaveLength(1);
    expect(mockPerfTrace).toHaveBeenCalledWith(
      'jesus.import',
      expect.objectContaining({ outcome: 'imported' })
    );
  });

  it('a Bible download that starts while the import holds its transaction waits for it', async () => {
    let releaseImport = () => {};
    mockConnection.holdAsyncTransaction = new Promise<void>((resolve) => {
      releaseImport = resolve;
    });
    const importRun = importJesusSeed();
    for (let tries = 0; mockConnection.open !== 'async'; tries++) {
      if (tries > 200) throw new Error('the import never opened its transaction');
      await new Promise((r) => setTimeout(r, 1));
    }

    const download = insertBibleVerses('NASB1995', wholeBible(6000)).then(
      () => 'saved',
      (error: Error) => error.message
    );
    setTimeout(() => releaseImport(), 20);

    await importRun;
    expect(await download).toBe('saved');
    expect(mockConnection.conflicts).toEqual([]);
    expect(verseChunks()).toHaveLength(2);
    expect(jesusImports()).toHaveLength(1);
  });

  it('never leaves a version half-saved when a later chunk fails', async () => {
    mockConnection.failOn = (statement) =>
      statement.includes('INSERT INTO offline_verses') && statement.includes("'verse 5000'");

    await expect(insertBibleVerses('NASB1995', wholeBible(6000))).rejects.toThrow('disk I/O error');

    expect(verseChunks()).toHaveLength(1);
    expect(mockConnection.runSync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM offline_verses WHERE version_key = ?'),
      ['NASB1995']
    );
    expect(mockConnection.runSync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM offline_metadata WHERE resource_key = ?'),
      ['bible:NASB1995']
    );
  });

  it('reports the failed chunk, not the cleanup, when the cleanup fails too', async () => {
    mockConnection.failOn = (statement) =>
      statement.includes('INSERT INTO offline_verses') && statement.includes("'verse 5000'");
    mockConnection.runSync.mockImplementation((sql: string) => {
      if (sql.includes('DELETE FROM offline_verses')) throw new Error('database is full');
    });

    await expect(insertBibleVerses('NASB1995', wholeBible(6000))).rejects.toThrow('disk I/O error');
    expect(mockConnection.open).toBeNull();
  });

  it('keeps the search index build out from between two Bible chunks', async () => {
    let releaseIndex = () => {};
    mockConnection.holdAsyncTransaction = new Promise<void>((resolve) => {
      releaseIndex = resolve;
    });
    let indexRun: Promise<void> | null = null;
    mockConnection.afterCommit = (work) => {
      if (!indexRun && work.includes('INSERT INTO offline_verses')) {
        indexRun = ensureVerseSearchIndex();
        setTimeout(() => releaseIndex(), 20);
      }
    };

    const download = await insertBibleVerses('NASB1995', wholeBible(6000)).then(
      () => 'saved',
      (error: Error) => error.message
    );
    await indexRun;

    expect(download).toBe('saved');
    expect(mockConnection.conflicts).toEqual([]);
    expect(mockConnection.committed.at(-1)).toBe('CREATE VIRTUAL TABLE');
  });

  it('does not report a version as downloaded until its last chunk is saved', async () => {
    let midDownload: Promise<boolean> | null = null;
    mockConnection.afterCommit = (work) => {
      if (!midDownload && work.includes('INSERT INTO offline_verses')) {
        midDownload = isBibleVersionDownloaded('NASB1995');
      }
    };

    await insertBibleVerses('NASB1995', wholeBible(6000));

    expect(await midDownload).toBe(false);
    expect(await isBibleVersionDownloaded('NASB1995')).toBe(true);
  });

  it('clears a version whose download stopped between chunks on the next launch', async () => {
    mockConnection.pendingDownloads.add('bible:NASB1995');
    mockConnection.runSync.mockClear();

    await closeDatabase();
    await getDatabase();

    expect(mockConnection.runSync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM offline_verses WHERE version_key = ?'),
      ['NASB1995']
    );
    expect(mockConnection.pendingDownloads.size).toBe(0);
  });

  it('a delete asked for during a download runs after the download, not between its chunks', async () => {
    let deleteRun: Promise<void> | null = null;
    let chunksWhenDeleted = -1;
    mockConnection.afterCommit = (work) => {
      if (!deleteRun && work.includes('INSERT INTO offline_verses')) {
        deleteRun = deleteBibleVersion('NASB1995');
      }
    };
    mockConnection.runSync.mockImplementation((sql: string) => {
      if (sql.includes('DELETE FROM offline_verses WHERE version_key = ?')) {
        chunksWhenDeleted = verseChunks().length;
      }
    });

    await insertBibleVerses('NASB1995', wholeBible(6000));
    await deleteRun;

    expect(chunksWhenDeleted).toBe(2);
  });
});

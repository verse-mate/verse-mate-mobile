/**
 * SQLite Manager for Offline Storage
 *
 * Uses the SYNCHRONOUS expo-sqlite API to avoid thread-pool dispatch issues.
 * All native calls run on the JS thread � no concurrent access, no lock contention
 * from our own code.
 *
 * If a stale native connection from a previous hot-reload holds the file lock,
 * init detects this via a test write, deletes the database files, and recreates.
 */

import * as SQLite from 'expo-sqlite';
import { getBookByName } from '../../constants/bible-books';
import { copySeedDatabaseIfNeeded } from './seed-manager';
import { escapeSQL } from './sql-utils';
import type {
  BibleVerseData,
  CommentaryData,
  OfflineBookmark,
  OfflineHighlight,
  OfflineMetadata,
  OfflineNote,
  OfflineSyncAction,
  ParkReason,
  SyncActionOperation,
  SyncActionStatus,
  SyncActionType,
  TopicData,
  TopicExplanationData,
  TopicReferenceData,
  UnsyncedEntry,
  UnsyncedSummary,
  UserDataDownload,
} from './types';
import { currentUserDataEpoch, StaleUserDataWriteError } from './user-data-epoch';

import { withOfflineWriteLock } from './write-lock';

export { StaleUserDataWriteError };

const DB_NAME = 'versemate_offline.db';

let db: SQLite.SQLiteDatabase | null = null;
let initFailed = false;
/** Shared promise so concurrent callers wait for the same in-flight init. */
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Execute a SQL string, rolling back on failure.
 * Retries once after a short pause if the error is SQLITE_BUSY.
 */
function execSafe(database: SQLite.SQLiteDatabase, sql: string, label: string): void {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      database.execSync(sql);
      return;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      const isLocked = msg.includes('database is locked') || msg.includes('SQLITE_BUSY');

      try {
        database.execSync('ROLLBACK');
      } catch {
        /* no active txn */
      }

      if (!isLocked || attempt === 2) {
        if (__DEV__) console.error(`[Offline DB] ${label} failed: ${msg}`);
        throw e;
      }

      if (__DEV__) console.warn(`[Offline DB] ${label} busy, retrying once...`);
      // Short blocking pause � JS thread, acceptable.
      const end = Date.now() + 50;
      while (Date.now() < end) {
        /* busy-wait */
      }
    }
  }
}

const CREATE_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS offline_verses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version_key TEXT NOT NULL,
    book_id INTEGER NOT NULL,
    chapter_number INTEGER NOT NULL,
    verse_number INTEGER NOT NULL,
    text TEXT NOT NULL,
    UNIQUE(version_key, book_id, chapter_number, verse_number)
  );
  CREATE INDEX IF NOT EXISTS idx_verses_lookup ON offline_verses(version_key, book_id, chapter_number);

  CREATE TABLE IF NOT EXISTS offline_explanations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    language_code TEXT NOT NULL,
    explanation_id INTEGER NOT NULL,
    book_id INTEGER NOT NULL,
    chapter_number INTEGER NOT NULL,
    verse_start INTEGER,
    verse_end INTEGER,
    type TEXT NOT NULL,
    explanation TEXT NOT NULL,
    UNIQUE(language_code, explanation_id)
  );
  CREATE INDEX IF NOT EXISTS idx_explanations_lookup ON offline_explanations(language_code, book_id, chapter_number);

  -- The Jesus feature, stored response-by-response under the key the app
  -- requests it by (services/offline/jesus-store.ts). Seeded from the bundled
  -- assets/data/jesus-seed.db and refreshed as pages are viewed online.
  CREATE TABLE IF NOT EXISTS offline_jesus (
    key TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    bible_version TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS jesus_meta (
    k TEXT PRIMARY KEY,
    v TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS offline_topics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    language_code TEXT NOT NULL,
    topic_id TEXT NOT NULL,
    name TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    sort_order INTEGER,
    UNIQUE(language_code, topic_id)
  );

  CREATE TABLE IF NOT EXISTS offline_topic_references (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    topic_id TEXT NOT NULL,
    reference_content TEXT NOT NULL,
    UNIQUE(topic_id)
  );

  CREATE TABLE IF NOT EXISTS offline_topic_explanations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    language_code TEXT NOT NULL,
    topic_id TEXT NOT NULL,
    type TEXT NOT NULL,
    explanation TEXT NOT NULL,
    UNIQUE(language_code, topic_id, type)
  );
  CREATE INDEX IF NOT EXISTS idx_topic_explanations_lookup ON offline_topic_explanations(language_code, topic_id);

  CREATE TABLE IF NOT EXISTS offline_notes (
    note_id TEXT PRIMARY KEY,
    book_id INTEGER NOT NULL,
    chapter_number INTEGER NOT NULL,
    verse_number INTEGER,
    content TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_notes_chapter ON offline_notes(book_id, chapter_number);

  CREATE TABLE IF NOT EXISTS offline_highlights (
    highlight_id INTEGER PRIMARY KEY,
    book_id INTEGER NOT NULL,
    chapter_number INTEGER NOT NULL,
    start_verse INTEGER NOT NULL,
    end_verse INTEGER NOT NULL,
    color TEXT NOT NULL,
    start_char INTEGER,
    end_char INTEGER,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_highlights_chapter ON offline_highlights(book_id, chapter_number);

  CREATE TABLE IF NOT EXISTS offline_bookmarks (
    favorite_id INTEGER PRIMARY KEY,
    book_id INTEGER NOT NULL,
    chapter_number INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    insight_type TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_bookmarks_chapter ON offline_bookmarks(book_id, chapter_number);

  CREATE TABLE IF NOT EXISTS offline_pending_downloads (
    resource_key TEXT PRIMARY KEY
  );

  CREATE TABLE IF NOT EXISTS offline_metadata (
    resource_key TEXT PRIMARY KEY,
    last_updated_at TEXT NOT NULL,
    downloaded_at TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    origin TEXT
  );

  CREATE TABLE IF NOT EXISTS offline_sync_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    action TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    retry_count INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER,
    entity_key TEXT,
    park_reason TEXT,
    superseded INTEGER NOT NULL DEFAULT 0,
    item_ref TEXT
  );

  CREATE TABLE IF NOT EXISTS offline_user_data_owner (
    user_id TEXT NOT NULL
  );
`;

/**
 * Initialize the database synchronously.
 *
 * CRITICAL: if anything after openDatabaseSync throws, the handle MUST be
 * closed � otherwise the leaked native connection holds the file lock and
 * every subsequent open / delete will fail with "database is locked".
 *
 * We deliberately do NOT set PRAGMA locking_mode = EXCLUSIVE or change the
 * journal_mode. EXCLUSIVE mode holds the lock forever, which means a stale
 * native connection from a previous hot-reload permanently blocks all new
 * connections. Default WAL mode + NORMAL locking is fine for a single-writer
 * app � locks are released at the end of each transaction.
 */
function performInitSync(): SQLite.SQLiteDatabase {
  const database = SQLite.openDatabaseSync(DB_NAME);

  try {
    // Clear any stale transaction from a previous crash / hot-reload
    try {
      database.execSync('ROLLBACK');
    } catch {
      /* no active transaction � expected */
    }

    // busy_timeout: if another connection briefly holds the lock (e.g. stale
    // hot-reload connection finishing up), SQLite will wait up to 5 s instead
    // of immediately returning SQLITE_BUSY.
    database.execSync('PRAGMA busy_timeout = 5000');

    // Create tables
    database.execSync(CREATE_TABLES_SQL);

    // Migrate offline_topic_references if it has the old schema (structured verse columns)
    // The new schema uses a single reference_content TEXT column instead.
    try {
      const tableInfo = database.getAllSync<{ name: string }>(
        'PRAGMA table_info(offline_topic_references)'
      );
      const columns = tableInfo.map((c) => c.name);
      if (columns.includes('book_id') && !columns.includes('reference_content')) {
        if (__DEV__) console.log('[Offline DB] Migrating offline_topic_references to new schema');
        database.execSync(`
          DROP TABLE IF EXISTS offline_topic_references;
          CREATE TABLE offline_topic_references (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            topic_id TEXT NOT NULL,
            reference_content TEXT NOT NULL,
            UNIQUE(topic_id)
          );
        `);
      }
    } catch {
      /* table doesn't exist yet — CREATE TABLE IF NOT EXISTS above will handle it */
    }

    // Add category/sort_order columns to offline_topics if missing (migration from old schema)
    try {
      const topicCols = database.getAllSync<{ name: string }>('PRAGMA table_info(offline_topics)');
      const colNames = topicCols.map((c) => c.name);
      if (!colNames.includes('category')) {
        if (__DEV__)
          console.log('[Offline DB] Adding category/sort_order columns to offline_topics');
        database.execSync(
          "ALTER TABLE offline_topics ADD COLUMN category TEXT NOT NULL DEFAULT ''"
        );
        database.execSync('ALTER TABLE offline_topics ADD COLUMN sort_order INTEGER');
      }
    } catch {
      /* ignore — columns may already exist */
    }

    // Add insight_type to offline_bookmarks
    try {
      const bookmarkCols = database.getAllSync<{ name: string }>(
        'PRAGMA table_info(offline_bookmarks)'
      );
      const colNames = bookmarkCols.map((c) => c.name);
      if (!colNames.includes('insight_type')) {
        if (__DEV__) console.log('[Offline DB] Adding insight_type column to offline_bookmarks');
        database.execSync('ALTER TABLE offline_bookmarks ADD COLUMN insight_type TEXT');
      }
    } catch {
      /* ignore */
    }

    // Add origin to offline_metadata (VER-87). Distinguishes user-initiated
    // ("explicit") downloads from Pass 2 cross-populated ("auto-sync") rows so
    // the "Available offline" badge only fires for content the user asked for.
    // Legacy rows have NULL origin and are treated as auto-sync on read.
    try {
      const metaCols = database.getAllSync<{ name: string }>('PRAGMA table_info(offline_metadata)');
      const colNames = metaCols.map((c) => c.name);
      if (!colNames.includes('origin')) {
        if (__DEV__) console.log('[Offline DB] Adding origin column to offline_metadata');
        database.execSync('ALTER TABLE offline_metadata ADD COLUMN origin TEXT');
      }
    } catch {
      /* ignore */
    }

    try {
      const queueCols = database.getAllSync<{ name: string }>(
        'PRAGMA table_info(offline_sync_queue)'
      );
      if (!queueCols.some((c) => c.name === 'next_attempt_at')) {
        database.withTransactionSync(() => {
          database.execSync('ALTER TABLE offline_sync_queue ADD COLUMN next_attempt_at INTEGER');
          database.execSync(
            "UPDATE offline_sync_queue SET status = 'REJECTED' WHERE status IN ('FAILED', 'SYNCING') AND (action = 'UPDATE' OR (type = 'BOOKMARK' AND action = 'DELETE'))"
          );
        });
      }
      if (!queueCols.some((c) => c.name === 'entity_key')) {
        database.withTransactionSync(() => {
          database.execSync('ALTER TABLE offline_sync_queue ADD COLUMN entity_key TEXT');
          backfillSyncEntityKeys(database);
        });
      }
    } catch (error) {
      console.error('[Offline DB] Could not upgrade the sync queue table', error);
    }

    unsyncedTracking = addUnsyncedTracking(database);

    clearUnfinishedDownloads(database);

    // Test write  if this fails the DB is unusable (stale lock from another

    // native connection). Let it throw so initDatabase can delete & retry.
    database.execSync(
      "INSERT OR REPLACE INTO offline_metadata (resource_key, last_updated_at, downloaded_at, size_bytes) VALUES ('_init', '', '', 0)"
    );
    database.execSync("DELETE FROM offline_metadata WHERE resource_key = '_init'");

    if (__DEV__) console.log('[Offline DB] Database initialized successfully');
    return database;
  } catch (e) {
    // Close the handle so we don't leak a native connection.
    try {
      database.closeSync();
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/**
 * Public init. Returns a shared promise so concurrent callers (e.g. hooks that
 * fire during the seed-copy async gap) all wait for the SAME init rather than
 * each opening their own empty-DB connection and racing with the copy.
 *
 * Every exported DB accessor calls: const database = await initDatabase();
 */
export function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  // Fast path — already initialised
  if (db) return Promise.resolve(db);

  // Previously failed catastrophically — surface the error
  if (initFailed) {
    return Promise.reject(
      new Error('[Offline DB] Database init previously failed. Call resetDatabase() to retry.')
    );
  }

  // Initialisation already in progress — return the same promise so every
  // concurrent caller waits for the seed copy to finish before touching the DB.
  if (initPromise) return initPromise;

  initPromise = (async (): Promise<SQLite.SQLiteDatabase> => {
    // On a fresh install copy the bundled seed DB so users immediately have
    // NASB1995 + English content without any manual download step.
    try {
      await copySeedDatabaseIfNeeded();
    } catch (seedErr) {
      if (__DEV__) console.warn('[Offline DB] Seed copy failed (non-fatal):', seedErr);
    }

    try {
      db = performInitSync();
      initFailed = false;
      return db;
    } catch (error) {
      if (__DEV__) console.warn('[Offline DB] Init failed, will delete and retry:', error);
      db = null;
      try {
        SQLite.deleteDatabaseSync(DB_NAME);
      } catch (delErr) {
        if (__DEV__) console.warn('[Offline DB] deleteDatabaseSync failed:', delErr);
      }

      try {
        db = performInitSync();
        initFailed = false;
        return db;
      } catch (retryError) {
        console.error('[Offline DB] Init retry also failed:', retryError);
        db = null;
        initFailed = true;
        throw retryError;
      }
    }
  })().finally(() => {
    // Clear so resetDatabase() / closeDatabase() can trigger a fresh init.
    initPromise = null;
  });

  return initPromise;
}

function lockedWrite<T>(work: (database: SQLite.SQLiteDatabase) => T): Promise<T> {
  return withOfflineWriteLock(async () => work(await initDatabase()));
}

function assertUserDataEpoch(epoch: number | undefined): void {
  if (epoch !== undefined && epoch !== currentUserDataEpoch()) throw new StaleUserDataWriteError();
}

function pendingMark(resourceKey: string): string {
  return `INSERT OR REPLACE INTO offline_pending_downloads (resource_key) VALUES (${escapeSQL(resourceKey)})`;
}

function pendingClear(resourceKey: string): string {
  return `DELETE FROM offline_pending_downloads WHERE resource_key = ${escapeSQL(resourceKey)}`;
}

function isPending(database: SQLite.SQLiteDatabase, resourceKey: string): boolean {
  return (
    database.getFirstSync<{ resource_key: string }>(
      'SELECT resource_key FROM offline_pending_downloads WHERE resource_key = ?',
      [resourceKey]
    ) != null
  );
}

function clearUnfinishedDownloads(database: SQLite.SQLiteDatabase): void {
  try {
    const pending = database.getAllSync<{ resource_key: string }>(
      'SELECT resource_key FROM offline_pending_downloads'
    );
    for (const { resource_key } of pending) {
      const separator = resource_key.indexOf(':');
      const kind = resource_key.slice(0, separator);
      const key = resource_key.slice(separator + 1);
      if (kind === 'bible') clearBibleVersion(database, key);
      else if (kind === 'commentary') clearCommentaries(database, key);
      else if (kind === 'topics') clearTopics(database, key);
      else
        database.runSync('DELETE FROM offline_pending_downloads WHERE resource_key = ?', [
          resource_key,
        ]);
    }
  } catch (error) {
    if (__DEV__) console.error('[Offline DB] clearing unfinished downloads failed', error);
  }
}

function clearAfterFailedChunk(clear: () => void, error: unknown): never {
  try {
    clear();
  } catch (cleanupError) {
    if (__DEV__) console.error('[Offline DB] cleanup after a failed chunk failed', cleanupError);
  }
  throw error;
}

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  return initDatabase();
}

export async function resetDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (db) {
    try {
      db.closeSync();
    } catch {
      /* ignore */
    }
    db = null;
  }
  initPromise = null;
  initFailed = false;
  return initDatabase();
}

export async function closeDatabase(): Promise<void> {
  if (db) {
    db.closeSync();
    db = null;
  }
  initPromise = null;
  initFailed = false;
}

// ============================================================================
// Bible Verses
// ============================================================================

export function insertBibleVerses(versionKey: string, verses: BibleVerseData[]): Promise<void> {
  return withOfflineWriteLock(() => writeInsertBibleVerses(versionKey, verses));
}

async function writeInsertBibleVerses(versionKey: string, verses: BibleVerseData[]): Promise<void> {
  const database = await initDatabase();
  if (__DEV__) console.log(`[Offline DB] Inserting ${verses.length} verses for ${versionKey}`);
  const start = Date.now();

  // Build all INSERT statements
  const batchSize = 200;
  const insertStatements: string[] = [];
  for (let i = 0; i < verses.length; i += batchSize) {
    const batch = verses.slice(i, i + batchSize);
    const values = batch
      .map(
        (v) =>
          `(${escapeSQL(versionKey)}, ${escapeSQL(v.book_id)}, ${escapeSQL(v.chapter_number)}, ${escapeSQL(v.verse_number)}, ${escapeSQL(v.text)})`
      )
      .join(', ');
    insertStatements.push(
      `INSERT INTO offline_verses (version_key, book_id, chapter_number, verse_number, text) VALUES ${values}`
    );
  }

  if (insertStatements.length === 0) {
    clearBibleVersion(database, versionKey);
    return;
  }

  // Insert in chunks so each transaction is short; yield between chunks for UI.
  // The DELETE is included in the first chunk's transaction so that a crash
  // before any insert commits leaves the old data intact.
  const statementsPerChunk = 25; // ~5 000 rows per chunk
  const totalChunks = Math.ceil(insertStatements.length / statementsPerChunk);

  for (let i = 0; i < insertStatements.length; i += statementsPerChunk) {
    const chunkNum = Math.floor(i / statementsPerChunk) + 1;
    const chunk = insertStatements.slice(i, i + statementsPerChunk);

    const first =
      i === 0
        ? [
            pendingMark(`bible:${versionKey}`),
            `DELETE FROM offline_verses WHERE version_key = ${escapeSQL(versionKey)}`,
          ]
        : [];
    const last = chunkNum === totalChunks ? [pendingClear(`bible:${versionKey}`)] : [];
    const statements = ['BEGIN', ...first, ...chunk, ...last, 'COMMIT'];
    const chunkSQL = statements.join(';\n');

    if (__DEV__) {
      console.log(
        `[Offline DB] Verses chunk ${chunkNum}/${totalChunks} (${chunk.length} stmts, ${(chunkSQL.length / 1024).toFixed(0)}KB)`
      );
    }

    try {
      execSafe(database, chunkSQL, `verses-chunk-${chunkNum}`);
    } catch (error) {
      if (i > 0) clearAfterFailedChunk(() => clearBibleVersion(database, versionKey), error);
      throw error;
    }

    // Yield to event loop between chunks so UI stays responsive
    if (chunkNum < totalChunks) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (__DEV__)
    console.log(`[Offline DB] All ${verses.length} verses inserted in ${Date.now() - start}ms`);
}

export async function getLocalBibleChapter(
  versionKey: string,
  bookId: number,
  chapterNumber: number
): Promise<BibleVerseData[]> {
  const database = await initDatabase();
  return database.getAllSync<BibleVerseData>(
    'SELECT book_id, chapter_number, verse_number, text FROM offline_verses WHERE version_key = ? AND book_id = ? AND chapter_number = ? ORDER BY verse_number',
    [versionKey, bookId, chapterNumber]
  );
}

export async function isBibleVersionDownloaded(versionKey: string): Promise<boolean> {
  const database = await initDatabase();
  const result = database.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM offline_verses WHERE version_key = ?',
    [versionKey]
  );
  return (result?.count ?? 0) > 0 && !isPending(database, `bible:${versionKey}`);
}

export function deleteBibleVersion(versionKey: string): Promise<void> {
  return lockedWrite((database) => clearBibleVersion(database, versionKey));
}

function clearBibleVersion(database: SQLite.SQLiteDatabase, versionKey: string): void {
  database.withTransactionSync(() => {
    database.runSync('DELETE FROM offline_verses WHERE version_key = ?', [versionKey]);
    database.runSync('DELETE FROM offline_metadata WHERE resource_key = ?', [
      `bible:${versionKey}`,
    ]);
    database.runSync('DELETE FROM offline_pending_downloads WHERE resource_key = ?', [
      `bible:${versionKey}`,
    ]);
  });
}

export async function getDownloadedBooksForVersion(versionKey: string): Promise<number[]> {
  const database = await initDatabase();
  const rows = database.getAllSync<{ book_id: number }>(
    'SELECT DISTINCT book_id FROM offline_verses WHERE version_key = ? ORDER BY book_id',
    [versionKey]
  );
  return rows.map((r) => r.book_id);
}

export function deleteBibleBook(versionKey: string, bookId: number): Promise<void> {
  return lockedWrite((database) => {
    database.runSync('DELETE FROM offline_verses WHERE version_key = ? AND book_id = ?', [
      versionKey,
      bookId,
    ]);
    database.runSync('DELETE FROM offline_metadata WHERE resource_key = ?', [
      `bible:${versionKey}:book:${bookId}`,
    ]);
  });
}

export function insertBibleVersesForBook(
  versionKey: string,
  bookId: number,
  verses: BibleVerseData[]
): Promise<void> {
  return withOfflineWriteLock(() => writeInsertBibleVersesForBook(versionKey, bookId, verses));
}

async function writeInsertBibleVersesForBook(
  versionKey: string,
  bookId: number,
  verses: BibleVerseData[]
): Promise<void> {
  const database = await initDatabase();
  if (__DEV__)
    console.log(`[Offline DB] Inserting ${verses.length} verses for ${versionKey} book ${bookId}`);

  // DELETE + all INSERT batches must land atomically. Without this a mid-way
  // failure would leave the book half-populated (old rows gone, new rows not
  // yet inserted), and a subsequent chapter read would serve a corrupt view.
  database.withTransactionSync(() => {
    database.runSync('DELETE FROM offline_verses WHERE version_key = ? AND book_id = ?', [
      versionKey,
      bookId,
    ]);

    const batchSize = 200;
    for (let i = 0; i < verses.length; i += batchSize) {
      const batch = verses.slice(i, i + batchSize);
      const values = batch
        .map(
          (v) =>
            `(${escapeSQL(versionKey)}, ${escapeSQL(v.book_id)}, ${escapeSQL(v.chapter_number)}, ${escapeSQL(v.verse_number)}, ${escapeSQL(v.text)})`
        )
        .join(', ');
      execSafe(
        database,
        `INSERT INTO offline_verses (version_key, book_id, chapter_number, verse_number, text) VALUES ${values}`,
        `book-verses-batch-${i}`
      );
    }
  });
}

export async function getSpecificVerses(
  versionKey: string,
  bookName: string,
  chapterNumber: number,
  verses: number[]
): Promise<BibleVerseData[]> {
  const book = getBookByName(bookName);
  if (!book) {
    if (__DEV__) console.warn(`[Offline] Book not found: ${bookName}`);
    return [];
  }
  if (verses.length === 0) return [];

  const database = await initDatabase();
  const placeholders = verses.map(() => '?').join(',');
  return database.getAllSync<BibleVerseData>(
    `SELECT book_id, chapter_number, verse_number, text FROM offline_verses WHERE version_key = ? AND book_id = ? AND chapter_number = ? AND verse_number IN (${placeholders}) ORDER BY verse_number`,
    [versionKey, book.id, chapterNumber, ...verses]
  );
}

// ============================================================================
// Commentaries
// ============================================================================

export function insertCommentaries(
  languageCode: string,
  commentaries: CommentaryData[]
): Promise<void> {
  return withOfflineWriteLock(() => writeInsertCommentaries(languageCode, commentaries));
}

async function writeInsertCommentaries(
  languageCode: string,
  commentaries: CommentaryData[]
): Promise<void> {
  const database = await initDatabase();
  if (__DEV__)
    console.log(`[Offline DB] Inserting ${commentaries.length} commentaries for ${languageCode}`);
  const start = Date.now();

  const batchSize = 100;
  const insertStatements: string[] = [];
  for (let i = 0; i < commentaries.length; i += batchSize) {
    const batch = commentaries.slice(i, i + batchSize);
    const values = batch
      .map(
        (c) =>
          `(${escapeSQL(languageCode)}, ${escapeSQL(c.explanation_id)}, ${escapeSQL(c.book_id)}, ${escapeSQL(c.chapter_number)}, ${escapeSQL(c.verse_start)}, ${escapeSQL(c.verse_end)}, ${escapeSQL(c.type)}, ${escapeSQL(c.explanation)})`
      )
      .join(', ');
    insertStatements.push(
      `INSERT INTO offline_explanations (language_code, explanation_id, book_id, chapter_number, verse_start, verse_end, type, explanation) VALUES ${values}`
    );
  }

  if (insertStatements.length === 0) {
    clearCommentaries(database, languageCode);
    return;
  }

  // DELETE is included in the first chunk's transaction for atomicity
  const statementsPerChunk = 10;
  const totalChunks = Math.ceil(insertStatements.length / statementsPerChunk);

  for (let i = 0; i < insertStatements.length; i += statementsPerChunk) {
    const chunkNum = Math.floor(i / statementsPerChunk) + 1;
    const chunk = insertStatements.slice(i, i + statementsPerChunk);

    const first =
      i === 0
        ? [
            pendingMark(`commentary:${languageCode}`),
            `DELETE FROM offline_explanations WHERE language_code = ${escapeSQL(languageCode)}`,
          ]
        : [];
    const last = chunkNum === totalChunks ? [pendingClear(`commentary:${languageCode}`)] : [];
    const statements = ['BEGIN', ...first, ...chunk, ...last, 'COMMIT'];
    const chunkSQL = statements.join(';\n');

    if (__DEV__) {
      console.log(
        `[Offline DB] Commentaries chunk ${chunkNum}/${totalChunks} (${chunk.length} stmts, ${(chunkSQL.length / 1024).toFixed(0)}KB)`
      );
    }

    try {
      execSafe(database, chunkSQL, `commentaries-chunk-${chunkNum}`);
    } catch (error) {
      if (i > 0) clearAfterFailedChunk(() => clearCommentaries(database, languageCode), error);
      throw error;
    }

    // Yield between chunks
    if (chunkNum < totalChunks) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (__DEV__) console.log(`[Offline DB] Commentaries inserted in ${Date.now() - start}ms`);
}

export async function getLocalCommentary(
  languageCode: string,
  bookId: number,
  chapterNumber: number,
  type?: string
): Promise<CommentaryData | null> {
  const database = await initDatabase();

  // If type is specified, filter by it; otherwise get any type
  const query = type
    ? 'SELECT explanation_id, book_id, chapter_number, verse_start, verse_end, type, explanation, language_code FROM offline_explanations WHERE language_code = ? AND book_id = ? AND chapter_number = ? AND type = ? LIMIT 1'
    : 'SELECT explanation_id, book_id, chapter_number, verse_start, verse_end, type, explanation, language_code FROM offline_explanations WHERE language_code = ? AND book_id = ? AND chapter_number = ? LIMIT 1';

  const params = type
    ? [languageCode, bookId, chapterNumber, type]
    : [languageCode, bookId, chapterNumber];

  const result = database.getFirstSync<CommentaryData>(query, params);
  if (result) return result;

  /*
   * No row under that exact code: fall back to the same LANGUAGE under any
   * region. Commentary is stored under the code it was downloaded with —
   * the bundled English seed is `en-US` — while callers ask for `en`, `en-US`
   * or `en-GB` depending on where the code came from. An exact-only match
   * turned "which spelling of English" into "not downloaded", and the caller
   * then went to the network for content sitting on the device: Verse
   * Insight's By-Line asked for `en`, missed `en-US`, and spun on a slow
   * connection (Andy, on a plane, 2026-09-28). The bare language code wins
   * over a regional one when both exist, then a stable alphabetical order.
   */
  const base = languageCode.split('-')[0].toLowerCase();
  if (!base) return null;
  const fallback = type
    ? "SELECT explanation_id, book_id, chapter_number, verse_start, verse_end, type, explanation, language_code FROM offline_explanations WHERE (lower(language_code) = ? OR lower(language_code) LIKE ? || '-%') AND book_id = ? AND chapter_number = ? AND type = ? ORDER BY (lower(language_code) = ?) DESC, language_code LIMIT 1"
    : "SELECT explanation_id, book_id, chapter_number, verse_start, verse_end, type, explanation, language_code FROM offline_explanations WHERE (lower(language_code) = ? OR lower(language_code) LIKE ? || '-%') AND book_id = ? AND chapter_number = ? ORDER BY (lower(language_code) = ?) DESC, language_code LIMIT 1";
  const fallbackParams = type
    ? [base, base, bookId, chapterNumber, type, base]
    : [base, base, bookId, chapterNumber, base];
  return database.getFirstSync<CommentaryData>(fallback, fallbackParams) ?? null;
}

/**
 * Cheap existence check — used by the "Available offline" badge effect to
 * avoid pulling the full explanation row just to flip a boolean, and to
 * collapse the 1–3 per-candidate-language probes down to one query.
 */
export async function hasLocalCommentary(
  languageCodes: string[],
  bookId: number,
  chapterNumber: number,
  type: string
): Promise<boolean> {
  if (languageCodes.length === 0) return false;
  const database = await initDatabase();
  const placeholders = languageCodes.map(() => '?').join(', ');
  const row = database.getFirstSync<{ found: number }>(
    `SELECT 1 AS found FROM offline_explanations WHERE language_code IN (${placeholders}) AND book_id = ? AND chapter_number = ? AND type = ? LIMIT 1`,
    [...languageCodes, bookId, chapterNumber, type]
  );
  return row !== null && row !== undefined;
}

export function upsertSingleCommentary(
  languageCode: string,
  commentary: CommentaryData
): Promise<void> {
  return lockedWrite((database) => {
    const sql = `INSERT OR REPLACE INTO offline_explanations (language_code, explanation_id, book_id, chapter_number, verse_start, verse_end, type, explanation) VALUES (${escapeSQL(languageCode)}, ${escapeSQL(commentary.explanation_id)}, ${escapeSQL(commentary.book_id)}, ${escapeSQL(commentary.chapter_number)}, ${escapeSQL(commentary.verse_start)}, ${escapeSQL(commentary.verse_end)}, ${escapeSQL(commentary.type)}, ${escapeSQL(commentary.explanation)})`;
    execSafe(database, sql, 'upsert-single-commentary');
  });
}

export async function isCommentaryDownloaded(languageCode: string): Promise<boolean> {
  const database = await initDatabase();
  const result = database.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM offline_explanations WHERE language_code = ?',
    [languageCode]
  );
  return (result?.count ?? 0) > 0 && !isPending(database, `commentary:${languageCode}`);
}

export function deleteCommentaries(languageCode: string): Promise<void> {
  return lockedWrite((database) => clearCommentaries(database, languageCode));
}

function clearCommentaries(database: SQLite.SQLiteDatabase, languageCode: string): void {
  database.withTransactionSync(() => {
    database.runSync('DELETE FROM offline_explanations WHERE language_code = ?', [languageCode]);
    database.runSync('DELETE FROM offline_metadata WHERE resource_key = ?', [
      `commentary:${languageCode}`,
    ]);
    database.runSync('DELETE FROM offline_pending_downloads WHERE resource_key = ?', [
      `commentary:${languageCode}`,
    ]);
  });
}

// ============================================================================
// Topics
// ============================================================================

export function insertTopics(
  languageCode: string,
  topics: TopicData[],
  references: TopicReferenceData[],
  explanations: TopicExplanationData[]
): Promise<void> {
  return withOfflineWriteLock(() =>
    writeInsertTopics(languageCode, topics, references, explanations)
  );
}

async function writeInsertTopics(
  languageCode: string,
  topics: TopicData[],
  references: TopicReferenceData[],
  explanations: TopicExplanationData[]
): Promise<void> {
  const database = await initDatabase();
  if (__DEV__) {
    console.log(
      `[Offline DB] Inserting ${topics.length} topics, ${references.length} refs, ${explanations.length} explanations for ${languageCode}`
    );
  }
  const start = Date.now();

  const topicIds = topics.map((t) => t.topic_id);
  const topicIdList = topicIds.map((id) => escapeSQL(id)).join(', ');
  const usedElsewhere = topicsHeldByOtherLanguages(database, languageCode);
  const unsharedIdList = topicIds
    .filter((id) => !usedElsewhere.has(id))
    .map((id) => escapeSQL(id))
    .join(', ');

  // Build the DELETE statements that will be included atomically with the first insert chunk
  const deleteStatements = [
    `DELETE FROM offline_topics WHERE language_code = ${escapeSQL(languageCode)}`,
    ...(unsharedIdList
      ? [`DELETE FROM offline_topic_references WHERE topic_id IN (${unsharedIdList})`]
      : []),
    ...(topicIdList
      ? [`DELETE FROM offline_topic_explanations WHERE language_code = ${escapeSQL(languageCode)}`]
      : []),
  ];

  // Step 1: Build topic insert statements
  const topicBatchSize = 100;
  const CHUNK_SIZE = 10;
  const topicInserts: string[] = [];
  for (let i = 0; i < topics.length; i += topicBatchSize) {
    const batch = topics.slice(i, i + topicBatchSize);
    const values = batch
      .map(
        (t) =>
          `(${escapeSQL(languageCode)}, ${escapeSQL(t.topic_id)}, ${escapeSQL(t.name)}, ${escapeSQL(t.content)}, ${escapeSQL(t.category)}, ${escapeSQL(t.sort_order)})`
      )
      .join(', ');
    topicInserts.push(
      `INSERT INTO offline_topics (language_code, topic_id, name, content, category, sort_order) VALUES ${values}`
    );
  }

  if (topicInserts.length === 0) {
    clearTopics(database, languageCode);
    return;
  }

  let firstChunkCommitted = false;
  try {
    for (let c = 0; c < topicInserts.length; c += CHUNK_SIZE) {
      const chunk = topicInserts.slice(c, c + CHUNK_SIZE);
      const statements =
        c === 0
          ? [
              'BEGIN',
              pendingMark(`topics:${languageCode}`),
              ...deleteStatements,
              ...chunk,
              'COMMIT',
            ]
          : ['BEGIN', ...chunk, 'COMMIT'];
      execSafe(database, statements.join(';\n'), `topics-insert-chunk-${c / CHUNK_SIZE}`);
      firstChunkCommitted = true;
      if (c + CHUNK_SIZE < topicInserts.length) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (references.length > 0) {
      const refBatchSize = 100;
      const refInserts: string[] = [];
      for (let i = 0; i < references.length; i += refBatchSize) {
        const batch = references.slice(i, i + refBatchSize);
        const values = batch
          .map((r) => `(${escapeSQL(r.topic_id)}, ${escapeSQL(r.reference_content)})`)
          .join(', ');
        refInserts.push(
          `INSERT OR REPLACE INTO offline_topic_references (topic_id, reference_content) VALUES ${values}`
        );
      }

      for (let c = 0; c < refInserts.length; c += CHUNK_SIZE) {
        const chunk = refInserts.slice(c, c + CHUNK_SIZE);
        const chunkSQL = ['BEGIN', ...chunk, 'COMMIT'].join(';\n');
        execSafe(database, chunkSQL, `topic-refs-insert-chunk-${c / CHUNK_SIZE}`);
        if (c + CHUNK_SIZE < refInserts.length) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    }

    if (explanations.length > 0) {
      const explBatchSize = 50;
      const explInserts: string[] = [];
      for (let i = 0; i < explanations.length; i += explBatchSize) {
        const batch = explanations.slice(i, i + explBatchSize);
        const values = batch
          .map(
            (e) =>
              `(${escapeSQL(e.language_code)}, ${escapeSQL(e.topic_id)}, ${escapeSQL(e.type)}, ${escapeSQL(e.explanation)})`
          )
          .join(', ');
        explInserts.push(
          `INSERT OR REPLACE INTO offline_topic_explanations (language_code, topic_id, type, explanation) VALUES ${values}`
        );
      }

      for (let c = 0; c < explInserts.length; c += CHUNK_SIZE) {
        const chunk = explInserts.slice(c, c + CHUNK_SIZE);
        const chunkSQL = ['BEGIN', ...chunk, 'COMMIT'].join(';\n');
        execSafe(database, chunkSQL, `topic-expl-insert-chunk-${c / CHUNK_SIZE}`);
        if (c + CHUNK_SIZE < explInserts.length) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    }
    execSafe(
      database,
      ['BEGIN', pendingClear(`topics:${languageCode}`), 'COMMIT'].join(';\n'),
      'topics-finish'
    );
  } catch (error) {
    if (firstChunkCommitted)
      clearAfterFailedChunk(() => clearTopics(database, languageCode), error);
    throw error;
  }

  if (__DEV__) console.log(`[Offline DB] Topics inserted in ${Date.now() - start}ms`);
}

export async function getLocalTopics(languageCode: string): Promise<TopicData[]> {
  const database = await initDatabase();
  return database.getAllSync<TopicData>(
    'SELECT topic_id, name, content, language_code, category, sort_order FROM offline_topics WHERE language_code = ?',
    [languageCode]
  );
}

export async function isTopicsDownloaded(languageCode: string): Promise<boolean> {
  const database = await initDatabase();
  const result = database.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM offline_topics WHERE language_code = ?',
    [languageCode]
  );
  return (result?.count ?? 0) > 0 && !isPending(database, `topics:${languageCode}`);
}

export function deleteTopics(languageCode: string): Promise<void> {
  return lockedWrite((database) => clearTopics(database, languageCode));
}

function topicsHeldByOtherLanguages(
  database: SQLite.SQLiteDatabase,
  languageCode: string
): Set<string> {
  return new Set(
    database
      .getAllSync<{ topic_id: string }>(
        'SELECT DISTINCT topic_id FROM offline_topics WHERE language_code <> ?',
        [languageCode]
      )
      .map((t) => t.topic_id)
  );
}

function clearTopics(database: SQLite.SQLiteDatabase, languageCode: string): void {
  database.withTransactionSync(() => {
    const topics = database.getAllSync<{ topic_id: string }>(
      'SELECT topic_id FROM offline_topics WHERE language_code = ?',
      [languageCode]
    );
    const usedElsewhere = topicsHeldByOtherLanguages(database, languageCode);
    const unshared = topics.filter((t) => !usedElsewhere.has(t.topic_id));
    database.runSync('DELETE FROM offline_topics WHERE language_code = ?', [languageCode]);
    if (unshared.length > 0) {
      const ids = unshared.map((t) => escapeSQL(t.topic_id)).join(', ');
      database.execSync(`DELETE FROM offline_topic_references WHERE topic_id IN (${ids})`);
    }
    database.runSync('DELETE FROM offline_topic_explanations WHERE language_code = ?', [
      languageCode,
    ]);
    database.runSync('DELETE FROM offline_metadata WHERE resource_key = ?', [
      `topics:${languageCode}`,
    ]);
    database.runSync('DELETE FROM offline_pending_downloads WHERE resource_key = ?', [
      `topics:${languageCode}`,
    ]);
  });
}

export async function getLocalTopic(
  topicId: string,
  languageCode?: string
): Promise<TopicData | null> {
  const database = await initDatabase();
  const langQuery =
    'SELECT topic_id, name, content, language_code, category, sort_order FROM offline_topics WHERE topic_id = ? AND (language_code = ? OR language_code = ? OR language_code LIKE ?) LIMIT 1';
  if (languageCode) {
    const baseLang = languageCode.includes('-') ? languageCode.split('-')[0] : languageCode;
    const result = database.getFirstSync<TopicData>(langQuery, [
      topicId,
      languageCode,
      baseLang,
      `${baseLang}-%`,
    ]);
    if (result) return result;
    // Fallback to English if requested language not available
    if (baseLang !== 'en') {
      const enResult = database.getFirstSync<TopicData>(langQuery, [topicId, 'en', 'en', 'en-%']);
      if (enResult) return enResult;
    }
    return null;
  }
  const result = database.getFirstSync<TopicData>(
    'SELECT topic_id, name, content, language_code, category, sort_order FROM offline_topics WHERE topic_id = ?',
    [topicId]
  );
  return result ?? null;
}

export async function getLocalTopicReferences(topicId: string): Promise<TopicReferenceData | null> {
  const database = await initDatabase();
  const result = database.getFirstSync<TopicReferenceData>(
    'SELECT topic_id, reference_content FROM offline_topic_references WHERE topic_id = ?',
    [topicId]
  );
  return result ?? null;
}

export async function getLocalTopicExplanation(
  topicId: string,
  type: string,
  languageCode?: string
): Promise<TopicExplanationData | null> {
  const database = await initDatabase();
  const langQuery =
    'SELECT topic_id, type, explanation, language_code FROM offline_topic_explanations WHERE topic_id = ? AND type = ? AND (language_code = ? OR language_code = ? OR language_code LIKE ?) LIMIT 1';
  if (languageCode) {
    const baseLang = languageCode.includes('-') ? languageCode.split('-')[0] : languageCode;
    const result = database.getFirstSync<TopicExplanationData>(langQuery, [
      topicId,
      type,
      languageCode,
      baseLang,
      `${baseLang}-%`,
    ]);
    if (result) return result;
    // Fallback to English if requested language not available
    if (baseLang !== 'en') {
      const enResult = database.getFirstSync<TopicExplanationData>(langQuery, [
        topicId,
        type,
        'en',
        'en',
        'en-%',
      ]);
      if (enResult) return enResult;
    }
    return null;
  }
  const result = database.getFirstSync<TopicExplanationData>(
    'SELECT topic_id, type, explanation, language_code FROM offline_topic_explanations WHERE topic_id = ? AND type = ? LIMIT 1',
    [topicId, type]
  );
  return result ?? null;
}

export async function getLocalTopicExplanations(
  topicId: string,
  languageCode?: string
): Promise<TopicExplanationData[]> {
  const database = await initDatabase();
  const langQuery =
    'SELECT topic_id, type, explanation, language_code FROM offline_topic_explanations WHERE topic_id = ? AND (language_code = ? OR language_code = ? OR language_code LIKE ?)';
  if (languageCode) {
    const baseLang = languageCode.includes('-') ? languageCode.split('-')[0] : languageCode;
    const results = database.getAllSync<TopicExplanationData>(langQuery, [
      topicId,
      languageCode,
      baseLang,
      `${baseLang}-%`,
    ]);
    if (results.length > 0) return results;
    // Fallback to English if requested language not available
    if (baseLang !== 'en') {
      const enResults = database.getAllSync<TopicExplanationData>(langQuery, [
        topicId,
        'en',
        'en',
        'en-%',
      ]);
      if (enResults.length > 0) return enResults;
    }
    return [];
  }
  return database.getAllSync<TopicExplanationData>(
    'SELECT topic_id, type, explanation, language_code FROM offline_topic_explanations WHERE topic_id = ?',
    [topicId]
  );
}

// ============================================================================
// User Data
// ============================================================================

const NOTE_SPACE = 'char(32, 9, 10, 11, 12, 13, 160)';

export function insertUserNotes(notes: OfflineNote[]): Promise<void> {
  return withOfflineWriteLock(() => writeInsertUserNotes(notes));
}

async function writeInsertUserNotes(notes: OfflineNote[]): Promise<void> {
  const database = await initDatabase();
  if (__DEV__) console.log(`[Offline DB] Merging ${notes.length} notes`);

  // VER-9: merge instead of wipe-and-replace. The previous DELETE+INSERT was
  // racy with NOTES-1's local mirror: a freshly POST-confirmed note that the
  // server's /offline/user-data snapshot hadn't yet propagated would be
  // deleted here and the standalone Notes screen would show empty.
  // Trade-off: a note deleted on web won't disappear from mobile via this
  // sync until an explicit local-data clear; that's smaller than silently
  // losing user-authored notes.
  if (notes.length === 0) return;

  const batchSize = 100;
  const inserts: string[] = [];
  for (let i = 0; i < notes.length; i += batchSize) {
    const batch = notes.slice(i, i + batchSize);
    const values = batch
      .map(
        (n) =>
          `(${escapeSQL(n.note_id)}, ${escapeSQL(n.book_id)}, ${escapeSQL(n.chapter_number)}, ${escapeSQL(n.verse_number)}, ${escapeSQL(n.content)}, ${escapeSQL(n.updated_at)})`
      )
      .join(', ');
    const leftoverCopies = batch.map(
      (n) =>
        `DELETE FROM offline_notes WHERE note_id LIKE 'temp-%' AND book_id = ${escapeSQL(n.book_id)} AND chapter_number = ${escapeSQL(n.chapter_number)} AND verse_number IS ${escapeSQL(n.verse_number)} AND TRIM(content, ${NOTE_SPACE}) = TRIM(${escapeSQL(n.content)}, ${NOTE_SPACE}) AND note_id NOT IN (SELECT entity_key FROM offline_sync_queue WHERE type = 'NOTE' AND entity_key IS NOT NULL)`
    );
    inserts.push(
      ...leftoverCopies,
      `INSERT OR REPLACE INTO offline_notes (note_id, book_id, chapter_number, verse_number, content, updated_at) VALUES ${values}`
    );
  }

  execSafe(database, ['BEGIN', ...inserts, 'COMMIT'].join(';\n'), 'notes-merge');
}

export function insertUserHighlights(highlights: OfflineHighlight[]): Promise<void> {
  return withOfflineWriteLock(() => writeInsertUserHighlights(highlights));
}

async function writeInsertUserHighlights(highlights: OfflineHighlight[]): Promise<void> {
  const database = await initDatabase();
  if (__DEV__) console.log(`[Offline DB] Merging ${highlights.length} highlights`);

  // VER-9: see insertUserNotes for rationale. Merge instead of wipe-and-replace
  // so locally-mirrored highlights survive a stale server snapshot.
  if (highlights.length === 0) return;

  const batchSize = 100;
  const inserts: string[] = [];
  for (let i = 0; i < highlights.length; i += batchSize) {
    const batch = highlights.slice(i, i + batchSize);
    const values = batch
      .map(
        (h) =>
          `(${escapeSQL(h.highlight_id)}, ${escapeSQL(h.book_id)}, ${escapeSQL(h.chapter_number)}, ${escapeSQL(h.start_verse)}, ${escapeSQL(h.end_verse)}, ${escapeSQL(h.color)}, ${escapeSQL(h.start_char)}, ${escapeSQL(h.end_char)}, ${escapeSQL(h.updated_at)})`
      )
      .join(', ');
    inserts.push(
      `INSERT OR REPLACE INTO offline_highlights (highlight_id, book_id, chapter_number, start_verse, end_verse, color, start_char, end_char, updated_at) VALUES ${values}`
    );
  }

  execSafe(database, ['BEGIN', ...inserts, 'COMMIT'].join(';\n'), 'highlights-merge');
}

export function insertUserBookmarks(bookmarks: OfflineBookmark[]): Promise<void> {
  return withOfflineWriteLock(() => writeInsertUserBookmarks(bookmarks));
}

async function writeInsertUserBookmarks(bookmarks: OfflineBookmark[]): Promise<void> {
  const database = await initDatabase();
  if (__DEV__) console.log(`[Offline DB] Merging ${bookmarks.length} bookmarks`);

  // VER-9: see insertUserNotes for rationale.
  if (bookmarks.length === 0) return;

  const batchSize = 200;
  const replaced = bookmarks.map(
    (b) =>
      `DELETE FROM offline_bookmarks WHERE book_id = ${escapeSQL(b.book_id)} AND chapter_number = ${escapeSQL(b.chapter_number)} AND IFNULL(insight_type, '') = IFNULL(${escapeSQL(b.insight_type)}, '') AND favorite_id != ${escapeSQL(b.favorite_id)}`
  );
  const inserts: string[] = [...replaced];
  for (let i = 0; i < bookmarks.length; i += batchSize) {
    const batch = bookmarks.slice(i, i + batchSize);
    const values = batch
      .map(
        (b) =>
          `(${escapeSQL(b.favorite_id)}, ${escapeSQL(b.book_id)}, ${escapeSQL(b.chapter_number)}, ${escapeSQL(b.created_at)}, ${escapeSQL(b.insight_type)})`
      )
      .join(', ');
    inserts.push(
      `INSERT OR REPLACE INTO offline_bookmarks (favorite_id, book_id, chapter_number, created_at, insight_type) VALUES ${values}`
    );
  }

  execSafe(database, ['BEGIN', ...inserts, 'COMMIT'].join(';\n'), 'bookmarks-merge');
}

export async function getLocalNotes(
  bookId?: number,
  chapterNumber?: number
): Promise<OfflineNote[]> {
  const database = await initDatabase();
  if (bookId !== undefined && chapterNumber !== undefined) {
    return database.getAllSync<OfflineNote>(
      'SELECT note_id, book_id, chapter_number, verse_number, content, updated_at FROM offline_notes WHERE book_id = ? AND chapter_number = ? ORDER BY verse_number',
      [bookId, chapterNumber]
    );
  }
  return database.getAllSync<OfflineNote>(
    'SELECT note_id, book_id, chapter_number, verse_number, content, updated_at FROM offline_notes ORDER BY updated_at DESC'
  );
}

export async function getLocalAllNotes(): Promise<OfflineNote[]> {
  const database = await initDatabase();
  return database.getAllSync<OfflineNote>(
    'SELECT note_id, book_id, chapter_number, verse_number, content, updated_at FROM offline_notes ORDER BY updated_at DESC'
  );
}

export async function getLocalHighlights(
  bookId?: number,
  chapterNumber?: number
): Promise<OfflineHighlight[]> {
  const database = await initDatabase();
  if (bookId !== undefined && chapterNumber !== undefined) {
    return database.getAllSync<OfflineHighlight>(
      'SELECT highlight_id, book_id, chapter_number, start_verse, end_verse, color, start_char, end_char, updated_at FROM offline_highlights WHERE book_id = ? AND chapter_number = ? ORDER BY start_verse',
      [bookId, chapterNumber]
    );
  }
  return database.getAllSync<OfflineHighlight>(
    'SELECT highlight_id, book_id, chapter_number, start_verse, end_verse, color, start_char, end_char, updated_at FROM offline_highlights ORDER BY updated_at DESC'
  );
}

export async function getLocalAllHighlights(): Promise<OfflineHighlight[]> {
  const database = await initDatabase();
  return database.getAllSync<OfflineHighlight>(
    'SELECT highlight_id, book_id, chapter_number, start_verse, end_verse, color, start_char, end_char, updated_at FROM offline_highlights ORDER BY updated_at DESC'
  );
}

export async function getLocalBookmarks(): Promise<OfflineBookmark[]> {
  const database = await initDatabase();
  return database.getAllSync<OfflineBookmark>(
    'SELECT favorite_id, book_id, chapter_number, created_at, insight_type FROM offline_bookmarks ORDER BY created_at DESC'
  );
}

export async function isUserDataDownloaded(): Promise<boolean> {
  const database = await initDatabase();
  const result = database.getFirstSync<{ count: number }>(
    "SELECT COUNT(*) as count FROM offline_metadata WHERE resource_key = 'user-data'"
  );
  return (result?.count ?? 0) > 0;
}

export function storeDownloadedUserData(
  epoch: number,
  data: UserDataDownload,
  metadata: OfflineMetadata
): Promise<boolean> {
  return withOfflineWriteLock(async () => {
    if (epoch !== currentUserDataEpoch()) return false;
    await writeInsertUserNotes(data.notes);
    await writeInsertUserHighlights(data.highlights);
    await writeInsertUserBookmarks(data.bookmarks);
    writeMetadata(await initDatabase(), metadata);
    return true;
  });
}

export function deleteAllUserData(): Promise<void> {
  return lockedWrite((database) => {
    database.execSync(
      'DELETE FROM offline_notes; DELETE FROM offline_highlights; DELETE FROM offline_bookmarks; DELETE FROM offline_sync_queue'
    );
    database.runSync("DELETE FROM offline_metadata WHERE resource_key = 'user-data'");
    if (unsyncedTracking || hasOwnerTable(database)) {
      database.execSync('DELETE FROM offline_user_data_owner');
    }
  });
}

export function deleteUserDataKeepingQueue(ownerId: string): Promise<void> {
  return lockedWrite((database) => {
    if (!unsyncedTracking) throw new Error('The sync queue cannot be kept on this database');
    database.withTransactionSync(() => {
      const current = database.getFirstSync<{ user_id: string }>(
        'SELECT user_id FROM offline_user_data_owner'
      );
      if (current && current.user_id !== ownerId) {
        database.execSync('DELETE FROM offline_sync_queue');
      }
      database.execSync(
        'DELETE FROM offline_notes; DELETE FROM offline_highlights; DELETE FROM offline_bookmarks; DELETE FROM offline_user_data_owner'
      );
      database.runSync("DELETE FROM offline_metadata WHERE resource_key = 'user-data'");
      database.runSync('INSERT INTO offline_user_data_owner (user_id) VALUES (?)', [ownerId]);
    });
  });
}

function hasOwnerTable(database: SQLite.SQLiteDatabase): boolean {
  return (
    database.getFirstSync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'offline_user_data_owner'"
    ) !== null
  );
}

function recordedOwner(database: SQLite.SQLiteDatabase): string | null {
  if (!hasOwnerTable(database)) return null;
  return (
    database.getFirstSync<{ user_id: string }>('SELECT user_id FROM offline_user_data_owner')
      ?.user_id ?? null
  );
}

export async function getUserDataOwner(): Promise<string | null> {
  return recordedOwner(await initDatabase());
}

export function clearUserDataOwner(): Promise<void> {
  return lockedWrite((database) => {
    if (unsyncedTracking || hasOwnerTable(database)) {
      database.execSync('DELETE FROM offline_user_data_owner');
    }
  });
}

// ============================================================================
// Metadata
// ============================================================================

function writeMetadata(database: SQLite.SQLiteDatabase, metadata: OfflineMetadata): void {
  database.runSync(
    'INSERT OR REPLACE INTO offline_metadata (resource_key, last_updated_at, downloaded_at, size_bytes, origin) VALUES (?, ?, ?, ?, ?)',
    [
      metadata.resource_key,
      metadata.last_updated_at,
      metadata.downloaded_at,
      metadata.size_bytes,
      metadata.origin ?? null,
    ]
  );
}

export function saveMetadata(metadata: OfflineMetadata): Promise<void> {
  return lockedWrite((database) => writeMetadata(database, metadata));
}

export async function getMetadata(resourceKey: string): Promise<OfflineMetadata | null> {
  const database = await initDatabase();
  const result = database.getFirstSync<OfflineMetadata>(
    'SELECT resource_key, last_updated_at, downloaded_at, size_bytes, origin FROM offline_metadata WHERE resource_key = ?',
    [resourceKey]
  );
  return result ?? null;
}

export async function getAllMetadata(): Promise<OfflineMetadata[]> {
  const database = await initDatabase();
  return database.getAllSync<OfflineMetadata>(
    'SELECT resource_key, last_updated_at, downloaded_at, size_bytes, origin FROM offline_metadata'
  );
}

// ============================================================================
// Sync Queue
// ============================================================================

type SyncPayload = Record<string, unknown>;

const EDITABLE_FIELDS: Record<SyncActionType, string[]> = {
  NOTE: ['content'],
  HIGHLIGHT: ['color'],
  BOOKMARK: [],
};

function syncEntityKey(
  type: SyncActionType,
  action: SyncActionOperation,
  payload: SyncPayload,
  localId?: string | number
): string | null {
  if (type === 'BOOKMARK') {
    return `${Number(payload.book_id)}:${Number(payload.chapter_number)}:${payload.insight_type ?? ''}`;
  }
  if (action === 'CREATE') return localId === undefined ? null : String(localId);
  const id = type === 'NOTE' ? payload.note_id : payload.highlight_id;
  return id === undefined || id === null ? null : String(id);
}

const UNSENT = "status != 'REJECTED'";
const LOCAL_ID_FLOOR = 1_000_000_000_000;

let unsyncedTracking = false;

function addUnsyncedTracking(database: SQLite.SQLiteDatabase): boolean {
  try {
    const columns = database.getAllSync<{ name: string }>('PRAGMA table_info(offline_sync_queue)');
    if (!columns.some((c) => c.name === 'park_reason')) {
      database.withTransactionSync(() => {
        database.execSync('ALTER TABLE offline_sync_queue ADD COLUMN park_reason TEXT');
        database.execSync(
          'ALTER TABLE offline_sync_queue ADD COLUMN superseded INTEGER NOT NULL DEFAULT 0'
        );
        database.execSync(
          "UPDATE offline_sync_queue SET park_reason = 'upgrade' WHERE status = 'REJECTED'"
        );
      });
    }
    if (!columns.some((c) => c.name === 'item_ref')) {
      database.execSync('ALTER TABLE offline_sync_queue ADD COLUMN item_ref TEXT');
    }
    database.execSync('CREATE TABLE IF NOT EXISTS offline_user_data_owner (user_id TEXT NOT NULL)');
    return true;
  } catch (error) {
    console.error('[Offline DB] Could not add unsynced change tracking', error);
    return false;
  }
}

function shownRows(entry: UnsyncedEntry) {
  return {
    sql: `type = ? AND id IN (${entry.ids.map(() => '?').join(', ')}) AND status = 'REJECTED'`,
    args: [entry.type, ...entry.ids],
  };
}

function hasQueuedRows(
  database: SQLite.SQLiteDatabase,
  type: SyncActionType,
  key: string | null,
  where = '1 = 1',
  args: number[] = []
): boolean {
  if (key === null) return false;
  return (
    database.getFirstSync(
      `SELECT id FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND ${where} LIMIT 1`,
      [type, key, ...args]
    ) !== null
  );
}

function hasUnshownRows(database: SQLite.SQLiteDatabase, entry: UnsyncedEntry): boolean {
  return hasQueuedRows(
    database,
    entry.type,
    entry.entityKey,
    `(${UNSENT} OR id NOT IN (${entry.ids.map(() => '?').join(', ')}))`,
    entry.ids
  );
}

export async function hasNewerUnsyncedChange(entry: UnsyncedEntry): Promise<boolean> {
  return hasUnshownRows(await initDatabase(), entry);
}

function supersedeParked(database: SQLite.SQLiteDatabase, type: SyncActionType, key: string) {
  if (!unsyncedTracking) return;
  database.runSync(
    "UPDATE offline_sync_queue SET superseded = 1 WHERE type = ? AND entity_key = ? AND status = 'REJECTED'",
    [type, key]
  );
}

function parkedCreationReason(
  database: SQLite.SQLiteDatabase,
  type: SyncActionType,
  key: string
): ParkReason | null {
  if (!unsyncedTracking || type === 'BOOKMARK') return null;
  return (
    database.getFirstSync<{ park_reason: ParkReason | null }>(
      "SELECT park_reason FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND action = 'CREATE' AND status = 'REJECTED' LIMIT 1",
      [type, key]
    )?.park_reason ?? null
  );
}
const NEVER_SENT_CREATE = "action = 'CREATE' AND status = 'PENDING' AND retry_count = 0";

function parsePayload(payload: string): SyncPayload | null {
  try {
    const parsed = JSON.parse(payload);
    return parsed && typeof parsed === 'object' ? (parsed as SyncPayload) : null;
  } catch {
    return null;
  }
}

function backfillSyncEntityKeys(database: SQLite.SQLiteDatabase): void {
  const rows = database.getAllSync<{
    id: number;
    type: SyncActionType;
    action: SyncActionOperation;
    payload: string;
  }>("SELECT id, type, action, payload FROM offline_sync_queue WHERE action != 'CREATE'");
  for (const row of rows) {
    const payload = parsePayload(row.payload);
    const key = payload ? syncEntityKey(row.type, row.action, payload) : null;
    if (key !== null) {
      database.runSync('UPDATE offline_sync_queue SET entity_key = ? WHERE id = ?', [key, row.id]);
    }
  }
}

export function addSyncAction(
  type: SyncActionType,
  action: SyncActionOperation,
  payload: object,
  localId?: string | number,
  epoch?: number
): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    const fields = payload as SyncPayload;
    const key = syncEntityKey(type, action, fields, localId);
    database.withTransactionSync(() => {
      const reference = unsyncedTracking ? itemReference(database, type, fields, key) : null;
      const joinsParkedCreation =
        key !== null && action !== 'CREATE' ? parkedCreationReason(database, type, key) : null;
      if (joinsParkedCreation) {
        database.runSync(
          "INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count, entity_key, park_reason, item_ref) VALUES (?, ?, ?, ?, 'REJECTED', 0, ?, ?, ?)",
          [
            type,
            action,
            JSON.stringify(payload),
            new Date().toISOString(),
            key,
            joinsParkedCreation,
            reference,
          ]
        );
        return;
      }
      if (key !== null) supersedeParked(database, type, key);
      if (key !== null && type === 'BOOKMARK') {
        database.runSync(
          `DELETE FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND ${UNSENT}`,
          [type, key]
        );
      } else if (key !== null && action !== 'CREATE') {
        const create = database.getFirstSync<{ id: number; payload: string }>(
          `SELECT id, payload FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND ${NEVER_SENT_CREATE} ORDER BY id DESC LIMIT 1`,
          [type, key]
        );
        const merged = create ? parsePayload(create.payload) : null;
        if (create && merged && action === 'DELETE') {
          database.runSync(
            `DELETE FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND ${UNSENT}`,
            [type, key]
          );
          return;
        }
        if (create && merged) {
          for (const field of EDITABLE_FIELDS[type]) {
            if (fields[field] !== undefined) merged[field] = fields[field];
          }
          database.runSync('UPDATE offline_sync_queue SET payload = ? WHERE id = ?', [
            JSON.stringify(merged),
            create.id,
          ]);
          return;
        }
        database.runSync(
          `DELETE FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND action = 'UPDATE' AND status != 'SYNCING' AND ${UNSENT}`,
          [type, key]
        );
      }
      if (unsyncedTracking) {
        database.runSync(
          'INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count, entity_key, item_ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            type,
            action,
            JSON.stringify(payload),
            new Date().toISOString(),
            'PENDING',
            0,
            key,
            reference,
          ]
        );
        return;
      }
      database.runSync(
        'INSERT INTO offline_sync_queue (type, action, payload, created_at, status, retry_count, entity_key) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [type, action, JSON.stringify(payload), new Date().toISOString(), 'PENDING', 0, key]
      );
    });
  });
}

export function dropQueuedSyncChanges(
  type: SyncActionType,
  action: SyncActionOperation,
  payload: object
): Promise<void> {
  return lockedWrite((database) => {
    const key = syncEntityKey(type, action, payload as SyncPayload);
    if (key === null) return;
    const actions = type === 'BOOKMARK' ? "('CREATE', 'DELETE')" : "('UPDATE', 'DELETE')";
    database.runSync(
      `DELETE FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND action IN ${actions} AND ${UNSENT}`,
      [type, key]
    );
    supersedeParked(database, type, key);
  });
}

export function parkSyncAction(id: number, retryCount: number, reason: ParkReason): Promise<void> {
  return lockedWrite((database) => {
    if (unsyncedTracking) {
      database.withTransactionSync(() => {
        database.runSync(
          "UPDATE offline_sync_queue SET status = 'REJECTED', retry_count = ?, next_attempt_at = NULL, park_reason = ?, superseded = 0 WHERE id = ?",
          [retryCount, reason, id]
        );
        const parked = database.getFirstSync<{
          type: SyncActionType;
          action: SyncActionOperation;
          entity_key: string | null;
        }>('SELECT type, action, entity_key FROM offline_sync_queue WHERE id = ?', [id]);
        if (!parked || parked.entity_key === null) return;
        const item = [parked.type, parked.entity_key];
        if (parked.action === 'CREATE' && parked.type !== 'BOOKMARK') {
          database.runSync(
            `UPDATE offline_sync_queue SET status = 'REJECTED', next_attempt_at = NULL, park_reason = ? WHERE type = ? AND entity_key = ? AND ${UNSENT}`,
            [reason, ...item]
          );
        }
        database.runSync(
          `UPDATE offline_sync_queue SET superseded = EXISTS (SELECT 1 FROM offline_sync_queue AS later WHERE later.type = offline_sync_queue.type AND later.entity_key = offline_sync_queue.entity_key AND later.${UNSENT}) WHERE status = 'REJECTED' AND type = ? AND entity_key = ?`,
          item
        );
      });
    } else {
      database.runSync(
        "UPDATE offline_sync_queue SET status = 'REJECTED', retry_count = ?, next_attempt_at = NULL WHERE id = ?",
        [retryCount, id]
      );
    }
  });
}

function numberOrNull(value: unknown): number | null {
  const n = Number(value);
  return value === undefined || value === null || value === '' || Number.isNaN(n) ? null : n;
}

function referenceFromMirror(
  database: SQLite.SQLiteDatabase,
  type: SyncActionType,
  key: string | null
): Record<string, unknown> | null {
  if (key === null) return null;
  if (type === 'NOTE') {
    return database.getFirstSync('SELECT * FROM offline_notes WHERE note_id = ?', [key]);
  }
  if (type === 'HIGHLIGHT') {
    return database.getFirstSync('SELECT * FROM offline_highlights WHERE highlight_id = ?', [
      Number(key),
    ]);
  }
  return null;
}

const REFERENCE_FIELDS = [
  'book_id',
  'chapter_number',
  'verse_number',
  'start_verse',
  'end_verse',
  'insight_type',
];

function itemReference(
  database: SQLite.SQLiteDatabase,
  type: SyncActionType,
  fields: SyncPayload,
  key: string | null
): string | null {
  if (fields.book_id !== undefined) return null;
  const mirror = referenceFromMirror(database, type, key) ?? storedReference(database, type, key);
  if (!mirror) return null;
  return JSON.stringify(
    Object.fromEntries(REFERENCE_FIELDS.filter((f) => mirror[f] != null).map((f) => [f, mirror[f]]))
  );
}

function storedReference(
  database: SQLite.SQLiteDatabase,
  type: SyncActionType,
  key: string | null
): Record<string, unknown> | null {
  if (key === null) return null;
  const row = database.getFirstSync<{ item_ref: string }>(
    'SELECT item_ref FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND item_ref IS NOT NULL ORDER BY id DESC LIMIT 1',
    [type, key]
  );
  return row ? parsePayload(row.item_ref) : null;
}

function toEntry(database: SQLite.SQLiteDatabase, rows: OfflineSyncAction[]): UnsyncedEntry {
  const first = rows[0];
  const last = rows[rows.length - 1];
  const payloads = rows.map((row) => parsePayload(row.payload) ?? {});
  const latest = (field: string) => {
    for (let i = payloads.length - 1; i >= 0; i--) {
      if (payloads[i][field] !== undefined && payloads[i][field] !== null)
        return payloads[i][field];
    }
    return undefined;
  };
  const isNew = rows.some((row) => row.action === 'CREATE');
  const kind = last.action === 'DELETE' ? 'DELETE' : isNew ? 'CREATE' : 'UPDATE';
  const key = first.entity_key ?? null;
  const stored = rows.find((row) => row.item_ref)?.item_ref;
  const reference =
    latest('book_id') === undefined
      ? ((stored ? parsePayload(stored) : null) ?? referenceFromMirror(database, first.type, key))
      : null;
  const field = (name: string) => latest(name) ?? reference?.[name];
  const verseStart = numberOrNull(field('verse_number') ?? field('start_verse'));
  const text = field('content');
  const color = field('color');
  const insightType = field('insight_type');
  return {
    type: first.type,
    entityKey: key,
    ids: rows.map((row) => row.id),
    kind,
    isNew,
    reason: last.park_reason ?? 'upgrade',
    superseded: rows.some((row) => Number(row.superseded) === 1),
    createdAt: first.created_at,
    text: first.type === 'NOTE' && typeof text === 'string' ? text : null,
    color: first.type === 'HIGHLIGHT' && typeof color === 'string' ? color : null,
    bookId: numberOrNull(field('book_id')),
    chapterNumber: numberOrNull(field('chapter_number')),
    verseStart,
    verseEnd: numberOrNull(field('end_verse')) ?? verseStart,
    insightType: typeof insightType === 'string' && insightType ? insightType : null,
  };
}

export async function getUnsyncedSummary(): Promise<UnsyncedSummary> {
  const database = await initDatabase();
  if (await getUserDataOwner()) return { entries: [], waiting: 0 };
  const parked = database.getAllSync<OfflineSyncAction>(
    "SELECT * FROM offline_sync_queue WHERE status = 'REJECTED' ORDER BY id ASC"
  );
  const groups = new Map<string, OfflineSyncAction[]>();
  for (const row of parked) {
    const group = `${row.type}:${row.entity_key ?? `#${row.id}`}`;
    const rows = groups.get(group);
    if (rows) rows.push(row);
    else groups.set(group, [row]);
  }
  const waiting =
    database.getFirstSync<{ n: number }>(
      `SELECT COUNT(DISTINCT type || ':' || COALESCE(entity_key, '#' || id)) AS n FROM offline_sync_queue WHERE ${UNSENT}`
    )?.n ?? 0;
  return { entries: [...groups.values()].map((rows) => toEntry(database, rows)), waiting };
}

export function retryUnsyncedEntry(entry: UnsyncedEntry, epoch?: number): Promise<boolean> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    const rows = shownRows(entry);
    const replaced =
      hasUnshownRows(database, entry) ||
      (unsyncedTracking &&
        database.getFirstSync(
          `SELECT id FROM offline_sync_queue WHERE ${rows.sql} AND superseded = 1`,
          rows.args
        ) !== null);
    if (replaced) return false;
    const clearReason = unsyncedTracking ? ', park_reason = NULL' : '';
    const result = database.runSync(
      `UPDATE offline_sync_queue SET status = 'PENDING', retry_count = 1, next_attempt_at = NULL${clearReason} WHERE ${rows.sql}`,
      rows.args
    );
    return result.changes > 0;
  });
}

function deleteLocalCopy(database: SQLite.SQLiteDatabase, entry: UnsyncedEntry): void {
  const key = entry.entityKey;
  if (entry.type === 'NOTE') {
    if (key !== null) {
      database.runSync('DELETE FROM offline_notes WHERE note_id = ?', [key]);
    } else {
      database.runSync(
        "DELETE FROM offline_notes WHERE note_id LIKE 'temp-%' AND book_id = ? AND chapter_number = ? AND verse_number IS ? AND content IS ?",
        [entry.bookId, entry.chapterNumber, entry.verseStart, entry.text]
      );
    }
  } else if (entry.type === 'HIGHLIGHT') {
    if (key !== null) {
      database.runSync('DELETE FROM offline_highlights WHERE highlight_id = ?', [Number(key)]);
    } else {
      database.runSync(
        'DELETE FROM offline_highlights WHERE highlight_id >= ? AND book_id = ? AND chapter_number = ? AND start_verse = ? AND end_verse = ? AND color IS ?',
        [
          LOCAL_ID_FLOOR,
          entry.bookId,
          entry.chapterNumber,
          entry.verseStart,
          entry.verseEnd ?? entry.verseStart,
          entry.color,
        ]
      );
    }
  } else {
    database.runSync(
      "DELETE FROM offline_bookmarks WHERE book_id = ? AND chapter_number = ? AND COALESCE(insight_type, '') = ? AND favorite_id >= ?",
      [entry.bookId, entry.chapterNumber, entry.insightType ?? '', LOCAL_ID_FLOOR]
    );
  }
}

function restoreAccountCopy(
  database: SQLite.SQLiteDatabase,
  entry: UnsyncedEntry,
  account: UserDataDownload
): void {
  const key = entry.entityKey;
  if (key === null) return;
  if (entry.type === 'NOTE') {
    const note = account.notes.find((n) => n.note_id === key);
    database.runSync('DELETE FROM offline_notes WHERE note_id = ?', [key]);
    if (note) {
      database.runSync(
        'INSERT INTO offline_notes (note_id, book_id, chapter_number, verse_number, content, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          note.note_id,
          note.book_id,
          note.chapter_number,
          note.verse_number,
          note.content,
          note.updated_at,
        ]
      );
    }
  } else if (entry.type === 'HIGHLIGHT') {
    const highlight = account.highlights.find((h) => String(h.highlight_id) === key);
    database.runSync('DELETE FROM offline_highlights WHERE highlight_id = ?', [Number(key)]);
    if (highlight) {
      database.runSync(
        'INSERT INTO offline_highlights (highlight_id, book_id, chapter_number, start_verse, end_verse, color, start_char, end_char, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          highlight.highlight_id,
          highlight.book_id,
          highlight.chapter_number,
          highlight.start_verse,
          highlight.end_verse,
          highlight.color,
          highlight.start_char,
          highlight.end_char,
          highlight.updated_at,
        ]
      );
    }
  } else {
    const bookmark = account.bookmarks.find(
      (b) => syncEntityKey('BOOKMARK', 'CREATE', b as unknown as SyncPayload) === key
    );
    database.runSync(
      "DELETE FROM offline_bookmarks WHERE book_id = ? AND chapter_number = ? AND COALESCE(insight_type, '') = ?",
      [entry.bookId, entry.chapterNumber, entry.insightType ?? '']
    );
    if (bookmark) {
      database.runSync(
        'INSERT INTO offline_bookmarks (favorite_id, book_id, chapter_number, created_at, insight_type) VALUES (?, ?, ?, ?, ?)',
        [
          bookmark.favorite_id,
          bookmark.book_id,
          bookmark.chapter_number,
          bookmark.created_at,
          bookmark.insight_type ?? null,
        ]
      );
    }
  }
}

export function discardUnsyncedEntry(
  entry: UnsyncedEntry,
  account: UserDataDownload | null = null,
  epoch = currentUserDataEpoch()
): Promise<void> {
  return lockedWrite((database) => {
    if (epoch !== currentUserDataEpoch()) return;
    const rows = shownRows(entry);
    database.withTransactionSync(() => {
      database.runSync(`DELETE FROM offline_sync_queue WHERE ${rows.sql}`, rows.args);
      if (hasQueuedRows(database, entry.type, entry.entityKey)) return;
      if (entry.isNew) deleteLocalCopy(database, entry);
      else if (account) restoreAccountCopy(database, entry, account);
    });
  });
}

export async function getPendingSyncActions(): Promise<OfflineSyncAction[]> {
  const database = await initDatabase();
  if (recordedOwner(database)) return [];
  return database.getAllSync<OfflineSyncAction>(
    `SELECT * FROM offline_sync_queue WHERE ${UNSENT} ORDER BY id ASC`
  );
}

export async function nextSyncAction(afterId: number): Promise<OfflineSyncAction | null> {
  const database = await initDatabase();
  return database.getFirstSync<OfflineSyncAction>(
    `SELECT * FROM offline_sync_queue WHERE id > ? AND ${UNSENT} ORDER BY id ASC LIMIT 1`,
    [afterId]
  );
}

export function startSyncAction(id: number): Promise<OfflineSyncAction | null> {
  return lockedWrite((database) => {
    database.runSync(
      `UPDATE offline_sync_queue SET retry_count = retry_count + (CASE WHEN status = 'SYNCING' THEN 1 ELSE 0 END), status = 'SYNCING' WHERE id = ? AND ${UNSENT}`,
      [id]
    );
    return database.getFirstSync<OfflineSyncAction>(
      `SELECT * FROM offline_sync_queue WHERE id = ? AND ${UNSENT}`,
      [id]
    );
  });
}

export function finishSyncAction(
  action: OfflineSyncAction,
  serverId?: string | number
): Promise<void> {
  return lockedWrite((database) => {
    database.withTransactionSync(() => {
      database.runSync('DELETE FROM offline_sync_queue WHERE id = ? AND payload = ?', [
        action.id,
        action.payload,
      ]);
      const localKey = action.entity_key;
      if (action.action !== 'CREATE' || action.type === 'BOOKMARK') return;
      if (serverId === undefined || localKey == null) return;
      if (action.type === 'NOTE') {
        database.runSync('UPDATE OR REPLACE offline_notes SET note_id = ? WHERE note_id = ?', [
          String(serverId),
          localKey,
        ]);
      }
      const idField = action.type === 'NOTE' ? 'note_id' : 'highlight_id';
      const dependents = database.getAllSync<{ id: number; payload: string }>(
        `SELECT id, payload FROM offline_sync_queue WHERE type = ? AND entity_key = ? AND action != 'CREATE' AND ${UNSENT}`,
        [action.type, localKey]
      );
      for (const dependent of dependents) {
        const payload = parsePayload(dependent.payload);
        if (!payload) continue;
        payload[idField] = serverId;
        database.runSync('UPDATE offline_sync_queue SET payload = ?, entity_key = ? WHERE id = ?', [
          JSON.stringify(payload),
          String(serverId),
          dependent.id,
        ]);
      }
    });
  });
}

export function updateSyncActionStatus(
  id: number,
  status: SyncActionStatus,
  retryCount?: number,
  nextAttemptAt?: number
): Promise<void> {
  return lockedWrite((database) => {
    if (retryCount !== undefined) {
      database.runSync(
        'UPDATE offline_sync_queue SET status = ?, retry_count = ?, next_attempt_at = ? WHERE id = ?',
        [status, retryCount, nextAttemptAt ?? null, id]
      );
    } else {
      database.runSync('UPDATE offline_sync_queue SET status = ? WHERE id = ?', [status, id]);
    }
  });
}

export function deleteSyncAction(id: number): Promise<void> {
  return lockedWrite((database) => {
    database.runSync('DELETE FROM offline_sync_queue WHERE id = ?', [id]);
  });
}

// ============================================================================
// User Data - Granular Write (Offline)
// ============================================================================

export function addLocalNote(note: OfflineNote, epoch?: number): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    database.runSync(
      'INSERT INTO offline_notes (note_id, book_id, chapter_number, verse_number, content, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        note.note_id,
        note.book_id,
        note.chapter_number,
        note.verse_number ?? null,
        note.content,
        note.updated_at,
      ]
    );
  });
}

export function updateLocalNote(noteId: string, content: string, epoch?: number): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    database.runSync('UPDATE offline_notes SET content = ?, updated_at = ? WHERE note_id = ?', [
      content,
      new Date().toISOString(),
      noteId,
    ]);
  });
}

export function deleteLocalNote(noteId: string, epoch?: number): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    database.runSync('DELETE FROM offline_notes WHERE note_id = ?', [noteId]);
  });
}

export function addLocalHighlight(highlight: OfflineHighlight, epoch?: number): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    database.runSync(
      'INSERT INTO offline_highlights (highlight_id, book_id, chapter_number, start_verse, end_verse, color, start_char, end_char, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        highlight.highlight_id,
        highlight.book_id,
        highlight.chapter_number,
        highlight.start_verse,
        highlight.end_verse,
        highlight.color,
        highlight.start_char ?? null,
        highlight.end_char ?? null,
        highlight.updated_at,
      ]
    );
  });
}

export function updateLocalHighlightColor(
  highlightId: number,
  color: string,
  epoch?: number
): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    database.runSync(
      'UPDATE offline_highlights SET color = ?, updated_at = ? WHERE highlight_id = ?',
      [color, new Date().toISOString(), highlightId]
    );
  });
}

export function deleteLocalHighlight(highlightId: number, epoch?: number): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    database.runSync('DELETE FROM offline_highlights WHERE highlight_id = ?', [highlightId]);
  });
}

/**
 * Ids at or above this were minted on the device (`Date.now()`) for a highlight made offline;
 * server ids are a database sequence, many orders of magnitude smaller.
 */
export const LOCAL_TEMP_HIGHLIGHT_ID_MIN = 1_000_000_000_000;

/**
 * Settle a highlight the sync queue just created on the server.
 *
 * The offline add stored it under a temporary id, and the full sync only ever adds rows, so without
 * this the device kept the temporary row next to the server's (drawn twice) and, when the server
 * merged it with overlapping highlights, kept those too. In one transaction: drop the temporary row
 * for this exact range, drop the merged ids, store the server's row.
 */
export function settleSyncedLocalHighlight(
  server: OfflineHighlight,
  mergedIds: number[],
  epoch: number
): Promise<void> {
  return withOfflineWriteLock(async () => {
    if (epoch !== currentUserDataEpoch()) return;
    await writeSettleSyncedLocalHighlight(server, mergedIds);
  });
}

async function writeSettleSyncedLocalHighlight(
  server: OfflineHighlight,
  mergedIds: number[]
): Promise<void> {
  const database = await initDatabase();
  database.withTransactionSync(() => {
    database.runSync(
      `DELETE FROM offline_highlights
         WHERE highlight_id >= ? AND book_id = ? AND chapter_number = ?
           AND start_verse = ? AND end_verse = ? AND start_char IS ? AND end_char IS ?`,
      [
        LOCAL_TEMP_HIGHLIGHT_ID_MIN,
        server.book_id,
        server.chapter_number,
        server.start_verse,
        server.end_verse,
        server.start_char ?? null,
        server.end_char ?? null,
      ]
    );
    for (const id of mergedIds) {
      database.runSync('DELETE FROM offline_highlights WHERE highlight_id = ?', [id]);
    }
    database.runSync(
      'INSERT OR REPLACE INTO offline_highlights (highlight_id, book_id, chapter_number, start_verse, end_verse, color, start_char, end_char, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        server.highlight_id,
        server.book_id,
        server.chapter_number,
        server.start_verse,
        server.end_verse,
        server.color,
        server.start_char ?? null,
        server.end_char ?? null,
        server.updated_at,
      ]
    );
  });
}

export function addLocalBookmark(bookmark: OfflineBookmark, epoch?: number): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    database.runSync(
      'INSERT INTO offline_bookmarks (favorite_id, book_id, chapter_number, created_at, insight_type) VALUES (?, ?, ?, ?, ?)',
      [
        bookmark.favorite_id,
        bookmark.book_id,
        bookmark.chapter_number,
        bookmark.created_at,
        bookmark.insight_type ?? null,
      ]
    );
  });
}

export function deleteLocalBookmark(bookmarkId: number): Promise<void> {
  return lockedWrite((database) => {
    database.runSync('DELETE FROM offline_bookmarks WHERE favorite_id = ?', [bookmarkId]);
  });
}

export function deleteLocalBookmarkByChapter(
  bookId: number,
  chapterNumber: number,
  insightType?: string,
  epoch?: number
): Promise<void> {
  return lockedWrite((database) => {
    assertUserDataEpoch(epoch);
    if (insightType) {
      database.runSync(
        'DELETE FROM offline_bookmarks WHERE book_id = ? AND chapter_number = ? AND insight_type = ?',
        [bookId, chapterNumber, insightType]
      );
    } else {
      database.runSync(
        "DELETE FROM offline_bookmarks WHERE book_id = ? AND chapter_number = ? AND (insight_type IS NULL OR insight_type = '')",
        [bookId, chapterNumber]
      );
    }
  });
}

export function deleteAllOfflineData(): Promise<void> {
  return lockedWrite((database) => {
    database.execSync(`
      DELETE FROM offline_verses;
      DELETE FROM offline_explanations;
      DELETE FROM offline_topics;
      DELETE FROM offline_topic_references;
      DELETE FROM offline_topic_explanations;
      DELETE FROM offline_notes;
      DELETE FROM offline_highlights;
      DELETE FROM offline_bookmarks;
      DELETE FROM offline_metadata;
      DELETE FROM offline_pending_downloads;
    `);
  });
}

export async function getTotalStorageUsed(): Promise<number> {
  const database = await initDatabase();
  const result = database.getFirstSync<{ total: number }>(
    'SELECT COALESCE(SUM(size_bytes), 0) as total FROM offline_metadata'
  );
  return result?.total ?? 0;
}

/**
 * Offline services — web stub
 *
 * On web, all data is fetched from the API (online-only mode).
 * This module provides no-op stubs so the import chain doesn't pull in expo-sqlite.
 */

// Re-export types (no native dependencies)
// Types needed for function signatures
import type {
  BibleVerseData,
  CommentaryData,
  DownloadInfo,
  LanguageBundle,
  LanguageBundleStatus,
  OfflineBookmark,
  OfflineDownloadOrigin,
  OfflineHighlight,
  OfflineManifest,
  OfflineMetadata,
  OfflineNote,
  OfflineSyncAction,
  SyncProgress,
  TopicData,
  TopicExplanationData,
  TopicReferenceData,
  UnsyncedEntry,
  UnsyncedSummary,
} from './types';

export { forgetOfflineUserData, onOfflineUserDataForgotten } from './forget-user-data';
export * from './types';
export { currentUserDataEpoch, StaleUserDataWriteError } from './user-data-epoch';
export { parseAndInjectVerses } from './verse-parser.service';

type ProgressCallback = (progress: SyncProgress) => void;

// ---- sqlite-manager stubs ----

export async function initDatabase(): Promise<null> {
  return null;
}
export async function getDatabase(): Promise<null> {
  return null;
}
export async function resetDatabase(): Promise<null> {
  return null;
}
export async function closeDatabase(): Promise<void> {}
export async function insertBibleVerses(
  _versionKey: string,
  _verses: BibleVerseData[]
): Promise<void> {}
export async function getLocalBibleChapter(
  _bookId: number,
  _chapter: number,
  _versionKey: string
): Promise<BibleVerseData[]> {
  return [];
}
export async function isBibleVersionDownloaded(_versionKey: string): Promise<boolean> {
  return false;
}
export async function deleteBibleVersion(_versionKey: string): Promise<void> {}
export async function getDownloadedBooksForVersion(_versionKey: string): Promise<number[]> {
  return [];
}
export async function deleteBibleBook(_versionKey: string, _bookId: number): Promise<void> {}
export async function insertBibleVersesForBook(
  _versionKey: string,
  _bookId: number,
  _verses: BibleVerseData[]
): Promise<void> {}
export async function getSpecificVerses(
  _bookId: number,
  _chapter: number,
  _verses: number[],
  _versionKey: string
): Promise<BibleVerseData[]> {
  return [];
}
export async function insertCommentaries(
  _languageCode: string,
  _commentaries: CommentaryData[]
): Promise<void> {}
export async function getLocalCommentary(
  _languageCode: string,
  _bookId: number,
  _chapterNumber: number,
  _type?: string
): Promise<CommentaryData | null> {
  return null;
}
export async function hasLocalCommentary(
  _languageCodes: string[],
  _bookId: number,
  _chapterNumber: number,
  _type: string
): Promise<boolean> {
  return false;
}
export async function upsertSingleCommentary(
  _languageCode: string,
  _commentary: CommentaryData
): Promise<void> {}
export async function isCommentaryDownloaded(_languageCode: string): Promise<boolean> {
  return false;
}
export async function deleteCommentaries(_languageCode: string): Promise<void> {}
export async function insertTopics(_languageCode: string, _topics: TopicData[]): Promise<void> {}
export async function getLocalTopics(_languageCode: string): Promise<TopicData[]> {
  return [];
}
export async function isTopicsDownloaded(_languageCode: string): Promise<boolean> {
  return false;
}
export async function deleteTopics(_languageCode: string): Promise<void> {}
export async function getLocalTopic(
  _topicId: string,
  _languageCode: string
): Promise<TopicData | null> {
  return null;
}
export async function getLocalTopicReferences(
  _topicId: string
): Promise<TopicReferenceData | null> {
  return null;
}
export async function getLocalTopicExplanation(
  _topicId: string,
  _type: string,
  _languageCode: string
): Promise<TopicExplanationData | null> {
  return null;
}
export async function getLocalTopicExplanations(
  _topicId: string,
  _languageCode: string
): Promise<TopicExplanationData[]> {
  return [];
}
export async function insertUserNotes(_notes: OfflineNote[]): Promise<void> {}
export async function insertUserHighlights(_highlights: OfflineHighlight[]): Promise<void> {}
export async function insertUserBookmarks(_bookmarks: OfflineBookmark[]): Promise<void> {}
export async function getLocalNotes(_bookId: number, _chapter: number): Promise<OfflineNote[]> {
  return [];
}
export async function getLocalAllNotes(): Promise<OfflineNote[]> {
  return [];
}
export async function getLocalHighlights(
  _bookId: number,
  _chapter: number
): Promise<OfflineHighlight[]> {
  return [];
}
export async function getLocalAllHighlights(): Promise<OfflineHighlight[]> {
  return [];
}
export async function getLocalBookmarks(): Promise<OfflineBookmark[]> {
  return [];
}
export async function isUserDataDownloaded(): Promise<boolean> {
  return false;
}
export async function deleteAllUserData(): Promise<void> {}
export async function getUnsyncedSummary(): Promise<UnsyncedSummary> {
  return { entries: [], waiting: 0 };
}
export async function retryUnsyncedEntry(_entry: UnsyncedEntry, _epoch?: number): Promise<boolean> {
  return false;
}
export async function discardUnsyncedChange(
  _entry: UnsyncedEntry,
  _epoch?: number
): Promise<void> {}
export async function saveMetadata(_metadata: OfflineMetadata): Promise<void> {}
export async function getMetadata(_resourceKey: string): Promise<OfflineMetadata | null> {
  return null;
}
export async function getAllMetadata(): Promise<OfflineMetadata[]> {
  return [];
}
export async function addSyncAction(
  _type: string,
  _action: string,
  _payload: object,
  _localId?: string | number,
  _epoch?: number
): Promise<void> {}
export async function dropQueuedSyncChanges(
  _type: string,
  _action: string,
  _payload: object
): Promise<void> {}
export async function getPendingSyncActions(): Promise<OfflineSyncAction[]> {
  return [];
}
export async function updateSyncActionStatus(_id: number, _status: string): Promise<void> {}
export async function deleteSyncAction(_id: number): Promise<void> {}
export async function addLocalNote(_note: OfflineNote, _epoch?: number): Promise<void> {}
export async function updateLocalNote(
  _noteId: string,
  _content: string,
  _epoch?: number
): Promise<void> {}
export async function deleteLocalNote(_noteId: string, _epoch?: number): Promise<void> {}
export async function addLocalHighlight(
  _highlight: OfflineHighlight,
  _epoch?: number
): Promise<void> {}
export async function updateLocalHighlightColor(
  _highlightId: number,
  _color: string,
  _epoch?: number
): Promise<void> {}
export async function deleteLocalHighlight(_highlightId: number, _epoch?: number): Promise<void> {}
export const LOCAL_TEMP_HIGHLIGHT_ID_MIN = 1_000_000_000_000;
export async function settleSyncedLocalHighlight(
  _server: OfflineHighlight,
  _mergedIds: number[],
  _epoch: number
): Promise<void> {}
export async function addLocalBookmark(
  _bookmark: OfflineBookmark,
  _epoch?: number
): Promise<void> {}
export async function deleteLocalBookmark(_bookmarkId: number): Promise<void> {}
export async function deleteLocalBookmarkByChapter(
  _bookId: number,
  _chapter: number,
  _insightType?: string,
  _epoch?: number
): Promise<void> {}
export async function deleteAllOfflineData(): Promise<void> {}
export async function getTotalStorageUsed(): Promise<number> {
  return 0;
}

// ---- offline-sync-service stubs ----

export async function fetchManifest(): Promise<OfflineManifest> {
  return { bible_versions: [], commentary_languages: [], topic_languages: [] };
}
export async function downloadBibleVersion(
  _versionKey: string,
  _manifest: OfflineManifest,
  _onProgress?: ProgressCallback,
  _origin?: OfflineDownloadOrigin
): Promise<boolean> {
  return false;
}
export async function downloadCommentaries(
  _languageCode: string,
  _manifest: OfflineManifest,
  _onProgress?: ProgressCallback,
  _origin?: OfflineDownloadOrigin
): Promise<boolean> {
  return false;
}
export async function downloadTopics(
  _languageCode: string,
  _manifest: OfflineManifest,
  _onProgress?: ProgressCallback,
  _origin?: OfflineDownloadOrigin
): Promise<boolean> {
  return false;
}
export async function downloadBibleBook(
  _versionKey: string,
  _bookId: number,
  _manifest: OfflineManifest,
  _onProgress?: ProgressCallback,
  _origin?: OfflineDownloadOrigin
): Promise<boolean> {
  return false;
}
export async function removeBibleVersion(_versionKey: string): Promise<void> {}
export async function removeBibleBook(_versionKey: string, _bookId: number): Promise<void> {}
export async function removeCommentaries(_languageCode: string): Promise<void> {}
export async function removeTopics(_languageCode: string): Promise<void> {}
export async function getBibleVersionsDownloadInfo(
  _manifest: OfflineManifest
): Promise<DownloadInfo[]> {
  return [];
}
export async function getCommentaryDownloadInfo(
  _manifest: OfflineManifest
): Promise<DownloadInfo[]> {
  return [];
}
export async function getTopicsDownloadInfo(_manifest: OfflineManifest): Promise<DownloadInfo[]> {
  return [];
}
export async function getDownloadedBibleVersions(): Promise<string[]> {
  return [];
}
export async function getDownloadedCommentaryLanguages(): Promise<string[]> {
  return [];
}
export async function getDownloadedTopicLanguages(): Promise<string[]> {
  return [];
}
export async function checkAndSyncUpdates(_onProgress?: ProgressCallback): Promise<void> {}
export async function getLastSyncTime(): Promise<Date | null> {
  return null;
}
export async function shouldAutoSync(): Promise<boolean> {
  return false;
}
export async function runAutoSyncIfNeeded(): Promise<void> {}
export function normalizeLanguageCode(code: string): string {
  return code.toLowerCase().split('-')[0] || code;
}
export function buildLanguageBundles(_manifest: OfflineManifest): LanguageBundle[] {
  return [];
}
export async function getLanguageBundleStatus(
  _bundle: LanguageBundle,
  _manifest: OfflineManifest
): Promise<LanguageBundleStatus> {
  return 'not_downloaded';
}
export async function downloadLanguageBundle(
  _languageCode: string,
  _manifest: OfflineManifest,
  _onProgress?: ProgressCallback
): Promise<void> {}
export async function deleteLanguageBundle(
  _languageCode: string,
  _manifest: OfflineManifest
): Promise<void> {}
export async function downloadUserData(_onProgress?: ProgressCallback): Promise<boolean> {
  return false;
}

export interface SyncQueueResult {
  total: number;
  succeeded: number;
  failed: number;
  rejected: number;
  nextRetryAt: number | null;
}
export async function processSyncQueue(): Promise<SyncQueueResult> {
  return { total: 0, succeeded: 0, failed: 0, rejected: 0, nextRetryAt: null };
}
export async function whenSyncQueueIdle(): Promise<void> {}

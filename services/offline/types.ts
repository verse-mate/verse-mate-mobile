/**
 * Offline Mode Types
 *
 * Type definitions for offline data storage and sync
 */

// Manifest types (from backend)
export interface BibleVersionManifest {
  key: string;
  name: string;
  language: string;
  updated_at: string;
  size_bytes: number;
}

export interface CommentaryLanguageManifest {
  code: string;
  name: string;
  updated_at: string;
  size_bytes: number;
}

export interface TopicLanguageManifest {
  code: string;
  name: string;
  updated_at: string;
  size_bytes: number;
}

export interface OfflineManifest {
  bible_versions: BibleVersionManifest[];
  commentary_languages: CommentaryLanguageManifest[];
  topic_languages: TopicLanguageManifest[];
}

// Bible data types
export interface BibleVerseData {
  book_id: number;
  chapter_number: number;
  verse_number: number;
  text: string;
}

// Commentary data types
export interface CommentaryData {
  explanation_id: number;
  book_id: number;
  chapter_number: number;
  verse_start: number | null;
  verse_end: number | null;
  type: string;
  explanation: string;
  language_code: string;
}

// Topic data types
export interface TopicData {
  topic_id: string;
  name: string;
  content: string;
  language_code: string;
  category: string;
  sort_order: number | null;
}

export interface TopicReferenceData {
  topic_id: string;
  reference_content: string;
}

export interface TopicExplanationData {
  topic_id: string;
  type: string;
  explanation: string;
  language_code: string;
}

export interface TopicsDownloadData {
  topics: TopicData[];
  references: TopicReferenceData[];
  explanations: TopicExplanationData[];
}

/**
 * How an offline_metadata row came to exist.
 *
 * - `explicit`: the user initiated the download from the offline UI.
 * - `auto-sync`: Pass 2 of `checkAndSyncUpdates` cross-populated the content
 *   silently because the user already had the sibling content type
 *   (e.g. user has topics:en, so commentary:en gets pulled too).
 *
 * The "Available offline" badge only fires for `explicit` rows. `auto-sync`
 * content is still usable offline; we just don't claim the user asked for it.
 *
 * Legacy rows written before this column existed read back as `undefined`
 * and are treated as `auto-sync` (no badge) — see filter in
 * `getDownloadedCommentaryLanguages`.
 */
export type OfflineDownloadOrigin = 'explicit' | 'auto-sync';

// Local metadata for tracking downloads
export interface OfflineMetadata {
  resource_key: string; // e.g., "bible:NASB1995", "commentary:en", "topics:en"
  last_updated_at: string;
  downloaded_at: string;
  size_bytes: number;
  origin?: OfflineDownloadOrigin;
}

// Download status
export type DownloadStatus = 'not_downloaded' | 'downloading' | 'downloaded' | 'update_available';

export interface DownloadInfo {
  key: string;
  name: string;
  status: DownloadStatus;
  size_bytes: number;
  last_updated_at?: string;
  downloaded_at?: string;
}

// Sync progress
export interface SyncProgress {
  current: number;
  total: number;
  message?: string;
}

// User data types (from GET /offline/user-data)
export interface OfflineNote {
  note_id: string;
  book_id: number;
  chapter_number: number;
  verse_number: number | null;
  content: string;
  updated_at: string;
}

export interface OfflineHighlight {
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

export interface OfflineBookmark {
  favorite_id: number;
  book_id: number;
  chapter_number: number;
  created_at: string;
  insight_type?: string;
}

export interface UserDataDownload {
  notes: OfflineNote[];
  highlights: OfflineHighlight[];
  bookmarks: OfflineBookmark[];
}

// Language bundle types for grouped downloads
export type LanguageBundleStatus =
  | 'not_downloaded'
  | 'downloading'
  | 'partially_downloaded'
  | 'downloaded'
  | 'update_available';

export interface LanguageBundle {
  languageCode: string;
  languageName: string;
  bibleVersions: BibleVersionManifest[];
  hasCommentaries: boolean;
  hasTopics: boolean;
  commentaryInfo?: CommentaryLanguageManifest;
  topicsInfo?: TopicLanguageManifest;
  totalSizeBytes: number;
  status: LanguageBundleStatus;
}

// Sync Queue Types
export type SyncActionType = 'NOTE' | 'HIGHLIGHT' | 'BOOKMARK';
export type SyncActionOperation = 'CREATE' | 'UPDATE' | 'DELETE';
export type SyncActionStatus = 'PENDING' | 'SYNCING' | 'FAILED' | 'REJECTED' | 'COMPLETED';

export interface OfflineSyncAction {
  id: number;
  type: SyncActionType;
  action: SyncActionOperation;
  payload: string; // JSON string
  created_at: string;
  status: SyncActionStatus;
  retry_count: number;
  next_attempt_at?: number | null;
  entity_key?: string | null;
  park_reason?: ParkReason | null;
  superseded?: number;
  item_ref?: string | null;
}

export type ParkReason = 'refused' | 'gave_up' | 'upgrade';

export interface UnsyncedEntry {
  type: SyncActionType;
  entityKey: string | null;
  ids: number[];
  kind: SyncActionOperation;
  isNew: boolean;
  reason: ParkReason;
  superseded: boolean;
  createdAt: string;
  text: string | null;
  color: string | null;
  bookId: number | null;
  chapterNumber: number | null;
  verseStart: number | null;
  verseEnd: number | null;
  insightType: string | null;
}

export interface UnsyncedSummary {
  entries: UnsyncedEntry[];
  waiting: number;
}

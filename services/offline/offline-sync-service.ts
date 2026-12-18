/**
 * Offline Sync Service
 *
 * Handles fetching offline data from the backend and storing it locally.
 * Manages download progress, update checks, and auto-sync functionality.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import {
  deleteBibleBook,
  deleteBibleVersion,
  deleteCommentaries,
  deleteTopics,
  discardUnsyncedEntry,
  finishSyncAction,
  forgetItemsMissingFromAccount,
  getAllMetadata,
  getMetadata,
  getUserDataOwner,
  insertBibleVerses,
  insertBibleVersesForBook,
  insertCommentaries,
  insertTopics,
  isBibleVersionDownloaded,
  isCommentaryDownloaded,
  isTopicsDownloaded,
  nextSyncAction,
  parkSyncAction,
  saveMetadata,
  settleSyncedLocalHighlight,
  startSyncAction,
  storeDownloadedUserData,
  updateSyncActionStatus,
} from './sqlite-manager';
import type {
  BibleVerseData,
  CommentaryData,
  DownloadInfo,
  DownloadStatus,
  LanguageBundle,
  LanguageBundleStatus,
  OfflineDownloadOrigin,
  OfflineHighlight,
  OfflineManifest,
  OfflineSyncAction,
  ParkReason,
  SyncProgress,
  TopicsDownloadData,
  UnsyncedEntry,
  UserDataDownload,
} from './types';
import { currentUserDataEpoch } from './user-data-epoch';

const API_URL = resolveApiBaseUrl();
const LAST_SYNC_KEY = 'versemate:offline:last_sync';
const AUTO_SYNC_INTERVAL = 24 * 60 * 60 * 1000; // 24 hours

type ProgressCallback = (progress: SyncProgress) => void;

/**
 * Fetch JSON from the offline API without compression.
 * React Native's fetch doesn't reliably handle gzip auto-decompression,
 * so we request identity encoding to get plain JSON.
 */
async function fetchOfflineJSON<T>(url: string): Promise<T> {
  if (__DEV__) {
    console.log(`[Offline Sync] Fetching: ${url}`);
  }
  const start = Date.now();
  const response = await fetch(url, {
    headers: { 'Accept-Encoding': 'identity' },
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  const text = await response.text();
  if (__DEV__) {
    console.log(
      `[Offline Sync] Received ${(text.length / 1024).toFixed(0)}KB in ${Date.now() - start}ms`
    );
  }
  return JSON.parse(text);
}

/**
 * Fetch the offline manifest from the server
 */
export async function fetchManifest(): Promise<OfflineManifest> {
  return fetchOfflineJSON<OfflineManifest>(`${API_URL}/offline/manifest`);
}

/**
 * Download and store a Bible version.
 *
 * `origin` tags the metadata row so we can later distinguish user-initiated
 * downloads from Pass 2 cross-populated content. Bible versions don't drive
 * the "Available offline" badge, but the tag keeps schema consistent so a
 * Pass 1 re-download preserves the row's prior intent rather than silently
 * promoting an auto-sync row to explicit.
 */
export async function downloadBibleVersion(
  versionKey: string,
  manifest: OfflineManifest,
  onProgress?: ProgressCallback,
  origin: OfflineDownloadOrigin = 'explicit'
): Promise<boolean> {
  onProgress?.({ current: 0, total: 100, message: `Downloading ${versionKey}...` });

  onProgress?.({ current: 30, total: 100, message: 'Processing data...' });

  const verses = await fetchOfflineJSON<BibleVerseData[]>(`${API_URL}/offline/bible/${versionKey}`);

  onProgress?.({ current: 50, total: 100, message: 'Storing locally...' });

  if (verses.length === 0) {
    await deleteBibleVersion(versionKey);
    onProgress?.({ current: 100, total: 100, message: 'Complete!' });
    return false;
  }

  await insertBibleVerses(versionKey, verses);

  onProgress?.({ current: 90, total: 100, message: 'Saving metadata...' });

  // Find version info from manifest
  const versionInfo = manifest.bible_versions.find((v) => v.key === versionKey);

  await saveMetadata({
    resource_key: `bible:${versionKey}`,
    last_updated_at: versionInfo?.updated_at || new Date().toISOString(),
    downloaded_at: new Date().toISOString(),
    size_bytes: versionInfo?.size_bytes || 0,
    origin,
  });

  onProgress?.({ current: 100, total: 100, message: 'Complete!' });
  return true;
}

/**
 * Download and store a single Bible book from a version.
 *
 * Note: the current API only exposes the whole-version `/offline/bible/{key}`
 * endpoint, so we fetch the full payload and persist only the target book.
 * Progress labels make that explicit until a per-book endpoint exists.
 */
export async function downloadBibleBook(
  versionKey: string,
  bookId: number,
  manifest: OfflineManifest,
  onProgress?: ProgressCallback,
  origin: OfflineDownloadOrigin = 'explicit'
): Promise<boolean> {
  onProgress?.({ current: 0, total: 100, message: 'Fetching version data...' });

  const allVerses = await fetchOfflineJSON<BibleVerseData[]>(
    `${API_URL}/offline/bible/${versionKey}`
  );

  onProgress?.({ current: 50, total: 100, message: 'Extracting book...' });

  const bookVerses = allVerses.filter((v) => v.book_id === bookId);

  onProgress?.({ current: 70, total: 100, message: 'Storing locally...' });

  if (bookVerses.length === 0) {
    await deleteBibleBook(versionKey, bookId);
    onProgress?.({ current: 100, total: 100, message: 'Complete!' });
    return false;
  }

  await insertBibleVersesForBook(versionKey, bookId, bookVerses);

  onProgress?.({ current: 90, total: 100, message: 'Saving metadata...' });

  const versionInfo = manifest.bible_versions.find((v) => v.key === versionKey);
  // Rough byte estimate so storage-used stats stay meaningful for per-book
  // downloads. Sums the raw verse text (the dominant cost) — faster and
  // cheaper than re-stringifying the object array.
  const sizeBytes = bookVerses.reduce((acc, v) => acc + (v.text?.length ?? 0), 0);
  await saveMetadata({
    resource_key: `bible:${versionKey}:book:${bookId}`,
    last_updated_at: versionInfo?.updated_at || new Date().toISOString(),
    downloaded_at: new Date().toISOString(),
    size_bytes: sizeBytes,
    origin,
  });

  onProgress?.({ current: 100, total: 100, message: 'Complete!' });
  return true;
}

/**
 * Download and store commentaries for a language.
 *
 * `origin` defaults to `'explicit'` so the offline UI's "Download" button
 * keeps producing badge-eligible rows. Pass 2 of `checkAndSyncUpdates` must
 * pass `'auto-sync'` explicitly so the badge does not fire for
 * cross-populated content the user never asked for.
 */
export async function downloadCommentaries(
  languageCode: string,
  manifest: OfflineManifest,
  onProgress?: ProgressCallback,
  origin: OfflineDownloadOrigin = 'explicit'
): Promise<boolean> {
  onProgress?.({
    current: 0,
    total: 100,
    message: `Downloading commentaries (${languageCode})...`,
  });

  onProgress?.({ current: 30, total: 100, message: 'Processing data...' });

  const commentaries = await fetchOfflineJSON<CommentaryData[]>(
    `${API_URL}/offline/commentaries/${languageCode}`
  );

  onProgress?.({ current: 50, total: 100, message: 'Storing locally...' });

  if (commentaries.length === 0) {
    await deleteCommentaries(languageCode);
    onProgress?.({ current: 100, total: 100, message: 'Complete!' });
    return false;
  }

  await insertCommentaries(languageCode, commentaries);

  onProgress?.({ current: 90, total: 100, message: 'Saving metadata...' });

  // Find language info from manifest
  const langInfo = manifest.commentary_languages.find((l) => l.code === languageCode);

  await saveMetadata({
    resource_key: `commentary:${languageCode}`,
    last_updated_at: langInfo?.updated_at || new Date().toISOString(),
    downloaded_at: new Date().toISOString(),
    size_bytes: langInfo?.size_bytes || 0,
    origin,
  });

  onProgress?.({ current: 100, total: 100, message: 'Complete!' });
  return true;
}

/**
 * Download and store topics for a language. See `downloadCommentaries` for
 * the `origin` parameter's role.
 */
export async function downloadTopics(
  languageCode: string,
  manifest: OfflineManifest,
  onProgress?: ProgressCallback,
  origin: OfflineDownloadOrigin = 'explicit'
): Promise<boolean> {
  onProgress?.({ current: 0, total: 100, message: `Downloading topics (${languageCode})...` });

  onProgress?.({ current: 30, total: 100, message: 'Processing data...' });

  const data = await fetchOfflineJSON<TopicsDownloadData>(
    `${API_URL}/offline/topics/${languageCode}`
  );

  onProgress?.({ current: 50, total: 100, message: 'Storing locally...' });

  if (data.topics.length === 0) {
    await deleteTopics(languageCode);
    onProgress?.({ current: 100, total: 100, message: 'Complete!' });
    return false;
  }

  await insertTopics(languageCode, data.topics, data.references, data.explanations);

  onProgress?.({ current: 90, total: 100, message: 'Saving metadata...' });

  // Find language info from manifest
  const langInfo = manifest.topic_languages.find((l) => l.code === languageCode);

  await saveMetadata({
    resource_key: `topics:${languageCode}`,
    last_updated_at: langInfo?.updated_at || new Date().toISOString(),
    downloaded_at: new Date().toISOString(),
    size_bytes: langInfo?.size_bytes || 0,
    origin,
  });

  onProgress?.({ current: 100, total: 100, message: 'Complete!' });
  return true;
}

/**
 * Remove a Bible version
 */
export async function removeBibleVersion(versionKey: string): Promise<void> {
  await deleteBibleVersion(versionKey);
}

export async function removeBibleBook(versionKey: string, bookId: number): Promise<void> {
  await deleteBibleBook(versionKey, bookId);
}

/**
 * Remove commentaries for a language
 */
export async function removeCommentaries(languageCode: string): Promise<void> {
  await deleteCommentaries(languageCode);
}

/**
 * Remove topics for a language
 */
export async function removeTopics(languageCode: string): Promise<void> {
  await deleteTopics(languageCode);
}

/**
 * Get download status for a Bible version
 */
async function getBibleVersionStatus(
  versionKey: string,
  manifest: OfflineManifest
): Promise<DownloadStatus> {
  const isDownloaded = await isBibleVersionDownloaded(versionKey);
  if (!isDownloaded) return 'not_downloaded';

  const metadata = await getMetadata(`bible:${versionKey}`);
  if (!metadata) return 'downloaded';

  const versionInfo = manifest.bible_versions.find((v) => v.key === versionKey);
  if (versionInfo && new Date(versionInfo.updated_at) > new Date(metadata.last_updated_at)) {
    return 'update_available';
  }

  return 'downloaded';
}

/**
 * Get download status for commentaries
 */
async function getCommentaryStatus(
  languageCode: string,
  manifest: OfflineManifest
): Promise<DownloadStatus> {
  const isDownloaded = await isCommentaryDownloaded(languageCode);
  if (!isDownloaded) return 'not_downloaded';

  const metadata = await getMetadata(`commentary:${languageCode}`);
  if (!metadata) return 'downloaded';

  const langInfo = manifest.commentary_languages.find((l) => l.code === languageCode);
  if (langInfo && new Date(langInfo.updated_at) > new Date(metadata.last_updated_at)) {
    return 'update_available';
  }

  return 'downloaded';
}

/**
 * Get download status for topics
 */
async function getTopicsStatus(
  languageCode: string,
  manifest: OfflineManifest
): Promise<DownloadStatus> {
  const isDownloaded = await isTopicsDownloaded(languageCode);
  if (!isDownloaded) return 'not_downloaded';

  const metadata = await getMetadata(`topics:${languageCode}`);
  if (!metadata) return 'downloaded';

  const langInfo = manifest.topic_languages.find((l) => l.code === languageCode);
  if (langInfo && new Date(langInfo.updated_at) > new Date(metadata.last_updated_at)) {
    return 'update_available';
  }

  return 'downloaded';
}

/**
 * Get download info for all Bible versions
 */
export async function getBibleVersionsDownloadInfo(
  manifest: OfflineManifest
): Promise<DownloadInfo[]> {
  const results: DownloadInfo[] = [];

  for (const version of manifest.bible_versions) {
    const status = await getBibleVersionStatus(version.key, manifest);
    const metadata = await getMetadata(`bible:${version.key}`);

    results.push({
      key: version.key,
      name: version.name,
      status,
      size_bytes: version.size_bytes,
      last_updated_at: version.updated_at,
      downloaded_at: metadata?.downloaded_at,
    });
  }

  return results;
}

/**
 * Get download info for all commentary languages
 */
export async function getCommentaryDownloadInfo(
  manifest: OfflineManifest
): Promise<DownloadInfo[]> {
  const results: DownloadInfo[] = [];

  for (const lang of manifest.commentary_languages) {
    const status = await getCommentaryStatus(lang.code, manifest);
    const metadata = await getMetadata(`commentary:${lang.code}`);

    results.push({
      key: lang.code,
      name: lang.name,
      status,
      size_bytes: lang.size_bytes,
      last_updated_at: lang.updated_at,
      downloaded_at: metadata?.downloaded_at,
    });
  }

  return results;
}

/**
 * Get download info for all topic languages
 */
export async function getTopicsDownloadInfo(manifest: OfflineManifest): Promise<DownloadInfo[]> {
  const results: DownloadInfo[] = [];

  for (const lang of manifest.topic_languages) {
    const status = await getTopicsStatus(lang.code, manifest);
    const metadata = await getMetadata(`topics:${lang.code}`);

    results.push({
      key: lang.code,
      name: lang.name,
      status,
      size_bytes: lang.size_bytes,
      last_updated_at: lang.updated_at,
      downloaded_at: metadata?.downloaded_at,
    });
  }

  return results;
}

/**
 * Get list of downloaded Bible version keys
 */
export async function getDownloadedBibleVersions(): Promise<string[]> {
  const metadata = await getAllMetadata();
  return metadata
    .filter((m) => m.resource_key.startsWith('bible:'))
    .map((m) => m.resource_key.replace('bible:', ''));
}

/**
 * Get list of commentary languages the user explicitly downloaded.
 *
 * Only `origin === 'explicit'` rows are returned. Pass 2 cross-populated
 * rows (`origin === 'auto-sync'`) and legacy rows (`origin` undefined /
 * NULL) are excluded so the "Available offline" badge — driven by
 * `matchedLocalLanguage` in `useBibleChapterExplanation` — only fires for
 * content the user actively asked for.
 *
 * Auto-sync content remains queryable through the regular offline read
 * paths; it just doesn't claim to be "your" download in the UI.
 */
export async function getDownloadedCommentaryLanguages(): Promise<string[]> {
  const metadata = await getAllMetadata();
  return metadata
    .filter((m) => m.resource_key.startsWith('commentary:') && m.origin === 'explicit')
    .map((m) => m.resource_key.replace('commentary:', ''));
}

/**
 * Get list of downloaded topic language codes
 */
export async function getDownloadedTopicLanguages(): Promise<string[]> {
  const metadata = await getAllMetadata();
  return metadata
    .filter((m) => m.resource_key.startsWith('topics:'))
    .map((m) => m.resource_key.replace('topics:', ''));
}

/**
 * Check for updates and download if available.
 *
 * Two passes:
 * 1. Update pass — re-downloads any already-downloaded resource whose
 *    server `updated_at` is newer than the local copy.
 * 2. New-content pass — for every language where the user has *any*
 *    downloaded content (commentary OR topics), automatically download
 *    newly available content types for that same language so the user
 *    doesn't have to manually fetch them.
 */
export async function checkAndSyncUpdates(onProgress?: ProgressCallback): Promise<void> {
  const manifest = await fetchManifest();
  const metadata = await getAllMetadata();

  let updated = 0;

  // --- Pass 1: update existing downloads ---
  const existingKeys = new Set(metadata.map((m) => m.resource_key));

  for (const meta of metadata) {
    const [type, key] = meta.resource_key.split(':');

    let serverUpdatedAt: string | undefined;

    if (type === 'bible') {
      const versionInfo = manifest.bible_versions.find((v) => v.key === key);
      serverUpdatedAt = versionInfo?.updated_at;
    } else if (type === 'commentary') {
      const langInfo = manifest.commentary_languages.find((l) => l.code === key);
      serverUpdatedAt = langInfo?.updated_at;
    } else if (type === 'topics') {
      const langInfo = manifest.topic_languages.find((l) => l.code === key);
      serverUpdatedAt = langInfo?.updated_at;
    }

    if (serverUpdatedAt && new Date(serverUpdatedAt) > new Date(meta.last_updated_at)) {
      onProgress?.({
        current: updated,
        total: metadata.length,
        message: `Updating ${type}: ${key}...`,
      });

      // Preserve the row's existing origin so a Pass 1 re-download doesn't
      // silently promote auto-sync content to explicit (or vice versa).
      // Legacy rows (origin = NULL) read back as undefined and are treated
      // as auto-sync, which matches the badge-suppression intent for content
      // a prior build pulled in without the user knowing.
      const preservedOrigin: OfflineDownloadOrigin = meta.origin ?? 'auto-sync';

      let stored = false;
      if (type === 'bible') {
        stored = await downloadBibleVersion(key, manifest, undefined, preservedOrigin);
      } else if (type === 'commentary') {
        stored = await downloadCommentaries(key, manifest, undefined, preservedOrigin);
      } else if (type === 'topics') {
        stored = await downloadTopics(key, manifest, undefined, preservedOrigin);
      }

      if (stored) updated++;
    }
  }

  // --- Pass 2: detect newly available content for already-downloaded languages ---
  // Collect language codes the user has downloaded commentary or topics for.
  const downloadedCommentaryLangs = new Set<string>();
  const downloadedTopicLangs = new Set<string>();

  for (const meta of metadata) {
    const [type, key] = meta.resource_key.split(':');
    if (type === 'commentary') downloadedCommentaryLangs.add(key);
    if (type === 'topics') downloadedTopicLangs.add(key);
  }

  // If user has commentaries for a language, auto-download topics when they appear
  for (const langCode of downloadedCommentaryLangs) {
    if (
      !existingKeys.has(`topics:${langCode}`) &&
      manifest.topic_languages.some((l) => l.code === langCode)
    ) {
      onProgress?.({
        current: updated,
        total: metadata.length + 1,
        message: `Downloading new topics (${langCode})...`,
      });

      // Pass 2 cross-population — user never asked for this. Tag as
      // auto-sync so the badge stays off.
      if (await downloadTopics(langCode, manifest, undefined, 'auto-sync')) updated++;
    }
  }

  // If user has topics for a language, auto-download commentaries when they appear
  for (const langCode of downloadedTopicLangs) {
    if (
      !existingKeys.has(`commentary:${langCode}`) &&
      manifest.commentary_languages.some((l) => l.code === langCode)
    ) {
      onProgress?.({
        current: updated,
        total: metadata.length + 1,
        message: `Downloading new commentaries (${langCode})...`,
      });

      if (await downloadCommentaries(langCode, manifest, undefined, 'auto-sync')) updated++;
    }
  }

  // Save last sync time
  await AsyncStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());

  onProgress?.({
    current: metadata.length + updated,
    total: metadata.length + updated,
    message: updated > 0 ? `Updated ${updated} items` : 'Everything is up to date',
  });
}

/**
 * Get last sync timestamp
 */
export async function getLastSyncTime(): Promise<Date | null> {
  const lastSync = await AsyncStorage.getItem(LAST_SYNC_KEY);
  return lastSync ? new Date(lastSync) : null;
}

/**
 * Check if auto-sync should run
 */
export async function shouldAutoSync(): Promise<boolean> {
  const lastSync = await getLastSyncTime();
  if (!lastSync) return true;

  const timeSinceLastSync = Date.now() - lastSync.getTime();
  return timeSinceLastSync > AUTO_SYNC_INTERVAL;
}

/**
 * Run auto-sync if needed
 */
export async function runAutoSyncIfNeeded(): Promise<void> {
  try {
    if (await shouldAutoSync()) {
      await checkAndSyncUpdates();
    }
  } catch (error) {
    if (__DEV__) console.warn('Auto-sync failed:', error);
  }
}

// ============================================================================
// Language Bundle Operations
// ============================================================================

/**
 * Normalize language codes for grouping.
 * Bible versions use "en-US" style, commentaries/topics use "en" style.
 */
export function normalizeLanguageCode(code: string): string {
  return code.split('-')[0].toLowerCase();
}

/**
 * Build language bundles from manifest by grouping content by language
 */
export function buildLanguageBundles(manifest: OfflineManifest): LanguageBundle[] {
  const languageMap = new Map<string, LanguageBundle>();

  for (const version of manifest.bible_versions) {
    const code = normalizeLanguageCode(version.language);
    if (!languageMap.has(code)) {
      languageMap.set(code, {
        languageCode: code,
        languageName: '',
        bibleVersions: [],
        hasCommentaries: false,
        hasTopics: false,
        totalSizeBytes: 0,
        status: 'not_downloaded',
      });
    }
    const bundle = languageMap.get(code);
    if (!bundle) continue;
    bundle.bibleVersions.push(version);
    bundle.totalSizeBytes += version.size_bytes;
  }

  for (const commentary of manifest.commentary_languages) {
    const code = commentary.code;
    if (!languageMap.has(code)) {
      languageMap.set(code, {
        languageCode: code,
        languageName: commentary.name,
        bibleVersions: [],
        hasCommentaries: false,
        hasTopics: false,
        totalSizeBytes: 0,
        status: 'not_downloaded',
      });
    }
    const bundle = languageMap.get(code);
    if (!bundle) continue;
    bundle.hasCommentaries = true;
    bundle.commentaryInfo = commentary;
    bundle.totalSizeBytes += commentary.size_bytes;
    if (!bundle.languageName) bundle.languageName = commentary.name;
  }

  for (const topic of manifest.topic_languages) {
    const code = topic.code;
    if (!languageMap.has(code)) {
      languageMap.set(code, {
        languageCode: code,
        languageName: topic.name,
        bibleVersions: [],
        hasCommentaries: false,
        hasTopics: false,
        totalSizeBytes: 0,
        status: 'not_downloaded',
      });
    }
    const bundle = languageMap.get(code);
    if (!bundle) continue;
    bundle.hasTopics = true;
    bundle.topicsInfo = topic;
    bundle.totalSizeBytes += topic.size_bytes;
    if (!bundle.languageName) bundle.languageName = topic.name;
  }

  return Array.from(languageMap.values());
}

/**
 * Determine the download status for a language bundle
 */
export async function getLanguageBundleStatus(
  bundle: LanguageBundle,
  manifest: OfflineManifest
): Promise<LanguageBundleStatus> {
  let totalItems = bundle.bibleVersions.length;
  if (bundle.hasCommentaries) totalItems++;
  if (bundle.hasTopics) totalItems++;

  let downloadedItems = 0;
  let hasUpdate = false;

  for (const version of bundle.bibleVersions) {
    const status = await getBibleVersionStatus(version.key, manifest);
    if (status === 'downloaded') downloadedItems++;
    if (status === 'update_available') {
      downloadedItems++;
      hasUpdate = true;
    }
  }

  if (bundle.hasCommentaries) {
    const status = await getCommentaryStatus(bundle.languageCode, manifest);
    if (status === 'downloaded') downloadedItems++;
    if (status === 'update_available') {
      downloadedItems++;
      hasUpdate = true;
    }
  }

  if (bundle.hasTopics) {
    const status = await getTopicsStatus(bundle.languageCode, manifest);
    if (status === 'downloaded') downloadedItems++;
    if (status === 'update_available') {
      downloadedItems++;
      hasUpdate = true;
    }
  }

  if (downloadedItems === 0) return 'not_downloaded';
  if (hasUpdate) return 'update_available';
  if (downloadedItems < totalItems) return 'partially_downloaded';
  return 'downloaded';
}

/**
 * Download all content for a language (Bible versions + commentaries + topics)
 */
export async function downloadLanguageBundle(
  languageCode: string,
  manifest: OfflineManifest,
  onProgress?: ProgressCallback
): Promise<void> {
  const bibleVersions = manifest.bible_versions.filter(
    (v) => normalizeLanguageCode(v.language) === languageCode
  );
  const hasCommentary = manifest.commentary_languages.some((c) => c.code === languageCode);
  const hasTopics = manifest.topic_languages.some((t) => t.code === languageCode);

  const steps: { label: string; fn: () => Promise<unknown> }[] = [];

  for (const version of bibleVersions) {
    steps.push({
      label: `Bible: ${version.name}`,
      fn: () => downloadBibleVersion(version.key, manifest),
    });
  }
  if (hasCommentary) {
    steps.push({
      label: 'Commentaries',
      fn: () => downloadCommentaries(languageCode, manifest),
    });
  }
  if (hasTopics) {
    steps.push({
      label: 'Topics',
      fn: () => downloadTopics(languageCode, manifest),
    });
  }

  const total = steps.length;
  for (let i = 0; i < steps.length; i++) {
    onProgress?.({
      current: i,
      total,
      message: `Downloading ${steps[i].label}...`,
    });
    await steps[i].fn();
  }

  onProgress?.({ current: total, total, message: 'Complete!' });
}

/**
 * Delete all content for a language
 */
export async function deleteLanguageBundle(
  languageCode: string,
  manifest: OfflineManifest
): Promise<void> {
  const bibleVersions = manifest.bible_versions.filter(
    (v) => normalizeLanguageCode(v.language) === languageCode
  );

  for (const version of bibleVersions) {
    await removeBibleVersion(version.key);
  }

  const hasCommentary = manifest.commentary_languages.some((c) => c.code === languageCode);
  if (hasCommentary) {
    await removeCommentaries(languageCode);
  }

  const hasTopics = manifest.topic_languages.some((t) => t.code === languageCode);
  if (hasTopics) {
    await removeTopics(languageCode);
  }
}

// ============================================================================
// User Data Operations
// ============================================================================

/**
 * Download and store user data (notes, highlights, bookmarks)
 */
async function fetchUserData(): Promise<UserDataDownload> {
  const response = await authenticatedFetch(`${API_URL}/offline/user-data`, {
    headers: { 'Accept-Encoding': 'identity' },
  });
  if (response.status === 401) {
    throw new Error('User data download failed: session expired, please log in again');
  }
  if (!response.ok) {
    throw new Error(`Failed to download user data: ${response.status}`);
  }
  return JSON.parse(await response.text());
}

function storeUserData(epoch: number, data: UserDataDownload): Promise<boolean> {
  const now = new Date().toISOString();
  return storeDownloadedUserData(epoch, data, {
    resource_key: 'user-data',
    last_updated_at: now,
    downloaded_at: now,
    size_bytes: JSON.stringify(data).length,
  });
}

export async function downloadUserData(onProgress?: ProgressCallback): Promise<boolean> {
  const epoch = currentUserDataEpoch();
  onProgress?.({ current: 0, total: 100, message: 'Syncing user data...' });

  const data = await fetchUserData();

  onProgress?.({ current: 50, total: 100, message: 'Storing user data...' });

  const stored = await storeUserData(epoch, data);

  onProgress?.({ current: 100, total: 100, message: 'User data synced!' });
  return stored;
}

export async function discardUnsyncedChange(entry: UnsyncedEntry): Promise<void> {
  if (entry.isNew) {
    await discardUnsyncedEntry(entry);
    return;
  }
  const epoch = currentUserDataEpoch();
  const account = await fetchUserData();
  if (epoch !== currentUserDataEpoch()) return;
  await discardUnsyncedEntry(entry);
  await forgetItemsMissingFromAccount(entry, account);
  await storeUserData(epoch, account);
}

// ============================================================================
// Sync Queue Processing
// ============================================================================

export interface SyncQueueResult {
  total: number;
  succeeded: number;
  failed: number;
  rejected: number;
  nextRetryAt: number | null;
}

const FIRST_RETRY_DELAY_MS = 30_000;
const LONGEST_RETRY_DELAY_MS = 60 * 60 * 1000;
const MAX_SEND_ATTEMPTS = 24;
const UNCLEAR_REFUSAL_ATTEMPTS = 3;
const RETRYABLE_CLIENT_STATUSES = new Set([401, 408, 425, 429]);

class SyncRejectedError extends Error {}

class SyncTransientError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
  }
}

type RefusalOutcome = 'reject' | 'done';

class SyncUnclearRefusalError extends Error {
  constructor(
    message: string,
    readonly outcome: RefusalOutcome
  ) {
    super(message);
  }
}

interface Refusal {
  outcome: RefusalOutcome;
  unclear: boolean;
}

function retryDelay(failures: number): number {
  const delay = Math.min(FIRST_RETRY_DELAY_MS * 2 ** (failures - 1), LONGEST_RETRY_DELAY_MS);
  return Math.round(delay * (0.75 + Math.random() * 0.25));
}

function isDue(action: OfflineSyncAction, now: number): boolean {
  if (action.status !== 'FAILED' || action.next_attempt_at == null) return true;
  const wait = action.next_attempt_at - now;
  return wait <= 0 || wait > LONGEST_RETRY_DELAY_MS;
}

function failureFor(response: Response, request: string): Error {
  const message = `Sync request failed: HTTP ${response.status} for ${request}`;
  const refused =
    response.status >= 400 &&
    response.status < 500 &&
    !RETRYABLE_CLIENT_STATUSES.has(response.status);
  return refused
    ? new SyncRejectedError(message)
    : new SyncTransientError(message, response.status);
}

async function readJson<T>(response: Response, request: string): Promise<T> {
  const body = await Promise.resolve()
    .then(() => response.json())
    .catch(() => undefined);
  if (body === undefined || body === null || typeof body !== 'object') {
    throw new SyncTransientError(`Sync request got an unreadable answer for ${request}`);
  }
  return body as T;
}

async function sendSyncRequest<T extends { success?: boolean }>(
  path: string,
  init: RequestInit,
  refusal: Refusal
): Promise<T | undefined> {
  const request = `${init.method} ${path.split('?')[0]}`;
  const response = await authenticatedFetch(`${API_URL}${path}`, init);
  if (!response.ok) {
    if (init.method === 'DELETE' && response.status === 404) return undefined;
    throw failureFor(response, request);
  }
  const result = await readJson<T>(response, request);
  if (result.success !== false) return result;
  const message = `Sync request refused by the server for ${request}`;
  if (refusal.unclear) throw new SyncUnclearRefusalError(message, refusal.outcome);
  if (refusal.outcome === 'reject') throw new SyncRejectedError(message);
  return undefined;
}

interface QueuedHighlight {
  book_id: number;
  chapter_number: number;
  start_verse: number;
  end_verse: number;
  color?: string;
  start_char?: number | null;
  end_char?: number | null;
}

interface HighlightAddResult {
  success?: boolean;
  error?: string;
  highlight?: OfflineHighlight;
  merged_highlight_ids?: number[];
  overlaps?: OfflineHighlight[];
}

function isSameWholeVerseHighlight(queued: QueuedHighlight, row: OfflineHighlight): boolean {
  return (
    queued.start_char == null &&
    queued.end_char == null &&
    row.start_char == null &&
    row.end_char == null &&
    row.start_verse === queued.start_verse &&
    row.end_verse === queued.end_verse &&
    row.color === (queued.color ?? 'yellow')
  );
}

async function syncHighlightCreate(
  payload: QueuedHighlight,
  epoch: number
): Promise<number | undefined> {
  const request = 'POST /bible/highlight/add';
  const response = await authenticatedFetch(`${API_URL}/bible/highlight/add`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw failureFor(response, request);
  const result = await readJson<HighlightAddResult>(response, request);
  if (result.success === false) {
    const alreadySaved = result.overlaps?.find((row) => isSameWholeVerseHighlight(payload, row));
    if (!alreadySaved) {
      throw new SyncRejectedError(
        `Highlight refused by the server: ${result.error ?? 'no reason given'}`
      );
    }
    await settleSyncedLocalHighlight(
      { ...alreadySaved, book_id: payload.book_id, chapter_number: payload.chapter_number },
      [],
      epoch
    );
    return alreadySaved.highlight_id;
  }
  if (result.highlight) {
    await settleSyncedLocalHighlight(result.highlight, result.merged_highlight_ids ?? [], epoch);
  }
  return result.highlight?.highlight_id;
}

interface QueuedNote {
  user_id?: string;
  book_id: number;
  chapter_number: number;
  verse_number?: number | null;
  content: string;
}

interface SavedNote {
  note_id?: string;
  book_id: number;
  chapter_number: number;
  verse_number?: number | null;
  content: string;
}

interface SyncRun {
  epoch: number;
  savedNotes: Map<string, Promise<SavedNote[]>>;
}

async function fetchSavedNotes(userId: string): Promise<SavedNote[]> {
  const request = 'GET /bible/book/notes';
  const response = await authenticatedFetch(
    `${API_URL}/bible/book/notes/${encodeURIComponent(userId)}`
  );
  if (!response.ok) throw failureFor(response, request);
  const { notes } = await readJson<{ notes?: SavedNote[] }>(response, request);
  return notes ?? [];
}

async function findNoteOnServer(note: QueuedNote, run: SyncRun): Promise<SavedNote | undefined> {
  if (!note.user_id) return undefined;
  let saved = run.savedNotes.get(note.user_id);
  if (!saved) {
    saved = fetchSavedNotes(note.user_id);
    run.savedNotes.set(note.user_id, saved);
    saved.catch(() => run.savedNotes.delete(note.user_id as string));
  }
  const notes = await saved;
  if (run.epoch !== currentUserDataEpoch()) {
    throw new Error('The account changed while checking for an earlier send');
  }
  const content = note.content.trim();
  return notes.find(
    (existing) =>
      existing.book_id === note.book_id &&
      existing.chapter_number === note.chapter_number &&
      (existing.verse_number ?? null) === (note.verse_number ?? null) &&
      existing.content.trim() === content
  );
}

function readPayload(action: OfflineSyncAction) {
  try {
    return JSON.parse(action.payload);
  } catch {
    throw new SyncRejectedError(`Queued change ${action.id} has an unreadable payload`);
  }
}

const REJECT: Refusal = { outcome: 'reject', unclear: false };
const DONE: Refusal = { outcome: 'done', unclear: false };
const UNCLEAR_REJECT: Refusal = { outcome: 'reject', unclear: true };
const UNCLEAR_DONE: Refusal = { outcome: 'done', unclear: true };

async function sendSyncAction(
  action: OfflineSyncAction,
  run: SyncRun,
  mayHaveReachedServer: boolean
): Promise<string | number | undefined> {
  const payload = readPayload(action);

  if (action.type === 'NOTE') {
    if (action.action === 'CREATE') {
      if (mayHaveReachedServer) {
        const existing = await findNoteOnServer(payload, run);
        if (existing) return existing.note_id;
      }
      const result = await sendSyncRequest<{ success?: boolean; note?: { note_id?: string } }>(
        '/bible/book/note/add',
        { method: 'POST', body: JSON.stringify(payload) },
        REJECT
      );
      return result?.note?.note_id;
    }
    if (action.action === 'UPDATE') {
      await sendSyncRequest(
        '/bible/book/note/update',
        { method: 'PUT', body: JSON.stringify(payload) },
        REJECT
      );
    } else if (action.action === 'DELETE') {
      await sendSyncRequest(
        `/bible/book/note/remove?note_id=${encodeURIComponent(String(payload.note_id))}`,
        { method: 'DELETE' },
        DONE
      );
    }
  } else if (action.type === 'HIGHLIGHT') {
    if (action.action === 'CREATE') {
      return syncHighlightCreate(payload, run.epoch);
    }
    const path = `/bible/highlight/${encodeURIComponent(String(payload.highlight_id))}`;
    if (action.action === 'UPDATE') {
      const { highlight_id: _id, ...body } = payload;
      await sendSyncRequest(path, { method: 'PUT', body: JSON.stringify(body) }, UNCLEAR_REJECT);
    } else if (action.action === 'DELETE') {
      await sendSyncRequest(path, { method: 'DELETE' }, UNCLEAR_DONE);
    }
  } else if (action.type === 'BOOKMARK') {
    if (action.action === 'CREATE') {
      await sendSyncRequest(
        '/bible/book/bookmark/add',
        { method: 'POST', body: JSON.stringify(payload) },
        UNCLEAR_REJECT
      );
    } else if (action.action === 'DELETE') {
      const query = new URLSearchParams();
      if (payload.favorite_id) query.append('favorite_id', String(payload.favorite_id));
      if (payload.book_id) query.append('book_id', String(payload.book_id));
      if (payload.chapter_number) query.append('chapter_number', String(payload.chapter_number));
      if (payload.insight_type) query.append('insight_type', String(payload.insight_type));
      if (payload.user_id) query.append('user_id', String(payload.user_id));

      await sendSyncRequest(
        `/bible/book/bookmark/remove?${query.toString()}`,
        { method: 'DELETE' },
        UNCLEAR_DONE
      );
    }
  }
  return undefined;
}

function parkReasonFor(error: unknown): ParkReason {
  return error instanceof SyncRejectedError || error instanceof SyncUnclearRefusalError
    ? 'refused'
    : 'gave_up';
}

function giveUpAfter(error: unknown, failures: number): RefusalOutcome | null {
  if (error instanceof SyncRejectedError) return 'reject';
  if (error instanceof SyncUnclearRefusalError) {
    return failures >= UNCLEAR_REFUSAL_ATTEMPTS ? error.outcome : null;
  }
  if (error instanceof SyncTransientError && error.status === 401) return null;
  return failures >= MAX_SEND_ATTEMPTS ? 'reject' : null;
}

async function runSyncQueue(): Promise<SyncQueueResult> {
  const run: SyncRun = { epoch: currentUserDataEpoch(), savedNotes: new Map() };
  let total = 0;
  let succeeded = 0;
  let failed = 0;
  let rejected = 0;
  let nextRetryAt: number | null = null;
  let cursor = 0;

  if (await getUserDataOwner()) return { total, succeeded, failed, rejected, nextRetryAt };

  while (run.epoch === currentUserDataEpoch()) {
    const queued = await nextSyncAction(cursor);
    if (!queued) break;
    cursor = queued.id;
    if (!isDue(queued, Date.now())) {
      nextRetryAt = queued.next_attempt_at ?? null;
      break;
    }
    const mayHaveReachedServer = queued.status === 'SYNCING' || queued.retry_count > 0;
    const action = await startSyncAction(queued.id);
    if (!action) continue;
    total++;
    if (queued.status === 'SYNCING' && action.retry_count >= MAX_SEND_ATTEMPTS) {
      rejected++;
      await parkSyncAction(action.id, action.retry_count, 'gave_up');
      continue;
    }
    try {
      if (run.epoch !== currentUserDataEpoch()) break;
      const serverId = await sendSyncAction(action, run, mayHaveReachedServer);
      if (run.epoch !== currentUserDataEpoch()) break;
      await finishSyncAction(action, serverId);
      succeeded++;
    } catch (e) {
      if (run.epoch !== currentUserDataEpoch()) break;
      console.error(`[Offline Sync] ${action.type} ${action.action} ${action.id} failed:`, e);
      const failures = action.retry_count + 1;
      const outcome = giveUpAfter(e, failures);
      if (outcome === 'done') {
        await finishSyncAction(action);
        succeeded++;
        continue;
      }
      if (outcome === 'reject') {
        rejected++;
        await parkSyncAction(action.id, failures, parkReasonFor(e));
        continue;
      }
      failed++;
      nextRetryAt = Date.now() + retryDelay(failures);
      await updateSyncActionStatus(action.id, 'FAILED', failures, nextRetryAt);
      break;
    }
  }

  return { total, succeeded, failed, rejected, nextRetryAt };
}

let queueRun: Promise<unknown> = Promise.resolve();

export function processSyncQueue(): Promise<SyncQueueResult> {
  const run = queueRun.then(runSyncQueue);
  queueRun = run.catch(() => undefined);
  return run;
}

export function whenSyncQueueIdle(): Promise<void> {
  return queueRun.then(() => undefined);
}

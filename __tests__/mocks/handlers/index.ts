/**
 * MSW Handlers Index
 *
 * Combines all MSW handlers for VerseMate API endpoints
 *
 * IMPORTANT: Handler order matters! More specific routes must come before
 * generic parameterized routes to avoid path collisions.
 * For example, /bible/book/bookmarks/:user_id must come before /bible/book/:bookId/:chapterNumber
 */

import { authHandlers } from './auth';
import { authSsoHandlers } from './auth-sso';
import { autoHighlightsHandlers } from './auto-highlights';
import { badgeActivityHandlers } from './badge-activity.handlers';
import { bibleHandlers } from './bible.handlers';
import { bibleBrainHandlers } from './bible-brain.handlers';
import { bibleSearchHandlers } from './bible-search.handlers';
import { bookmarkHandlers } from './bookmarks.handlers';
import { coachHandlers } from './coach.handlers';
import { commentsHandlers } from './comments.handlers';
import { explanationHandlers } from './explanations';
import { featuresHandlers } from './features.handlers';
import { highlightHandlers } from './highlights.handlers';
import { languagesHandlers } from './languages';
import { notesHandlers } from './notes.handlers';
import { planGroupsHandlers } from './plan-groups.handlers';
import { readingPlansHandlers } from './reading-plans.handlers';
import { recentlyViewedBooksHandlers } from './recently-viewed-books.handlers';
import { topicsHandlers } from './topics.handlers';
import { userPreferencesHandlers } from './user-preferences';
import { verseHandlers } from './verses';
import { versionPolicyHandlers } from './version-policy.handlers';

// Combine all handlers
// IMPORTANT: Bookmark, highlights, and notes handlers must come BEFORE bible handlers to prevent
// /bible/book/:bookId/:chapterNumber from matching /bible/book/bookmarks/:user_id, /bible/highlights/:user_id, or /bible/book/notes/:user_id
export const handlers = [
  ...authHandlers,
  ...authSsoHandlers,
  ...verseHandlers,
  ...explanationHandlers,
  ...featuresHandlers,
  ...bookmarkHandlers, // Must come before bibleHandlers
  ...highlightHandlers, // Must come before bibleHandlers
  ...autoHighlightsHandlers, // Must come before bibleHandlers
  ...notesHandlers, // Must come before bibleHandlers
  ...recentlyViewedBooksHandlers, // User-level handlers
  ...badgeActivityHandlers,
  ...languagesHandlers, // Languages API handlers
  ...userPreferencesHandlers, // User preferences handlers
  ...topicsHandlers, // Topics API handlers
  ...versionPolicyHandlers, // Version policy handlers
  ...bibleBrainHandlers,
  ...bibleSearchHandlers,
  ...readingPlansHandlers,
  ...planGroupsHandlers,
  ...coachHandlers,
  ...commentsHandlers,
  ...bibleHandlers,
];

// Export individual handler groups for selective usage
export {
  authHandlers,
  bibleSearchHandlers,
  authSsoHandlers,
  autoHighlightsHandlers,
  verseHandlers,
  explanationHandlers,
  bibleHandlers,
  bookmarkHandlers,
  coachHandlers,
  commentsHandlers,
  highlightHandlers,
  languagesHandlers,
  notesHandlers,
  planGroupsHandlers,
  readingPlansHandlers,
  recentlyViewedBooksHandlers,
  topicsHandlers,
  userPreferencesHandlers,
  versionPolicyHandlers,
};

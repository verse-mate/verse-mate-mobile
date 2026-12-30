/**
 * Analytics Event Types
 *
 * Type definitions for PostHog analytics events.
 * All event names use UPPER_SNAKE_CASE convention.
 *
 * @see Spec: agent-os/specs/2025-12-15-posthog-product-analytics/spec.md
 * @see Spec: agent-os/specs/time-based-analytics/spec.md
 */

/**
 * Analytics event names enum
 * Uses UPPER_SNAKE_CASE convention for all event names
 */
export enum AnalyticsEvent {
  // Bible Reading Events
  CHAPTER_VIEWED = 'CHAPTER_VIEWED',
  VIEW_MODE_SWITCHED = 'VIEW_MODE_SWITCHED',
  EXPLANATION_TAB_CHANGED = 'EXPLANATION_TAB_CHANGED',

  // Feature Usage Events
  BOOKMARK_ADDED = 'BOOKMARK_ADDED',
  BOOKMARK_REMOVED = 'BOOKMARK_REMOVED',
  HIGHLIGHT_CREATED = 'HIGHLIGHT_CREATED',
  HIGHLIGHT_EDITED = 'HIGHLIGHT_EDITED',
  HIGHLIGHT_DELETED = 'HIGHLIGHT_DELETED',
  NOTE_CREATED = 'NOTE_CREATED',
  NOTE_EDITED = 'NOTE_EDITED',
  NOTE_DELETED = 'NOTE_DELETED',
  DICTIONARY_LOOKUP = 'DICTIONARY_LOOKUP',
  AUTO_HIGHLIGHT_SETTING_CHANGED = 'AUTO_HIGHLIGHT_SETTING_CHANGED',
  CHAPTER_SHARED = 'CHAPTER_SHARED',
  TOPIC_SHARED = 'TOPIC_SHARED',

  // AI Explanation Events
  VERSEMATE_TOOLTIP_OPENED = 'VERSEMATE_TOOLTIP_OPENED',
  AUTO_HIGHLIGHT_TOOLTIP_VIEWED = 'AUTO_HIGHLIGHT_TOOLTIP_VIEWED',

  // Authentication Events
  SIGNUP_COMPLETED = 'SIGNUP_COMPLETED',
  LOGIN_COMPLETED = 'LOGIN_COMPLETED',
  LOGOUT = 'LOGOUT',

  // Onboarding Events
  ONBOARDING_STARTED = 'ONBOARDING_STARTED',
  ONBOARDING_COMPLETED = 'ONBOARDING_COMPLETED',

  // Time-Based Analytics Events (Phase 2-3)
  CHAPTER_READING_DURATION = 'CHAPTER_READING_DURATION',
  VIEW_MODE_DURATION = 'VIEW_MODE_DURATION',
  TOOLTIP_READING_DURATION = 'TOOLTIP_READING_DURATION',
  CHAPTER_SCROLL_DEPTH = 'CHAPTER_SCROLL_DEPTH',

  RATING_PROMPT_REQUESTED = 'RATING_PROMPT_REQUESTED',

  // Explanation Audio Events (feat-explanation-audio / TASK-017)
  AUDIO_PLAYBACK_STARTED = 'AUDIO_PLAYBACK_STARTED',
  AUDIO_PLAYBACK_PAUSED = 'AUDIO_PLAYBACK_PAUSED',
  AUDIO_PLAYBACK_COMPLETED = 'AUDIO_PLAYBACK_COMPLETED',
  AUDIO_PLAYBACK_SEEK = 'AUDIO_PLAYBACK_SEEK',
  AUDIO_SPEED_CHANGED = 'AUDIO_SPEED_CHANGED',

  // Force Upgrade Events (VER-177)
  VERSION_POLICY_FETCHED = 'version_policy_fetched',
  UPGRADE_PROMPT_SHOWN = 'upgrade_prompt_shown',
  UPGRADE_PROMPT_CTA_TAPPED = 'upgrade_prompt_cta_tapped',
  UPGRADE_PROMPT_DISMISSED = 'upgrade_prompt_dismissed',

  // Verse-of-the-Day Widget Events (GH-265)
  WIDGET_TAPPED = 'WIDGET_TAPPED',
  WIDGET_OPENED_VERSE_DETAIL = 'WIDGET_OPENED_VERSE_DETAIL',
  WIDGET_INSTALLED = 'WIDGET_INSTALLED',

  // Push Notification Events (GH-281)
  NOTIFICATION_TAPPED = 'NOTIFICATION_TAPPED',
  NOTIFICATION_ENABLED = 'NOTIFICATION_ENABLED',
  NOTIFICATION_DISABLED = 'NOTIFICATION_DISABLED',
  NOTIFICATION_PERMISSION_DENIED = 'NOTIFICATION_PERMISSION_DENIED',

  // Bible search (same event names as verse-mate-web, so one dashboard reads both)
  BIBLE_SEARCH = 'bible_search',
  BIBLE_SEARCH_NO_RESULTS = 'bible_search_no_results',
  BIBLE_SEARCH_RESULT_CLICK = 'bible_search_result_click',
  BIBLE_SEARCH_GO_TO = 'bible_search_go_to',

  READING_PLAN_VIEWED = 'READING_PLAN_VIEWED',
  READING_PLAN_STARTED = 'READING_PLAN_STARTED',
  READING_PLAN_SEGMENT_COMPLETED = 'READING_PLAN_SEGMENT_COMPLETED',
  READING_PLAN_DAY_COMPLETED = 'READING_PLAN_DAY_COMPLETED',
  READING_PLAN_COMPLETED = 'READING_PLAN_COMPLETED',
  READING_PLAN_STOPPED = 'READING_PLAN_STOPPED',
  READING_PLAN_CAUGHT_UP = 'READING_PLAN_CAUGHT_UP',
  READING_PLAN_REMINDER_SET = 'READING_PLAN_REMINDER_SET',
  READING_PLAN_REMINDER_PERMISSION_DENIED = 'READING_PLAN_REMINDER_PERMISSION_DENIED',
  READING_PLAN_REMINDER_OPENED = 'READING_PLAN_REMINDER_OPENED',

  // Plans read with friends
  PLAN_GROUP_STARTED = 'PLAN_GROUP_STARTED',
  PLAN_INVITATION_SENT = 'PLAN_INVITATION_SENT',
  PLAN_INVITATION_OPENED = 'PLAN_INVITATION_OPENED',
  PLAN_GROUP_JOINED = 'PLAN_GROUP_JOINED',
  PLAN_GROUP_LEFT = 'PLAN_GROUP_LEFT',

  // Memorize (the same event names as the web, so the two can be read together)
  MEMORIZE_VERSE_ADDED = 'memorize_verse_added',
  MEMORIZE_STEP_STARTED = 'memorize_step_started',
  MEMORIZE_STEP_FINISHED = 'memorize_step_finished',
  MEMORIZE_VERSE_MEMORIZED = 'memorize_verse_memorized',
  MEMORIZE_REFRESH_FINISHED = 'memorize_refresh_finished',
}

// ============================================================================
// Event Property Interfaces
// ============================================================================

/**
 * Bible Reading Event Properties
 */
export interface ChapterViewedProperties {
  bookId: number;
  chapterNumber: number;
  bibleVersion: string;
}

export interface ViewModeSwitchedProperties {
  mode: 'bible' | 'explanations';
}

export interface ExplanationTabChangedProperties {
  tab: 'summary' | 'byline' | 'detailed' | 'study' | 'visuals';
}

/**
 * Bookmark Event Properties
 */
export interface BookmarkAddedProperties {
  bookId: number;
  chapterNumber: number;
}

export interface BookmarkRemovedProperties {
  bookId: number;
  chapterNumber: number;
}

/**
 * Highlight Event Properties
 */
export interface HighlightCreatedProperties {
  bookId: number;
  chapterNumber: number;
  color: string;
}

export interface HighlightEditedProperties {
  highlightId: number;
  color: string;
}

export interface HighlightDeletedProperties {
  highlightId: number;
}

/**
 * Note Event Properties
 * Note: We never track note content for privacy
 */
export interface NoteCreatedProperties {
  bookId: number;
  chapterNumber: number;
}

export interface NoteEditedProperties {
  noteId: string;
}

export interface NoteDeletedProperties {
  noteId: string;
}

/**
 * Dictionary Event Properties
 */
export interface DictionaryLookupProperties {
  strongsNumber: string;
  language: 'greek' | 'hebrew';
}

/**
 * Auto-Highlight Setting Event Properties
 */
export interface AutoHighlightSettingChangedProperties {
  settingId: string;
  enabled: boolean;
}

/**
 * Share Event Properties
 */
export interface ChapterSharedProperties {
  bookId: number;
  chapterNumber: number;
}

export interface TopicSharedProperties {
  category: string;
  topicSlug: string;
}

/**
 * AI Explanation Event Properties
 */
/**
 * How the reader reached the verse insight.
 *
 * Required, not optional, so a new way of opening the tooltip is a type error
 * rather than a silent gap in the data. Historical volume for this event mixes
 * every source, because none of them reported one before; only data from the
 * release that introduced this field can be split.
 */
export type VersemateTooltipSource =
  /** Tapped the verse number in the Bible reader. */
  | 'verse_number'
  /** Tapped the verse's text in the Bible reader (anywhere but the number). */
  | 'verse_text'
  /** Tapped a highlight, opening the tooltip for its group. */
  | 'highlight'
  /** Followed a deep link or a jump, which scrolls to the verse and opens it. */
  | 'scroll_to_verse'
  /** Tapped a verse inside a topic. */
  | 'topic_verse'
  /** Read the explanation on a verse's Memorize page. */
  | 'memorize'
  /** Seed value only. A real open always sets one of the above, so this
   *  appearing in the data means a new path was added without one. */
  | 'unknown';

export interface VersemateTooltipOpenedProperties {
  bookId: number;
  chapterNumber: number;
  verseNumber: number;
  source: VersemateTooltipSource;
}

export interface AutoHighlightTooltipViewedProperties {
  bookId: number;
  chapterNumber: number;
}

/**
 * Authentication Event Properties
 */
export type AuthMethod = 'email' | 'google' | 'apple';

export interface SignupCompletedProperties {
  method: AuthMethod;
}

export interface LoginCompletedProperties {
  method: AuthMethod;
}

// Logout has no properties
export type LogoutProperties = Record<string, never>;

/**
 * Onboarding Event Properties
 */
export interface OnboardingStartedProperties {
  deviceType: 'phone' | 'tablet';
}

export interface OnboardingCompletedProperties {
  method: 'skipped' | 'completed' | 'login';
  finalSlideIndex: number;
}

// ============================================================================
// Time-Based Analytics Event Properties (Phase 2-3)
// ============================================================================

export interface RatingPromptRequestedProperties {
  trigger: 'finished_chapter' | 'fifth_reading_day';
  app_version: string;
  platform: 'ios' | 'android';
}

export interface ChapterReadingDurationProperties {
  /** Total reading time in seconds */
  duration_seconds: number;
  /** Book ID (1-66) */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Bible version (e.g., 'NASB1995') */
  bibleVersion: string;
}

/**
 * View Mode Duration Event Properties
 * Fired when user switches view mode or exits chapter
 */
export interface ViewModeDurationProperties {
  /** View mode that was active ('bible' | 'explanations') */
  viewMode: 'bible' | 'explanations';
  /** Time spent in this mode in seconds */
  duration_seconds: number;
  /** Book ID (1-66) */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Bible version (e.g., 'NASB1995') */
  bibleVersion: string;
}

/**
 * Tooltip Reading Duration Event Properties
 * Fired when tooltip closes (with 3-second minimum threshold)
 */
export interface TooltipReadingDurationProperties {
  /** Time tooltip was open in seconds */
  duration_seconds: number;
  /** Book ID */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Verse number */
  verseNumber: number;
}

/**
 * Chapter Scroll Depth Event Properties
 * Fired on chapter exit with maximum scroll depth reached
 */
export interface ChapterScrollDepthProperties {
  /** Maximum scroll depth as percentage (0-100) */
  maxScrollDepthPercent: number;
  /** Book ID */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Bible version (e.g., 'NASB1995') */
  bibleVersion: string;
}

// ============================================================================
// Explanation audio event properties (feat-explanation-audio)
// ============================================================================
export interface AudioPlaybackStartedProperties {
  explanationId: number;
  explanationType: string;
  bookId: number;
  chapterNumber: number;
  voice: string;
  languageCode: string;
  isResume: boolean;
  resumePositionSeconds?: number;
  ttsProvider: string;
}

export interface AudioPlaybackPausedProperties {
  explanationId: number;
  positionSeconds: number;
  durationSeconds: number;
  reason: 'user' | 'background' | 'navigation';
}

export interface AudioPlaybackCompletedProperties {
  explanationId: number;
  durationSeconds: number;
  completedBy: 'natural' | 'skipped';
}

export interface AudioPlaybackSeekProperties {
  explanationId: number;
  fromSeconds: number;
  toSeconds: number;
  direction: 'forward' | 'backward';
}

export interface AudioSpeedChangedProperties {
  explanationId: number;
  fromSpeed: number;
  toSpeed: number;
}

// ============================================================================
// Force Upgrade Event Properties (VER-177)
// ============================================================================

export interface VersionPolicyFetchedProperties {
  result: 'success' | 'error';
  currentVersion: string;
  minVersion: string;
}

export interface UpgradePromptShownProperties {
  currentVersion: string;
  minVersion: string;
}

export interface UpgradePromptCtaTappedProperties {
  platform: 'ios' | 'android';
}

export interface UpgradePromptDismissedProperties {
  currentVersion: string;
  minVersion: string;
}

// ============================================================================
// Event Properties Type Map
// ============================================================================

// Verse-of-the-Day Widget Events (GH-265)
export interface WidgetTappedProperties {
  bookId: number;
  chapterNumber: number;
  verseStart?: number;
  verseEnd?: number;
  source: string;
}

export interface WidgetOpenedVerseDetailProperties {
  bookId: number;
  chapterNumber: number;
  verseNumber: number;
  source: string;
}

export interface WidgetInstalledProperties {
  platform: 'ios' | 'android';
}

// Push Notification Events (GH-281)
export interface NotificationTappedProperties {
  bookId: number;
  chapterNumber: number;
  verseStart?: number;
  verseEnd?: number;
  type: string;
}

export type NotificationEnabledProperties = Record<string, never>;
export type NotificationDisabledProperties = Record<string, never>;
export type NotificationPermissionDeniedProperties = Record<string, never>;

/**
 * Bible search events carry counts only, never the search text: whether raw
 * queries may be recorded is still an open question for the team.
 */
export interface BibleSearchProperties {
  version: string;
  word_count: number;
  exact_count: number;
  words_count: number;
  /** 'offline' when the on-device index answered. */
  source: 'online' | 'offline';
}
export interface BibleSearchResultClickProperties {
  match: 'exact' | 'words';
  position: number;
}
export interface BibleSearchGoToProperties {
  kind: 'verse' | 'chapter';
}

export interface ReadingPlanViewedProperties {
  slug: string;
  source: 'catalog' | 'search' | 'my_plans' | 'completed';
}
export interface ReadingPlanStartedProperties {
  slug: string;
  duration: number;
}
export interface ReadingPlanSegmentCompletedProperties {
  slug: string;
  day: number;
  position: number;
  how: 'read' | 'checkbox';
}
export interface ReadingPlanDayCompletedProperties {
  slug: string;
  day: number;
  late: boolean;
  ahead: boolean;
}
export interface ReadingPlanCompletedProperties {
  slug: string;
}
export interface ReadingPlanStoppedProperties {
  slug: string;
  day: number;
}
export interface ReadingPlanCaughtUpProperties {
  slug: string;
  missed_days: number;
}
export interface ReadingPlanReminderSetProperties {
  slug: string;
  enabled: boolean;
}
export type ReadingPlanReminderPermissionDeniedProperties = Record<string, never>;
export interface ReadingPlanReminderOpenedProperties {
  slug: string;
}

export interface PlanGroupStartedProperties {
  slug: string;
  from: 'new_plan' | 'running_plan';
}
export interface PlanInvitationSentProperties {
  slug: string;
  /** Android never says whether something was sent, so there the share sheet counts when it opens */
  how: 'share_sheet' | 'copied';
}
export interface PlanInvitationOpenedProperties {
  slug: string;
  /** The invitation page of the site sends the same event as 'page' */
  where: 'app';
}
export interface PlanGroupJoinedProperties {
  slug: string;
  /** The account was created in the 24 hours before */
  new_account: boolean;
}
export interface PlanGroupLeftProperties {
  slug: string;
  how: 'left' | 'stopped';
}

export interface MemorizeVerseAddedProperties {
  from: 'reader' | 'verse_of_the_day' | 'top_100' | 'bible_search';
  version: string;
}
export interface MemorizeStepStartedProperties {
  step: number;
  method: string;
}
export interface MemorizeStepFinishedProperties {
  step: number;
  method: string;
  passed: boolean;
  /** Share of the step got right, 0 to 100 */
  score: number;
}
export type MemorizeVerseMemorizedProperties = Record<string, never>;
export interface MemorizeRefreshFinishedProperties {
  recalled: boolean;
  stage: number;
}

/**
 * Maps each AnalyticsEvent to its corresponding properties type
 * Enables type-safe tracking calls
 */
export interface EventProperties {
  [AnalyticsEvent.CHAPTER_VIEWED]: ChapterViewedProperties;
  [AnalyticsEvent.VIEW_MODE_SWITCHED]: ViewModeSwitchedProperties;
  [AnalyticsEvent.EXPLANATION_TAB_CHANGED]: ExplanationTabChangedProperties;
  [AnalyticsEvent.BOOKMARK_ADDED]: BookmarkAddedProperties;
  [AnalyticsEvent.BOOKMARK_REMOVED]: BookmarkRemovedProperties;
  [AnalyticsEvent.HIGHLIGHT_CREATED]: HighlightCreatedProperties;
  [AnalyticsEvent.HIGHLIGHT_EDITED]: HighlightEditedProperties;
  [AnalyticsEvent.HIGHLIGHT_DELETED]: HighlightDeletedProperties;
  [AnalyticsEvent.NOTE_CREATED]: NoteCreatedProperties;
  [AnalyticsEvent.NOTE_EDITED]: NoteEditedProperties;
  [AnalyticsEvent.NOTE_DELETED]: NoteDeletedProperties;
  [AnalyticsEvent.DICTIONARY_LOOKUP]: DictionaryLookupProperties;
  [AnalyticsEvent.AUTO_HIGHLIGHT_SETTING_CHANGED]: AutoHighlightSettingChangedProperties;
  [AnalyticsEvent.CHAPTER_SHARED]: ChapterSharedProperties;
  [AnalyticsEvent.TOPIC_SHARED]: TopicSharedProperties;
  [AnalyticsEvent.VERSEMATE_TOOLTIP_OPENED]: VersemateTooltipOpenedProperties;
  [AnalyticsEvent.AUTO_HIGHLIGHT_TOOLTIP_VIEWED]: AutoHighlightTooltipViewedProperties;
  [AnalyticsEvent.SIGNUP_COMPLETED]: SignupCompletedProperties;
  [AnalyticsEvent.LOGIN_COMPLETED]: LoginCompletedProperties;
  [AnalyticsEvent.LOGOUT]: LogoutProperties;
  [AnalyticsEvent.ONBOARDING_STARTED]: OnboardingStartedProperties;
  [AnalyticsEvent.ONBOARDING_COMPLETED]: OnboardingCompletedProperties;
  // Time-Based Analytics Events
  [AnalyticsEvent.CHAPTER_READING_DURATION]: ChapterReadingDurationProperties;
  [AnalyticsEvent.RATING_PROMPT_REQUESTED]: RatingPromptRequestedProperties;
  [AnalyticsEvent.VIEW_MODE_DURATION]: ViewModeDurationProperties;
  [AnalyticsEvent.TOOLTIP_READING_DURATION]: TooltipReadingDurationProperties;
  [AnalyticsEvent.CHAPTER_SCROLL_DEPTH]: ChapterScrollDepthProperties;
  // Explanation Audio Events (feat-explanation-audio)
  [AnalyticsEvent.AUDIO_PLAYBACK_STARTED]: AudioPlaybackStartedProperties;
  [AnalyticsEvent.AUDIO_PLAYBACK_PAUSED]: AudioPlaybackPausedProperties;
  [AnalyticsEvent.AUDIO_PLAYBACK_COMPLETED]: AudioPlaybackCompletedProperties;
  [AnalyticsEvent.AUDIO_PLAYBACK_SEEK]: AudioPlaybackSeekProperties;
  [AnalyticsEvent.AUDIO_SPEED_CHANGED]: AudioSpeedChangedProperties;
  // Force Upgrade Events (VER-177)
  [AnalyticsEvent.VERSION_POLICY_FETCHED]: VersionPolicyFetchedProperties;
  [AnalyticsEvent.UPGRADE_PROMPT_SHOWN]: UpgradePromptShownProperties;
  [AnalyticsEvent.UPGRADE_PROMPT_CTA_TAPPED]: UpgradePromptCtaTappedProperties;
  [AnalyticsEvent.UPGRADE_PROMPT_DISMISSED]: UpgradePromptDismissedProperties;
  // Verse-of-the-Day Widget Events (GH-265)
  [AnalyticsEvent.WIDGET_TAPPED]: WidgetTappedProperties;
  [AnalyticsEvent.WIDGET_OPENED_VERSE_DETAIL]: WidgetOpenedVerseDetailProperties;
  [AnalyticsEvent.WIDGET_INSTALLED]: WidgetInstalledProperties;
  // Push Notification Events (GH-281)
  [AnalyticsEvent.NOTIFICATION_TAPPED]: NotificationTappedProperties;
  [AnalyticsEvent.NOTIFICATION_ENABLED]: NotificationEnabledProperties;
  [AnalyticsEvent.NOTIFICATION_DISABLED]: NotificationDisabledProperties;
  [AnalyticsEvent.NOTIFICATION_PERMISSION_DENIED]: NotificationPermissionDeniedProperties;
  // Bible search
  [AnalyticsEvent.BIBLE_SEARCH]: BibleSearchProperties;
  [AnalyticsEvent.BIBLE_SEARCH_NO_RESULTS]: BibleSearchProperties;
  [AnalyticsEvent.BIBLE_SEARCH_RESULT_CLICK]: BibleSearchResultClickProperties;
  [AnalyticsEvent.BIBLE_SEARCH_GO_TO]: BibleSearchGoToProperties;
  [AnalyticsEvent.READING_PLAN_VIEWED]: ReadingPlanViewedProperties;
  [AnalyticsEvent.READING_PLAN_STARTED]: ReadingPlanStartedProperties;
  [AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED]: ReadingPlanSegmentCompletedProperties;
  [AnalyticsEvent.READING_PLAN_DAY_COMPLETED]: ReadingPlanDayCompletedProperties;
  [AnalyticsEvent.READING_PLAN_COMPLETED]: ReadingPlanCompletedProperties;
  [AnalyticsEvent.READING_PLAN_STOPPED]: ReadingPlanStoppedProperties;
  [AnalyticsEvent.READING_PLAN_CAUGHT_UP]: ReadingPlanCaughtUpProperties;
  [AnalyticsEvent.READING_PLAN_REMINDER_SET]: ReadingPlanReminderSetProperties;
  [AnalyticsEvent.READING_PLAN_REMINDER_PERMISSION_DENIED]: ReadingPlanReminderPermissionDeniedProperties;
  [AnalyticsEvent.READING_PLAN_REMINDER_OPENED]: ReadingPlanReminderOpenedProperties;
  [AnalyticsEvent.PLAN_GROUP_STARTED]: PlanGroupStartedProperties;
  [AnalyticsEvent.PLAN_INVITATION_SENT]: PlanInvitationSentProperties;
  [AnalyticsEvent.PLAN_INVITATION_OPENED]: PlanInvitationOpenedProperties;
  [AnalyticsEvent.PLAN_GROUP_JOINED]: PlanGroupJoinedProperties;
  [AnalyticsEvent.PLAN_GROUP_LEFT]: PlanGroupLeftProperties;
  [AnalyticsEvent.MEMORIZE_VERSE_ADDED]: MemorizeVerseAddedProperties;
  [AnalyticsEvent.MEMORIZE_STEP_STARTED]: MemorizeStepStartedProperties;
  [AnalyticsEvent.MEMORIZE_STEP_FINISHED]: MemorizeStepFinishedProperties;
  [AnalyticsEvent.MEMORIZE_VERSE_MEMORIZED]: MemorizeVerseMemorizedProperties;
  [AnalyticsEvent.MEMORIZE_REFRESH_FINISHED]: MemorizeRefreshFinishedProperties;
}

// ============================================================================
// User Properties
// ============================================================================

/**
 * User properties for PostHog identify calls
 * These are person properties that persist across sessions
 */
export interface UserProperties {
  /** User's preferred Bible version (e.g., 'NASB1995', 'KJV') */
  preferred_bible_version?: string;
  /** User's theme preference ('light' | 'dark' | 'system') */
  theme_preference?: string;
  /** User's language setting from device locale */
  language_setting?: string;
  /** User's country from device locale (e.g., 'US', 'BR') */
  country?: string;
  /** Authentication method used ('email' | 'google' | 'apple') */
  account_type?: AuthMethod;
  /** Whether user is registered (false for anonymous, true for logged in) */
  is_registered?: boolean;
  /** Email address (already captured by PostHog identify) */
  email?: string;
  /** First name */
  firstName?: string;
  /** Last name */
  lastName?: string;

  // ============================================================================
  // Time-Based User Properties (Phase 1)
  // ============================================================================

  /**
   * Timestamp of user's last login (ISO 8601 format)
   * Set on login(), loginWithSSO() - NOT on restoreSession()
   * @example '2025-12-15T10:30:00.000Z'
   */
  last_login_at?: string;

  /**
   * Timestamp of when user was first seen (ISO 8601 format)
   * Set using $set_once on first app launch - never overwritten
   * @example '2025-12-01T00:00:00.000Z'
   */
  first_seen_at?: string;

  /**
   * Timestamp of when user was last seen (ISO 8601 format)
   * Updated on every app session
   * @example '2025-12-15T10:30:00.000Z'
   */
  last_seen_at?: string;

  // ============================================================================
  // Streak Tracking User Properties (Phase 3)
  // ============================================================================

  /**
   * Number of consecutive days the user has opened the app
   * Increments when app opened on consecutive day, resets to 1 if gap
   */
  current_streak?: number;

  /**
   * Date of last app activity (YYYY-MM-DD format)
   * Used to calculate streak continuity
   * @example '2025-12-15'
   */
  last_active_date?: string;
}

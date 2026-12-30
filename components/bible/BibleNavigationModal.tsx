/**
 * BibleNavigationModal Component
 *
 * A bottom sheet modal for navigating Bible books and chapters.
 * Features testament tabs, book list with recent books, chapter grid,
 * filter/search, and swipe-to-dismiss gesture.
 *
 * Features:
 * - iOS-style bottom sheet (80% screen height, rounded top corners)
 * - Testament tabs (Old Testament / New Testament)
 * - Recent books displayed at top (max 5, clock icon)
 * - Filter/search for books (case-insensitive)
 * - Chapter grid (5-column layout)
 * - Current chapter highlighted with gold background
 * - Swipe-to-dismiss gesture (translationY > 100px)
 * - Spring animation on open, ease-in on close
 *
 * @see Spec lines 238-250, 610-698 (Modal specifications)
 */

import { type BibleReference, ReferenceParser } from '@versemate/bible-search';
import {
  type AlignedToken,
  entryForBook,
  type LexEntry,
  loadStrongsIndex,
} from '@versemate/lexicon';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HostInstance } from 'react-native';
import {
  FlatList,
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
  type GestureStateChangeEvent,
  type GestureUpdateEvent,
  type PanGestureHandlerEventPayload,
} from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  Layout,
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JesusNavTab } from '@/components/bible/JesusNavTab';
import { LexiconPopover } from '@/components/bible/LexiconPopover';
import { WordDefinitionTooltip } from '@/components/bible/WordDefinitionTooltip';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { Icon } from '@/components/ui/Icon';
import { SearchField } from '@/components/ui/SearchField';
import { SwitcherLabel, stretchTo } from '@/components/ui/SwitcherSlide';
import { Tappable } from '@/components/ui/Tappable';
import { bibleVersions } from '@/constants/bible-versions';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useRecentBooks } from '@/hooks/bible/use-recent-books';
import { useVerseSearch } from '@/hooks/bible/use-verse-search';
import { useCachedTopics } from '@/hooks/topics/use-cached-topics';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { isEnglishVersion } from '@/hooks/use-chapter-alignment';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { analytics } from '@/lib/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import type { OriginalWord, VerseSearchResult } from '@/lib/bible-search/types';
import { jesusDrawerReturn } from '@/lib/jesus/drawer-return';
import { canonicalStrongs } from '@/lib/lexicon/lemma-card';
import * as Dictionary from '@/modules/dictionary';
import { lookupWord } from '@/services/dictionary-service';
import { useBibleTestaments } from '@/src/api';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  getModalSpecs,
  iconSizes,
  iconSpecs,
  labelWeightOf,
  lineHeights,
  pillSpecs,
  radii,
  shapeSpecs,
  spacing,
  springConfig,
  type ThemeMode,
  typography,
} from '@/theme/tokens';
import type { BookMetadata, Testament } from '@/types/bible';
import { getTestamentFromBookId, MAX_RECENT_BOOKS } from '@/types/bible';
import type { TopicCategory } from '@/types/topics';
import { splitBookScope } from '@/utils/bible/bookScope';

const SHEET_TOPIC_CATEGORIES: TopicCategory[] = ['EVENT', 'PROPHECY', 'THEME'];

/**
 * The switcher track's inset is also the gap between two tabs, which is the
 * distance the sliding indicator adds to a tab's width for each step.
 */
const SWITCHER_GAP = pillSpecs.switcher.inset;

/** A tab is 36 tall inside the 44 track; the slop gives it the full track height to tap. */
const SWITCHER_HIT_SLOP = { top: pillSpecs.switcher.inset, bottom: pillSpecs.switcher.inset };

/** The back arrow beside the search field in search mode: a square as tall as the field. */
const SEARCH_BACK_SIZE = pillSpecs.search.height;

/**
 * Below this window height the drawer fills the screen instead of 80% of it: iPhone Duo folded
 * (678pt) and open (669pt), iPhone SE (667pt). The next phone up is 812pt tall.
 */
const SHORT_SCREEN_MAX_HEIGHT = 720;

/** A chapter number tile on a tablet is never narrower than this; the grid widens it to fill the row */
const CHAPTER_TILE_MIN_WIDTH = 75;

interface BibleNavigationModalProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Current book ID (for highlighting) */
  currentBookId: number;
  /** Current chapter number (for highlighting) */
  currentChapter: number;
  /** Callback when modal should close */
  onClose: () => void;
  /** Callback when user selects a chapter */
  onSelectChapter: (bookId: number, chapter: number) => void;
  /** Callback when user selects a topic */
  onSelectTopic?: (topicId: string, category: TopicCategory) => void;
  /**
   * Callback when the user picks a verse (a search result or a typed
   * reference like "John 3:16"). The reader opens the chapter there, scrolls
   * to the verse and marks it in yellow (`mark`) instead of opening Verse
   * Insight, for references and verse results alike (web #324, mobile #399).
   * Without it the sheet pushes the reader route with `?verse=` (`&mark=1`).
   */
  onSelectVerse?: (
    bookId: number,
    chapter: number,
    verse: number,
    endVerse?: number,
    options?: { mark?: boolean }
  ) => void;
  /** Initial tab to open (defaults to testament of currentBookId) */
  initialTab?: 'OT' | 'NT' | 'JESUS' | 'TOPICS';
  /** Initial topic category to open when initialTab is TOPICS (defaults to EVENT) */
  initialTopicCategory?: TopicCategory;
  /** Whether to use the native Modal component (default: true) */
  useModalComponent?: boolean;
  /** Only the Old and New Testament tabs: for picking a verse (Memorize), not for going somewhere */
  bibleOnly?: boolean;
  /** Optional shared value for vertical translation (for external gesture control) */
  customTranslateY?: SharedValue<number>;
}

type BookListItem = BookMetadata & { _listKey: string };

/** Rows of the Bible tabs' search results, besides the book rows. */
type SearchRow =
  | { kind: 'goto'; _listKey: string; ref: BibleReference }
  | {
      kind: 'verse';
      _listKey: string;
      result: VerseSearchResult;
      index: number;
      /** "Exact phrase" / "All words" above the first row of each group. */
      groupLabel: string | null;
    }
  | { kind: 'status'; _listKey: string; text: string }
  | { kind: 'more'; _listKey: string };

type ListRow = BookListItem | SearchRow;

interface BookListSection {
  key: string;
  title: string;
  section: 'RECENTS' | 'ALL_BOOKS' | 'GOTO' | 'VERSES';
  data: ListRow[];
}

const isSearchRow = (row: ListRow): row is SearchRow => 'kind' in row;

/**
 * BibleNavigationModal - Bottom sheet for book/chapter selection
 */
const DICTIONARY_CHECK_DELAY_MS = 250;

/** Whether the Definition sheet would find anything: the bundled dictionaries, then Android's own. */
async function definedInDictionaries(word: string): Promise<boolean> {
  try {
    const result = await lookupWord(word);
    if (result.source !== 'none') return true;
    if (Platform.OS !== 'android' || !Dictionary.isNativeDictionaryAvailable()) return false;
    return await Dictionary.hasDefinition(word);
  } catch {
    return false;
  }
}

function BibleNavigationModalComponent({
  visible,
  currentBookId,
  currentChapter,
  onClose,
  onSelectChapter,
  onSelectTopic,
  onSelectVerse,
  bibleOnly = false,
  initialTab,
  initialTopicCategory,
  useModalComponent = true,
  customTranslateY,
}: BibleNavigationModalProps) {
  const { colors, mode } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const modalSideInsets = useModalSideInsets();
  const { useSplitView, isTablet } = useDeviceInfo();
  const modalSpecs = useMemo(() => getModalSpecs(mode), [mode]); // Define modalSpecs here
  // On a short screen the drawer runs to the bottom edge: at 80% the strip of dimmed reader left
  // under it read as a black bar (Andy, iPhone Duo, 2026-12-29). Its handle still closes it.
  const { height: windowHeight } = useWindowDimensions();
  const reachesBottom = !useSplitView && windowHeight < SHORT_SCREEN_MAX_HEIGHT;
  const styles = useMemo(
    () =>
      createStyles(colors, mode, insets.top, modalSpecs, useSplitView, isTablet, {
        reachesBottom,
        bottomInset: insets.bottom,
      }),
    [colors, mode, insets.top, insets.bottom, modalSpecs, useSplitView, isTablet, reachesBottom]
  );

  // State for tab type: 'OT', 'NT', or 'TOPICS'
  type TabType = Testament | 'JESUS' | 'TOPICS';
  // The indicator slides between four stops now. Deriving its index from this
  // order — rather than a chain of ternaries — is what keeps the pill under the
  // right tab when one is added; the previous chain silently parked anything
  // that was not OT or NT on the third stop.
  const TAB_ORDER: TabType[] = bibleOnly ? ['OT', 'NT'] : ['OT', 'NT', 'JESUS', 'TOPICS'];
  // Four tabs do not fit "Old Testament" / "New Testament" on a narrow phone —
  // they shrank to fit while "Jesus" and "Topics" stayed full size, so the row
  // read as uneven and the long ones were barely legible. Web abbreviates below
  // the same 420px for the same reason. The test ids stay constant either way.
  // 'Old Testament' / 'New Testament' cannot share a row with 'Jesus' and
  // 'Topics' on a phone. The previous attempt let iOS shrink them to fit, which
  // is what produced a row of four tabs at two different sizes — the long two
  // scaled down to ~0.8 while the short two stayed full size, so the testaments
  // read as subordinate and, per the tester, "turned really small". Short labels
  // at ONE size is the fix; adjustsFontSizeToFit is gone for the same reason.
  const { t } = useTranslation();
  const otLabel = t('navigation.old', 'Old');
  const ntLabel = t('navigation.new', 'New');
  const [selectedTab, setSelectedTab] = useState<TabType>(getTestamentFromBookId(currentBookId));

  // Bible navigation state
  const [selectedTestament, setSelectedTestament] = useState<Testament>(
    getTestamentFromBookId(currentBookId)
  );
  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [selectedSection, setSelectedSection] = useState<'RECENTS' | 'ALL_BOOKS' | null>(null);
  const [filterText, setFilterText] = useState('');
  // The word looked up from the search (the Definition chip); kept after closing for the exit animation
  const [definitionWord, setDefinitionWord] = useState('');
  const [definitionOpen, setDefinitionOpen] = useState(false);
  // A Greek or Hebrew word the search names opens the reader's lexicon card instead
  const [lexicon, setLexicon] = useState<{
    entry: LexEntry;
    token: AlignedToken;
    opening: number;
  } | null>(null);
  const [lexiconOpen, setLexiconOpen] = useState(false);

  // Search mode: tapping the search field folds the title and the tabs away
  // so the field sits at the top, with an arrow beside it to come back. It
  // holds while the keyboard comes and goes; only that arrow (or closing the
  // sheet) leaves it. Same behavior as web on touch screens.
  const [searchMode, setSearchMode] = useState(false);
  const reduceMotion = useReducedMotion();
  const foldProgress = useSharedValue(0);
  const [chromeHeight, setChromeHeight] = useState(0);
  useEffect(() => {
    foldProgress.value = withTiming(searchMode ? 1 : 0, { duration: reduceMotion ? 0 : 220 });
  }, [searchMode, reduceMotion, foldProgress]);

  // Topics navigation state
  const [selectedTopicCategory, setSelectedTopicCategory] = useState<TopicCategory>('EVENT');
  const [topicFilterText, setTopicFilterText] = useState('');

  // Animation state for sliding indicators
  const singleMeasuredTabWidth = useSharedValue(0);
  const singleMeasuredCategoryTabWidth = useSharedValue(0);
  // Each pill's two edges, as tab positions: it stretches towards the tapped tab and its back edge
  // springs after it, the same motion as every other switcher (see SwitcherSlide)
  const mainPillLeft = useSharedValue(TAB_ORDER.indexOf(selectedTab));
  const mainPillRight = useSharedValue(TAB_ORDER.indexOf(selectedTab));
  const categoryPillLeft = useSharedValue(0);
  const categoryPillRight = useSharedValue(0);

  // Track if modal is effectively open (visible prop OR dragging down)
  const [isOpenOrDragging, setIsOpenOrDragging] = useState(visible);

  // State to track the chapter grid container and button dimensions for dynamic calculations
  const [gridContainerWidth, setGridContainerWidth] = useState(0);
  const [buttonWidth, setButtonWidth] = useState(0);
  const [buttonHeight, setButtonHeight] = useState(0);

  // Ref for SectionList to enable programmatic scrolling
  const sectionListRef = useRef<SectionList<ListRow, BookListSection>>(null);

  // Animate main tab indicator when selectedTab changes
  useEffect(() => {
    stretchTo(mainPillLeft, mainPillRight, TAB_ORDER.indexOf(selectedTab));
  }, [selectedTab, mainPillLeft, mainPillRight]);

  // Animate category tab indicator when selectedTopicCategory changes
  useEffect(() => {
    const categoryIndex = Math.max(0, SHEET_TOPIC_CATEGORIES.indexOf(selectedTopicCategory));
    stretchTo(categoryPillLeft, categoryPillRight, categoryIndex);
  }, [selectedTopicCategory, categoryPillLeft, categoryPillRight]);

  // Where each pill is drawn: its left edge, stretched to its right edge
  const mainPillStyle = useAnimatedStyle(() => {
    const width = singleMeasuredTabWidth.value;
    const step = width + SWITCHER_GAP;
    return {
      width: Math.max(0, width + (mainPillRight.value - mainPillLeft.value) * step),
      transform: [{ translateX: mainPillLeft.value * step }],
    };
  });
  const categoryPillStyle = useAnimatedStyle(() => {
    const width = singleMeasuredCategoryTabWidth.value;
    const step = width + SWITCHER_GAP;
    return {
      width: Math.max(0, width + (categoryPillRight.value - categoryPillLeft.value) * step),
      transform: [{ translateX: categoryPillLeft.value * step }],
    };
  });
  const mainPill = { left: mainPillLeft, right: mainPillRight };
  const categoryPill = { left: categoryPillLeft, right: categoryPillRight };

  // Animation values for swipe-to-dismiss
  const localTranslateY = useSharedValue(-1000);
  const translateY = customTranslateY || localTranslateY;

  // React to shared value changes to update state for data fetching
  useAnimatedReaction(
    () => translateY.value > -900,
    (isDragging, prevIsDragging) => {
      if (isDragging !== prevIsDragging) {
        runOnJS(setIsOpenOrDragging)(isDragging || visible);
      }
    },
    [visible]
  );

  // Fetch books and recent books - when modal is visible or being dragged
  const shouldFetchData = visible || isOpenOrDragging;
  const { data: allBooks = [] } = useBibleTestaments(undefined, {
    enabled: !!shouldFetchData,
  });
  const { recentBooks } = useRecentBooks();

  // ─── Bible search (OT / NT tabs) ───────────────────────────────────────────
  // Typing on a Bible tab searches references ("John 3:16" → a Go to row),
  // book names and verse text, the same as web.
  const { bibleVersion } = useBibleVersion();
  const { isOnline } = useOfflineContext();
  // The version's own book names ("Geneza", "1. Mose"), so a reference typed
  // in the reader's language is understood too; the list keeps its names.
  const { data: versionBooks } = useBibleTestaments(
    { query: { bible_version: bibleVersion } },
    { enabled: !!shouldFetchData }
  );
  const localizedNames = useMemo(
    () => Object.fromEntries((versionBooks ?? []).map((b) => [b.id, b.name])),
    [versionBooks]
  );
  const parser = useMemo(
    () =>
      new ReferenceParser(
        allBooks.map((b) => ({ bookId: b.id, name: b.name, chapters: b.chapterCount })),
        localizedNames
      ),
    [allBooks, localizedNames]
  );
  const isBibleTab = selectedTab === 'OT' || selectedTab === 'NT';
  const searching = isBibleTab && filterText.trim() !== '';
  const references = useMemo(
    () => (searching ? parser.parse(filterText) : []),
    [searching, parser, filterText]
  );
  // "John 3:16" is a place, not words to look for. A book on its own ("Rom",
  // "Philipians", "Job") is listed under Books instead, and may be a word too,
  // so the verse search still runs for it.
  const goToRefs = useMemo(() => references.filter((r) => r.chapter !== undefined), [references]);
  const referencedBookIds = useMemo(
    () => references.filter((r) => r.chapter === undefined).map((r) => r.bookId),
    [references]
  );
  // A book name in front of words ("Amos day of the Lord") searches the words in that book, with a
  // "Search all books" way out (web #324, same logic: utils/bible/bookScope).
  const bookScope = useMemo(
    () =>
      searching && goToRefs.length === 0 && allBooks.length > 0
        ? splitBookScope(filterText, parser, localizedNames)
        : null,
    [searching, goToRefs.length, allBooks.length, filterText, parser, localizedNames]
  );
  const [unscopedQuery, setUnscopedQuery] = useState<string | null>(null);
  const scope = bookScope && unscopedQuery !== filterText.trim() ? bookScope : null;
  /** The words the verse search looks for: the typed text, less a scoping book name. */
  const searchedText = scope ? scope.text : filterText;
  const verseSearch = useVerseSearch(
    searchedText,
    bibleVersion,
    searching && goToRefs.length === 0,
    scope?.bookId
  );

  // A word no English verse has ("agape") brings up its Greek or Hebrew word's verses by itself,
  // once for each text: choosing All again afterwards stays chosen
  const wordChosenFor = useRef('');
  useEffect(() => {
    const { totals, originalWords, filters, setFilters, isPending } = verseSearch;
    const text = searchedText.trim().toLowerCase();
    // Another text since: coming back to this one may choose its word again
    if (wordChosenFor.current && wordChosenFor.current !== text) wordChosenFor.current = '';
    if (isPending || !totals || filters.word || originalWords.length === 0) return;
    if (wordChosenFor.current === text || totals.exact + totals.words > 0) return;
    wordChosenFor.current = text;
    setFilters({ word: originalWords[0].strongs });
  }, [verseSearch, searchedText]);

  // Definition is offered for an English word only when a dictionary has it
  const [dictionaryHit, setDictionaryHit] = useState<{ word: string; found: boolean } | null>(null);
  const searchedWordForDictionary = searchedText.trim();
  useEffect(() => {
    const word = searchedWordForDictionary;
    if (!word || !/^\p{L}[\p{L}\p{M}'’-]{1,}$/u.test(word)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      definedInDictionaries(word).then((found) => {
        if (!cancelled) setDictionaryHit({ word, found });
      });
    }, DICTIONARY_CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchedWordForDictionary]);

  const lexiconApiLang = isEnglishVersion(bibleVersion)
    ? undefined
    : bibleVersions.find((v) => v.key === bibleVersion)?.language;

  // The bundled lexicon takes a moment to load the first time: start before Definition is tapped
  const offersOriginalWord = verseSearch.originalWords.length > 0;
  useEffect(() => {
    if (offersOriginalWord && !lexiconApiLang) loadStrongsIndex().catch(() => {});
  }, [offersOriginalWord, lexiconApiLang]);

  const openLexicon = (word: OriginalWord, surface: string) => {
    const stub: LexEntry = {
      lemma: word.lemma,
      translit: word.translit ?? word.lemma,
      strongs: word.strongs,
      pos: '',
      basicGloss: word.gloss ?? '',
    };
    setLexicon((current) => ({
      entry: stub,
      token: { surface, lemma: word.strongs } as AlignedToken,
      opening: (current?.opening ?? 0) + 1,
    }));
    setLexiconOpen(true);
    if (lexiconApiLang) return;
    const key = canonicalStrongs(word.strongs);
    if (!key) return;
    loadStrongsIndex()
      .then((index) => {
        const full = index[key];
        if (!full) return;
        setLexicon((current) =>
          current && canonicalStrongs(current.entry.strongs) === key
            ? { ...current, entry: { ...entryForBook(full, 0), strongs: current.entry.strongs } }
            : current
        );
      })
      .catch(() => {});
  };

  // Fetch topics data - always enabled for instant cache access
  const hasSearchText = topicFilterText.trim().length > 0;

  // Always fetch all categories using cached hook for instant access
  // Cache is loaded immediately, API updates happen in background
  const { topics: eventTopics, isInitialLoad: isEventsInitialLoad } = useCachedTopics('EVENT');
  const { topics: prophecyTopics, isInitialLoad: isPropheciesInitialLoad } =
    useCachedTopics('PROPHECY');
  const { topics: themeTopics, isInitialLoad: isThemesInitialLoad } = useCachedTopics('THEME');

  // Only show loading state if ALL categories are doing initial load (empty cache)
  const isTopicsLoading = isEventsInitialLoad && isPropheciesInitialLoad && isThemesInitialLoad;

  // Get current category topics or all topics when searching
  const currentTopics = useMemo(() => {
    if (hasSearchText) {
      // When searching, combine all categories
      return [...eventTopics, ...prophecyTopics, ...themeTopics];
    }
    // No search - return only selected category
    if (selectedTopicCategory === 'EVENT') return eventTopics;
    if (selectedTopicCategory === 'PROPHECY') return prophecyTopics;
    if (selectedTopicCategory === 'THEME') return themeTopics;
    return [];
  }, [eventTopics, prophecyTopics, themeTopics, selectedTopicCategory, hasSearchText]);

  const backdropOpacity = useDerivedValue(() => {
    'worklet';
    return interpolate(translateY.value, [-1000, 0], [0, 1], Extrapolation.CLAMP);
  });
  const [internalVisible, setInternalVisible] = useState(visible);

  // Handle closing with animation
  const handleClose = useCallback(() => {
    translateY.value = withTiming(-1000, { duration: 250 }, (finished) => {
      if (finished) {
        runOnJS(onClose)();
      }
    });
  }, [onClose, translateY]);

  // Gesture for handling scroll events within the lists
  const scrollGesture = Gesture.Native();

  // Tap gesture for backdrop to close modal
  const backdropTapGesture = Gesture.Tap().onEnd(() => {
    runOnJS(handleClose)();
  });

  // Reset state when modal becomes visible and animate from top (simple slide, no spring)
  useEffect(() => {
    if (visible) {
      setInternalVisible(true);
      // Use initialTab if provided, otherwise default to testament from currentBookId
      const defaultTab: TabType = jesusDrawerReturn.takeTab()
        ? 'JESUS'
        : initialTab || getTestamentFromBookId(currentBookId);
      setSelectedTab(defaultTab);

      // Only set testament for a testament tab. JESUS and TOPICS are not
      // testaments, and `selectedTestament` is typed as one — passing either
      // through is what the type error caught.
      if (defaultTab !== 'TOPICS' && defaultTab !== 'JESUS') {
        setSelectedTestament(defaultTab);
      } else {
        // When opening TOPICS tab, set testament based on currentBookId for potential switching
        setSelectedTestament(getTestamentFromBookId(currentBookId));
        // Set the initial topic category if provided
        if (initialTopicCategory) {
          setSelectedTopicCategory(
            SHEET_TOPIC_CATEGORIES.includes(initialTopicCategory) ? initialTopicCategory : 'EVENT'
          );
        }
      }

      setSelectedBookId(null); // Start with book list, not chapter grid
      setSelectedSection(null);
      setFilterText('');
      setTopicFilterText('');
      setSearchMode(false);
      foldProgress.value = 0;
      translateY.value = withTiming(0, { duration: 300 });
    } else if (!customTranslateY) {
      // If visible prop becomes false (e.g. parent closed it), animate out
      translateY.value = withTiming(-1000, { duration: 250 }, (finished) => {
        if (finished) {
          runOnJS(setInternalVisible)(false);
        }
      });
    }
  }, [
    visible,
    currentBookId,
    initialTab,
    initialTopicCategory,
    translateY,
    customTranslateY,
    foldProgress,
  ]);

  // Filter books by testament and filter text
  const filteredBooks = useMemo(() => {
    // If there's a filter text, search across all books
    if (filterText.trim()) {
      const searchLower = filterText.toLowerCase();
      return allBooks.filter(
        (book) =>
          book.name.toLowerCase().includes(searchLower) || referencedBookIds.includes(book.id)
      );
    }
    // Otherwise, return books from the selected testament
    return allBooks.filter((book) => book.testament === selectedTestament);
  }, [allBooks, selectedTestament, filterText, referencedBookIds]);

  // Filter topics by search text with smart sorting
  const filteredTopics = useMemo(() => {
    const searchLower = topicFilterText.trim().toLowerCase();

    // If no search text, return all topics from current category
    if (!searchLower) {
      return currentTopics;
    }

    // Filter topics that match search term
    const matches = currentTopics.filter(
      (topic) =>
        topic.name.toLowerCase().includes(searchLower) ||
        (typeof topic.description === 'string' &&
          topic.description.toLowerCase().includes(searchLower))
    );

    // Sort matches by relevance:
    // 1. Exact match on name (highest priority)
    // 2. Starts with search term in name (prefix match)
    // 3. Contains search term in name
    // 4. Contains search term in description (lowest priority)
    return matches.sort((a, b) => {
      const aNameLower = a.name.toLowerCase();
      const bNameLower = b.name.toLowerCase();

      // Exact match on name
      const aExact = aNameLower === searchLower ? 1 : 0;
      const bExact = bNameLower === searchLower ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;

      // Starts with search term (prefix match)
      const aStartsWith = aNameLower.startsWith(searchLower) ? 1 : 0;
      const bStartsWith = bNameLower.startsWith(searchLower) ? 1 : 0;
      if (aStartsWith !== bStartsWith) return bStartsWith - aStartsWith;

      // Contains in name
      const aInName = aNameLower.includes(searchLower) ? 1 : 0;
      const bInName = bNameLower.includes(searchLower) ? 1 : 0;
      if (aInName !== bInName) return bInName - aInName;

      // Both match in description or alphabetical fallback
      return aNameLower.localeCompare(bNameLower);
    });
  }, [currentTopics, topicFilterText]);

  // Recent books across all testaments — current book always at position 0
  const recentBooksFiltered = useMemo(() => {
    // Build stored list, removing any entry that matches currentBookId (dedup)
    const stored = recentBooks
      .filter((rb) => rb.bookId !== currentBookId)
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((rb) => allBooks.find((b) => b.id === rb.bookId))
      .filter((book): book is BookMetadata => book !== undefined)
      .slice(0, MAX_RECENT_BOOKS - 1); // leave room for current book at position 0

    // Inject current book at position 0
    const currentBook = allBooks.find((b) => b.id === currentBookId);
    return currentBook ? [currentBook, ...stored] : stored;
  }, [allBooks, recentBooks, currentBookId]);

  // The verse results as list rows: group labels, a status row while there
  // is nothing to show, and Load more.
  const verseRows = useMemo((): SearchRow[] => {
    if (!verseSearch.active) return [];
    const { results } = verseSearch;
    if (results.length === 0) {
      const text = verseSearch.isPending
        ? t('search.searching', 'Searching…')
        : verseSearch.isError
          ? isOnline
            ? t('search.unavailable', 'Search is unavailable right now. Try again in a moment.')
            : t(
                'search.offlineNoDownload',
                "You're offline. Download this translation to search it without a connection."
              )
          : scope
            ? t('search.noVersesInBook', 'No verses in {{book}} match "{{query}}".', {
                book: scope.bookName,
                query: searchedText.trim(),
              })
            : t(
                'search.noVerses',
                'No verses match "{{query}}". Try fewer words or check the spelling.',
                {
                  query: searchedText.trim(),
                }
              );
      return [{ kind: 'status', _listKey: 'verse-status', text }];
    }
    // One word has no "phrase": its exact matches need no label, and the
    // stemmer's matches ("loving" → love, loved) read as other forms of it.
    const singleWord = (searchedText.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).length === 1;
    // A chosen Greek or Hebrew word's verses are all simply its verses: no group labels
    const firstWords = verseSearch.filters.word
      ? -1
      : results.findIndex((r) => r.match === 'words');
    const rows: SearchRow[] = results.map((result, index) => ({
      kind: 'verse',
      _listKey: `verse-${result.bookId}-${result.chapter}-${result.verse}`,
      result,
      index,
      groupLabel:
        index === 0 && result.match === 'exact'
          ? singleWord
            ? null
            : t('search.exactPhrase', 'Exact phrase')
          : index === firstWords
            ? singleWord
              ? t('search.otherForms', 'Other forms of the word')
              : t('search.allWords', 'All words')
            : null,
    }));
    if (verseSearch.hasMore) rows.push({ kind: 'more', _listKey: 'verse-more' });
    return rows;
  }, [verseSearch, searchedText, scope, isOnline, t]);

  // Build SectionList sections for book list
  const bookSections = useMemo((): BookListSection[] => {
    const sections: BookListSection[] = [];
    const isFiltering = !!filterText.trim();

    if (searching) {
      if (goToRefs.length > 0) {
        sections.push({
          key: 'go-to',
          title: '',
          section: 'GOTO',
          data: goToRefs.map((ref, i) => ({ kind: 'goto', _listKey: `go-to-${i}`, ref })),
        });
      }
      if (filteredBooks.length > 0) {
        sections.push({
          key: 'all-books',
          title: verseSearch.active ? t('search.books', 'BOOKS') : '',
          section: 'ALL_BOOKS',
          data: filteredBooks.map((book) => ({ ...book, _listKey: `book-${book.id}` })),
        });
      }
      if (verseSearch.active) {
        sections.push({
          key: 'verses',
          title: t('search.verses', 'VERSES'),
          section: 'VERSES',
          data: verseRows,
        });
      }
      return sections;
    }

    if (!isFiltering && recentBooksFiltered.length > 0) {
      sections.push({
        key: 'recents',
        title: 'RECENTS',
        section: 'RECENTS',
        data: recentBooksFiltered.map((book) => ({ ...book, _listKey: `recent-${book.id}` })),
      });
    }
    sections.push({
      key: 'all-books',
      title: isFiltering ? '' : 'ALL BOOKS',
      section: 'ALL_BOOKS',
      data: filteredBooks.map((book) => ({ ...book, _listKey: `book-${book.id}` })),
    });
    return sections;
  }, [
    recentBooksFiltered,
    filteredBooks,
    filterText,
    searching,
    goToRefs,
    verseSearch.active,
    verseRows,
    t,
  ]);

  // Get selected book's chapter count
  const selectedBook = allBooks.find((book) => book.id === selectedBookId);
  const chapterCount = selectedBook?.chapterCount ?? 0;

  // Handle tab switch (Testament or Topics)
  const handleTabChange = useCallback((tab: TabType) => {
    setSelectedTab(tab);
    if (tab === 'TOPICS') {
      setTopicFilterText('');
    } else if (tab === 'JESUS') {
      // Jesus shares the book filter box (its placeholder changes), so the text
      // is cleared like a testament switch — but it is not a testament, and
      // `selectedTestament` must keep whichever one the reader was last on.
      setFilterText('');
      setSelectedBookId(null);
      setSelectedSection(null);
    } else {
      setSelectedTestament(tab);
      setFilterText('');
      setSelectedBookId(null);
      setSelectedSection(null);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  // Handle topic category change
  const handleTopicCategoryChange = useCallback((category: TopicCategory) => {
    setSelectedTopicCategory(category);
    setTopicFilterText('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  // Track the last book that was expanded for scroll logic
  const lastExpandedBookRef = useRef<{
    bookId: number;
    section: 'RECENTS' | 'ALL_BOOKS';
    previousBookId: number | null;
    previousSection: 'RECENTS' | 'ALL_BOOKS' | null;
  } | null>(null);

  // Handle book selection
  const handleBookSelect = useCallback(
    (book: BookMetadata, section: 'RECENTS' | 'ALL_BOOKS' = 'ALL_BOOKS') => {
      const isExpanding = selectedBookId !== book.id || selectedSection !== section;
      const previouslySelectedBookId = selectedBookId;

      if (selectedBookId === book.id && selectedSection === section) {
        setSelectedBookId(null);
        setSelectedSection(null);
      } else {
        setSelectedBookId(book.id);
        setSelectedSection(section);
      }
      Keyboard.dismiss();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      // Store book info for scroll effect to process
      if (isExpanding) {
        lastExpandedBookRef.current = {
          bookId: book.id,
          section,
          previousBookId: previouslySelectedBookId,
          previousSection: selectedSection,
        };
      }
    },
    [selectedBookId, selectedSection]
  );

  // Auto-scroll effect - triggers when a book is expanded
  // biome-ignore lint/correctness/useExhaustiveDependencies: selectedBookId and selectedSection intentionally trigger scroll on expand
  useEffect(() => {
    if (!lastExpandedBookRef.current) return;

    const { bookId, section } = lastExpandedBookRef.current;
    const sectionIndex = bookSections.findIndex((s) => s.section === section);
    if (sectionIndex === -1) return;
    const itemIndex = bookSections[sectionIndex].data.findIndex(
      (b) => !isSearchRow(b) && b.id === bookId
    );
    if (itemIndex === -1) return;

    const scrollTimeout = setTimeout(() => {
      sectionListRef.current?.scrollToLocation({
        sectionIndex,
        itemIndex,
        animated: true,
        viewOffset: 0,
      });
      lastExpandedBookRef.current = null;
    }, 200);

    return () => clearTimeout(scrollTimeout);
  }, [selectedBookId, selectedSection, bookSections]);

  // Handle chapter selection
  const handleChapterSelect = useCallback(
    (chapter: number) => {
      if (selectedBookId) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onSelectChapter(selectedBookId, chapter);
        handleClose();
      }
    },
    [selectedBookId, onSelectChapter, handleClose]
  );

  // Handle topic selection
  const handleTopicSelect = useCallback(
    (topicId: string) => {
      if (onSelectTopic) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onSelectTopic(topicId, selectedTopicCategory);
        handleClose();
      }
    },
    [onSelectTopic, selectedTopicCategory, handleClose]
  );

  // ─── Search: picking a verse or a reference ───────────────────────────────
  const openVerse = useCallback(
    (bookId: number, chapter: number, verse: number, endVerse?: number, mark = false) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (onSelectVerse) {
        onSelectVerse(bookId, chapter, verse, endVerse, { mark });
      } else {
        router.push(
          `/bible/${bookId}/${chapter}?verse=${verse}${endVerse ? `&endVerse=${endVerse}` : ''}${mark ? '&mark=1' : ''}`
        );
      }
      handleClose();
    },
    [onSelectVerse, handleClose]
  );

  const handleVerseSelect = useCallback(
    (result: VerseSearchResult, index: number) => {
      analytics.track(AnalyticsEvent.BIBLE_SEARCH_RESULT_CLICK, {
        match: result.match,
        position: index,
      });
      // Every result lands on its verse and marks it yellow until the reader leaves the chapter,
      // the same as a typed reference, rather than opening Verse Insight (Andy, #399).
      openVerse(result.bookId, result.chapter, result.verse, undefined, true);
    },
    [openVerse]
  );

  const handleGoTo = useCallback(
    (ref: BibleReference) => {
      if (ref.chapter === undefined) return;
      analytics.track(AnalyticsEvent.BIBLE_SEARCH_GO_TO, {
        kind: ref.verseStart !== undefined ? 'verse' : 'chapter',
      });
      if (ref.verseStart !== undefined) {
        // A typed reference is a place to go: the verse is marked, no Verse Insight (web #324).
        // A range into the next chapter only marks its first verse.
        openVerse(
          ref.bookId,
          ref.chapter,
          ref.verseStart,
          ref.chapterEnd === undefined ? ref.verseEnd : undefined,
          true
        );
        return;
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onSelectChapter(ref.bookId, ref.chapter);
      handleClose();
    },
    [openVerse, onSelectChapter, handleClose]
  );

  // The keyboard's Search key: a typed reference jumps; otherwise the
  // keyboard just goes away so the results can be read.
  const handleSubmitSearch = useCallback(() => {
    if (searching && goToRefs.length > 0) handleGoTo(goToRefs[0]);
  }, [searching, goToRefs, handleGoTo]);

  const exitSearchMode = useCallback(() => {
    setSearchMode(false);
    if (selectedTab === 'TOPICS') setTopicFilterText('');
    else setFilterText('');
    Keyboard.dismiss();
  }, [selectedTab]);

  // Counts only, never the search text (the same events as web).
  const searchTotals = verseSearch.totals;
  const searchSource = verseSearch.source;
  const { testament: filterTestament, book: filterBook } = verseSearch.filters;
  // biome-ignore lint/correctness/useExhaustiveDependencies: one event per new result set, keyed on its totals
  useEffect(() => {
    if (!searchTotals || filterTestament || filterBook) return;
    const total = searchTotals.exact + searchTotals.words;
    analytics.track(
      total === 0 ? AnalyticsEvent.BIBLE_SEARCH_NO_RESULTS : AnalyticsEvent.BIBLE_SEARCH,
      {
        version: bibleVersion,
        word_count: filterText.trim().split(/\s+/).length,
        exact_count: searchTotals.exact,
        words_count: searchTotals.words,
        source: searchSource,
      }
    );
  }, [searchTotals]);

  // New text or a new filter is a new list: start it at the top.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on text / filter change only
  useEffect(() => {
    if (!searching) return;
    sectionListRef.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
  }, [filterText, filterTestament, filterBook]);

  // The sheet hangs from the top and the keyboard rises from the bottom, so
  // the end of the list can sit behind the keyboard. Pad the list by the part
  // the keyboard covers so its last rows still scroll above it. Measured on
  // screen, so a platform that already resized the window gets no padding.
  const listAreaRef = useRef<HostInstance>(null);
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e) => {
      const keyboardTop = e.endCoordinates.screenY;
      listAreaRef.current?.measureInWindow((_x, y, _width, height) => {
        setKeyboardOverlap(Math.max(0, Math.round(y + height - keyboardTop)));
      });
    });
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardOverlap(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Swipe-to-dismiss gesture
  const panGesture = Gesture.Pan()
    .onUpdate((e: GestureUpdateEvent<PanGestureHandlerEventPayload>) => {
      // Apply resistance when dragging down (positive Y)
      // For a top sheet, we want to resist moving it further down into the screen
      translateY.value = e.translationY > 0 ? e.translationY * 0.5 : e.translationY;
    })
    .onEnd((e: GestureStateChangeEvent<PanGestureHandlerEventPayload>) => {
      // Close if dragged up significantly or flicked up
      if (e.translationY < -100 || e.velocityY < -500) {
        runOnJS(handleClose)();
      } else {
        // Snap back
        translateY.value = withSpring(0, springConfig);
      }
    });

  // Backdrop pan gesture - handles swipe
  const backdropPanGesture = Gesture.Pan()
    .onUpdate((e: GestureUpdateEvent<PanGestureHandlerEventPayload>) => {
      // Same as panGesture - move the modal
      translateY.value = e.translationY > 0 ? e.translationY * 0.5 : e.translationY;
    })
    .onEnd((e: GestureStateChangeEvent<PanGestureHandlerEventPayload>) => {
      // Close if dragged up significantly or flicked up
      if (e.translationY < -100 || e.velocityY < -500) {
        runOnJS(handleClose)();
      } else {
        // Snap back
        translateY.value = withSpring(0, springConfig);
      }
    });
  const animatedModalStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  // The title and tabs fold up (to their measured height × (1 − progress)),
  // taking the gap below them along, and the back arrow grows in beside the
  // search field as the room frees up.
  const chromeFoldStyle = useAnimatedStyle(() => {
    if (chromeHeight <= 0) return {};
    return {
      height: chromeHeight * (1 - foldProgress.value),
      opacity: 1 - foldProgress.value,
      // Takes the container's gap below the chrome along (see `container.gap`)
      marginBottom: -controlSpecs.gap * foldProgress.value,
    };
  }, [chromeHeight]);
  const backArrowStyle = useAnimatedStyle(() => ({
    width: SEARCH_BACK_SIZE * foldProgress.value,
    marginRight: spacing.xs * foldProgress.value,
    opacity: foldProgress.value,
  }));

  // Render title
  const renderTitle = () => {
    return (
      <GestureDetector gesture={panGesture}>
        <View style={styles.titleContainer}>
          <Text style={styles.titleText}>Search</Text>
        </View>
      </GestureDetector>
    );
  };

  // Render main tabs (OT, NT, Topics)
  const renderMainTabs = () => (
    <View style={styles.testamentTabsContainer}>
      <View style={styles.tabsRow}>
        {/* Sliding indicator for main tabs */}
        <Animated.View style={[styles.mainTabIndicator, mainPillStyle]} />
        <Tappable
          onPress={() => handleTabChange('OT')}
          style={styles.testamentTab}
          accessibilityRole="tab"
          accessibilityState={{ selected: selectedTab === 'OT' }}
          testID="tab-old-testament"
          hitSlop={SWITCHER_HIT_SLOP}
          onLayout={(event) => {
            singleMeasuredTabWidth.value = event.nativeEvent.layout.width;
          }}
        >
          <SwitcherLabel
            slide={mainPill}
            index={TAB_ORDER.indexOf('OT')}
            activeColor={colors.onGold}
            inactiveColor={colors.textPrimary}
            style={[styles.testamentTabText, selectedTab === 'OT' && styles.testamentTabTextActive]}
            numberOfLines={1}
          >
            {otLabel}
          </SwitcherLabel>
        </Tappable>

        <Tappable
          onPress={() => handleTabChange('NT')}
          style={styles.testamentTab}
          accessibilityRole="tab"
          accessibilityState={{ selected: selectedTab === 'NT' }}
          testID="tab-new-testament"
          hitSlop={SWITCHER_HIT_SLOP}
        >
          <SwitcherLabel
            slide={mainPill}
            index={TAB_ORDER.indexOf('NT')}
            activeColor={colors.onGold}
            inactiveColor={colors.textPrimary}
            style={[styles.testamentTabText, selectedTab === 'NT' && styles.testamentTabTextActive]}
            numberOfLines={1}
          >
            {ntLabel}
          </SwitcherLabel>
        </Tappable>

        {bibleOnly ? null : (
          <>
            <Tappable
              onPress={() => handleTabChange('JESUS')}
              style={styles.testamentTab}
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedTab === 'JESUS' }}
              testID="tab-jesus"
              hitSlop={SWITCHER_HIT_SLOP}
            >
              <SwitcherLabel
                slide={mainPill}
                index={TAB_ORDER.indexOf('JESUS')}
                activeColor={colors.onGold}
                inactiveColor={colors.textPrimary}
                style={[
                  styles.testamentTabText,
                  selectedTab === 'JESUS' && styles.testamentTabTextActive,
                ]}
                numberOfLines={1}
              >
                {t('navigation.jesus', 'Jesus')}
              </SwitcherLabel>
            </Tappable>

            <Tappable
              onPress={() => handleTabChange('TOPICS')}
              style={styles.testamentTab}
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedTab === 'TOPICS' }}
              testID="tab-topics"
              hitSlop={SWITCHER_HIT_SLOP}
            >
              <SwitcherLabel
                slide={mainPill}
                index={TAB_ORDER.indexOf('TOPICS')}
                activeColor={colors.onGold}
                inactiveColor={colors.textPrimary}
                style={[
                  styles.testamentTabText,
                  selectedTab === 'TOPICS' && styles.testamentTabTextActive,
                ]}
                numberOfLines={1}
              >
                {t('navigation.topics', 'Topics')}
              </SwitcherLabel>
            </Tappable>
          </>
        )}
      </View>
    </View>
  );

  // Render topic category tabs
  const renderTopicCategoryTabs = () => (
    <View style={styles.categoryTabsContainer}>
      <View style={styles.categoryTabsRow}>
        {/* Sliding indicator for category tabs */}
        <Animated.View style={[styles.categoryTabIndicator, categoryPillStyle]} />
        <Tappable
          onPress={() => handleTopicCategoryChange('EVENT')}
          style={styles.categoryTab}
          accessibilityRole="tab"
          accessibilityState={{ selected: selectedTopicCategory === 'EVENT' }}
          hitSlop={SWITCHER_HIT_SLOP}
          onLayout={(event) => {
            singleMeasuredCategoryTabWidth.value = event.nativeEvent.layout.width;
          }}
        >
          <SwitcherLabel
            slide={categoryPill}
            index={SHEET_TOPIC_CATEGORIES.indexOf('EVENT')}
            activeColor={colors.onGold}
            inactiveColor={colors.textPrimary}
            style={[
              styles.categoryTabText,
              selectedTopicCategory === 'EVENT' && styles.categoryTabTextActive,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            Events
          </SwitcherLabel>
        </Tappable>

        <Tappable
          onPress={() => handleTopicCategoryChange('PROPHECY')}
          style={styles.categoryTab}
          accessibilityRole="tab"
          accessibilityState={{ selected: selectedTopicCategory === 'PROPHECY' }}
          hitSlop={SWITCHER_HIT_SLOP}
        >
          <SwitcherLabel
            slide={categoryPill}
            index={SHEET_TOPIC_CATEGORIES.indexOf('PROPHECY')}
            activeColor={colors.onGold}
            inactiveColor={colors.textPrimary}
            style={[
              styles.categoryTabText,
              selectedTopicCategory === 'PROPHECY' && styles.categoryTabTextActive,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            Prophecies
          </SwitcherLabel>
        </Tappable>

        <Tappable
          onPress={() => handleTopicCategoryChange('THEME')}
          style={styles.categoryTab}
          accessibilityRole="tab"
          accessibilityState={{ selected: selectedTopicCategory === 'THEME' }}
          hitSlop={SWITCHER_HIT_SLOP}
        >
          <SwitcherLabel
            slide={categoryPill}
            index={SHEET_TOPIC_CATEGORIES.indexOf('THEME')}
            activeColor={colors.onGold}
            inactiveColor={colors.textPrimary}
            style={[
              styles.categoryTabText,
              selectedTopicCategory === 'THEME' && styles.categoryTabTextActive,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            Themes
          </SwitcherLabel>
        </Tappable>
      </View>
    </View>
  );

  // Render filter input
  const renderFilterInput = () => {
    const isTopicsMode = selectedTab === 'TOPICS';
    const currentFilterText = isTopicsMode ? topicFilterText : filterText;
    // The Jesus tab searches His words and actions, not the book list, and says
    // so — the same placeholder web uses. Leaving "Filter books..." there makes
    // the box look like it filters the rows below it, which it does not.
    const placeholder =
      selectedTab === 'JESUS'
        ? t('navigation.searchJesus', 'Search His words and actions...')
        : isTopicsMode
          ? t('navigation.filterTopics', 'Filter topics...')
          : t('navigation.searchBible', 'Search verses, or go to John 3:16');
    const onChangeText = isTopicsMode ? setTopicFilterText : setFilterText;

    return (
      <View style={[styles.filterContainer, styles.filterRow]}>
        {/* In search mode the arrow grows in here and leads back. */}
        <Animated.View
          style={[styles.searchBackContainer, backArrowStyle]}
          pointerEvents={searchMode ? 'auto' : 'none'}
        >
          <Tappable
            onPress={exitSearchMode}
            style={styles.searchBackButton}
            accessibilityRole="button"
            accessibilityLabel={t('search.back', 'Back to browsing')}
            accessibilityElementsHidden={!searchMode}
            importantForAccessibility={searchMode ? 'auto' : 'no-hide-descendants'}
            hitSlop={8}
            testID="search-mode-back"
          >
            <Icon name={iconSpecs.back} size={iconSpecs.backSize} color={colors.textPrimary} />
          </Tappable>
        </Animated.View>
        <SearchField
          surface="drawer"
          style={styles.filterInputFlex}
          placeholder={placeholder}
          value={currentFilterText}
          onChangeText={onChangeText}
          onFocus={() => setSearchMode(true)}
          onSubmitEditing={handleSubmitSearch}
          clearLabel={t('search.clear', 'Clear search')}
          testID={isTopicsMode ? 'topics-search-input' : 'books-search-input'}
          clearTestID="books-search-clear"
        />
      </View>
    );
  };

  // Render book list item
  const renderBookItem = (
    book: BookMetadata,
    isRecent: boolean,
    section: 'RECENTS' | 'ALL_BOOKS'
  ) => {
    const isSelected = book.id === selectedBookId && selectedSection === section;
    const isCurrent = book.id === currentBookId;
    const isHighlighted = isSelected || isCurrent;

    return (
      <Tappable
        key={book.id}
        onPress={() => handleBookSelect(book, section)}
        style={styles.bookItem}
        accessibilityRole="button"
        accessibilityLabel={`${book.name}, ${book.chapterCount} chapters`}
        accessibilityState={{ selected: isSelected }}
        testID={`book-item-${book.name.toLowerCase().replace(/\s+/g, '-')}`}
      >
        <Text style={[styles.bookItemText, isHighlighted && styles.bookItemTextSelected]}>
          {book.name}
        </Text>
        <View style={styles.bookItemRight}>
          {isRecent ? (
            <Icon name="time-outline" size={iconSizes.control} color={colors.textTertiary} />
          ) : (
            <Icon
              name="chevron-forward"
              size={iconSpecs.chevronSize}
              color={isHighlighted ? colors.goldText : colors.textSecondary}
            />
          )}
        </View>
      </Tappable>
    );
  };

  /** The verse text with the matched words in bold. */
  const renderHighlighted = (text: string, ranges: [number, number][]) => {
    if (ranges.length === 0) return text;
    const parts: ReactNode[] = [];
    let at = 0;
    for (const [start, end] of ranges) {
      if (start < at || end > text.length) continue;
      if (start > at) parts.push(<Fragment key={`t${at}`}>{text.slice(at, start)}</Fragment>);
      parts.push(
        <Text key={`m${start}`} style={styles.verseMatch}>
          {text.slice(start, end)}
        </Text>
      );
      at = end;
    }
    if (at < text.length) parts.push(<Fragment key="tail">{text.slice(at)}</Fragment>);
    return parts;
  };

  const renderSearchRow = (row: SearchRow) => {
    switch (row.kind) {
      case 'goto':
        return (
          <Tappable
            onPress={() => handleGoTo(row.ref)}
            style={styles.bookItem}
            accessibilityRole="button"
            accessibilityLabel={`${t('search.goTo', 'Go to')} ${row.ref.display}`}
            testID={row._listKey}
          >
            <View style={styles.goToContent}>
              <Icon name="return-down-forward" size={iconSizes.control} color={colors.goldText} />
              <Text style={styles.bookItemText}>
                {t('search.goTo', 'Go to')}{' '}
                <Text style={styles.goToReference}>{row.ref.display}</Text>
              </Text>
            </View>
          </Tappable>
        );
      case 'verse': {
        const r = row.result;
        return (
          <View>
            {row.groupLabel && <Text style={styles.verseGroupLabel}>{row.groupLabel}</Text>}
            <Tappable
              onPress={() => handleVerseSelect(r, row.index)}
              style={styles.verseRow}
              accessibilityRole="button"
              accessibilityLabel={`${r.bookName} ${r.chapter}:${r.verse}. ${r.text}`}
              testID={`verse-result-${r.bookId}-${r.chapter}-${r.verse}`}
            >
              <Text style={styles.verseReference}>{`${r.bookName} ${r.chapter}:${r.verse}`}</Text>
              <Text style={styles.verseText}>{renderHighlighted(r.text, r.highlights)}</Text>
            </Tappable>
          </View>
        );
      }
      case 'status':
        return (
          <Text
            style={styles.searchStatus}
            accessibilityLiveRegion="polite"
            testID="verse-search-status"
          >
            {row.text}
          </Text>
        );
      case 'more':
        return (
          <Tappable
            onPress={verseSearch.loadMore}
            disabled={verseSearch.isLoadingMore}
            style={styles.loadMoreButton}
            accessibilityRole="button"
            testID="verse-search-load-more"
          >
            <Text style={styles.loadMoreText}>
              {verseSearch.isLoadingMore
                ? t('search.loading', 'Loading…')
                : t('search.loadMore', 'Load more')}
            </Text>
          </Tappable>
        );
    }
  };

  /** The pinned "Verses" header: count, and testament / book filter chips. */
  const renderVersesHeader = (title: string) => {
    const { totals, books, filters, setFilters, source, originalWords, wordTotal } = verseSearch;
    const textTotal = totals ? totals.exact + totals.words : 0;
    // A chosen Greek or Hebrew word lists its verses; the text search's chips keep their counts
    const chosenWord = originalWords.find((w) => w.strongs === filters.word);
    const total = filters.word ? (wordTotal ?? chosenWord?.verseCount ?? 0) : textTotal;
    // A single word (not a reference or a phrase) can be looked up in the dictionaries
    const searchedWord = searchedText.trim();
    const definitionOriginal = chosenWord ?? originalWords[0];
    const englishDefinable =
      /^\p{L}[\p{L}\p{M}'’-]{1,}$/u.test(searchedWord) &&
      dictionaryHit?.word === searchedWord &&
      dictionaryHit.found;
    const definable = Boolean(definitionOriginal) || englishDefinable;
    const otCount = (books ?? [])
      .filter((b) => b.testament === 'OT')
      .reduce((n, b) => n + b.count, 0);
    const ntCount = (books ?? [])
      .filter((b) => b.testament === 'NT')
      .reduce((n, b) => n + b.count, 0);
    const bookChips = (books ?? []).filter(
      (b) => !filters.testament || b.testament === filters.testament
    );
    const chip = (
      label: string,
      count: number,
      selected: boolean,
      onPress: () => void,
      testID: string
    ) => (
      <Tappable
        hitSlop={{ top: 6, bottom: 6 }}
        key={testID}
        onPress={onPress}
        style={[styles.chip, selected && styles.chipSelected]}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        testID={testID}
      >
        <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>
          {label} <Text style={selected ? styles.chipTextSelected : styles.chipCount}>{count}</Text>
        </Text>
      </Tappable>
    );
    return (
      <View style={styles.versesHeader} testID="verse-search-header">
        <View style={styles.versesHeaderRow}>
          <Text style={styles.sectionHeaderText}>{title}</Text>
          {total > 0 && (
            <Text style={styles.versesCount}>
              {t('search.verseCount', '{{count}} verses', { count: total })}
            </Text>
          )}
        </View>
        {scope ? (
          <Text style={styles.scopeText} testID="verse-search-scope">
            {t('search.inBook', 'Searching “{{query}}” in {{book}}', {
              query: searchedText.trim(),
              book: scope.bookName,
            })}
            {' · '}
            <Text
              style={styles.scopeLink}
              onPress={() => setUnscopedQuery(filterText.trim())}
              accessibilityRole="button"
              testID="verse-search-scope-all"
            >
              {t('search.allBooks', 'Search all books')}
            </Text>
          </Text>
        ) : null}
        {(textTotal > 0 || definable || originalWords.length > 0) && !scope && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.chipsRow}
          >
            {textTotal > 0 &&
              chip(
                t('search.all', 'All'),
                textTotal,
                !filters.testament && !filters.book && !filters.word,
                () => setFilters({}),
                'verse-filter-all'
              )}
            {/* One word searched: its definition (Easton's, Strong's, Webster's) is a tap away */}
            {definable ? (
              <Tappable
                hitSlop={{ top: 6, bottom: 6 }}
                onPress={() => {
                  Keyboard.dismiss();
                  if (definitionOriginal) {
                    openLexicon(definitionOriginal, searchedWord);
                    return;
                  }
                  setDefinitionWord(searchedWord);
                  setDefinitionOpen(true);
                }}
                style={[styles.chip, styles.definitionChip]}
                accessibilityRole="button"
                accessibilityLabel={`${t('search.definition', 'Definition')}: ${searchedWord}`}
                testID="verse-filter-definition"
              >
                <Icon name="book-outline" size={14} color={colors.textPrimary} />
                <Text style={styles.chipText} numberOfLines={1}>
                  {t('search.definition', 'Definition')}
                </Text>
              </Tappable>
            ) : null}
            {/* Greek and Hebrew words the text names ("agape"): each lists the verses that use it */}
            {originalWords.map((w) =>
              chip(
                `${w.translit ?? w.lemma} · ${
                  w.language === 'greek' ? t('search.greek', 'Greek') : t('search.hebrew', 'Hebrew')
                }`,
                w.verseCount,
                filters.word === w.strongs,
                () => setFilters(filters.word === w.strongs ? {} : { word: w.strongs }),
                `verse-filter-word-${w.strongs}`
              )
            )}
            {!filters.word &&
              otCount > 0 &&
              chip(
                t('search.oldTestament', 'Old Testament'),
                otCount,
                filters.testament === 'OT' && !filters.book,
                () => setFilters({ testament: 'OT' }),
                'verse-filter-ot'
              )}
            {!filters.word &&
              ntCount > 0 &&
              chip(
                t('search.newTestament', 'New Testament'),
                ntCount,
                filters.testament === 'NT' && !filters.book,
                () => setFilters({ testament: 'NT' }),
                'verse-filter-nt'
              )}
            {!filters.word &&
              bookChips.length > 1 &&
              bookChips.map((b) =>
                chip(
                  b.name,
                  b.count,
                  filters.book === b.bookId,
                  () =>
                    setFilters(
                      filters.book === b.bookId
                        ? { testament: filters.testament }
                        : { testament: filters.testament, book: b.bookId }
                    ),
                  `verse-filter-book-${b.bookId}`
                )
              )}
          </ScrollView>
        )}
        {chosenWord ? (
          <View style={styles.wordSummary} testID="verse-search-word">
            <Text style={styles.wordLemma}>{chosenWord.lemma}</Text>
            <Text style={styles.wordMeaning} numberOfLines={2}>
              <Text style={styles.wordTranslit}>
                {chosenWord.translit ? `${chosenWord.translit} · ` : ''}
                {chosenWord.strongs.replace(/^([GH])0+/, '$1')}
              </Text>
              {(() => {
                const meaning =
                  chosenWord.kjvWords.length > 0
                    ? t('search.kjvWords', 'KJV: {{words}}', {
                        words: chosenWord.kjvWords.join(', '),
                      })
                    : chosenWord.gloss;
                return meaning ? ` — ${meaning}` : '';
              })()}
            </Text>
          </View>
        ) : null}
        {source === 'offline' && total > 0 && !filters.word && (
          <Text style={styles.offlineNote}>
            {t(
              'search.offlineNote',
              'Offline: exact words in the verses on this device, in Bible order.'
            )}
          </Text>
        )}
      </View>
    );
  };

  // Render book list
  const renderBookList = () => {
    return (
      <GestureDetector gesture={scrollGesture}>
        <SectionList<ListRow, BookListSection>
          ref={sectionListRef}
          sections={bookSections}
          style={styles.bookList}
          contentContainerStyle={[
            styles.bookListContent,
            keyboardOverlap > 0 && { paddingBottom: keyboardOverlap + spacing.xxl },
          ]}
          keyboardShouldPersistTaps="always"
          // Dragging the results puts the keyboard away, as in native search screens.
          keyboardDismissMode="on-drag"
          keyExtractor={(item) => item._listKey}
          renderSectionHeader={({ section }) => {
            if (!section.title) return null;
            if (section.section === 'VERSES') return renderVersesHeader(section.title);
            return (
              <Animated.View layout={Layout.duration(300)} style={styles.sectionHeader}>
                <Text style={styles.sectionHeaderText}>{section.title}</Text>
              </Animated.View>
            );
          }}
          renderItem={({ item, section }) => {
            if (isSearchRow(item)) return renderSearchRow(item);
            const book = item;
            const sectionType = section.section === 'RECENTS' ? 'RECENTS' : 'ALL_BOOKS';
            const isRecent = sectionType === 'RECENTS';
            const isSelected = book.id === selectedBookId && selectedSection === sectionType;
            return (
              <Animated.View layout={Layout.duration(300)}>
                {renderBookItem(book, isRecent, sectionType)}
                {isSelected && renderChapterGrid()}
              </Animated.View>
            );
          }}
          // While searching, the Verses header (count + filters) stays pinned.
          stickySectionHeadersEnabled={searching}
          onScrollToIndexFailed={() => {}}
        />
      </GestureDetector>
    );
  };

  // Render topics list
  const renderTopicsList = () => {
    if (isTopicsLoading) {
      return (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading topics...</Text>
        </View>
      );
    }

    if (filteredTopics.length === 0) {
      return (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>No topics found</Text>
        </View>
      );
    }

    return (
      <GestureDetector gesture={scrollGesture}>
        <FlatList
          data={filteredTopics}
          style={styles.bookList}
          contentContainerStyle={[
            styles.bookListContent,
            keyboardOverlap > 0 && { paddingBottom: keyboardOverlap + spacing.xxl },
          ]}
          keyboardShouldPersistTaps="always"
          keyboardDismissMode="on-drag"
          keyExtractor={(item) => item.topic_id.toString()}
          renderItem={({ item: topic }) => (
            <Tappable
              onPress={() => handleTopicSelect(topic.topic_id)}
              style={styles.bookItem}
              accessibilityRole="button"
              accessibilityLabel={topic.name}
              testID={`topic-item-${topic.name.toLowerCase().replace(/\s+/g, '-')}`}
            >
              <View style={styles.topicItemContent}>
                <Text style={styles.bookItemText}>{topic.name}</Text>
                {typeof topic.description === 'string' && topic.description && (
                  <Text style={styles.topicDescription} numberOfLines={2}>
                    {topic.description}
                  </Text>
                )}
              </View>
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </Tappable>
          )}
        />
      </GestureDetector>
    );
  };

  // Render chapter grid
  const renderChapterGrid = () => {
    if (!selectedBookId || chapterCount === 0) {
      return null;
    }

    const chapters = Array.from({ length: chapterCount }, (_, i) => i + 1);

    // On a tablet the tiles share the row: as many as fit at their smallest width, then each
    // one widened a little so the last tile ends on the drawer's margin, like the rows above
    let tileWidth: number | undefined;
    if (isTablet && gridContainerWidth > 0) {
      const gap = spacing.md;
      const columns = Math.max(
        1,
        Math.floor((gridContainerWidth + gap) / (CHAPTER_TILE_MIN_WIDTH + gap))
      );
      // Rounded down, so a fraction of a point never pushes the last tile onto the next row
      tileWidth = Math.floor(((gridContainerWidth - (columns - 1) * gap) / columns) * 100) / 100;
    }

    // Calculate exact height needed for the grid based on actual measured dimensions
    let calculatedGridHeight = 0;
    if (gridContainerWidth > 0 && buttonWidth > 0 && buttonHeight > 0) {
      const gap = spacing.md;
      // Calculate how many columns fit: floor((containerWidth + gap) / (buttonWidth + gap))
      const columnsPerRow = Math.floor((gridContainerWidth + gap) / (buttonWidth + gap));
      const numRows = Math.ceil(chapterCount / columnsPerRow);
      // Use actual button HEIGHT for calculation
      calculatedGridHeight = numRows * buttonHeight + (numRows - 1) * gap;
    }

    return (
      <View style={styles.chapterGridContent}>
        <View
          style={[
            styles.chapterGrid,
            gridContainerWidth > 0 && buttonHeight > 0 && { height: calculatedGridHeight },
          ]}
          onLayout={(event) => {
            const { width } = event.nativeEvent.layout;
            setGridContainerWidth(width);
          }}
        >
          {chapters.map((chapter, index) => {
            const isCurrent = selectedBookId === currentBookId && chapter === currentChapter;

            return (
              <Tappable
                key={chapter}
                onPress={() => handleChapterSelect(chapter)}
                style={[
                  styles.chapterButton,
                  tileWidth !== undefined && { width: tileWidth },
                  isCurrent && styles.chapterButtonCurrent,
                ]}
                onLayout={(event) => {
                  // Measure the first button to get actual dimensions
                  if (index === 0) {
                    const { width, height } = event.nativeEvent.layout;
                    setButtonWidth(width);
                    setButtonHeight(height);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={`Chapter ${chapter}`}
                accessibilityState={{ selected: isCurrent }}
                testID={`chapter-${chapter}`}
              >
                <View style={{ position: 'absolute' }}>
                  <Text
                    style={[styles.chapterButtonText, isCurrent && styles.chapterButtonTextCurrent]}
                  >
                    {chapter}
                  </Text>
                </View>
              </Tappable>
            );
          })}
        </View>
      </View>
    );
  };

  const ModalContent = (
    <GestureHandlerRootView style={{ flex: 1, zIndex: 9999 }}>
      <Animated.View
        style={[
          styles.backdrop,
          // In its own window the drawer keeps clear of the side insets itself (iPhone Duo's rail)
          useModalComponent && modalSideInsets,
          animatedBackdropStyle,
          // Ensure touches pass through when hidden/closed if using custom gesture
          customTranslateY ? { pointerEvents: internalVisible ? 'auto' : 'none' } : undefined,
        ]}
      >
        <BlurredBackdrop />
        {/* Backdrop that handles both tap to close and swipe to dismiss - positioned first to be behind modal */}
        <GestureDetector gesture={Gesture.Simultaneous(backdropPanGesture, backdropTapGesture)}>
          <Animated.View style={styles.backdropTouchable} testID="close-modal-button" />
        </GestureDetector>
        <Animated.View
          style={[styles.container, animatedModalStyle]}
          testID="bible-navigation-modal"
        >
          {/* Visual extension to cover gap when dragging down */}
          <View
            style={{
              position: 'absolute',
              top: -1000,
              left: 0,
              right: 0,
              height: 1000,
              backgroundColor: modalSpecs.backgroundColor, // Match container background
            }}
          />

          {/* Title and tabs: fold away in search mode */}
          <Animated.View
            style={[styles.chromeFold, chromeFoldStyle]}
            pointerEvents={searchMode ? 'none' : 'auto'}
            accessibilityElementsHidden={searchMode}
            importantForAccessibility={searchMode ? 'no-hide-descendants' : 'auto'}
            testID="search-chrome"
          >
            <View
              style={styles.chromeInner}
              onLayout={(event) => {
                const height = event.nativeEvent.layout.height;
                if (height > 0 && Math.abs(height - chromeHeight) > 0.5) setChromeHeight(height);
              }}
            >
              {/* Title */}
              {renderTitle()}

              {/* Main tabs (OT, NT, Topics) */}
              {renderMainTabs()}

              {/* Topic category tabs (only when Topics tab is active) */}
              {selectedTab === 'TOPICS' && renderTopicCategoryTabs()}
            </View>
          </Animated.View>

          {/* Filter input */}
          {renderFilterInput()}

          {/* Content area */}
          <View ref={listAreaRef} style={styles.contentArea} collapsable={false}>
            {selectedTab === 'JESUS' ? (
              <JesusNavTab query={filterText} onNavigate={handleClose} />
            ) : selectedTab === 'TOPICS' ? (
              renderTopicsList()
            ) : (
              renderBookList()
            )}
          </View>

          {/* Swipe handle at bottom */}
          <GestureDetector gesture={panGesture}>
            <View style={styles.handleContainer}>
              <View style={styles.handle} />
            </View>
          </GestureDetector>
        </Animated.View>
      </Animated.View>
    </GestureHandlerRootView>
  );

  // The searched word's definition, over the search
  const definitionSheet = (
    <WordDefinitionTooltip
      visible={definitionOpen}
      word={definitionWord}
      bookName=""
      chapterNumber={0}
      verseNumber={0}
      onClose={() => setDefinitionOpen(false)}
    />
  );
  const lexiconSheet = lexicon ? (
    <LexiconPopover
      key={lexicon.opening}
      visible={lexiconOpen}
      onClose={() => setLexiconOpen(false)}
      surface={lexicon.token.surface as string}
      entry={lexicon.entry}
      token={lexicon.token}
      bookId={0}
      apiLang={lexiconApiLang}
      overNativeModal={useModalComponent}
      testID="search-lexicon-popover"
    />
  ) : null;

  if (!useModalComponent) {
    // If not using Modal, we return the view directly (absolute positioned by parent or styles)
    // We wrap it in a View with absolute positioning to simulate the Modal overlay behavior
    return (
      <View
        style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999 }]}
        pointerEvents="box-none"
      >
        {ModalContent}
        {definitionSheet}
        {lexiconSheet}
      </View>
    );
  }

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={internalVisible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
    >
      {ModalContent}
      {definitionSheet}
      {lexiconSheet}
    </Modal>
  );
}

/**
 * Memoized BibleNavigationModal to prevent unnecessary re-renders
 * when parent component updates but modal is not visible
 */
export const BibleNavigationModal = BibleNavigationModalComponent;

const createStyles = (
  colors: ReturnType<typeof getColors>,
  _mode: ThemeMode,
  topInset: number,
  modalSpecs: ReturnType<typeof getModalSpecs>,
  useSplitView: boolean,
  isTablet: boolean,
  drawer: { reachesBottom: boolean; bottomInset: number } = { reachesBottom: false, bottomInset: 0 }
) => {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      // BlurredBackdrop draws the blur and dim inside it
      justifyContent: 'flex-start',
      alignItems: useSplitView ? 'center' : 'stretch',
    },
    backdropTouchable: {
      ...StyleSheet.absoluteFill,
    },
    container: {
      height: drawer.reachesBottom ? '100%' : modalSpecs.height,
      paddingBottom: drawer.reachesBottom ? drawer.bottomInset : 0,
      // Edge to edge on a phone and on an upright tablet, like every drawer; a centred column only
      // in the two-panel view
      width: useSplitView ? '60%' : '100%',
      backgroundColor: modalSpecs.backgroundColor,
      borderBottomLeftRadius: shapeSpecs.drawerRadius,
      borderBottomRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'top'),
      paddingTop: drawerSpecs.sidePadding + topInset,
      gap: controlSpecs.gap,
    },
    handleContainer: {
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.lg,
    },
    handle: {
      width: 72,
      height: 4,
      backgroundColor: modalSpecs.handleColor,
      borderRadius: radii.full,
    },
    titleContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: drawerSpecs.sidePadding,
      // Title to tabs: titleToContent in total, on top of the chromeInner gap
      marginBottom: drawerSpecs.titleToContent - controlSpecs.gap,
    },
    titleText: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      lineHeight: lineHeights.heading2,
    },
    breadcrumbContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    breadcrumbText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.goldText,
      lineHeight: lineHeights.body,
    },
    testamentTabsContainer: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    // Old / New / Jesus / Topics switcher (pillSpecs.switcher): a 44 track with the
    // tabs inset by 4 on every side, and a gold indicator the size of one tab.
    tabsRow: {
      backgroundColor: colors.control,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      flexDirection: 'row',
      justifyContent: 'space-between',
      position: 'relative',
      gap: SWITCHER_GAP,
    },
    mainTabIndicator: {
      position: 'absolute',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: colors.gold,
      borderRadius: pillSpecs.radius,
      top: pillSpecs.switcher.inset,
      left: pillSpecs.switcher.inset,
    },
    testamentTab: {
      flex: 1,
      paddingHorizontal: spacing.sm,
      borderRadius: pillSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    testamentTabText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: labelWeightOf(colors),
      lineHeight: lineHeights.bodySmall,
      color: colors.textPrimary,
      ...(Platform.OS === 'ios' && { includeFontPadding: false }),
    },
    testamentTabTextActive: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    filterContainer: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    filterRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    filterInputFlex: {
      flex: 1,
    },
    searchBackContainer: {
      overflow: 'hidden',
      height: pillSpecs.search.height,
      justifyContent: 'center',
    },
    searchBackButton: {
      width: SEARCH_BACK_SIZE,
      height: pillSpecs.search.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chromeFold: {
      overflow: 'hidden',
    },
    chromeInner: {
      gap: controlSpecs.gap,
    },
    contentArea: {
      flex: 1,
    },
    goToContent: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    goToReference: {
      fontWeight: fontWeights.semibold,
    },
    versesHeader: {
      backgroundColor: modalSpecs.backgroundColor,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: spacing.sm,
    },
    versesHeaderRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    versesCount: {
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
    },
    chipsRow: {
      paddingHorizontal: drawerSpecs.sidePadding,
      gap: spacing.sm,
    },
    // Filter chips (pillSpecs.chip): a control fill, gold when selected.
    chip: {
      height: pillSpecs.chip.height,
      paddingHorizontal: pillSpecs.chip.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      backgroundColor: colors.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipSelected: {
      backgroundColor: colors.gold,
    },
    // The chosen Greek or Hebrew word, under the chips: the word, its Strong's number, its English
    wordSummary: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.sm,
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    wordLemma: {
      fontSize: fontSizes.heading2,
      color: colors.textPrimary,
    },
    wordMeaning: {
      flex: 1,
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    wordTranslit: {
      color: colors.goldText,
      fontWeight: fontWeights.semibold,
    },
    // The Definition chip opens a card rather than filtering: an icon before its label
    definitionChip: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    chipText: {
      fontSize: pillSpecs.chip.labelFontSize,
      fontWeight: labelWeightOf(colors),
      lineHeight: lineHeights.bodySmall,
      color: colors.textPrimary,
    },
    chipTextSelected: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    chipCount: {
      color: colors.textSecondary,
    },
    offlineNote: {
      fontSize: fontSizes.caption,
      color: colors.textTertiary,
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    scopeText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    scopeLink: {
      color: colors.goldText,
      fontWeight: fontWeights.semibold,
    },
    verseGroupLabel: {
      ...typography.eyebrow,
      color: colors.textSecondary,
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: spacing.md,
      paddingBottom: spacing.xs,
    },
    verseRow: {
      // Divider rule: every hairline runs edge to edge, so the row is padded, not inset
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: spacing.xs,
    },
    verseReference: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.goldText,
    },
    verseText: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textSecondary,
    },
    verseMatch: {
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    searchStatus: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingVertical: spacing.xl,
    },
    loadMoreButton: {
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    loadMoreText: {
      fontSize: fontSizes.body,
      color: colors.goldText,
    },
    // Search field (pillSpecs.search)
    bookList: {
      flex: 1,
    },
    bookListContent: {
      paddingBottom: spacing.xxl,
    },
    bookItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      minHeight: 48,
      backgroundColor: modalSpecs.backgroundColor,
      gap: spacing.lg,
    },
    bookItemSelected: {
      backgroundColor: modalSpecs.backgroundColor,
    },
    sectionHeader: {
      minHeight: 48,
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: modalSpecs.backgroundColor,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // The app's one section label, grey here because the drawer's title is already gold
    sectionHeaderText: {
      ...typography.eyebrow,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    bookItemText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },
    bookItemTextSelected: {
      color: colors.goldText,
      fontWeight: fontWeights.regular,
    },
    bookItemRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    clockIcon: {
      marginRight: spacing.xs,
    },
    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxl,
    },
    loadingText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
    chapterGridContainer: {
      flex: 1,
    },
    chapterGridContent: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: spacing.xl,
      paddingBottom: spacing.lg,
    },
    chapterGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.md,
    },
    chapterButton: {
      // The smallest tile on tablets (the grid widens each one to fill its row), 5 columns on phones
      width: isTablet ? CHAPTER_TILE_MIN_WIDTH : '17.4%',
      aspectRatio: 1,
      // A number tile is a button: the button's corners and grey fill, gold when it is the
      // chapter you are in
      backgroundColor: colors.control,
      borderRadius: controlSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.sm,
    },
    chapterButtonCurrent: {
      backgroundColor: colors.gold,
    },
    chapterButtonText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    chapterButtonTextCurrent: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    // Topics styles
    categoryTabsContainer: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    // Events / Prophecies / Themes switcher: the same pillSpecs.switcher as the main tabs.
    categoryTabsRow: {
      backgroundColor: colors.control,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: SWITCHER_GAP,
      position: 'relative',
    },
    categoryTabIndicator: {
      position: 'absolute',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: colors.gold,
      borderRadius: pillSpecs.radius,
      top: pillSpecs.switcher.inset,
      left: pillSpecs.switcher.inset,
    },
    categoryTab: {
      flex: 1,
      paddingHorizontal: spacing.sm,
      borderRadius: pillSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    categoryTabText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: labelWeightOf(colors),
      lineHeight: lineHeights.bodySmall,
      color: colors.textPrimary,
    },
    categoryTabTextActive: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    topicItemContent: {
      flex: 1,
      gap: spacing.xs,
    },
    topicDescription: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      lineHeight: lineHeights.bodySmall,
    },
    currentChapterDisplay: {
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      minHeight: 56,
      backgroundColor: modalSpecs.backgroundColor,
    },
    currentChapterText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.goldText,
    },
  });
};

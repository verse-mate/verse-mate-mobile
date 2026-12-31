/**
 * ChapterReader Component
 *
 * Renders Bible chapter content with sections, subtitles, verses, and explanations.
 * Supports three reading modes via activeTab prop: summary, byline, detailed.
 *
 * Features:
 * - Chapter title (displayMedium: 32px, bold) with bookmark, notes, and share buttons on the right
 * - Section subtitles (heading2: 20px, semibold)
 * - Verse range captions (caption: 12px, gray500)
 * - Bible text with superscript verse numbers
 * - Markdown rendering for explanation content
 * - Text highlighting with character-level precision
 * - Notes management via modals
 * - Share functionality for chapter links
 *
 * @see Spec lines 778-821 (Markdown rendering)
 * @see Task Group 4: Add Bookmark Toggle to Chapter Reading Screen
 * @see Task Group 5: Chapter View Highlight Integration
 * @see Task Group 6: Screen Integration - NotesButton and Modals
 * @see Task Group 3: Share Button and UI Integration
 */

import { type AlignedToken, type LexEntry, lookupLemma } from '@versemate/lexicon';
import { getRedLetterVerses } from '@versemate/red-letter';
import * as Clipboard from 'expo-clipboard';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type HostInstance,
  type LayoutChangeEvent,
  Platform,
  Share,
  StyleSheet,
  Text,
  type TextLayoutEvent,
  type TextStyle,
  useWindowDimensions,
  View,
} from 'react-native';
import { BookmarkToggle } from '@/components/bible/BookmarkToggle';
import { ByLineSection, useByLineExpansion } from '@/components/bible/ByLineSections';
import { HighlightedText } from '@/components/bible/HighlightedText';
import { createInsightMarkdownStyles as createMarkdownStyles } from '@/components/bible/insightMarkdownStyles';
import { LexiconPopover } from '@/components/bible/LexiconPopover';
import { NotesButton } from '@/components/bible/NotesButton';
import type { NoteVerseContext } from '@/components/bible/NotesModal';
import { ShareButton } from '@/components/bible/ShareButton';
import { WordDefinitionTooltip } from '@/components/bible/WordDefinitionTooltip';
import { ReadingHeader } from '@/components/ui/ReadingHeader';
import type { HighlightColor } from '@/constants/highlight-colors';
import { getHighlightColor } from '@/constants/highlight-colors';
import { useBibleInteraction } from '@/contexts/BibleInteractionContext';
import { isElementVisible, useTextVisibility } from '@/contexts/TextVisibilityContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useFontSize } from '@/hooks/bible/use-font-size';
import type { Highlight } from '@/hooks/bible/use-highlights';
import { useLexiconUnderlines } from '@/hooks/bible/use-lexicon-underlines';
import { useNativeText } from '@/hooks/bible/use-native-text';
import { useRedLetterEnabled } from '@/hooks/bible/use-red-letter-enabled';
import { useWordChoices } from '@/hooks/bible/use-word-choices';
import { isEnglishVersion, useChapterAlignment } from '@/hooks/use-chapter-alignment';
import { usePageMargin } from '@/hooks/use-page-margin';
import { Markdown } from '@/lib/markdown/Markdown';
import { perfRenderSpan, usePerfMountSpan, useWhyRender } from '@/lib/perf';
import { useRatingPromptBlocker } from '@/lib/rating-prompt/blockers';
import { type VerseSelection, verseNumberGapPaddingDp } from '@/lib/text/compile-paragraph';
import { defaultCalibration, estimateHeight } from '@/lib/text/estimate-height';
import { ParagraphText } from '@/lib/text/ParagraphText';
import { calculateBreakPoints } from '@/lib/text/paragraph-breaks';
import type { CompileTheme } from '@/lib/text/types';
import { useParagraphLayout } from '@/lib/text/use-paragraph-layout';
import type { TextLineLayout } from '@/modules/versemate-text';
import {
  fontSizes,
  fontWeights,
  type getColors,
  getHeaderSpecs,
  lineHeights,
  pageSpecs,
  colors as palette,
  readingSpecs,
  spacing,
} from '@/theme/tokens';
import type { AutoHighlight } from '@/types/auto-highlights';
import type { ChapterContent, ContentTabType, ExplanationContent } from '@/types/bible';
import {
  findGroupByHighlightId,
  groupConsecutiveHighlights,
  type HighlightGroup,
} from '@/utils/bible/groupConsecutiveHighlights';
import { parseByLineSections } from '@/utils/bible/parseByLineExplanation';
import { SEARCH_MARK_HIGHLIGHT_ID } from '@/utils/bible/searchMark';
import { highlightsTouching, wholeVerseHighlight } from '@/utils/bible/verseHighlight';
import { generateChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';
import { selectionReference, selectionShareText } from '@/utils/sharing/selection-share';

/**
 * Lexicon underline appearance, shared with the legacy renderer's constants in
 * HighlightedText. Fractional thickness is meaningful here because the native
 * path DRAWS the line rather than asking for a system underline.
 */
/**
 * How far beyond the viewport a paragraph group still renders for real, in px.
 *
 * About one screen. Generous on purpose: an exact-height placeholder makes being
 * early almost free, whereas being late means the user scrolls into blank space.
 */
const GROUP_WINDOW_BUFFER_PX = 600;

/**
 * The most recent paragraph width measured by any reader, in whole dp.
 *
 * Module scope because the value has to outlive a single ChapterReader: the pager
 * mounts a new one per chapter, and each would otherwise start at 0 and render
 * the whole chapter through the legacy per-word path first. See the long note on
 * `paragraphWidth` below for what that cost.
 *
 * 0 until the first real layout — never a guess.
 */
let lastMeasuredParagraphWidth = 0;

const LEX_UNDERLINE_COLOR = palette.dark.lexiconUnderline;
const LEX_UNDERLINE_THEME_COLOR = palette.dark.lexiconUnderlineStrong;
const LEX_UNDERLINE_THICKNESS = 1;

/**
 * Stable key for a section, used to look up its memoised paragraph groups.
 *
 * Matches the Fragment key in the render path so the two cannot drift apart.
 */
function sectionKeyOf(section: { startVerse?: number; subtitle?: string | null }): string {
  // `startVerse` is optional on ChapterSection, and the render path's Fragment key
  // interpolates it the same way — so an undefined must stringify identically here
  // or the memo lookup misses and every paragraph recompiles.
  return `section-${section.startVerse}-${section.subtitle || 'no-subtitle'}`;
}

interface ChapterReaderProps {
  /** Chapter content with verses and sections */
  chapter: ChapterContent;
  /** Active reading mode tab */
  activeTab: ContentTabType;
  /** Optional explanation content (summary/byline/detailed) */
  explanation?: ExplanationContent;
  /** Show only explanations, hide Bible verses (for Explanations view) */
  explanationsOnly?: boolean;
  /** Hide the chapter title text (used when parent already shows a header) */
  hideChapterTitle?: boolean;
  /** Callback to report Y-position of verse sections for scrolling */
  onContentLayout?: (
    sectionPositions: Record<number, number>,
    sectionLayouts: Record<number, { y: number; height: number }>
  ) => void;
  onTextShown?: () => void;
  /**
   * Register the rendered React Native View for a verse section in the By Line
   * explanation tab. The parent uses `measureLayout` against its ScrollView ref
   * to compute the absolute scroll offset for that verse.
   *
   * Receives `null` for verse sections that no longer exist (cleanup).
   */
  onByLineSectionRegister?: (verseNumber: number, node: HostInstance | null) => void;
  /** Open the notes sheet; with a verse when the reader chose Note on a selection. */
  onOpenNotes?: (verse?: NoteVerseContext) => void;
  /** Optional filtered highlights (overrides context highlights) */
  filteredHighlights?: Highlight[];
  /** Optional filtered auto-highlights (overrides context auto-highlights) */
  filteredAutoHighlights?: AutoHighlight[];
  /**
   * Progressive-load limit for byline verse sections. When set, only the
   * first N parsed verse sections render. Parent can ramp this up over
   * time (e.g. via setInterval) so the first paint is fast for long
   * chapters (Psalm 119 = 176 verses) and the rest of the sections
   * mount in the background. Undefined = render all sections (default
   * behavior).
   */
  maxBylineSections?: number;
  /**
   * Same idea but for the Bible-view section list (chapter.sections).
   * Long chapters like Psalm 119 have ~22 sections of 8 verses each;
   * paragraph-mode rendering of all of them at once is heavy on first
   * paint. Parent ramps this up after initial mount so the first
   * couple sections render immediately and the rest stream in.
   */
  maxBibleSections?: number;
  /**
   * Bible version the chapter was fetched for. Drives the lexicon source:
   * English versions (NASB1995/KJV) use the bundled `@versemate/lexicon`
   * package; non-English versions fetch Strong's tokens from the chapter
   * endpoint (`?tagged=1`) and resolve lemma cards via `/lemma` on tap.
   * Optional — falls back to English when omitted (backward-compatible).
   */
  bibleVersion?: string;
  /**
   * Per-version language code (e.g. `es`, `de`) for the `/lemma?lang=`
   * fetch on tap. Matches `bible_versions.language_code`; the picker on
   * mobile stores this in `constants/bible-versions.ts`. Ignored for
   * English (the bundled lexicon supplies the popover content).
   */
  bibleLanguage?: string;
}

/**
 * Check if the end of a verse is highlighted
 */
function getEndHighlight(
  verseNumber: number,
  textLength: number,
  highlights: Highlight[],
  autoHighlights: AutoHighlight[]
): { color: string; isAuto: boolean } | null {
  // Check user highlights
  const highlight = highlights.find((h) => {
    // Highlight strictly after this verse -> irrelevant
    if (h.start_verse > verseNumber) return false;
    // Highlight strictly before this verse -> irrelevant
    if (h.end_verse < verseNumber) return false;

    // If highlight ends after this verse, it definitely covers the end
    if (h.end_verse > verseNumber) return true;

    // If highlight ends on this verse, check char
    // Assuming null end_char means end of verse
    const endChar = (h.end_char as number | null) ?? textLength;
    return endChar >= textLength;
  });

  if (highlight) {
    return { color: highlight.color, isAuto: false };
  }

  // Check auto-highlights
  const autoHighlight = autoHighlights.find((h) => {
    // Auto-highlights are always full verse ranges
    return h.start_verse <= verseNumber && h.end_verse >= verseNumber;
  });

  if (autoHighlight) {
    return { color: autoHighlight.theme_color, isAuto: true };
  }

  return null;
}

/**
 * Check if the start of a verse is highlighted
 */
function getStartHighlight(
  verseNumber: number,
  highlights: Highlight[],
  autoHighlights: AutoHighlight[]
): { color: string; isAuto: boolean } | null {
  // Check user highlights
  const highlight = highlights.find((h) => {
    // Highlight strictly after this verse -> irrelevant
    if (h.start_verse > verseNumber) return false;
    // Highlight strictly before this verse -> irrelevant
    if (h.end_verse < verseNumber) return false;

    // If highlight starts before this verse, it definitely covers the start
    if (h.start_verse < verseNumber) return true;

    // If highlight starts on this verse, check char
    const startChar = (h.start_char as number | null) ?? 0;
    return startChar === 0;
  });

  if (highlight) {
    return { color: highlight.color, isAuto: false };
  }

  // Check auto-highlights
  const autoHighlight = autoHighlights.find((h) => {
    return h.start_verse <= verseNumber && h.end_verse >= verseNumber;
  });

  if (autoHighlight) {
    return { color: autoHighlight.theme_color, isAuto: true };
  }

  return null;
}

export function ChapterReader({
  chapter,
  activeTab,
  explanation,
  explanationsOnly = false,
  hideChapterTitle = false,
  onContentLayout,
  onTextShown,
  onByLineSectionRegister,
  onOpenNotes,
  filteredHighlights,
  filteredAutoHighlights,
  maxBylineSections,
  maxBibleSections,
  bibleVersion,
  bibleLanguage,
}: ChapterReaderProps) {
  const { colors, mode } = useTheme();
  const specs = getHeaderSpecs(mode);
  const { fontSize: userFontSize } = useFontSize();
  const pageMargin = usePageMargin();

  /**
   * Memoised: `createStyles` calls `StyleSheet.create`, and it was running on EVERY render.
   *
   * Two costs, one of them non-obvious. The allocation itself is minor. The real one is identity: a
   * fresh `styles` object every render means every child receiving `styles.something` sees a new prop,
   * so no consumer can ever be memoised against it — the churn propagates outward from the heaviest
   * component on the screen.
   *
   * Found by widening the render attribution: `render.insight.by.styles` came back 52. That reading is
   * circular as CAUSATION (a derived value always differs, so it cannot explain why a render happened)
   * but it is a straight fact about waste, and the fix is the same either way.
   */
  const styles = useMemo(
    () => createStyles(colors, explanationsOnly, userFontSize, pageMargin),
    [colors, explanationsOnly, userFontSize, pageMargin]
  );

  // Dev-only. This is the mount whose cost the whole native-text project exists
  // to remove — instrumented so the before/after is measured, not asserted.
  usePerfMountSpan(
    explanationsOnly ? 'reader.mount.explanations' : 'reader.mount.bible',
    `${chapter.bookId}:${chapter.chapterNumber}:${explanationsOnly}`,
    {
      book: chapter.bookId,
      chapter: chapter.chapterNumber,
      sections: chapter.sections?.length ?? 0,
      verses: chapter.sections?.reduce((n, s) => n + s.verses.length, 0) ?? 0,
    }
  );

  /**
   * Render-only cost, closed just before this component returns.
   *
   * `reader.mount.*` spans render through the post-commit effect, so it bundles
   * three unrelated costs: building the element tree (JS), reconciling it
   * (React), and creating the native views (UI thread hop). It has sat at
   * 400-800ms through every change so far, and no amount of making the text
   * layer cheaper has moved it — which only makes sense if most of it is not the
   * element tree at all.
   *
   * `reader.render.bible` isolates the first of the three. Read the pair:
   * render ≈ mount means the cost is our JS, and render ≪ mount means the cost
   * is commit plus view creation, where the fix is fewer views rather than
   * faster code.
   */
  const endRenderSpan = perfRenderSpan(
    explanationsOnly ? 'reader.render.explanations' : 'reader.render.bible'
  );

  // Red-letter (words of Jesus): render whole verses Jesus speaks in red when
  // the "Jesus's Words" toggle is on. Local, translation-independent dataset
  // (@versemate/red-letter) — no API, works offline / for guests. Mirrors
  // verse-mate-web's `.red-letter` class; the color cascades into the verse's
  // lexicon/highlight child spans (they set no text color of their own).
  const { isEnabled: redLetterEnabled } = useRedLetterEnabled();
  const redLetterVerses = useMemo(
    () =>
      new Set<number>(
        redLetterEnabled ? getRedLetterVerses(chapter.bookId, chapter.chapterNumber) : []
      ),
    [redLetterEnabled, chapter.bookId, chapter.chapterNumber]
  );
  const redLetterStyle = useMemo(() => ({ color: colors.redLetter }), [colors.redLetter]);
  const markdownStyles = useMemo(
    () => createMarkdownStyles(colors, userFontSize, pageMargin),
    [colors, userFontSize, pageMargin]
  );
  // Which By Line verses are folded; a new chapter opens with all of them unfolded.
  const byLineExpansion = useByLineExpansion(`${chapter.bookId}:${chapter.chapterNumber}`);

  // Use Bible Interaction Context for highlights and interactions
  const {
    chapterHighlights: contextHighlights,
    autoHighlights: contextAutoHighlights,
    openVerseTooltip,
    openAutoHighlightTooltip,
    openHighlightEditMenu,
    openHighlightSelection,
    deleteHighlight,
  } = useBibleInteraction();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const selectionLabels = useMemo(
    () => ({
      define: t('chapter_reader.selection_define', 'Define'),
      highlight: t('chapter_reader.selection_highlight', 'Highlight'),
      copy: t('chapter_reader.selection_copy', 'Copy'),
      note: t('chapter_reader.selection_note', 'Note'),
      share: t('chapter_reader.selection_share', 'Share'),
    }),
    [t]
  );

  // Use filtered highlights if provided, otherwise use context highlights
  const chapterHighlights = filteredHighlights ?? contextHighlights;
  const autoHighlights = filteredAutoHighlights ?? contextAutoHighlights;

  // Text visibility context for hybrid tokenization
  const { visibleYRange } = useTextVisibility();

  // Store verse layouts: map startVerse -> { y, height }
  const sectionPositions = useRef<Record<number, number>>({});
  const sectionLayouts = useRef<Record<number, { y: number; height: number }>>({});
  const layoutTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear timeout on unmount
  useEffect(() => {
    return () => {
      if (layoutTimeoutRef.current) {
        clearTimeout(layoutTimeoutRef.current);
      }
    };
  }, []);

  // Group consecutive manual highlights
  // The search mark (a display-only highlight) never joins a saved group.
  const highlightGroups = useMemo(() => {
    return groupConsecutiveHighlights(
      chapterHighlights.filter((h) => h.highlight_id !== SEARCH_MARK_HIGHLIGHT_ID)
    );
  }, [chapterHighlights]);

  // Chapter alignment: English (NASB1995/KJV) uses the bundled
  // `@versemate/lexicon` package's `loadAlignmentFor`; non-English versions
  // fetch the chapter with `?tagged=1` and adapt API tokens to the same
  // `ChapterAlignment` shape. Both paths return null when no alignment is
  // available (English: no curated alignment for that chapter; non-English:
  // offline or fetch failed), and the rest of this component already
  // handles the null case — no dotted underlines, tap falls through to
  // the regular verse-insight handler. Long-press still goes to native
  // text selection in this screen.
  const alignment = useChapterAlignment(chapter.bookId, chapter.chapterNumber, bibleVersion);

  // True when the popover should fetch the real lemma card from `/lemma`
  // instead of relying on the bundled `LexEntry`. Computed once per render
  // — same for every tap in this chapter — so the popover doesn't recompute
  // on every keystroke.
  const lemmaApiLang = !isEnglishVersion(bibleVersion) && bibleLanguage ? bibleLanguage : undefined;

  const [lexiconActive, setLexiconActive] = useState<{
    surface: string;
    entry: LexEntry;
    token: AlignedToken;
    isTheme: boolean;
  } | null>(null);

  /**
   * A tapped word with no lexicon entry, shown in the English dictionary sheet.
   *
   * Andy (App Store build): "expand the definitions to all words". The lexicon only knows the words
   * its Greek/Hebrew alignment matched — about half to four fifths of a chapter's English (it was
   * aligned against a different translation, so "prudent", "punishment" and most small words are
   * missing). Every other word now opens Easton's / Strong's / Webster's, which ship with the app and
   * so work offline too.
   */
  const [wordToDefine, setWordToDefine] = useState<{ word: string; verseNumber: number } | null>(
    null
  );
  useRatingPromptBlocker(lexiconActive !== null || wordToDefine !== null);

  // Line layout information for paragraph groups (for accurate tap detection)
  const paragraphLineLayoutsRef = useRef<
    Map<
      string,
      {
        text: string;
        y: number;
        height: number;
        width: number;
        startCharOffset: number;
      }[]
    >
  >(new Map());

  // --- Native text renderer -------------------------------------------------
  // Runtime-switched so ONE build serves both arms of the Phase 4 A/B; see
  // hooks/bible/use-native-text.ts.
  const { useNativeText: useNativeTextRenderer } = useNativeText();
  const { showUnderlines: showLexUnderlines } = useLexiconUnderlines();

  // Which inputs actually drive this component's re-renders. `reader.render.bible`
  // fires ~113 times in a 45-second session, and every render is a React commit
  // Fabric has to diff — at the measured per-commit cost that accounts for most of
  // `completeRoot`, the largest single frame in the CPU profile. A span says a
  // render happened; only this says why, which is the difference between fixing
  // the cause and memoising something at random.
  // The list below is deliberately WIDER than "things that should change the render".
  //
  // A first-visit capture reported `render.insight.by.nothing-tracked` 33 times: the heaviest subtree
  // on the screen re-rendering 33 times with no attributable cause. "nothing-tracked" does not mean
  // nothing changed — it means whatever changed was not being watched, so the counter answered a
  // question nobody asked. Callback identity is the usual culprit (a parent that rebuilds handlers each
  // render re-renders every child regardless of whether any DATA moved), and none of the handlers were
  // in the list; neither was the measured paragraph width, which is local state that changes on layout.
  //
  // Watching them costs one Object.is per render each and turns 33 unattributed renders into a name.
  useWhyRender(explanationsOnly ? 'render.insight' : 'render.bible', {
    visibleYRange,
    chapter,
    chapterHighlights,
    autoHighlights,
    explanation,
    activeTab,
    alignment,
    showLexUnderlines,
    useNativeTextRenderer,
    userFontSize,
    mode,
    // Identity-churn candidates: props and local state whose VALUE rarely changes but whose identity
    // may. Only things actually in scope here — the first attempt listed `notes`, `theme`, `style` and
    // four handlers that this component never receives, which threw
    // "Property 'notes' doesn't exist" straight into the error boundary. A diagnostic that crashes the
    // screen it is diagnosing is worse than the missing information.
    // NOT paragraphWidth: it is declared ~70 lines below this call, so referencing it here is a
    // temporal-dead-zone ReferenceError. Attribution has to live where the values already exist.
    bibleVersion,
    bibleLanguage,
    filteredHighlights,
    filteredAutoHighlights,
    onContentLayout,
    onByLineSectionRegister,
    onOpenNotes,
    styles,
  });

  /**
   * Width a paragraph will be laid out at, in dp.
   *
   * MEASURED, not derived from the window. The reader's insets come from a chain
   * of ancestors (ChapterPage's reader container, the ScrollView's content
   * container, section padding), and deriving the width from
   * `useWindowDimensions()` minus an assumed padding is how text ends up measured
   * at one width and drawn at another — which clips it. A wrong assumption here
   * is invisible in code review and obvious only on a device, so it is not worth
   * making.
   *
   * The claim that used to be here — that only the first chapter of a session
   * pays the unknown-width frame, because the reader stays mounted across swipes
   * — was wrong, and expensively so. Every chapter gets its OWN ChapterReader
   * (one per pager page), so every mount started at width 0 and rendered the
   * whole chapter through the legacy per-word renderer before re-rendering it
   * natively. The labelled counter caught it: 9,113 of 9,113 legacy text nodes in
   * a six-swipe capture came from `bible.paragraphFallback`, none from Insight or
   * Topics. Fabric created every one of those nodes and then threw them away,
   * which is what `completeRoot` (1262ms, the largest single cost in the profile)
   * and `createTextInstance` were paying for.
   *
   * Two things stop it, without giving up the measured-not-assumed guarantee:
   *
   *  1. The last measured width is remembered at module scope and used as the
   *     initial value. Every reader in the pager is laid out at the same width,
   *     so this is a real measurement rather than an assumption — just one taken
   *     a moment earlier. `onLayout` still corrects it in the same single frame
   *     as before if it ever differs (rotation, split view).
   *  2. When the width genuinely is unknown (the very first reader of a session)
   *     the native path renders exact-height placeholders rather than falling
   *     back to per-word text. One frame without glyphs costs nothing; nine
   *     thousand throwaway shadow nodes cost a visible stutter.
   */
  // Window height, used as the mount-time viewport for paragraph windowing before
  // the first scroll event exists.
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();

  /**
   * Rough height to reserve for a group while the real width is still unknown.
   *
   * This DOES assume a width, which the note above rules out — and the
   * distinction matters: an assumed width used for text layout measures at one
   * width and draws at another, which clips glyphs. Here nothing is laid out or
   * drawn; the number only stops the chapter collapsing to zero height for the
   * single frame before `onLayout`. Being a line or two out for one frame is
   * invisible, and the estimate is replaced by a real measurement immediately.
   */
  const estimatedGroupHeight = (group: { verseNumber: number; text: string }[]): number => {
    const chars = group.reduce((n, v) => n + v.text.length + String(v.verseNumber).length + 2, 0);
    const calibration = defaultCalibration(
      userFontSize,
      Math.max(windowWidth - 32, 1),
      userFontSize * lineHeights.scripture
    );
    return estimateHeight(chars, calibration);
  };

  const [paragraphWidth, setParagraphWidth] = useState(lastMeasuredParagraphWidth);
  const handleContainerLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    // Round to whole dp: a fractional width churns the native measurement cache
    // (its key includes the width) without changing a single line break.
    const rounded = Math.round(next);
    if (rounded > 0 && rounded !== paragraphWidth) {
      lastMeasuredParagraphWidth = rounded;
      setParagraphWidth(rounded);
    }
  };

  /** Colors the compiler cannot derive, resolved from the active theme. */
  const nativeTextTheme = useMemo<CompileTheme>(
    () => ({
      mode,
      lexUnderlineColor: LEX_UNDERLINE_COLOR,
      lexUnderlineThemeColor: LEX_UNDERLINE_THEME_COLOR,
      lexUnderlineThickness: LEX_UNDERLINE_THICKNESS,
      // Real dots at last — this is the decoration RN cannot express on Android
      // (textDecorationStyle is a no-op there), and the reason the module exists.
      lexUnderlineStyle: 'dotted',
      redLetterColor: redLetterStyle.color,
      // Tap/selection wash, the same theme colour HighlightedText uses.
      selectionColor: colors.selection,
      // Gold, so the number reads as a control rather than a footnote mark. It
      // is the only way into a verse's insight now that plain text is inert,
      // so it has to look like something you can press.
      verseNumberColor: colors.goldText,
      // The compiler sizes a verse number's tap slop in dp, so it needs the
      // size the paragraph is actually rendered at.
      baseFontSize: userFontSize,
    }),
    [mode, redLetterStyle.color, userFontSize, colors.goldText, colors.selection]
  );

  /**
   * Paragraph groups per section, memoised on the chapter.
   *
   * These were computed inside an IIFE in the render body, so every `group` array
   * was a fresh reference on every render — which invalidated `ParagraphText`'s
   * compile memo every time. A capture showed `paragraph.compile` running 1250
   * times in a window with 8 chapter mounts, against ~35 groups per mount: a ~4.5x
   * waste, and worse, ~4.5x the React work to reconcile it.
   *
   * `calculateBreakPoints` depends only on the verses, so the grouping is stable
   * for a given chapter and belongs in a memo keyed on it.
   */
  const sectionGroups = useMemo(() => {
    const bySection = new Map<string, ChapterContent['sections'][number]['verses'][]>();
    for (const section of chapter.sections ?? []) {
      const breakPoints = new Set(calculateBreakPoints(section.verses));
      const groups: (typeof section.verses)[] = [];
      let current: typeof section.verses = [];
      section.verses.forEach((verse, index) => {
        current.push(verse);
        if (breakPoints.has(verse.verseNumber) || index === section.verses.length - 1) {
          groups.push(current);
          current = [];
        }
      });
      bySection.set(sectionKeyOf(section), groups);
    }
    return bySection;
  }, [chapter.sections]);

  /**
   * Every paragraph group across every section, flattened, with a stable flat index.
   *
   * Flattened because `useParagraphLayout` is a hook and cannot be called inside a
   * `.map()` over sections — and because offsets have to accumulate across section
   * boundaries to be meaningful.
   */
  const flatGroups = useMemo(() => {
    const out: { key: string; verses: ChapterContent['sections'][number]['verses'] }[] = [];
    for (const section of chapter.sections ?? []) {
      for (const group of sectionGroups.get(sectionKeyOf(section)) ?? []) {
        out.push({ key: `${sectionKeyOf(section)}:${group[0]?.verseNumber}`, verses: group });
      }
    }
    return out;
  }, [chapter.sections, sectionGroups]);

  const flatIndexByKey = useMemo(() => {
    const map = new Map<string, number>();
    flatGroups.forEach((g, i) => {
      map.set(g.key, i);
    });
    return map;
  }, [flatGroups]);

  /** Compile inputs shared by every group. Memoised so the layout hook is stable. */
  /**
   * Content signatures for the highlight arrays.
   *
   * These exist because array IDENTITY churns far more often than array CONTENT.
   * A real 19-chapter swipe session measured `render.bible.by.autoHighlights` at
   * 117 of 224 reader renders — roughly six identity changes per chapter change,
   * as the query key settles and the data flips between "none" and a result. Each
   * one invalidated `paragraphShared`, which invalidated the whole paragraph
   * layout memo, which recompiled and re-measured the visible window:
   * `paragraph.compile` ran 334 times and `layout.paragraphs` 243 times for 19
   * chapters. That recompile storm is what sits inside the 438ms `swipe.settle`
   * the user feels as a pause after each swipe.
   *
   * The signature covers exactly the fields the compiler reads, so identical
   * content produces an identical string no matter how many new arrays arrive.
   * Cheap: a handful of highlights per chapter, joined once per identity change,
   * versus a full recompile and native re-measure.
   */
  const highlightsSignature = useMemo(
    () =>
      chapterHighlights
        .map(
          (h) =>
            `${h.highlight_id}:${h.color}:${h.start_verse}:${h.end_verse}:${h.start_char}:${h.end_char}`
        )
        .join('|'),
    [chapterHighlights]
  );
  const autoHighlightsSignature = useMemo(
    () =>
      autoHighlights
        .map((a) => `${a.auto_highlight_id}:${a.theme_color}:${a.start_verse}:${a.end_verse}`)
        .join('|'),
    [autoHighlights]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: the signatures stand in for the arrays on purpose — see above
  const paragraphShared = useMemo(
    () => ({
      highlights: chapterHighlights,
      autoHighlights,
      alignment,
      redLetterVerses,
      showLexUnderlines,
      theme: nativeTextTheme,
    }),
    [
      // Signatures, not the arrays. When content is unchanged the captured arrays
      // are stale but equal, so the compiled output is identical — and when
      // content does change the signature changes and the fresh arrays are read.
      highlightsSignature,
      autoHighlightsSignature,
      alignment,
      redLetterVerses,
      showLexUnderlines,
      nativeTextTheme,
    ]
  );

  /**
   * Heights and offsets for every group, known during the FIRST render.
   *
   * Only computed on the native path — it is what makes windowing possible at mount
   * rather than only on later scrolls.
   */
  const paragraphGroupsForLayout = useMemo(
    () => (useNativeTextRenderer ? flatGroups.map((g) => g.verses) : []),
    [useNativeTextRenderer, flatGroups]
  );

  /**
   * Scroll position expressed relative to the first paragraph group.
   *
   * The chapter title and section headers sit above it by some amount H. Before any
   * position has been recorded H is unknown, and 0 is the safe assumption: H >= 0
   * always pushes paragraphs further down, so assuming 0 over-estimates what is
   * visible and never under-estimates it.
   */
  const firstGroupY = sectionLayouts.current[flatGroups[0]?.verses[0]?.verseNumber ?? -1]?.y ?? 0;
  const paragraphScrollY = (visibleYRange?.startY ?? 0) - firstGroupY;
  const paragraphViewportHeight = visibleYRange
    ? visibleYRange.endY - visibleYRange.startY
    : windowHeight;

  const paragraphLayouts = useParagraphLayout({
    groups: paragraphGroupsForLayout,
    width: paragraphWidth,
    style: styles.verseTextParagraph as TextStyle,
    gap: spacing.md,
    scrollY: paragraphScrollY,
    viewportHeight: paragraphViewportHeight,
    bufferPx: GROUP_WINDOW_BUFFER_PX,
    shared: paragraphShared,
  });

  /**
   * Store native line geometry in the same shape the RN `onTextLayout` path uses,
   * so the lexicon popover's positioning code is untouched by the swap.
   */
  const handleNativeTextLayout = (groupKey: string, lines: TextLineLayout[]) => {
    onTextShown?.();
    paragraphLineLayoutsRef.current.set(
      groupKey,
      lines.map((line) => ({
        // The legacy path recorded each line's text; positioning only uses the
        // geometry, and native reports offsets instead, which is strictly more
        // precise than re-deriving them from a text slice.
        text: '',
        y: line.y,
        height: line.height,
        width: line.width,
        startCharOffset: line.start,
      }))
    );
  };

  /**
   * Handle layout of a verse/paragraph
   * Stores both Y position (for scroll-to) and height (for visibility calculation)
   */
  const handleVerseLayout = (startVerse: number, y: number, height: number) => {
    sectionPositions.current[startVerse] = y;
    sectionLayouts.current[startVerse] = { y, height };

    if (layoutTimeoutRef.current) {
      clearTimeout(layoutTimeoutRef.current);
    }

    layoutTimeoutRef.current = setTimeout(() => {
      onContentLayout?.(sectionPositions.current, sectionLayouts.current);
    }, 100);
  };

  /**
   * Check if a verse group is visible in the viewport
   */
  const isVerseVisible = (startVerse: number): boolean => {
    const layout = sectionLayouts.current[startVerse];
    if (!layout) {
      // If layout not yet calculated, assume visible (safe default)
      return true;
    }
    return isElementVisible(layout.y, layout.height, visibleYRange);
  };

  /**
   * Handle notes button press
   */
  const handleNotesPress = () => {
    onOpenNotes?.();
  };

  /** The words a highlight covers, read from the chapter: part of one verse, or whole verses */
  const highlightedText = (group: HighlightGroup): string | undefined => {
    const verses = chapter.sections
      .flatMap((section) => section.verses)
      .filter((v) => v.verseNumber >= group.startVerse && v.verseNumber <= group.endVerse);
    if (verses.length === 0) return undefined;
    const only = group.highlights.length === 1 ? group.highlights[0] : undefined;
    if (
      only &&
      verses.length === 1 &&
      typeof only.start_char === 'number' &&
      typeof only.end_char === 'number' &&
      only.end_char > only.start_char
    ) {
      const part = verses[0].text.slice(only.start_char, only.end_char).trim();
      if (part) return part;
    }
    return verses.map((v) => v.text).join(' ');
  };

  /**
   * Handle tap on highlighted text
   * Shows grouped tooltip via context
   */
  const handleHighlightTap = (highlightId: number) => {
    // The search mark is not a saved highlight: tapping it is a verse tap.
    if (highlightId === SEARCH_MARK_HIGHLIGHT_ID) {
      const mark = chapterHighlights.find((h) => h.highlight_id === SEARCH_MARK_HIGHLIGHT_ID);
      if (mark) handleVerseTap(mark.start_verse);
      return;
    }
    let group = findGroupByHighlightId(highlightGroups, highlightId);

    if (!group) {
      const highlight = chapterHighlights.find((h) => h.highlight_id === highlightId);
      if (highlight) {
        group = {
          highlights: [highlight],
          startVerse: highlight.start_verse,
          endVerse: highlight.end_verse,
          color: highlight.color,
          isGrouped: false,
        };
      }
    }

    if (group) {
      // A highlight loaded from the server carries no text of its own; without it Copy and Share
      // had nothing to send and did nothing. Read the words back from the chapter instead.
      const text =
        typeof group.highlights[0]?.selected_text === 'string'
          ? group.highlights[0].selected_text
          : highlightedText(group);
      openVerseTooltip(null, group, text, 'highlight');
    } else {
      // Fallback
      const highlight = chapterHighlights.find((h) => h.highlight_id === highlightId);
      if (highlight) {
        openHighlightEditMenu(highlight.highlight_id, highlight.color as HighlightColor);
      }
    }
  };

  /**
   * A tap on a verse opens its insight: on the number, or anywhere in its text (Andy: "press the
   * verse once for the insight" — clicking the numbers alone was not intuitive).
   */
  const handleVerseTap = (verseNumber: number, via: 'number' | 'text' = 'number') => {
    const verse = chapter.sections
      .flatMap((section) => section.verses)
      .find((v) => v.verseNumber === verseNumber);
    // A highlighted verse opens as highlighted wherever it was tapped, its number included, so the
    // sheet offers Remove rather than Save.
    const covering = wholeVerseHighlight(
      chapterHighlights,
      verseNumber,
      verse?.text.length ?? Number.POSITIVE_INFINITY
    );
    if (covering) {
      handleHighlightTap(covering.highlight_id);
      return;
    }
    openVerseTooltip(
      verseNumber,
      null,
      verse?.text,
      via === 'text' ? 'verse_text' : 'verse_number'
    );
  };

  /** Highlight from the selection menu: the colour sheet, for exactly the selected words. */
  const handleHighlightSelection = (selection: VerseSelection) => {
    openHighlightSelection(
      {
        start: selection.startVerse,
        end: selection.endVerse,
        startChar: selection.startChar,
        endChar: selection.endChar,
      },
      selection.text,
      {
        copy: () => void handleCopySelection(selection),
        share: () => void handleShareSelection(selection),
        note: onOpenNotes ? () => handleNoteSelection(selection) : undefined,
        remove: removableFor(selection),
      }
    );
  };

  /** Remove for the highlight sheet: the user highlights the selection touches, if any. */
  const removableFor = (selection: VerseSelection) => {
    const touching = highlightsTouching(chapterHighlights, selection);
    if (touching.length === 0) return undefined;
    return async () => {
      try {
        await Promise.all(touching.map((h) => deleteHighlight(h.highlight_id)));
        showToast(
          touching.length === 1
            ? t('highlights.removed', 'Highlight removed')
            : t('highlights.removed_many', 'Highlights removed')
        );
      } catch {
        showToast(t('highlights.remove_failed', 'Failed to remove highlight'), { kind: 'error' });
      }
    };
  };

  /** Copy from the selection menu: the words in quotes with their reference, as Verse Insight copies. */
  const handleCopySelection = async (selection: VerseSelection) => {
    const reference = selectionReference(chapter.bookName, chapter.chapterNumber, selection);
    await Clipboard.setStringAsync(
      selectionShareText({ text: selection.text, reference, version: bibleVersion })
    );
    showToast(t('chapter_reader.copied', 'Copied'));
  };

  /**
   * Share from the selection menu. The chapter's link rides along: it is what gives iOS's share sheet
   * VerseMate's icon. iOS takes the link as its own item (in the message too, it would appear
   * twice); Android has no `url` field, so there it goes in the message.
   */
  const handleShareSelection = async (selection: VerseSelection) => {
    const reference = selectionReference(chapter.bookName, chapter.chapterNumber, selection);
    let url: string | undefined;
    try {
      url = generateChapterShareUrl(chapter.bookId, chapter.chapterNumber);
    } catch {
      // No web URL configured (a local build): share the words alone.
    }
    const text = { text: selection.text, reference, version: bibleVersion };
    await Share.share(
      Platform.OS === 'ios'
        ? { message: selectionShareText(text), url }
        : { message: selectionShareText({ ...text, url }), title: reference }
    );
  };

  /** Note from the selection menu: the notes sheet, writing a note on the verse it starts in. */
  const handleNoteSelection = (selection: VerseSelection) => {
    onOpenNotes?.({ verseNumber: selection.startVerse, quote: selection.text });
  };

  /**
   * Handle tap on auto-highlighted text
   */
  const handleAutoHighlightPress = (autoHighlight: AutoHighlight) => {
    openAutoHighlightTooltip(autoHighlight);
  };

  /**
   * Tap on a lexicon-covered word in the verse text — open the popover.
   *
   * Opens IMMEDIATELY with whatever entry the chapter already has, then upgrades it.
   *
   * The chapter's alignment is loaded with `{ lite: true }`, so its lexicon carries the fields needed
   * to render a chapter — `lemma`, `translit`, `strongs`, `pos`, `basicGloss`, `loaded` — but not the
   * prose (`notes`, `semanticRange`, `related`), which is 12.1MB of the 18.7MB lemma file and the whole
   * reason a chapter open used to block the JS thread for ~2s.
   *
   * A word tap is the right moment to pay for that: user-initiated, rare, already asynchronous, and by
   * then the file is usually long since idle-cached. Opening first and filling in second is also what
   * the popover already does for non-English versions, where `apiLang` resolves the real card from the
   * backend — so a progressive fill is the established behaviour here, not a new one.
   *
   * Guarded on the tapped lemma still being the active one when the lookup resolves: a reader can tap
   * a second word while the first is loading, and applying a stale result would show the wrong
   * definition under the right heading — worse than showing none.
   */
  const handleLexiconWordPress = ({
    surface,
    token,
    entry,
    isTheme,
  }: {
    surface: string;
    token: NonNullable<typeof lexiconActive>['token'];
    entry: LexEntry;
    isTheme: boolean;
  }) => {
    setLexiconActive({ surface, token, entry, isTheme });

    // Already has the prose (a HAND_LEXICON entry, or the full path) — nothing to fetch.
    if (entry.notes || entry.semanticRange || entry.related) return;

    lookupLemma(token.lemma, chapter.bookId)
      .then((full) => {
        if (!full) return;
        setLexiconActive((current) =>
          current && current.token.lemma === token.lemma ? { ...current, entry: full } : current
        );
      })
      .catch(() => {
        // The popover is already open and rendering the light entry; a failed upgrade leaves the
        // reader with a gloss instead of a blank card, which is the right degradation.
      });
  };

  // Define on several selected words: chips in either sheet switch between them.
  const wordChoices = useWordChoices({
    openLexicon: handleLexiconWordPress,
    openWord: setWordToDefine,
    closeLexicon: () => setLexiconActive(null),
    closeWord: () => setWordToDefine(null),
  });

  /**
   * Handle text layout event to capture line positions
   */
  const handleTextLayout = (groupKey: string, event: TextLayoutEvent) => {
    onTextShown?.();
    const { lines } = event.nativeEvent;
    let charOffset = 0;
    const lineInfo = lines.map((line) => {
      const info = {
        text: line.text,
        y: line.y,
        height: line.height,
        width: line.width,
        startCharOffset: charOffset,
      };
      charOffset += line.text.length;
      return info;
    });
    paragraphLineLayoutsRef.current.set(groupKey, lineInfo);
  };

  // Bound to a variable rather than returned directly so the render span closes
  // AFTER the element tree exists — mapping the chapter's groups into elements is
  // part of render cost, and closing before the `return` would omit exactly the
  // work being measured.
  const tree = (
    <View style={styles.container} collapsable={false} onLayout={handleContainerLayout}>
      {/* Chapter Title Row with Bookmark, Notes, and Share buttons - Only show in Bible view */}
      {!explanationsOnly && (
        <View style={styles.titleRow} collapsable={false}>
          {!hideChapterTitle && (
            <Text style={styles.chapterTitle} accessibilityRole="header">
              {chapter.title}
            </Text>
          )}
          <View style={styles.iconButtons}>
            <BookmarkToggle
              bookId={chapter.bookId}
              chapterNumber={chapter.chapterNumber}
              size={specs.iconSize}
              color={colors.textPrimary}
            />
            <NotesButton
              bookId={chapter.bookId}
              chapterNumber={chapter.chapterNumber}
              onPress={handleNotesPress}
              size={specs.iconSize}
              color={colors.textPrimary}
            />
          </View>
        </View>
      )}

      {/* Render Bible verses (only in Bible view). Sliced by
          maxBibleSections so the parent can progressively reveal
          sections — long chapters render the first couple immediately
          and the rest mount in the background instead of all at once. */}
      {!explanationsOnly &&
        (typeof maxBibleSections === 'number' && maxBibleSections < chapter.sections.length
          ? chapter.sections.slice(0, Math.max(1, maxBibleSections))
          : chapter.sections
        ).map((section) => (
          <Fragment key={`section-${section.startVerse}-${section.subtitle || 'no-subtitle'}`}>
            {/* Section Subtitle */}
            {section.subtitle ? (
              <Text style={styles.sectionSubtitle} accessibilityRole="header">
                {section.subtitle}
              </Text>
            ) : null}
            {/* Verse Range Caption */}
            <Text
              style={styles.verseRange}
              accessibilityLabel={`Verses ${section.startVerse}-${section.endVerse}`}
            >
              {section.startVerse}-{section.endVerse}
            </Text>
            {/* Verses with Highlighting */}
            {(() => {
              // Memoised above so each `group` keeps a stable identity across
              // renders — ParagraphText's compile memo depends on it.
              const groups = sectionGroups.get(sectionKeyOf(section)) ?? [];

              return groups.map((group, groupIndex) => {
                const groupKey = `group-${group[0].verseNumber}-${group[group.length - 1].verseNumber}`;

                // Native renderer selected but the width is not measured yet —
                // only possible for the first reader of a session, since the
                // width is remembered at module scope. Hold the space for one
                // frame rather than rendering the legacy per-word tree that is
                // about to be discarded: that fallback was creating every one of
                // the 9,113 throwaway text nodes a six-swipe capture counted.
                if (useNativeTextRenderer && paragraphWidth === 0) {
                  return (
                    <View
                      key={groupKey}
                      testID={`verse-group-${group[0].verseNumber}`}
                      style={{ height: estimatedGroupHeight(group) }}
                    />
                  );
                }

                // Native path: the whole group becomes ONE view. This replaces
                // the nested structure below — a paragraph <Text>, a <Text> per
                // verse, four more per verse for the superscript number and its
                // highlight background, and one or two per WORD inside
                // HighlightedText. That is 160-290 shadow nodes for a five-verse
                // group, which Android re-flattens into a single Spannable on
                // every commit. See docs/native-text-rendering-plan.md.
                if (useNativeTextRenderer && paragraphWidth > 0) {
                  const groupLayout =
                    paragraphLayouts[
                      flatIndexByKey.get(`${sectionKeyOf(section)}:${group[0].verseNumber}`) ?? -1
                    ];
                  return (
                    <View
                      key={groupKey}
                      testID={`verse-group-${group[0].verseNumber}`}
                      onLayout={(e) =>
                        handleVerseLayout(
                          group[0].verseNumber,
                          e.nativeEvent.layout.y,
                          e.nativeEvent.layout.height
                        )
                      }
                    >
                      <ParagraphText
                        alignment={alignment}
                        autoHighlights={autoHighlights}
                        // Compiled, measured and windowed by useParagraphLayout.
                        // Passing all three down means the paragraph is compiled
                        // and measured ONCE — the hook already had to do both to
                        // place it — and that a group outside the window renders
                        // an exact-height placeholder with no native views at all.
                        compiled={groupLayout?.compiled ?? undefined}
                        height={groupLayout?.height}
                        highlights={chapterHighlights}
                        isVisible={groupLayout?.visible ?? true}
                        onAutoHighlightPress={handleAutoHighlightPress}
                        onHighlightTap={handleHighlightTap}
                        onHighlightSelection={handleHighlightSelection}
                        onCopySelection={handleCopySelection}
                        onNoteSelection={onOpenNotes ? handleNoteSelection : undefined}
                        onShareSelection={handleShareSelection}
                        onLexiconWordPress={handleLexiconWordPress}
                        onTextLayout={(lines) => handleNativeTextLayout(groupKey, lines)}
                        onVerseTap={handleVerseTap}
                        onWordPress={setWordToDefine}
                        onDefineSelection={wordChoices.start}
                        selectionLabels={selectionLabels}
                        redLetterVerses={redLetterVerses}
                        showLexUnderlines={showLexUnderlines}
                        style={styles.verseTextParagraph}
                        theme={nativeTextTheme}
                        verses={group}
                        width={paragraphWidth}
                      />
                      {groupIndex < groups.length - 1 && <View style={{ height: spacing.md }} />}
                    </View>
                  );
                }

                return (
                  <View
                    key={groupKey}
                    testID={`verse-group-${group[0].verseNumber}`}
                    onLayout={(e) =>
                      handleVerseLayout(
                        group[0].verseNumber,
                        e.nativeEvent.layout.y,
                        e.nativeEvent.layout.height
                      )
                    }
                  >
                    <Text
                      style={styles.verseTextParagraph}
                      selectable={true}
                      onTextLayout={(e) => handleTextLayout(groupKey, e)}
                    >
                      {group.map((verse, verseIndex) => {
                        let currBackgroundColor: string | undefined;
                        const startHighlight = getStartHighlight(
                          verse.verseNumber,
                          chapterHighlights,
                          autoHighlights
                        );

                        if (startHighlight) {
                          const baseColor = getHighlightColor(
                            startHighlight.color as HighlightColor,
                            mode
                          );
                          const opacity = startHighlight.isAuto ? 0.2 : 0.35;
                          const opacityHex = Math.round(opacity * 255)
                            .toString(16)
                            .padStart(2, '0');
                          currBackgroundColor = baseColor + opacityHex;
                        }

                        let prevBackgroundColor: string | undefined;
                        if (verseIndex > 0) {
                          const prevVerse = group[verseIndex - 1];
                          const endHighlight = getEndHighlight(
                            prevVerse.verseNumber,
                            prevVerse.text.length,
                            chapterHighlights,
                            autoHighlights
                          );

                          if (endHighlight) {
                            const baseColor = getHighlightColor(
                              endHighlight.color as HighlightColor,
                              mode
                            );
                            const opacity = endHighlight.isAuto ? 0.2 : 0.35;
                            const opacityHex = Math.round(opacity * 255)
                              .toString(16)
                              .padStart(2, '0');
                            prevBackgroundColor = baseColor + opacityHex;
                          }
                        }

                        return (
                          <Text key={verse.verseNumber}>
                            <Text
                              style={styles.verseNumberSuperscript}
                              onPress={() => handleVerseTap(verse.verseNumber)}
                              accessibilityRole="button"
                              accessibilityLabel={`Verse ${verse.verseNumber} insight`}
                              testID={`verse-number-${verse.verseNumber}`}
                              suppressHighlighting={true}
                            >
                              {verseIndex > 0 && (
                                <>
                                  <Text
                                    style={
                                      prevBackgroundColor && {
                                        backgroundColor: prevBackgroundColor,
                                      }
                                    }
                                  >
                                    {' '}
                                  </Text>
                                  <Text
                                    style={
                                      currBackgroundColor && {
                                        backgroundColor: currBackgroundColor,
                                      }
                                    }
                                  >
                                    {' '}
                                  </Text>
                                </>
                              )}
                              <Text
                                style={
                                  currBackgroundColor && {
                                    backgroundColor: currBackgroundColor,
                                    color: colors.textPrimary,
                                  }
                                }
                              >
                                {verse.verseNumber}
                              </Text>
                              <Text
                                style={
                                  currBackgroundColor && {
                                    backgroundColor: currBackgroundColor,
                                  }
                                }
                              >
                                {' '}
                              </Text>
                            </Text>
                            <HighlightedText
                              perfSurface={
                                explanationsOnly ? 'insight.verse' : 'bible.paragraphFallback'
                              }
                              text={verse.text}
                              verseNumber={verse.verseNumber}
                              highlights={chapterHighlights}
                              autoHighlights={autoHighlights}
                              onHighlightTap={handleHighlightTap}
                              onAutoHighlightPress={handleAutoHighlightPress}
                              // Deliberately no onVerseTap: the verse number
                              // above carries the insight now, and plain text
                              // belongs to native text selection.
                              alignment={alignment}
                              onLexiconWordPress={handleLexiconWordPress}
                              style={
                                redLetterVerses.has(verse.verseNumber)
                                  ? [styles.verseTextInline, redLetterStyle]
                                  : styles.verseTextInline
                              }
                              isVisible={isVerseVisible(group[0].verseNumber)}
                            />
                          </Text>
                        );
                      })}
                    </Text>
                    {groupIndex < groups.length - 1 && <View style={{ height: spacing.md }} />}
                  </View>
                );
              });
            })()}
            <View style={{ height: spacing.xxxl }} />
          </Fragment>
        ))}

      {/* Explanation Content */}
      {explanation &&
        (() => {
          // Construct deterministic title
          const generatedTitle =
            activeTab === 'summary'
              ? `Summary of ${chapter.bookName} ${chapter.chapterNumber}`
              : activeTab === 'byline'
                ? `Line-by-Line: ${chapter.bookName} ${chapter.chapterNumber}`
                : `Detailed Insight: ${chapter.bookName} ${chapter.chapterNumber}`;

          // Extract title from markdown (H1, H2, etc.)
          // Match heading at start of content, handling various line endings
          const titleMatch = explanation.content.match(/^(#{1,6})\s+(.+?)(?:\r?\n|$)/);
          const extractedTitle = titleMatch ? titleMatch[2].trim() : null;

          // Use extracted title if found, otherwise fallback to generated title
          const title = extractedTitle || generatedTitle;

          // Remove the first heading line from content if found
          const contentWithoutTitle = titleMatch
            ? explanation.content.replace(/^#{1,6}\s+.+?(?:\r?\n|$)/, '')
            : explanation.content;

          // By Line folds by verse, so its sections are worked out before the header: the header
          // carries the Expand All / Collapse All action when there is something to fold.
          const byLineSections =
            activeTab === 'byline' && onByLineSectionRegister
              ? parseByLineSections(contentWithoutTitle, chapter.chapterNumber)
              : [];
          // Progressive reveal: parent caps via maxBylineSections so
          // long chapters (e.g. Psalm 119 with 176 verses) don't
          // parse every Markdown subtree on first paint. Sections
          // beyond the cap mount as the parent ramps the prop up.
          const visibleSections =
            typeof maxBylineSections === 'number' && maxBylineSections < byLineSections.length
              ? byLineSections.slice(0, Math.max(1, maxBylineSections))
              : byLineSections;
          const sectionId = (section: (typeof byLineSections)[number], index: number) =>
            `${section.verseNumber}-${index}`;

          return (
            <View style={styles.explanationContainer} collapsable={false}>
              {/* The same header as every Insight tab: title, icons, optional text action */}
              <ReadingHeader
                title={title}
                icons={
                  <>
                    <ShareButton
                      bookId={chapter.bookId}
                      chapterNumber={chapter.chapterNumber}
                      bookName={chapter.bookName}
                      insightType={activeTab}
                      size={readingSpecs.titleIconSize}
                      color={colors.textSecondary}
                      testID="insight-title-share-button"
                    />
                    {/* 
                      TODO: Re-enable when backend supports insight_type in bookmarks response.
                      Currently GET /bible/book/bookmarks does not return insight_type, so persistence fails.

                      <InsightBookmarkButton
                        bookId={chapter.bookId}
                        chapterNumber={chapter.chapterNumber}
                        insightType={activeTab}
                        size={22}
                        color={colors.textSecondary}
                        testID="insight-title-bookmark-button"
                      /> 
                    */}
                  </>
                }
                action={
                  byLineSections.length > 0
                    ? {
                        label: byLineExpansion.allOpen
                          ? t('chapter_reader.collapse_all', 'Collapse All')
                          : t('chapter_reader.expand_all', 'Expand All'),
                        onPress: () => byLineExpansion.setAll(!byLineExpansion.allOpen),
                        testID: 'byline-toggle-all',
                      }
                    : undefined
                }
              />

              {/* Markdown content */}
              {byLineSections.length > 0 ? (
                visibleSections.map((section, index) => (
                  <ByLineSection
                    key={`byline-section-${section.verseNumber}-${index}`}
                    markdown={section.markdown}
                    open={byLineExpansion.isOpen(sectionId(section, index))}
                    onToggle={() => byLineExpansion.toggle(sectionId(section, index))}
                    markdownStyles={markdownStyles}
                    first={index === 0}
                    sectionRef={(node) => onByLineSectionRegister?.(section.verseNumber, node)}
                    testID={`byline-verse-section-${section.verseNumber}`}
                  />
                ))
              ) : (
                <Markdown style={markdownStyles}>{contentWithoutTitle}</Markdown>
              )}
            </View>
          );
        })()}

      {/* 
          NOTE: Tooltips and Modals (VerseMateTooltip, HighlightSelectionSheet, etc.)
          are now rendered by the BibleInteractionContext provider at the ChapterScreen level.
          This allows them to float over the SplitView right panel without being clipped
          by the left panel's overflow.
      */}

      {/* Lexicon Popover — opens on tap of a word with a Greek/Hebrew entry.
          Long-press is reserved for native text selection. */}
      {lexiconActive && (
        <LexiconPopover
          visible={true}
          onClose={() => {
            setLexiconActive(null);
            wordChoices.closedSheet('lexicon');
          }}
          surface={lexiconActive.surface}
          entry={lexiconActive.entry}
          token={lexiconActive.token}
          bookId={chapter.bookId}
          isTheme={lexiconActive.isTheme}
          apiLang={lemmaApiLang}
          {...wordChoices.sheetProps}
        />
      )}

      {/* Every other word: the English dictionary (see `wordToDefine`). */}
      {wordToDefine && (
        <WordDefinitionTooltip
          visible={true}
          word={wordToDefine.word}
          bookName={chapter.bookName}
          chapterNumber={chapter.chapterNumber}
          verseNumber={wordToDefine.verseNumber}
          onClose={() => {
            setWordToDefine(null);
            wordChoices.closedSheet('word');
          }}
          {...wordChoices.sheetProps}
        />
      )}
    </View>
  );

  endRenderSpan();
  return tree;
}

const createStyles = (
  colors: ReturnType<typeof getColors>,
  explanationsOnly?: boolean,
  userFontSize: number = fontSizes.bodyLarge,
  pageMargin: number = pageSpecs.sidePadding
) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    // Icons sit on the title's first line (their 40 box matches its line height), so they don't
    // move when a long title wraps
    titleRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      marginBottom: spacing.xxl,
    },
    chapterTitle: {
      flex: 1,
      fontSize: fontSizes.displayMedium,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.displayMedium,
      color: colors.textHeading,
      marginRight: spacing.md,
    },
    // Centred on the title's first line: the buttons' 44 box on a 40 line
    iconButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: (lineHeights.displayMedium - 44) / 2,
      // The last icon (24 in a 44 tap area), not the tap area, sits on the page margin
      marginRight: -(44 - 24) / 2,
    },
    sectionSubtitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.heading2,
      color: colors.textHeading,
      marginBottom: spacing.sm,
    },
    verseRange: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.regular,
      lineHeight: lineHeights.caption,
      color: colors.textSecondary,
      marginBottom: spacing.md,
    },
    verseNumberSuperscript: {
      // Real digits at 0.85 of body size, raised, rather than the Unicode
      // superscript characters this used to draw. Those are not selectable as
      // numbers, break copy and paste, and read badly to a screen reader, and
      // being pre-shrunk they cannot express a size at all.
      fontSize: userFontSize * 0.85,
      fontWeight: fontWeights.semibold,
      // Gold, because this is now the only way into a verse's insight and has
      // to read as something you can press rather than as a footnote mark.
      color: colors.goldText,
      // Horizontal padding only, and padding rather than margin so the glyphs do
      // not move. Computed from the same VERSE_NUMBER_TARGET_MIN_DP the native
      // side sizes against, but NOT from its multiplier: the geometries differ,
      // and deriving one from the other measured 20.5dp. Sized for a
      // single-digit number: that is the narrowest case, so padding for it
      // clears the floor for every number. A fixed padding measured 23.2dp at
      // the smallest reading size, under the floor, because glyphs shrink with
      // the font while a constant does not.
      //
      // There is deliberately NO vertical padding. Measured in the browser, it
      // did not stay inside the paragraph's leading: the box went to 56.7dp
      // against a 36dp line box, overlapping the lines above and below and
      // visibly loosening the whole paragraph. The line box already gives 36dp
      // of vertical target, well past the floor, so the padding bought nothing
      // and cost reading density.
      paddingHorizontal: verseNumberGapPaddingDp(1, userFontSize),
      // Web-only, and this renderer is web-only in production: raises the digits
      // the way the native path does with a baseline shift.
      // `super` is not in React Native's TextStyle union (it is a web value),
      // and this renderer only ships on web, where react-native-web passes it
      // straight through to CSS.
      verticalAlign: 'super',
    } as unknown as TextStyle,
    verseTextInline: {
      fontSize: userFontSize,
      fontWeight: fontWeights.regular,
      lineHeight: userFontSize * lineHeights.scripture,
      color: colors.textBody,
    },
    verseTextParagraph: {
      fontSize: userFontSize,
      fontWeight: fontWeights.regular,
      lineHeight: userFontSize * lineHeights.scripture,
      color: colors.textBody,
      marginBottom: spacing.md,
    },
    explanationContainer: {
      marginTop: explanationsOnly ? 0 : spacing.xxxl,
      paddingTop: explanationsOnly ? 0 : spacing.xxl,
      // Divider rule: where the line is drawn it runs edge to edge, past the page margin
      marginHorizontal: explanationsOnly ? 0 : -pageMargin,
      paddingHorizontal: explanationsOnly ? 0 : pageMargin,
      borderTopWidth: explanationsOnly ? 0 : StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSecondary,
    },
  });

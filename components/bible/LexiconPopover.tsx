/**
 * LexiconPopover Component
 *
 * Bottom-sheet modal showing the chapter-aligned Greek/Hebrew lexical
 * card for a verse word. Mirrors verse-mate-web/src/components/LexiconPopover.tsx
 * structure (six sections + loaded caveat strip).
 *
 * Triggered by tap on a dotted-underlined word in the Bible reader.
 *
 * Built on `@gorhom/bottom-sheet`. The earlier custom implementation
 * (RN <Modal> + RNGH Gesture.Pan + Reanimated translateY) could not
 * reliably co-exist with the inner ScrollView's native pan recognizer
 * on real iOS — fast finger flicks would lose the race and never
 * dismiss (Andy 2026-05-22/2026-05-23: "swipe down doesn't work, but
 * hold-and-press-then-drag does"). gorhom's library patches its inner
 * BottomSheetScrollView so the scroll handler reports up to the sheet
 * and the pan/scroll handoff is done in worklets, not at the RN-bridge
 * level. This is the same problem @gorhom/bottom-sheet was built to
 * solve — adopting it removes ~100 lines of bespoke gesture code we
 * were never going to make race-free in our own implementation.
 */

import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetScrollView,
  useBottomSheetSpringConfigs,
} from '@gorhom/bottom-sheet';
import type { AlignedToken, LexEntry } from '@versemate/lexicon';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Modal,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { ThemeBridge, useTheme } from '@/contexts/ThemeContext';
import { useBundledLexEntry } from '@/hooks/use-bundled-lex-entry';
import { useDrawerFrame } from '@/hooks/use-drawer-frame';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useLemma } from '@/hooks/use-lemma';
import { recordWordLookup } from '@/lib/badges/activity';
import { mergeLemmaCard } from '@/lib/lexicon/lemma-card';
import { floatingEdge } from '@/theme/recipes';
import {
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  lineHeights,
  radii,
  shapeSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import { WordChoiceChips } from './WordChoiceChips';

// Hebrew + Aramaic Unicode block — RTL render for `<Text>` containing
// these characters. Greek lemmas have no Hebrew chars so detection is
// unambiguous. Lemma slugs (transliterated Latin) never trigger RTL.
const HEBREW_RE = /[֐-׿]/;
const isHebrew = (text: string): boolean => HEBREW_RE.test(text);

function FullWindowLayer({ children }: { children?: ReactNode }) {
  return <FullWindowOverlay>{children}</FullWindowOverlay>;
}

/** Android draws nothing over a native Modal but another one, which takes the back button too. */
function modalLayer(onBack: () => void) {
  return function ModalLayer({ children }: { children?: ReactNode }) {
    return (
      <Modal
        transparent
        visible
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={onBack}
        supportedOrientations={MODAL_ORIENTATIONS}
      >
        <GestureHandlerRootView style={StyleSheet.absoluteFill}>{children}</GestureHandlerRootView>
      </Modal>
    );
  };
}

export interface LexiconPopoverProps {
  visible: boolean;
  onClose: () => void;
  /** The English surface form the user tapped (e.g. "loved"). */
  surface: string;
  /** Lexicon entry for the matched lemma. */
  entry: LexEntry;
  /** Token data including optional per-verse contextual gloss. */
  token: AlignedToken;
  /** The book being read, so a note written for another book stays hidden. */
  bookId: number;
  /** Whether this lemma is in the chapter's themeLemmas list. */
  isTheme?: boolean;
  /**
   * When set, the popover treats `entry` as a stub (synthesized from the
   * chapter endpoint's `?tagged=1` tokens) and resolves the real card via
   * `useLemma()` against the backend `/lemma` endpoint in this language,
   * layered over the bundled English entry for the same Strong's number.
   * Used for non-English Bibles.
   */
  apiLang?: string;
  /** Several words were selected for Define: show them as chips to switch between. */
  wordChoices?: string[];
  activeWordChoice?: number;
  onChooseWord?: (index: number) => void;
  /** Opened from a screen shown in a native Modal: the sheet is drawn above it. */
  overNativeModal?: boolean;
  testID?: string;
}

export function LexiconPopover({
  visible,
  onClose,
  surface,
  entry: stubEntry,
  token,
  bookId,
  isTheme: _isTheme,
  apiLang,
  wordChoices,
  activeWordChoice = 0,
  onChooseWord,
  overNativeModal = false,
  testID = 'lexicon-popover',
}: LexiconPopoverProps) {
  const { colors } = useElevatedTheme();
  // The sheet and its backdrop draw through a portal above ThemeProvider; see ThemeBridge.
  const theme = useTheme();
  const { bottom: bottomInset, left: leftInset, right: rightInset } = useSafeAreaInsets();

  // Non-English: resolve the real card from the API on tap. The hook is
  // disabled when apiLang isn't set (English path uses the bundled entry
  // directly) and when the popover isn't visible (avoids fetches on
  // every render). React Query caches by (strongs, lang) so repeat taps
  // of the same word, or the same word in another chapter, hit cache.
  const enableApi = Boolean(apiLang) && visible && Boolean(stubEntry.strongs);
  const { data: card, isLoading: isApiLoading } = useLemma(
    enableApi ? stubEntry.strongs : null,
    apiLang,
    { enabled: enableApi }
  );

  // Non-English: a word the backend has no text for (the lemmas outside the
  // `loaded` set) falls back to the bundled English entry for its Strong's,
  // instead of "No detailed lexicon entry". Loaded only when the card lacks
  // text: it costs a ~2s import of the whole lexicon on a phone.
  const { bundled, isPending: isBundledPending } = useBundledLexEntry(
    enableApi ? stubEntry.strongs : null,
    card,
    isApiLoading,
    bookId
  );

  // Resolve the entry the body renders: the API card over the bundled entry
  // when present; otherwise the bundled entry, then the stub (strongs +
  // lemma slug) while the request is pending.
  const entry: LexEntry = useMemo(
    () => (card ? mergeLemmaCard(card, bundled, stubEntry) : (bundled ?? stubEntry)),
    [card, bundled, stubEntry]
  );
  const isApiFetching = enableApi && ((!card && isApiLoading) || isBundledPending);

  // gorhom uses an imperative ref API for show/dismiss. Bridge it to our
  // declarative `visible` prop so the call sites in ChapterReader don't
  // have to change.
  const sheetRef = useRef<BottomSheetModal>(null);

  const [androidLayer] = useState(() => modalLayer(() => sheetRef.current?.dismiss()));
  const container = !overNativeModal
    ? undefined
    : Platform.OS === 'ios'
      ? FullWindowLayer
      : androidLayer;

  // As tall as its content, up to the height every drawer stops at
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const maxSheetHeight = (windowHeight * Number.parseFloat(drawerSpecs.maxHeight)) / 100;

  // Width and place: the one rule every drawer follows. In split view it covers the insights panel.
  const frame = useDrawerFrame({ overPanel: true });
  const styles = useMemo(() => createStyles(colors, bottomInset), [colors, bottomInset]);
  const landscapeSheetStyle = useMemo(() => {
    if (!frame.width) {
      // Full width. The sheet is hosted at the app's root, which the root layout's side insets do
      // not reach, so it keeps clear of them itself (iPhone Duo's rail). See `useModalSideInsets`.
      if (leftInset === 0 && rightInset === 0) return undefined;
      return { width: windowWidth - leftInset - rightInset, marginLeft: leftInset };
    }
    // gorhom's sheet container is absolutely positioned (left:0), so alignSelf
    // can't place it: offset it by hand.
    const free = Math.max(0, windowWidth - frame.width);
    return { width: frame.width, marginLeft: frame.panelX ?? free / 2 };
  }, [frame.width, frame.panelX, windowWidth, leftInset, rightInset]);

  // Open + close spring physics that match AutoHighlightTooltip (the
  // verse-insight modal). User explicitly asked for parity on both
  // directions; AutoHighlightTooltip's snap-back/close uses
  // damping=20, stiffness=90 — same numbers here, with overshoot
  // clamping so the sheet doesn't bounce past its rest position on
  // open.
  const animationConfigs = useBottomSheetSpringConfigs({
    damping: 20,
    stiffness: 90,
    mass: 1,
    overshootClamping: true,
  });

  useEffect(() => {
    if (visible) {
      sheetRef.current?.present();
    } else {
      sheetRef.current?.dismiss();
    }
  }, [visible]);

  // Each word whose definition is opened counts once toward the Word Study badge
  const lookedUp = stubEntry.strongs;
  useEffect(() => {
    if (visible && lookedUp) void recordWordLookup(lookedUp);
  }, [visible, lookedUp]);

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      sheetRef.current?.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  // Fired when the modal is dismissed (backdrop tap or downward pan
  // past close threshold). Forward to the consumer's `onClose` so the
  // parent (ChapterReader) can clear its `activeLexicon` state.
  const handleDismiss = useCallback(() => {
    onClose();
  }, [onClose]);

  // The header's close button animates the sheet away like a swipe; onDismiss then calls onClose.
  const handleClosePress = useCallback(() => {
    sheetRef.current?.dismiss();
  }, []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        // The library fades the backdrop up to this opacity; BlurredBackdrop paints it
        opacity={1}
        // Over a panel only that panel is blurred; the other stays clear
        style={[
          props.style,
          { backgroundColor: 'transparent' },
          frame.panelX !== undefined && frame.width
            ? { left: frame.panelX, right: undefined, width: frame.width }
            : undefined,
        ]}
        pressBehavior="close"
      >
        <ThemeBridge value={theme}>
          <BlurredBackdrop />
        </ThemeBridge>
      </BottomSheetBackdrop>
    ),
    [theme, frame.panelX, frame.width]
  );

  const contextual = token.contextual;
  const lemmaIsHebrew = isHebrew(entry.lemma);

  return (
    <BottomSheetModal
      ref={sheetRef}
      containerComponent={container}
      onDismiss={handleDismiss}
      enablePanDownToClose
      enableDynamicSizing
      maxDynamicContentSize={maxSheetHeight}
      animationConfigs={animationConfigs}
      backdropComponent={renderBackdrop}
      style={landscapeSheetStyle}
      backgroundStyle={styles.background}
      handleIndicatorStyle={styles.handleIndicator}
      handleStyle={styles.handle}
      // gorhom's native gesture handlers handle drag-to-dismiss from
      // anywhere on the sheet — including over the ScrollView body —
      // because it patches the inner scroll handler to coordinate with
      // the pan worklet on the UI thread.
      accessibilityLabel="Lexicon entry"
    >
      {/* Header lives INSIDE the BottomSheetScrollView as its first
          child, with stickyHeaderIndices={[0]} to keep it pinned while
          the body scrolls. Earlier attempt with a flex wrapper around
          BottomSheetView + BottomSheetScrollView broke gorhom's
          internal scroll/pan worklet coordination — the ScrollView
          stopped scrolling. Direct-child placement is what the library
          expects. */}
      <ThemeBridge value={theme}>
        <BottomSheetScrollView
          contentContainerStyle={styles.scrollContent}
          stickyHeaderIndices={[0]}
        >
          {/* HEADER — pinned via stickyHeaderIndices */}
          <View style={styles.header} testID={`${testID}-header`}>
            {/* The library draws the handle above, so none here */}
            <DrawerHeader
              title={
                <Text
                  selectable
                  selectionColor={colors.selection}
                  style={styles.surface}
                  accessibilityRole="header"
                  testID={`${testID}-surface`}
                >
                  {surface}
                </Text>
              }
              onClose={handleClosePress}
              showHandle={false}
              belowLibraryHandle
              closeTestID={`${testID}-close`}
            />
            <View style={styles.headword}>
              {wordChoices && onChooseWord ? (
                <WordChoiceChips
                  colors={colors}
                  words={wordChoices}
                  active={activeWordChoice}
                  onChoose={onChooseWord}
                  testID={`${testID}-word-choices`}
                />
              ) : null}
              <View style={styles.headerRow}>
                <Text selectable selectionColor={colors.selection} style={styles.translit}>
                  {entry.translit}
                </Text>
                <Text
                  selectable
                  selectionColor={colors.selection}
                  style={[styles.lemma, lemmaIsHebrew && styles.lemmaRtl]}
                >
                  {entry.lemma}
                </Text>
              </View>
              <Text selectable selectionColor={colors.selection} style={styles.metaLine}>
                {entry.pos} • {entry.strongs}
                {entry.pronunciation ? ` • ${entry.pronunciation}` : ''}
                {typeof entry.otFrequency === 'number' && entry.otFrequency > 0
                  ? ` • ${entry.otFrequency}× in OT`
                  : ''}
                {typeof entry.ntFrequency === 'number' && entry.ntFrequency > 0
                  ? ` • ${entry.ntFrequency}× in NT`
                  : ''}
              </Text>
            </View>
          </View>

          <View style={styles.body}>
            {/* IN THIS VERSE (Layer 2 — contextual gloss) */}
            {contextual ? (
              <Section
                label="In this verse"
                highlight
                styles={styles}
                testID={`${testID}-contextual`}
              >
                <Text selectable selectionColor={colors.selection} style={styles.bodyText}>
                  {contextual}
                </Text>
              </Section>
            ) : null}

            <Section label="Definitions" styles={styles} testID={`${testID}-range`}>
              {entry.semanticRange && entry.semanticRange.length > 0 ? (
                <View style={styles.listWrap}>
                  {entry.semanticRange.map((s) => (
                    <View key={s} style={styles.listRow}>
                      <Text style={styles.listBullet}>•</Text>
                      <Text selectable selectionColor={colors.selection} style={styles.listText}>
                        {s}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : isApiFetching ? (
                <ActivityIndicator size="small" color={colors.textSecondary} />
              ) : (
                <Text style={[styles.bodyText, { fontStyle: 'italic', opacity: 0.6 }]}>
                  No detailed lexicon entry yet for this word.
                </Text>
              )}
            </Section>

            {/* RELATED WORDS */}
            {entry.related && entry.related.length > 0 ? (
              <Section label="Related" styles={styles} testID={`${testID}-related`}>
                <View style={styles.relatedWrap}>
                  {entry.related.map((r, i) => {
                    const rIsHebrew = isHebrew(r.lemma);
                    return (
                      <View key={`${r.lemma}-${i}`} style={styles.relatedItem}>
                        <View style={styles.relatedHeadRow}>
                          <Text
                            selectable
                            selectionColor={colors.selection}
                            style={[styles.relatedLemma, rIsHebrew && styles.lemmaRtl]}
                          >
                            {r.lemma}
                          </Text>
                          <Text
                            selectable
                            selectionColor={colors.selection}
                            style={styles.relatedTranslit}
                          >
                            {r.translit}
                          </Text>
                        </View>
                        <Text
                          selectable
                          selectionColor={colors.selection}
                          style={styles.relatedNote}
                        >
                          {r.note}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </Section>
            ) : null}

            {/* LEXICAL NOTE */}
            {entry.notes ? (
              <Section label="Lexical note" styles={styles} testID={`${testID}-notes`}>
                <Text selectable selectionColor={colors.selection} style={styles.notesText}>
                  {entry.notes}
                </Text>
              </Section>
            ) : null}

            {/* LOADED CAVEAT — last row */}
            {entry.loaded ? (
              <View style={styles.caveatBlock} testID={`${testID}-loaded`}>
                <Text selectable selectionColor={colors.selection} style={styles.caveatText}>
                  Context-sensitive: this word carries multiple senses across the NT. Meaning is
                  governed by usage, not a single gloss.
                </Text>
              </View>
            ) : null}
          </View>
        </BottomSheetScrollView>
      </ThemeBridge>
    </BottomSheetModal>
  );
}

// ─── Section primitive ──────────────────────────────────────────────────

interface SectionProps {
  label: string;
  highlight?: boolean;
  styles: ReturnType<typeof createStyles>;
  testID: string;
  children: React.ReactNode;
}

function Section({ label, highlight, styles, testID, children }: SectionProps) {
  return (
    <View style={highlight ? styles.sectionBox : styles.section} testID={testID}>
      <Text style={styles.sectionLabel}>{label}</Text>
      {children}
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────────────────────

const createStyles = (colors: ReturnType<typeof getColors>, bottomInset: number) =>
  StyleSheet.create({
    // BottomSheet background — replaces our old `sheet` style. Color +
    // top corner radius mirror the previous custom modal.
    background: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      // Square only where the drawer sits against the screen's right edge (split view)
      borderTopRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
    },
    // The library's drag indicator, sized like DrawerHeader's handle
    handleIndicator: {
      width: 40,
      height: drawerSpecs.handleHeight,
      borderRadius: radii.full,
      backgroundColor: colors.edge,
    },
    // The handle container gorhom renders above the body (the whole strip is draggable)
    handle: {
      paddingTop: drawerSpecs.handleTop,
      paddingBottom: 0,
    },

    scrollContent: {
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },

    // Header — `stickyHeaderIndices={[0]}` on the ScrollView pins this
    // at the top while body content scrolls beneath. backgroundColor is
    // required so the scrolling sections don't show through.
    header: {
      backgroundColor: colors.backgroundElevated,
      paddingBottom: drawerSpecs.sectionGap,
    },
    headword: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.labelToContent,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.sm,
    },
    surface: {
      flexShrink: 1,
      fontSize: fontSizes.heading1,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    lemma: {
      fontFamily: Platform.select({ ios: 'Georgia', default: 'serif' }),
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    lemmaRtl: {
      writingDirection: 'rtl',
    },
    translit: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.goldText,
    },
    metaLine: {
      marginTop: spacing.xs,
      fontSize: fontSizes.caption,
      color: colors.textSecondary,
    },

    // Body: sections 24 apart
    body: {
      gap: drawerSpecs.sectionGap,
    },
    section: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    // "In this verse": a box inside the side margins
    sectionBox: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    // The app's one section label, grey here because the drawer's title is already gold
    sectionLabel: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    bodyText: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },

    // Semantic range list
    listWrap: {
      gap: spacing.xs,
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
    },
    listBullet: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      lineHeight: lineHeights.body,
    },
    listText: {
      flex: 1,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },

    // Related
    relatedWrap: {
      gap: spacing.sm,
    },
    relatedItem: {
      gap: 2,
    },
    relatedHeadRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.sm,
    },
    relatedLemma: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    relatedTranslit: {
      fontSize: fontSizes.caption,
      color: colors.goldText,
    },
    relatedNote: {
      fontSize: fontSizes.caption,
      color: colors.textSecondary,
      lineHeight: lineHeights.caption,
    },

    // Notes
    notesText: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },

    // Caveat (loaded)
    caveatBlock: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    caveatText: {
      fontSize: fontSizes.caption,
      fontStyle: 'italic',
      color: colors.textSecondary,
      lineHeight: lineHeights.caption,
    },
  });

/**
 * JesusEventScreen — one event, worn as the reader.
 *
 * Route: /jesus/event/[slug]
 *
 * This is the shape the web client uses and the first port got wrong. An event
 * behaves like a Bible reference for navigation, so it gets the reference's
 * chrome: the title in the selector slot, the Bible / Insight toggle, and the
 * same Summary / By-Line / Study / Compare pill group the chapter reader wears
 * (Compare standing where Visuals does). Bible is the event's own scripture —
 * every Gospel account, in full — and Insight is the commentary.
 *
 * The earlier version invented Story / Said / Did / Insight tabs over facet
 * metadata and never rendered a verse, which made the section feel like a
 * separate product bolted to the side of the app.
 */
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FloatingActionButtons } from '@/components/bible/FloatingActionButtons';
import { VerseMateTooltip } from '@/components/bible/VerseMateTooltip';
import { JesusChrome, type JesusChromeControls } from '@/components/jesus/JesusChrome';
import { JesusEventHeader, type JesusEventView } from '@/components/jesus/JesusEventHeader';
import {
  EventRow,
  JesusPill,
  JesusPlaceholder,
  queryPhase,
  SectionHeading,
} from '@/components/jesus/JesusParts';
import { JesusPassageBlock } from '@/components/jesus/JesusPassageBlock';
import { JESUS_TABS, type JesusTab, JesusTabBodies } from '@/components/jesus/JesusTabBodies';
import { SplitView } from '@/components/ui/SplitView';
import { SwitcherIndicator, SwitcherLabel, useSwitcherSlide } from '@/components/ui/SwitcherSlide';
import { Tappable } from '@/components/ui/Tappable';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { BOTTOM_THRESHOLD, useFABVisibility } from '@/hooks/bible/use-fab-visibility';
import { useJesusEvent } from '@/hooks/jesus';
import { useListOpenedFrom } from '@/hooks/jesus/use-event-list';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { useVerseSheetMemorize } from '@/hooks/use-memorize';
import { usePageMargin } from '@/hooks/use-page-margin';
import { eventList, positionInList } from '@/lib/jesus/event-lists';
import {
  fabSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  labelWeightOf,
  lineHeights,
  pageSpecs,
  pillSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import type { JesusEventPassage } from '@/types/jesus';

type Colors = ReturnType<typeof getColors>;

/** A touch that ends this close to where it began, this soon, is a tap and not a scroll */
const TAP_MAX_MOVE = 8;
const TAP_MAX_MS = 300;

export default function JesusEventScreen() {
  const { slug, at, from } = useLocalSearchParams<{ slug: string; at?: string; from?: string }>();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);

  const { bibleVersion } = useBibleVersion();
  const [view, setView] = useState<JesusEventView>('bible');
  const [tab, setTab] = useState<JesusTab>('summary');
  // The gold pill slides to the tab that was tapped
  const tabSlide = useSwitcherSlide(
    Math.max(
      0,
      JESUS_TABS.findIndex((entry) => entry.id === tab)
    ),
    JESUS_TABS.length
  );
  /**
   * Verse Insight, shown WITHOUT leaving the event.
   *
   * Rendered straight from local state rather than by mounting
   * BibleInteractionProvider around each passage: that provider is the
   * reader's whole interaction stack — auth, toasts, per-chapter highlight and
   * auto-highlight fetches — and an event spanning two Gospels would mount it
   * twice to show one popup. The tooltip takes plain props, so this costs one
   * piece of state and no requests.
   *
   * Highlighting and notes stay in the reader: they are per-chapter and
   * belong where the chapter is. The reference pill still goes there.
   */
  const [insight, setInsight] = useState<{
    passage: JesusEventPassage;
    verse: number;
    text?: string;
  } | null>(null);
  const auth = useOptionalAuth();
  // The insight's Memorize action: the verse it is open on
  const memorizeInsight = useVerseSheetMemorize({
    bookId: insight?.passage.book_id ?? 0,
    chapter: insight?.passage.chapter ?? 0,
    verseNumber: insight?.verse ?? null,
    highlightGroup: null,
    onOpen: () => setInsight(null),
  });

  const query = useJesusEvent(slug);
  const { data } = query;
  const phase = queryPhase(query);

  // A tablet held sideways shows the event as it shows a chapter: the scripture on the left, the
  // insight on the right, each panel with its own bar
  const { useSplitView, splitRatio, setSplitRatio, splitViewMode, setSplitViewMode, foldLocked } =
    useDeviceInfo();
  const split = useSplitView && phase !== 'offline' && phase !== 'loading' && Boolean(data);

  // The passages carrying scripture are the TOP-LEVEL ones; `event.passages` is
  // the reference list without verse text.
  const passages = data?.passages ?? [];

  /** The text of one verse inside a passage, for the tooltip's quote. */
  const verseTextOf = useCallback(
    (passage: JesusEventPassage, verse: number) =>
      (passage.verses ?? []).find((v) => v.verse_number === verse)?.text,
    []
  );

  const openInReader = useCallback((bookId: number, chapter: number) => {
    router.push(`/bible/${bookId}/${chapter}`);
  }, []);

  /*
    An event opened from a chapter ("In the life of Jesus" under the text) belongs to that
    chapter's visit: back, by the button or by the edge swipe, returns to the chapter. The section
    puts Jesus home under every page it opens, so that page is taken out from under this one.
  */
  useEffect(() => {
    if (from !== 'chapter') return;
    const state = navigation.getState?.();
    if (!state || state.routes.length !== 2 || state.index !== 1) return;
    const [home, event] = state.routes;
    if (home?.name !== 'index' || !event) return;
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ key: event.key, name: event.name, params: event.params }],
      })
    );
  }, [from, navigation]);

  // The list this event was opened from gives the previous and the next event
  const list = eventList(useListOpenedFrom());
  const position = positionInList(list, slug, at === undefined ? undefined : Number(at));
  const previous = position > 0 ? list[position - 1] : undefined;
  const next = position >= 0 ? list[position + 1] : undefined;
  const steps = Boolean(previous || next);

  const stepTo = useCallback((target: number, targetSlug: string) => {
    setInsight(null);
    router.setParams({ slug: targetSlug, at: String(target) });
  }, []);

  // The reader's previous / next buttons: they show on a tap, a fast scroll up and at the end,
  // and fade while reading
  const { visible: stepsVisible, handleScroll, handleTap } = useFABVisibility();
  const lastScroll = useRef({ y: 0, time: 0 });
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const now = Date.now();
      const elapsed = now - lastScroll.current.time;
      const velocity =
        elapsed > 0 ? ((contentOffset.y - lastScroll.current.y) / elapsed) * 1000 : 0;
      lastScroll.current = { y: contentOffset.y, time: now };
      const atBottom =
        contentOffset.y + layoutMeasurement.height >= contentSize.height - BOTTOM_THRESHOLD;
      handleScroll(velocity, atBottom);
    },
    [handleScroll]
  );
  const touch = useRef({ x: 0, y: 0, time: 0 });
  const onTouchStart = useCallback((event: GestureResponderEvent) => {
    touch.current = {
      x: event.nativeEvent.pageX,
      y: event.nativeEvent.pageY,
      time: Date.now(),
    };
  }, []);
  const onTouchEnd = useCallback(
    (event: GestureResponderEvent) => {
      const moved = Math.max(
        Math.abs(event.nativeEvent.pageX - touch.current.x),
        Math.abs(event.nativeEvent.pageY - touch.current.y)
      );
      if (moved <= TAP_MAX_MOVE && Date.now() - touch.current.time <= TAP_MAX_MS) handleTap();
    },
    [handleTap]
  );

  const body = (
    <>
      {data?.event.period_name ? (
        <Tappable
          onPress={() =>
            data.event.period_slug && router.push(`/jesus/life?period=${data.event.period_slug}`)
          }
          testID="jesus-event-period"
        >
          <Text style={styles.period}>{data.event.period_name}</Text>
        </Tappable>
      ) : null}

      <Text
        style={[styles.title, !data?.event.period_name && styles.titleFirst]}
        testID="jesus-event-title"
      >
        {data?.event.title}
      </Text>

      {data?.event.summary ? <Text style={styles.summary}>{data.event.summary}</Text> : null}

      <View testID="jesus-event-passages">
        {passages.map((passage) => (
          <JesusPassageBlock
            key={passage.display}
            passage={passage}
            onOpen={() => openInReader(passage.book_id, passage.chapter)}
            onOpenVerse={(verse) =>
              setInsight({ passage, verse, text: verseTextOf(passage, verse) })
            }
          />
        ))}
      </View>

      {data?.event.themes?.length ? (
        <>
          <SectionHeading title={t('jesus.event.themes', 'Themes')} />
          <View style={styles.pillRow} testID="jesus-event-themes">
            {data.event.themes.map((theme) => (
              <JesusPill
                key={theme.slug}
                label={theme.name}
                onPress={() => router.push(`/jesus/theme/${theme.slug}`)}
                testID={`jesus-event-theme-${theme.slug}`}
              />
            ))}
          </View>
        </>
      ) : null}

      {data?.related?.length ? (
        <>
          <SectionHeading title={t('jesus.event.related', 'Related events')} />
          <View testID="jesus-event-related">
            {data.related.slice(0, 6).map((related) => (
              <EventRow
                key={related.slug}
                event={related}
                onPress={(s) => router.push(`/jesus/event/${s}`)}
              />
            ))}
          </View>
        </>
      ) : null}
    </>
  );

  const tabStrip = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tabStrip}
      contentContainerStyle={styles.tabStripContent}
      testID="jesus-event-tabs"
    >
      <View style={styles.tabTrack}>
        <SwitcherIndicator slide={tabSlide} color={colors.gold} />
        {JESUS_TABS.map((entry, index) => (
          <Tappable
            hitSlop={{ top: 4, bottom: 4 }}
            key={entry.id}
            onPress={() => setTab(entry.id)}
            onLayout={tabSlide.onTabLayout(index)}
            style={[styles.tab, tab === entry.id && !tabSlide.ready && styles.tabActive]}
            testID={`jesus-event-tab-${entry.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === entry.id }}
          >
            <SwitcherLabel
              slide={tabSlide}
              index={index}
              activeColor={colors.onGold}
              inactiveColor={colors.textPrimary}
              style={[styles.tabText, tab === entry.id && styles.tabTextActive]}
            >
              {t(`jesus.tab.${entry.id}`, entry.label)}
            </SwitcherLabel>
          </Tappable>
        ))}
      </View>
    </ScrollView>
  );

  const stepButtons = steps ? (
    <FloatingActionButtons
      // A step keeps the buttons up, so the next one can follow straight away
      onPrevious={() => {
        if (!previous) return;
        handleTap();
        stepTo(position - 1, previous.slug);
      }}
      onNext={() => {
        if (!next) return;
        handleTap();
        stepTo(position + 1, next.slug);
      }}
      showPrevious={Boolean(previous)}
      showNext={Boolean(next)}
      visible={stepsVisible}
      previousLabel={t('jesus.event.previous', 'Previous event')}
      nextLabel={t('jesus.event.next', 'Next event')}
      previousTestID="jesus-event-previous"
      nextTestID="jesus-event-next"
    />
  ) : null;

  // Room under the text for the two buttons, which rest over the end of the page
  const bodyBottom = insets.bottom + spacing.xxxl + (steps ? fabSpecs.dark.size + spacing.lg : 0);

  const renderSplit = (chrome: JesusChromeControls) =>
    data ? (
      <SplitView
        splitRatio={splitRatio}
        onSplitRatioChange={setSplitRatio}
        lockedToFold={foldLocked}
        viewMode={splitViewMode}
        onViewModeChange={setSplitViewMode}
        edgeTabsVisible={stepsVisible}
        testID="jesus-event-split"
        leftContent={
          <View style={styles.screen} testID="jesus-event-bible-panel">
            <JesusEventHeader
              panel="left"
              title={data.event.title}
              subtitle={bibleVersion ?? undefined}
              onTitlePress={chrome.onTitlePress}
              onMenuPress={chrome.onMenuPress}
              onBack={chrome.onBack}
              backTestID="jesus-event-back"
            />
            <ScrollView
              // A new event starts at its top
              key={slug}
              contentContainerStyle={{ paddingBottom: bodyBottom }}
              onScroll={onScroll}
              scrollEventThrottle={16}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
              testID="jesus-event-body"
            >
              {body}
            </ScrollView>
            {stepButtons}
          </View>
        }
        rightContent={
          <View style={styles.screen} testID="jesus-event-insight-panel">
            <JesusEventHeader panel="right" title="" onMenuPress={chrome.onMenuPress} />
            {tabStrip}
            <ScrollView
              key={slug}
              contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            >
              <View testID={`jesus-event-panel-${tab}`}>
                <JesusTabBodies tab={tab} detail={data} />
              </View>
            </ScrollView>
          </View>
        }
      />
    ) : null;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <JesusChrome
        title={data?.event.title ?? t('jesus.hub.title', 'Jesus')}
        // The event's scripture is printed in this version, so it is as true
        // here as under a chapter title — and it is the reader's second line.
        subtitle={bibleVersion ?? undefined}
        view={view}
        onViewChange={setView}
        backTestID="jesus-event-back"
        passage={
          passages[0] ? { bookId: passages[0].book_id, chapter: passages[0].chapter } : undefined
        }
        split={split ? renderSplit : undefined}
      />

      {/* The pills name the insight views only, so they belong to that side of
          the toggle — the reader hides them on its Bible view for the same
          reason. */}
      {!split && view === 'insight' ? tabStrip : null}

      {split ? null : phase === 'offline' ? (
        <JesusPlaceholder
          message={t('jesus.offline.message', "You're offline — this needs a connection.")}
          testID="jesus-event-offline"
        />
      ) : phase === 'loading' ? (
        <JesusPlaceholder loading testID="jesus-event-loading" />
      ) : !data ? (
        <JesusPlaceholder
          message={t('jesus.event.missing', "That event doesn't exist.")}
          testID="jesus-event-missing"
        />
      ) : (
        <ScrollView
          // A new event starts at its top
          key={slug}
          contentContainerStyle={{ paddingBottom: bodyBottom }}
          onScroll={steps ? onScroll : undefined}
          scrollEventThrottle={16}
          onTouchStart={steps ? onTouchStart : undefined}
          onTouchEnd={steps ? onTouchEnd : undefined}
          testID="jesus-event-body"
        >
          {view === 'bible' ? (
            body
          ) : (
            <View testID={`jesus-event-panel-${tab}`}>
              <JesusTabBodies tab={tab} detail={data} />
            </View>
          )}
        </ScrollView>
      )}

      {split ? null : stepButtons}

      {/* Verse Insight, in place — see the `insight` state above. */}
      {insight ? (
        <VerseMateTooltip
          visible
          verseNumber={insight.verse}
          highlightGroup={null}
          bookId={insight.passage.book_id}
          chapterNumber={insight.passage.chapter}
          bookName={insight.passage.book_name}
          verseText={insight.text}
          source="verse_number"
          isLoggedIn={Boolean(auth?.user)}
          onClose={() => setInsight(null)}
          memorize={memorizeInsight}
        />
      ) : null}
    </View>
  );
}

function createStyles(colors: Colors, pageMargin: number) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    // Opens that period in "Follow His Life", so it is gold: text that can be tapped
    period: {
      ...typography.label,
      paddingHorizontal: pageMargin,
      paddingTop: pageSpecs.topGap,
      color: colors.goldText,
    },
    title: {
      paddingHorizontal: pageMargin,
      paddingTop: spacing.xs,
      fontSize: fontSizes.displayMedium,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.displayMedium,
      color: colors.textHeading,
    },
    // With no period line above it, the title is the first thing under the header
    titleFirst: { paddingTop: pageSpecs.topGap },
    summary: {
      paddingHorizontal: pageMargin,
      paddingTop: spacing.sm,
      fontSize: fontSizes.bodySmall,
      lineHeight: lineHeights.bodySmall,
      color: colors.textSecondary,
    },
    pillRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      paddingHorizontal: pageMargin,
      marginBottom: spacing.sm,
    },
    /*
     * Pills on a track, matching the testament row and the Bible|Insight
     * toggle. This was an underline strip, which is a convention the app uses
     * nowhere else — the tester flagged it as "missing consistent pill
     * approach". The container still carries an explicit height: a horizontal
     * ScrollView sizes to content and measures a couple of points short of the
     * font's descenders, which clipped "Summary" to "Summarv".
     */
    // The gaps above and below are margins on the strip, not padding inside the scroll content:
    // padding there did not hold, and the track sat closer to the header than on a chapter.
    tabStrip: {
      flexGrow: 0,
      // A scroll view shrinks by default, which cut the bottom off the track
      flexShrink: 0,
      height: pillSpecs.switcher.height,
      marginTop: pillSpecs.switcher.topGap,
      marginBottom: pillSpecs.switcher.bandGap,
      marginHorizontal: pageMargin,
    },
    tabStripContent: {
      flexGrow: 1,
    },
    // As wide as the page when the tabs fit, like the chapter's tabs; longer labels in other
    // languages make it wider and the strip scrolls.
    tabTrack: {
      flexGrow: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: pillSpecs.switcher.inset,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      borderRadius: pillSpecs.radius,
      backgroundColor: colors.tabTrack,
    },
    tab: {
      flexGrow: 1,
      paddingHorizontal: spacing.lg,
      borderRadius: pillSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: 'transparent',
    },
    tabActive: { backgroundColor: colors.gold },
    tabText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: labelWeightOf(colors),
      lineHeight: lineHeights.bodySmall,
      color: colors.textPrimary,
    },
    tabTextActive: { color: colors.onGold, fontWeight: fontWeights.onGold },
  });
}

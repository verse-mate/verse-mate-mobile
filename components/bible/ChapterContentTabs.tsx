/**
 * ChapterContentTabs Component
 *
 * Pill-style tab switcher for Bible reading modes (Summary, By Line, Study, Visuals).
 * Sizes and colours follow `pillSpecs.switcher`: the selected tab is gold, on a `control` track.
 * Includes haptic feedback and integrates with useActiveTab hook for persistence.
 *
 * Features:
 * - Pill-style buttons: "Summary", "By Line", "Study", "Visuals" (last is gated)
 * - Active tab: gold indicator, `onGold` text
 * - Inactive tabs: no fill of their own (the track shows through), primary text
 * - Sliding indicator animates on the UI thread via Reanimated, driven by a
 *   shared sharedValue (`activeTabProgress`) the parent updates synchronously
 *   on tap — so the indicator + text colors flip the same frame as the press,
 *   not when React reconciliation catches up.
 *
 * @see Spec lines 254-267, 405-425 (Tab specifications)
 */

import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { stretchTo, tabCoverage } from '@/components/ui/SwitcherSlide';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fontWeights,
  type getColors,
  interaction,
  labelWeightOf,
  lineHeights,
  pageSpecs,
  pillSpecs,
  spacing,
} from '@/theme/tokens';
import type { ContentTabType } from '@/types/bible';

interface ChapterContentTabsProps {
  /** Currently active tab */
  activeTab: ContentTabType;
  /** Callback when tab is changed */
  onTabChange: (tab: ContentTabType) => void;
  /**
   * Shared visual key for the active tab. When provided, the indicator
   * translateX and text colors animate on the UI thread the same frame
   * the parent updates this sharedValue (typically synchronously inside
   * the tap handler before `onTabChange`). Falls back to a local
   * sharedValue mirroring `activeTab` when omitted.
   */
  activeTabProgress?: SharedValue<ContentTabType>;
  /** Whether tabs should be disabled (optional) */
  disabled?: boolean;
  /**
   * Topics screen opt-in: include the legacy "Detailed" tab. Bible
   * chapters dropped this tab (parity with the web removal in
   * verse-mate-web 44bce20) but topic explanations still ship a
   * detailed body, so the topic route keeps it visible.
   */
  showDetailed?: boolean;
  /**
   * Bible-chapter opt-in: include the "Study" tab (inductive study
   * via @versemate/studies). Topics have no study content, so this
   * defaults to false.
   */
  showStudy?: boolean;
  /**
   * Bible-chapter opt-in: include the "Visuals" tab. Caller gates
   * this on the current book being in BOOKS_WITH_VISUALS (see
   * `bookHasVisuals` in VisualsPanel).
   */
  showVisuals?: boolean;
  /** The page's side margin, so the track lines up with the content under it. Default: the phone's */
  sidePadding?: number;
}

type Tab = { id: ContentTabType; label: string };

/** Tabs every caller renders. Specific extras (Detailed / Study /
 *  Visuals) are appended per-caller via the boolean props. Order
 *  matters: append in the order they should appear left-to-right. */
const BASE_TABS: readonly Tab[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'byline', label: 'By Line' },
] as const;

const DETAILED_TAB: Tab = { id: 'detailed', label: 'Detailed' };
const STUDY_TAB: Tab = { id: 'study', label: 'Study' };
const VISUALS_TAB: Tab = { id: 'visuals', label: 'Visuals' };

/**
 * Minimum width a single pill is allowed to shrink to. When the container is
 * wide enough, tabs split the space evenly (usable / N) and fill the row. When
 * the container narrows (e.g. the split-view right pane is dragged small) the
 * even width would drop below this floor, so we clamp to it and the row becomes
 * horizontally scrollable instead of squashing the labels — matching the web
 * behaviour Andy expects (MOBILE-1001 #1).
 *
 * 80, so that four tabs still fit side by side on the narrowest phones: a 375-wide iPhone and
 * the closed iPhone Duo (382 beside its system rail), each less the page's side margins. At 88
 * the row was 22 wider than the Duo's page and scrolled, cutting the first tab ("ummary"). A
 * label never gets squashed either way: a tab is also never narrower than its measured label.
 */
const MIN_TAB_WIDTH = 80;

/**
 * The track's inset is also the gap between two tabs, so one number drives the
 * tab widths, the indicator's slide distance and the scroll-into-view maths.
 */
const TAB_GAP = pillSpecs.switcher.inset;

/** A tab is 36 tall inside the 44 track; the slop gives it the full track height to tap. */
const TAB_HIT_SLOP = { top: pillSpecs.switcher.inset, bottom: pillSpecs.switcher.inset };

/**
 * ChapterContentTabs Component
 *
 * Renders pill-style tab buttons for switching reading modes.
 * Fixed below header (or sticky during scroll).
 */
export function ChapterContentTabs({
  activeTab,
  onTabChange,
  activeTabProgress,
  disabled = false,
  showDetailed = false,
  showStudy = false,
  showVisuals = false,
  sidePadding = pageSpecs.sidePadding,
}: ChapterContentTabsProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors, sidePadding), [colors, sidePadding]);

  // Memoise the tab list so getTabIndex's deps are stable. When any
  // of the show* flags flip, tab count and tab width both recompute
  // below. Order is fixed: Summary → By Line → Detailed → Study → Visuals.
  const tabs: readonly Tab[] = useMemo(
    () => [
      ...BASE_TABS,
      ...(showDetailed ? [DETAILED_TAB] : []),
      ...(showStudy ? [STUDY_TAB] : []),
      ...(showVisuals ? [VISUALS_TAB] : []),
    ],
    [showDetailed, showStudy, showVisuals]
  );
  const getTabIndex = useCallback(
    (tab: ContentTabType) => tabs.findIndex((t) => t.id === tab),
    [tabs]
  );

  // Local fallback sharedValue for callers that don't pass one in
  // (storybook, isolated tests). Mirrors activeTab via a useEffect.
  const localActiveTabProgress = useSharedValue<ContentTabType>(activeTab);
  useEffect(() => {
    if (activeTabProgress) return;
    localActiveTabProgress.value = activeTab;
  }, [activeTab, localActiveTabProgress, activeTabProgress]);
  const effectiveTabProgress = activeTabProgress ?? localActiveTabProgress;

  // Numeric index of the active tab. The pill's edges (pillLeft / pillRight) are the sharedValues
  // the indicator + label worklets read; they are driven by a useAnimatedReaction that starts the
  // move whenever the parent's activeTabProgress changes, on the UI thread.
  const initialIndex = useMemo(() => {
    const idx = tabs.findIndex((t) => t.id === activeTab);
    return idx < 0 ? 0 : idx;
  }, [tabs, activeTab]);
  // The pill's two edges, as tab positions: it stretches towards the tapped tab and its back edge
  // springs after it, the same motion as every other switcher (see SwitcherSlide)
  const pillLeft = useSharedValue(initialIndex);
  const pillRight = useSharedValue(initialIndex);
  const pillTarget = useSharedValue(initialIndex);
  // The distance between two tabs in points, so the pill settles as gently as every switcher's
  const pillStep = useSharedValue(0);
  useAnimatedReaction(
    () => effectiveTabProgress.value,
    (current) => {
      'worklet';
      const idx = tabs.findIndex((t) => t.id === current);
      if (idx < 0 || idx === pillTarget.value) return;
      pillTarget.value = idx;
      stretchTo(pillLeft, pillRight, idx, pillStep.value);
    },
    [tabs]
  );

  const [labelWidths, setLabelWidths] = useState<Partial<Record<ContentTabType, number>>>({});
  const widestLabel = Math.max(0, ...tabs.map((tab) => labelWidths[tab.id] ?? 0));
  // Available width of the pill track (the visible row, not the scroll content).
  // Used to keep the row at least full-width when tabs fit, and to centre the
  // active tab when the row overflows and scrolls.
  const [trackWidth, setTrackWidth] = useState(0);
  const tabWidth =
    trackWidth > 0
      ? Math.max(
          (trackWidth - TAB_GAP * 2 - (tabs.length - 1) * TAB_GAP) / tabs.length,
          MIN_TAB_WIDTH,
          widestLabel + spacing.sm * 2
        )
      : 0;
  useEffect(() => {
    pillStep.value = tabWidth > 0 ? tabWidth + TAB_GAP : 0;
  }, [tabWidth, pillStep]);
  const scrollRef = useRef<ScrollViewInstance>(null);

  /**
   * Handle tab press
   * - Trigger haptic feedback
   * - Call onTabChange callback (parent updates activeTabProgress
   *   synchronously inside this callback so the indicator + colors
   *   start animating the same frame as the tap)
   */
  const handleTabPress = (tab: ContentTabType) => {
    if (disabled || tab === activeTab) {
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onTabChange(tab);
  };

  // Measure container width to calculate tab positions. Math is
  // derived from tabs.length so adding the Visuals tab doesn't break
  // layout: the track has the switcher inset (4) on each side and the
  // same gap between tabs, so usable width = W - 8 - (N-1)*4 and
  // per-tab width = usable / N.
  const handleLayout = (event: { nativeEvent: { layout: { width: number } } }) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };

  // When the active tab changes and the row is scrollable, bring the active
  // pill into view (centred when possible). No-op while everything fits.
  useEffect(() => {
    if (trackWidth <= 0 || tabWidth <= 0) return;
    const idx = getTabIndex(activeTab);
    if (idx < 0) return;
    const tabStart = idx * (tabWidth + TAB_GAP);
    const target = Math.max(0, tabStart - (trackWidth - tabWidth) / 2);
    scrollRef.current?.scrollTo({ x: target, animated: true });
  }, [activeTab, tabWidth, trackWidth, getTabIndex]);

  // The tab width as the indicator worklet reads it: a shared value rather than a dependency of the
  // worklet, so the pill takes the measured width on the UI thread whatever React commits around it.
  // As a dependency, a cold start on Insight on a real iPhone left the pill at its first width, 0,
  // under an already gold-coloured label.
  const tabWidthValue = useSharedValue(tabWidth);
  useEffect(() => {
    tabWidthValue.value = tabWidth;
  }, [tabWidth, tabWidthValue]);

  // Indicator translateX animation runs on the UI thread driven by
  // the pill's two edges: left edge at pillLeft * (tabWidth + gap), stretched to pillRight.
  const indicatorAnimatedStyle = useAnimatedStyle(() => {
    'worklet';
    const width = tabWidthValue.value;
    const step = width + TAB_GAP;
    return {
      width: Math.max(0, width + (pillRight.value - pillLeft.value) * step),
      transform: [{ translateX: pillLeft.value * step }],
    };
  });

  // Per-tab text color animation — cross-fade between active and inactive
  // colors based on how much of this tab the pill covers.
  // Distance 0 = active (fully active color); distance >= 1 = inactive.
  const activeColor = colors.onGold;
  const inactiveColor = colors.textPrimary;

  return (
    <View style={styles.container} testID="chapter-content-tabs">
      <View style={styles.scrollTrack} onLayout={handleLayout} testID="chapter-content-tabs-track">
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          // The pill track stays at least as wide as the visible area so it
          // fills the row when tabs fit; when their clamped widths overflow it,
          // this ScrollView lets the user scroll sideways (#1).
          contentContainerStyle={[styles.tabsRow, trackWidth > 0 && { minWidth: trackWidth }]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Sliding active indicator */}
          <Animated.View
            style={[styles.slidingIndicator, { width: tabWidth }, indicatorAnimatedStyle]}
          />

          {tabs.map((tab, index) => (
            <TabButton
              key={tab.id}
              tab={tab}
              index={index}
              width={tabWidth}
              pillLeft={pillLeft}
              pillRight={pillRight}
              activeColor={activeColor}
              inactiveColor={inactiveColor}
              onPress={handleTabPress}
              disabled={disabled}
              activeTab={activeTab}
              styles={styles}
            />
          ))}

          <View
            style={styles.measure}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {tabs.map((tab) => (
              <Text
                key={tab.id}
                style={styles.tabText}
                testID={`tab-label-measure-${tab.id}`}
                onLayout={(e) => {
                  const width = Math.ceil(e.nativeEvent.layout.width);
                  setLabelWidths((prev) =>
                    prev[tab.id] === width ? prev : { ...prev, [tab.id]: width }
                  );
                }}
              >
                {tab.label}
              </Text>
            ))}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

/**
 * Single tab button. Pulled out so its useAnimatedStyle hook is called
 * exactly once per tab (hook rules require stable hook ordering — we
 * can't loop useAnimatedStyle inside the parent component).
 */
function TabButton({
  tab,
  index,
  width,
  pillLeft,
  pillRight,
  activeColor,
  inactiveColor,
  onPress,
  disabled,
  activeTab,
  styles,
}: {
  tab: Tab;
  index: number;
  width: number;
  pillLeft: SharedValue<number>;
  pillRight: SharedValue<number>;
  activeColor: string;
  inactiveColor: string;
  onPress: (id: ContentTabType) => void;
  disabled: boolean;
  activeTab: ContentTabType;
  styles: ReturnType<typeof createStyles>;
}) {
  /**
   * Cross-fade two stacked labels with OPACITY, rather than animating one label's `color`.
   *
   * `color` is not a compositing property. Animating it forces the text to be re-rasterised every
   * frame, and Fabric has to push a prop update to each label on every frame of the pill animation —
   * four labels, ~120 times a second. That is why the inner pill stutters more than the Bible<->Insight
   * toggle, which animates opacity only: same distance, very different per-frame cost.
   *
   * Opacity and transform are the two properties Android can change on a RenderNode without
   * re-recording the view's draw commands, so an opacity cross-fade of two pre-rendered labels is
   * compositing work instead of text work. The extra label per tab is four small Text nodes total,
   * which is a trade worth making against a per-frame re-rasterise.
   */
  const activeTextStyle = useAnimatedStyle(() => {
    'worklet';
    return { opacity: tabCoverage(pillLeft.value, pillRight.value, index) };
  }, [index]);
  const inactiveTextStyle = useAnimatedStyle(() => {
    'worklet';
    return { opacity: 1 - tabCoverage(pillLeft.value, pillRight.value, index) };
  }, [index]);

  return (
    <Pressable
      onPress={() => onPress(tab.id)}
      style={({ pressed }) => [
        styles.tab,
        width > 0 && { width },
        pressed && styles.tabPressed,
        disabled && styles.tabDisabled,
      ]}
      accessibilityRole="tab"
      accessibilityState={{ selected: activeTab === tab.id, disabled }}
      accessibilityLabel={`${tab.label} tab`}
      accessibilityHint={`Switch to ${tab.label} reading mode`}
      testID={`tab-${tab.id}`}
      disabled={disabled}
      hitSlop={TAB_HIT_SLOP}
    >
      {/* Stacked so both occupy the same box: the inactive copy is absolutely positioned over the
          active one, and only their opacities animate. `collapsable={false}` keeps Android from
          flattening the wrapper away, which would break the stacking. */}
      <View collapsable={false}>
        <Animated.Text
          style={[
            styles.tabText,
            { color: activeColor, fontWeight: fontWeights.onGold },
            activeTextStyle,
          ]}
          numberOfLines={1}
        >
          {tab.label}
        </Animated.Text>
        <Animated.Text
          style={[
            styles.tabText,
            styles.tabTextOverlay,
            { color: inactiveColor },
            inactiveTextStyle,
          ]}
          numberOfLines={1}
          // Never a hit target and never read aloud — it is the same word twice.
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {tab.label}
        </Animated.Text>
      </View>
    </Pressable>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>, sidePadding: number) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.background,
      paddingTop: pillSpecs.switcher.topGap,
      paddingBottom: pillSpecs.switcher.bandGap,
      paddingHorizontal: sidePadding,
    },
    // Visible track wrapping the horizontal ScrollView. onLayout here measures
    // the available width (used for even-split vs. clamp + active-tab centring).
    scrollTrack: {
      width: '100%',
    },
    measure: {
      position: 'absolute',
      opacity: 0,
      top: 0,
      left: 0,
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    // The inactive label sits exactly on top of the active one; only opacity distinguishes them.
    tabTextOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    // The switcher track (pillSpecs.switcher): 44 tall, tabs inset by 4 on every side.
    tabsRow: {
      backgroundColor: colors.tabTrack,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      flexDirection: 'row',
      gap: TAB_GAP,
      // No justifyContent: tabs have explicit widths (even-split or clamped),
      // so they fill the track exactly when fitting and scroll when overflowing.
      position: 'relative',
    },
    slidingIndicator: {
      position: 'absolute',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: colors.gold,
      borderRadius: pillSpecs.radius,
      top: pillSpecs.switcher.inset,
      left: pillSpecs.switcher.inset,
    },
    tab: {
      borderRadius: pillSpecs.radius,
      paddingHorizontal: spacing.sm,
      justifyContent: 'center',
      alignItems: 'center',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    tabPressed: {
      // No opacity change - keep buttons visible during press
    },
    tabDisabled: {
      opacity: interaction.disabledOpacity,
    },
    tabText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: labelWeightOf(colors),
      lineHeight: lineHeights.bodySmall,
    },
  });

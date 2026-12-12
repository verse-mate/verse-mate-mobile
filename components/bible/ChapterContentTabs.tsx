/**
 * ChapterContentTabs Component
 *
 * Pill-style tab switcher for Bible reading modes (Summary, By Line, Study, Visuals).
 * Active tab is highlighted with gold background, inactive tabs have gray background.
 * Includes haptic feedback and integrates with useActiveTab hook for persistence.
 *
 * Features:
 * - Pill-style buttons: "Summary", "By Line", "Study", "Visuals" (last is gated)
 * - Active tab: gold background, dark text
 * - Inactive tabs: gray background, white text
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
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/contexts/ThemeContext';
import { type getColors, getTabSpecs, spacing, type ThemeMode } from '@/theme/tokens';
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
 */
const MIN_TAB_WIDTH = 88;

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
}: ChapterContentTabsProps) {
  const { colors, mode } = useTheme();
  const specs = getTabSpecs(mode);
  const styles = createStyles(colors, mode);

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

  // Numeric index of the active tab. animatedIndex is the sharedValue
  // the indicator + text color worklets actually read; it's driven by a
  // useAnimatedReaction that fires withTiming whenever the parent's
  // activeTabProgress changes. This pattern is more reliable than
  // `useDerivedValue(() => withTiming(...))` — the derived form
  // occasionally lost frames or snapped instead of sliding because the
  // animation state isn't preserved between derived-value re-runs.
  const initialIndex = useMemo(() => {
    const idx = tabs.findIndex((t) => t.id === activeTab);
    return idx < 0 ? 0 : idx;
  }, [tabs, activeTab]);
  const animatedIndex = useSharedValue(initialIndex);
  useAnimatedReaction(
    () => effectiveTabProgress.value,
    (current) => {
      'worklet';
      const idx = tabs.findIndex((t) => t.id === current);
      if (idx < 0) return;
      animatedIndex.value = withTiming(idx, {
        duration: 250,
        easing: Easing.out(Easing.cubic),
      });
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
          (trackWidth - 8 - (tabs.length - 1) * 4) / tabs.length,
          MIN_TAB_WIDTH,
          widestLabel + spacing.sm * 2
        )
      : 0;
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
  // layout: container has 4px padding on each side and a 4px gap
  // between tabs, so usable width = W - 8 - (N-1)*4 and per-tab
  // width = usable / N.
  const handleLayout = (event: { nativeEvent: { layout: { width: number } } }) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };

  // When the active tab changes and the row is scrollable, bring the active
  // pill into view (centred when possible). No-op while everything fits.
  useEffect(() => {
    if (trackWidth <= 0 || tabWidth <= 0) return;
    const idx = getTabIndex(activeTab);
    if (idx < 0) return;
    const tabStart = idx * (tabWidth + 4);
    const target = Math.max(0, tabStart - (trackWidth - tabWidth) / 2);
    scrollRef.current?.scrollTo({ x: target, animated: true });
  }, [activeTab, tabWidth, trackWidth, getTabIndex]);

  // Indicator translateX animation runs on the UI thread driven by
  // animatedIndex (smoothed targetIndex). Translates to index * (tabWidth + 4).
  const indicatorAnimatedStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      transform: [{ translateX: animatedIndex.value * (tabWidth + 4) }],
    };
  }, [tabWidth]);

  // Per-tab text color animation — cross-fade between active and inactive
  // colors based on how close animatedIndex is to this tab's index.
  // Distance 0 = active (fully active color); distance >= 1 = inactive.
  const activeColor = specs.active.textColor;
  const inactiveColor = specs.inactive.textColor;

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
              animatedIndex={animatedIndex}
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
  animatedIndex,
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
  animatedIndex: SharedValue<number>;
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
    const distance = Math.min(1, Math.abs(animatedIndex.value - index));
    return { opacity: 1 - distance };
  }, [index]);
  const inactiveTextStyle = useAnimatedStyle(() => {
    'worklet';
    const distance = Math.min(1, Math.abs(animatedIndex.value - index));
    return { opacity: distance };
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
    >
      {/* Stacked so both occupy the same box: the inactive copy is absolutely positioned over the
          active one, and only their opacities animate. `collapsable={false}` keeps Android from
          flattening the wrapper away, which would break the stacking. */}
      <View collapsable={false}>
        <Animated.Text
          style={[styles.tabText, { color: activeColor }, activeTextStyle]}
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

const createStyles = (colors: ReturnType<typeof getColors>, mode: ThemeMode) => {
  const specs = getTabSpecs(mode);

  return StyleSheet.create({
    container: {
      backgroundColor: colors.background,
      paddingTop: spacing.sm,
      paddingBottom: spacing.md,
      paddingHorizontal: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.gold,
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
    tabsRow: {
      backgroundColor: colors.backgroundElevated,
      borderRadius: 100,
      paddingHorizontal: 4,
      flexDirection: 'row',
      gap: 4,
      // No justifyContent: tabs have explicit widths (even-split or clamped),
      // so they fill the track exactly when fitting and scroll when overflowing.
      position: 'relative',
      minHeight: 44,
    },
    slidingIndicator: {
      position: 'absolute',
      height: 36,
      backgroundColor: specs.active.backgroundColor,
      borderRadius: 100,
      top: 4,
      left: 4,
    },
    tab: {
      borderRadius: 100,
      paddingVertical: 2,
      paddingHorizontal: spacing.sm,
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: 44,
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    tabActive: {
      backgroundColor: 'transparent',
    },
    tabInactive: {
      backgroundColor: 'transparent',
    },
    tabPressed: {
      // No opacity change - keep buttons visible during press
    },
    tabDisabled: {
      opacity: 0.5,
    },
    tabText: {
      fontSize: 14,
      fontWeight: '400',
      letterSpacing: 0,
    },
    tabTextActive: {
      color: specs.active.textColor,
    },
    tabTextInactive: {
      color: specs.inactive.textColor,
    },
  });
};

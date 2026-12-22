/**
 * The event's reader chrome: title dropdown, Bible / Insight toggle, menu.
 *
 * Modelled on the reader's own header (and the topic screen's copy of it),
 * because on web an event "behaves like a Bible reference for navigation, so it
 * gets the reference's chrome rather than a second pattern". The first port
 * missed that and gave the event a bespoke back-arrow header with invented
 * tabs, which is the single biggest way it diverged.
 *
 * Bible shows the event's scripture; Insight shows the commentary tabs. There
 * is no Content pill — the event's passages ARE the Bible side here, the same
 * as a chapter.
 *
 * EVERY Jesus page wears this bar, not only the event. The browse, life, study,
 * theme and entry pages had a light back-arrow bar of their own, so walking
 * hub → Miracles → an event swapped the whole header and dropped the menu
 * halfway. Andy: "some of the Jesus pages lose the header and menu bar.
 * Recommend we keep for all pages to make navigation consistent." The toggle
 * only appears where there is a Bible/Insight choice to make (the event).
 *
 * And it carries a BACK button, which the reader's own bar does not need — a
 * chapter is reached through the selector, not by drilling down. The Jesus
 * section is a hierarchy, and without it the only way out of an event was the
 * edge swipe: "we should ideally have a 'back' that take you back to the last
 * page you were on."
 */
import * as Haptics from 'expo-haptics';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { SwitcherIndicator, SwitcherLabel, useSwitcherSlide } from '@/components/ui/SwitcherSlide';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { usePageMargin } from '@/hooks/use-page-margin';
import {
  fontSizes,
  fontWeights,
  type getColors,
  getHeaderSpecs,
  iconSpecs,
  labelWeightOf,
  pillSpecs,
  spacing,
} from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

/** Width kept on each side of a centred title: the 24 icon in a 44 tap area. */
const SIDE_SLOT = 44;
export type JesusEventView = 'bible' | 'insight';

export function JesusEventHeader({
  title,
  subtitle,
  view,
  onTitlePress,
  onViewChange,
  onMenuPress,
  onBack,
  backTestID = 'jesus-back-button',
  titleTestID,
  panel,
}: {
  title: string;
  /**
   * The reader's second header line (the Bible version). Omit it and the bar
   * keeps the same height with the title centred in it.
   */
  subtitle?: string;
  /** Omit for pages with no Bible / Insight choice — the toggle is not drawn. */
  view?: JesusEventView;
  /**
   * Opens the book list, on an event. Omit it and the title is plain text with no arrow: the
   * home and the list pages are not a passage, so there is nothing for the arrow to open.
   */
  onTitlePress?: () => void;
  onViewChange?: (view: JesusEventView) => void;
  onMenuPress: () => void;
  onBack?: () => void;
  backTestID?: string;
  titleTestID?: string;
  /**
   * The two-panel view of an event (a tablet held sideways), where each panel has its own bar as
   * a chapter's panels do: `left` carries back and the title, `right` the menu. No Bible / Insight
   * toggle: both are on screen.
   */
  panel?: 'left' | 'right';
}) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const headerSpecs = getHeaderSpecs(mode);
  // The gold pill slides between Bible and Insight, as on a chapter
  const viewSlide = useSwitcherSlide(view === 'insight' ? 1 : 0, 2);
  const pageMargin = usePageMargin();
  const styles = useMemo(
    () => createStyles(colors, headerSpecs, pageMargin),
    [colors, headerSpecs, pageMargin]
  );

  const select = (next: JesusEventView) => {
    if (next === view) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onViewChange?.(next);
  };

  /*
    Where there is a Bible / Insight toggle (an event), the title sits at the left, as on a
    chapter. Everywhere else the bar is back arrow, title, menu, so the title is centred like
    every other page title — beside the arrow it read as the arrow's label ("back to Jesus").
  */
  const centredTitle = !view && !panel;

  const backButton = onBack ? (
    <Tappable
      onPress={onBack}
      style={styles.backButton}
      testID={backTestID}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
    >
      <Icon name={iconSpecs.back} size={headerSpecs.iconSize} color={headerSpecs.iconColor} />
    </Tappable>
  ) : null;

  const chevron = onTitlePress ? (
    <Icon name="chevron-down" size={iconSpecs.titleChevronSize} color={headerSpecs.iconColor} />
  ) : null;

  const titleContent = subtitle ? (
    <>
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={1} testID={titleTestID}>
          {title}
        </Text>
        {chevron}
      </View>
      <Text style={styles.subtitle} numberOfLines={1}>
        {subtitle}
      </Text>
    </>
  ) : (
    /*
        No second line to show, but the bar must stay the reader's
        two-line height or the menu button moves (the reason this line
        was reserved at all). So an invisible title + subtitle pair sets
        the height, and the real title is laid over it, centred —
        "the dropdown … is not centered in the height of the header".
        Measured by layout, not a guessed number, so it holds on both
        platforms and at any text size.
      */
    <View>
      <View style={styles.ghost} aria-hidden importantForAccessibility="no-hide-descendants">
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {chevron}
        </View>
        <Text style={styles.subtitle} numberOfLines={1}>
          {' '}
        </Text>
      </View>
      <View style={styles.centred}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1} testID={titleTestID}>
            {title}
          </Text>
          {chevron}
        </View>
      </View>
    </View>
  );

  const titleButton = onTitlePress ? (
    <Tappable
      onPress={onTitlePress}
      style={[styles.titleButton, centredTitle && styles.titleButtonCentred]}
      testID="jesus-selector-button"
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      {titleContent}
    </Tappable>
  ) : (
    <View
      style={[styles.titleButton, centredTitle && styles.titleButtonCentred]}
      accessibilityRole="header"
    >
      {titleContent}
    </View>
  );

  if (panel) {
    return (
      // The two-panel view is short on height, so the row starts right under the status bar, as
      // on a chapter's panels: the inset already leaves air above it
      <View
        style={[
          styles.header,
          styles.panelHeader,
          { paddingTop: Math.max(insets.top, spacing.md) },
        ]}
        testID={`jesus-header-${panel}`}
      >
        {panel === 'left' ? (
          <View style={styles.leading}>
            {backButton}
            {titleButton}
          </View>
        ) : (
          <View style={styles.panelActions}>
            <Tappable
              accessibilityLabel="Menu"
              hitSlop={6}
              onPress={onMenuPress}
              style={styles.iconButton}
              testID="hamburger-menu-button"
              accessibilityRole="button"
            >
              <Icon name="menu" size={headerSpecs.iconSize} color={headerSpecs.iconColor} />
            </Tappable>
          </View>
        )}
      </View>
    );
  }

  return (
    // Same padding the reader's ChapterHeader uses — top inset + md.
    <View style={[styles.header, { paddingTop: insets.top + spacing.md }]} testID="jesus-header">
      {centredTitle ? (
        <>
          <View style={styles.side}>{backButton}</View>
          {titleButton}
        </>
      ) : (
        <View style={styles.leading}>
          {backButton}
          {titleButton}
        </View>
      )}

      <View style={[styles.actions, centredTitle && styles.sideEnd]}>
        {view ? (
          <View style={styles.toggle}>
            <SwitcherIndicator slide={viewSlide} color={colors.gold} />
            {(['bible', 'insight'] as const).map((key, index) => (
              <Tappable
                key={key}
                onPress={() => select(key)}
                onLayout={viewSlide.onTabLayout(index)}
                style={[
                  styles.toggleItem,
                  view === key && !viewSlide.ready && styles.toggleItemActive,
                ]}
                testID={`jesus-view-${key}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: view === key }}
              >
                <SwitcherLabel
                  slide={viewSlide}
                  index={index}
                  activeColor={colors.onGold}
                  inactiveColor={headerSpecs.toggleLabelColor}
                  style={[styles.toggleText, view === key && styles.toggleTextActive]}
                  numberOfLines={1}
                >
                  {key === 'bible' ? 'Bible' : 'Insight'}
                </SwitcherLabel>
              </Tappable>
            ))}
          </View>
        ) : null}
        <Tappable
          accessibilityLabel="Menu"
          hitSlop={6}
          onPress={onMenuPress}
          style={styles.iconButton}
          testID="hamburger-menu-button"
          accessibilityRole="button"
        >
          <Icon name="menu" size={headerSpecs.iconSize} color={headerSpecs.iconColor} />
        </Tappable>
      </View>
    </View>
  );
}

/**
 * The reader's ChapterHeader styles (app/bible/[bookId]/[chapterNumber].tsx,
 * createHeaderStyles), value for value.
 *
 * The first shared Jesus bar was an approximation of it — its own padding, its
 * own toggle sizing, one line where the reader has two — and it showed: the
 * operator, on build 111, "it's not consistent with the old one, it should
 * have the same height so the buttons look similarly placed like the hamburger
 * menu". So nothing here is chosen; every number is the reader's.
 *
 * The bar is DARK in both themes, so its contents are coloured from the header
 * spec, never the body palette (textPrimary is dark in light mode).
 */
function createStyles(
  colors: Colors,
  headerSpecs: ReturnType<typeof getHeaderSpecs>,
  pageMargin: number
) {
  return StyleSheet.create({
    header: {
      minHeight: headerSpecs.height,
      backgroundColor: headerSpecs.backgroundColor,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: headerSpecs.lineColor,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      // The page margin, as the chapter's header: 16 on a phone, wider on a tablet
      paddingHorizontal: pageMargin,
      paddingBottom: spacing.sm,
    },
    // A panel's bar is as tall as its row, like a chapter's panels
    panelHeader: { minHeight: 0 },
    panelActions: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      minHeight: headerSpecs.rowHeight,
      marginRight: -spacing.xs,
    },
    leading: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      marginRight: spacing.sm,
      minHeight: headerSpecs.rowHeight,
    },
    backButton: { paddingVertical: spacing.xs, paddingRight: spacing.xs, marginLeft: -spacing.xs },
    titleButton: { padding: spacing.xs, flexShrink: 1 },
    titleButtonCentred: { flex: 1, alignItems: 'center' },
    // Centred title: the arrow and the menu each get a slot of the same width, so the title is
    // centred on the screen, not just between two icons of different sizes
    side: {
      width: SIDE_SLOT,
      minHeight: headerSpecs.rowHeight,
      flexDirection: 'row',
      alignItems: 'center',
    },
    // `actions` hangs 4 over the margin, so the slot is 4 wider to take up the same room
    sideEnd: { width: SIDE_SLOT + spacing.xs, justifyContent: 'flex-end' },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    ghost: { opacity: 0 },
    centred: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
    title: {
      fontSize: headerSpecs.titleFontSize,
      fontWeight: headerSpecs.titleFontWeight,
      color: headerSpecs.titleColor,
      flexShrink: 1,
    },
    subtitle: {
      fontSize: fontSizes.caption,
      fontWeight: headerSpecs.subtitleFontWeight,
      color: headerSpecs.subtitleColor,
      marginTop: 1,
    },
    // The menu icon, not its tap area, sits on the page margin
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
      marginRight: -spacing.xs,
    },
    iconButton: { padding: spacing.xs, justifyContent: 'center', alignItems: 'center' },
    // The header is dark in both themes, so the track and its labels come from the header spec
    toggle: {
      backgroundColor: headerSpecs.toggleTrackColor,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      flexDirection: 'row',
      gap: pillSpecs.switcher.inset,
    },
    toggleItem: {
      paddingHorizontal: 10,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.tabHeight,
      justifyContent: 'center',
      alignItems: 'center',
    },
    toggleItemActive: { backgroundColor: colors.gold },
    toggleText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      color: headerSpecs.toggleLabelColor,
      fontWeight: labelWeightOf(colors),
    },
    toggleTextActive: { color: colors.onGold, fontWeight: fontWeights.onGold },
  });
}

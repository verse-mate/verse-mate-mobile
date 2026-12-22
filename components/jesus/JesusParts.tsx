/**
 * Shared building blocks for the Jesus tab.
 *
 * The web client spreads these across several `Jesus*Parts.tsx` files; on
 * mobile they are small enough to live together, and keeping them in one place
 * makes the styling consistent across five screens without a component library.
 *
 * Everything here is presentational — no fetching, no navigation decisions — so
 * the screens stay readable and these stay testable without a router.
 */
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { useTheme } from '@/contexts/ThemeContext';
import { usePageMargin } from '@/hooks/use-page-margin';
import {
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  iconSpecs,
  interaction,
  labelWeightOf,
  pillSpecs,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';
import type { JesusEventCard } from '@/types/jesus';

type Colors = ReturnType<typeof getColors>;

/**
 * What a Jesus query is actually doing, for screens to branch on.
 *
 * `isLoading` is NOT enough. React Query pauses a query when `onlineManager`
 * reports offline — this app bridges that to NetInfo — and a paused query has
 * `isLoading: false` with `data: undefined`, because it never started. A screen
 * that branches on `isLoading` alone falls straight through to its empty state
 * and tells the reader the corpus is empty when the truth is that the request
 * was never made. That is the worst available answer: it is wrong, it looks
 * authoritative, and it gives them nothing to act on.
 */
/**
 * The distinct Gospels that record an event.
 *
 * The API lists one entry per PASSAGE, so an event John tells across three
 * passages comes back as `['John','John','John']`. Rendered raw that reads as
 * "John · John · John", and counted raw it makes a single-account event look
 * like it has three accounts — which is what decides whether the event screen
 * offers a Compare tab at all. Both bugs are the same missing dedupe.
 */
export function uniqueGospels(gospels: string[] | undefined | null): string[] {
  return gospels ? [...new Set(gospels)] : [];
}

export type QueryPhase = 'loading' | 'offline' | 'ready';

export function queryPhase(query: {
  isPending: boolean;
  fetchStatus: 'fetching' | 'paused' | 'idle';
}): QueryPhase {
  if (query.fetchStatus === 'paused') return 'offline';
  return query.isPending ? 'loading' : 'ready';
}

/** A full-bleed centred state, used for loading and for "nothing here". */
export function JesusPlaceholder({
  loading,
  message,
  testID,
}: {
  loading?: boolean;
  message?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  return (
    <View style={styles.placeholder} testID={testID}>
      {loading ? (
        <ActivityIndicator color={colors.goldText} />
      ) : (
        <Text style={styles.placeholderText}>{message}</Text>
      )}
    </View>
  );
}

/** Section heading with an optional count, used down every screen. */
export function SectionHeading({
  title,
  count,
  testID,
}: {
  title: string;
  count?: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  return (
    <View style={styles.headingRow} testID={testID}>
      <Text style={styles.heading}>{title}</Text>
      {count !== undefined && <Text style={styles.headingCount}>{count}</Text>}
    </View>
  );
}

/**
 * One event in a list.
 *
 * Shows the Gospels that record it, because "which accounts have this" is the
 * question the corpus is organised around and it is otherwise invisible until
 * you open the Compare tab.
 */
export function EventRow({
  event,
  onPress,
}: {
  event: JesusEventCard;
  onPress: (slug: string) => void;
}) {
  const { colors } = useTheme();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      onPress={() => onPress(event.slug)}
      testID={`jesus-event-${event.slug}`}
      accessibilityRole="button"
      accessibilityLabel={event.title}
    >
      <View style={styles.rowBody}>
        <View style={styles.rowTitleLine}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {event.title}
          </Text>
        </View>
        {event.summary ? (
          <Text style={styles.rowSummary} numberOfLines={2}>
            {event.summary}
          </Text>
        ) : null}
        {uniqueGospels(event.gospels).length ? (
          <Text style={styles.rowGospels}>{uniqueGospels(event.gospels).join(' · ')}</Text>
        ) : null}
      </View>
      <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
    </Pressable>
  );
}

function createStyles(colors: Colors, pageMargin: number) {
  return StyleSheet.create({
    placeholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxl,
      minHeight: 160,
    },
    placeholderText: {
      color: colors.textSecondary,
      fontSize: fontSizes.body,
      textAlign: 'center',
    },
    headingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: pageMargin,
      paddingTop: spacing.xl,
      paddingBottom: spacing.sm,
    },
    heading: {
      ...typography.heading,
      color: colors.textPrimary,
    },
    headingCount: { ...typography.label, color: colors.textTertiary },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      // Divider rule: every hairline runs edge to edge, so the row is padded, not inset
      paddingHorizontal: pageMargin,
      paddingVertical: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSecondary,
      gap: spacing.md,
    },
    rowPressed: { backgroundColor: colors.control },
    rowBody: { flex: 1, gap: spacing.xs },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center' },
    rowTitle: {
      flexShrink: 1,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    rowSummary: { fontSize: fontSizes.bodySmall, color: colors.textSecondary },
    navCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      // 16 inside, like every other list card (settings, highlights, the menu)
      paddingHorizontal: spacing.lg,
      marginHorizontal: pageMargin,
      marginBottom: spacing.sm,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
    },
    // The one emphasised card in a group: the gold see-through wash, no outline (the same
    // treatment as the chapter theme card)
    navCardEmphasis: { backgroundColor: colors.goldTint },
    navIcon: { width: 24, alignItems: 'center' },
    navTitle: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    navBlurb: { fontSize: fontSizes.bodySmall, color: colors.textTertiary, marginTop: 2 },
    navCount: { fontSize: fontSizes.bodySmall, color: colors.textTertiary },
    // JesusPill is always tappable and can be selected, so it is a chip, not a tag.
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      height: pillSpecs.chip.height,
      paddingHorizontal: pillSpecs.chip.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
    },
    pillActive: { backgroundColor: colors.gold },
    passageTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      alignSelf: 'flex-start',
      maxWidth: '100%',
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
    },
    passageTagOnBox: { backgroundColor: colors.control },
    passageTagText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      color: colors.textSecondary,
    },
    pillPressed: { opacity: interaction.pressedOpacity },
    pillText: {
      flexShrink: 1,
      fontSize: pillSpecs.chip.labelFontSize,
      fontWeight: labelWeightOf(colors),
      color: colors.textPrimary,
    },
    pillTextActive: { color: colors.onGold, fontWeight: fontWeights.onGold },
    pillCount: { fontSize: fontSizes.caption, color: colors.textTertiary },
    pillCountActive: { color: colors.onGold, fontWeight: fontWeights.onGold },
    rowGospels: { fontSize: fontSizes.caption, color: colors.textTertiary },
  });
}

/**
 * A browse row: title, blurb, count, chevron.
 *
 * This is the hub's and the list screens' one repeating unit — `JesusNavCard`
 * on web. It replaced a three-column grid of bare counts, which dropped the
 * blurb the taxonomy ships for every kind ("What He taught, and what it means")
 * and made the hub a wall of numbers.
 *
 * `emphasis` is the gold-washed treatment "Follow His Life" gets, so the one
 * chronological way in reads as the hero rather than as another row.
 */
export function JesusNavCard({
  title,
  blurb,
  count,
  emphasis,
  icon,
  onPress,
  testID,
}: {
  title: string;
  blurb?: string | null;
  count?: number;
  emphasis?: boolean;
  icon?: React.ReactNode;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? title : `${title}, ${count}`}
      style={({ pressed }) => [
        styles.navCard,
        emphasis && styles.navCardEmphasis,
        pressed && styles.rowPressed,
      ]}
    >
      {icon ? <View style={styles.navIcon}>{icon}</View> : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.navTitle}>{title}</Text>
        {blurb ? <Text style={styles.navBlurb}>{blurb}</Text> : null}
      </View>
      {count !== undefined && count > 0 ? <Text style={styles.navCount}>{count}</Text> : null}
      <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
    </Pressable>
  );
}

/**
 * A Bible reference as a tag: the one look for a reference that labels or opens a passage
 * (`pillSpecs.tag`, as above an event's passage and in the chapter Study tab). With `onPress` it
 * opens the passage and carries the book icon; without, it only labels the text under it.
 */
export function PassageTag({
  label,
  onPress,
  onBox,
  testID,
}: {
  label: string;
  onPress?: () => void;
  /** Inside a box rather than on the page: one step lighter so the tag still shows */
  onBox?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  const text = (
    <Text style={styles.passageTagText} numberOfLines={1}>
      {label}
    </Text>
  );
  if (!onPress) {
    return (
      <View style={[styles.passageTag, onBox && styles.passageTagOnBox]} testID={testID}>
        {text}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      style={({ pressed }) => [
        styles.passageTag,
        onBox && styles.passageTagOnBox,
        pressed && styles.pillPressed,
      ]}
    >
      <Icon name="book-outline" size={iconSizes.caption} color={colors.textSecondary} />
      {text}
    </Pressable>
  );
}

/** A theme chip — "Kingdom 51" — as used by Explore by Topic. */
export function JesusPill({
  label,
  count,
  active,
  onPress,
  testID,
}: {
  label: string;
  count?: number;
  active?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
      style={({ pressed }) => [
        styles.pill,
        active && styles.pillActive,
        pressed && styles.pillPressed,
      ]}
    >
      <Text style={[styles.pillText, active && styles.pillTextActive]} numberOfLines={1}>
        {label}
      </Text>
      {count !== undefined ? (
        <Text style={[styles.pillCount, active && styles.pillCountActive]}>{count}</Text>
      ) : null}
    </Pressable>
  );
}

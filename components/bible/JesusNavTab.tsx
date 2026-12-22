/**
 * The Jesus tab inside the Search drawer.
 *
 * This is how the feature is reached from the reader: on web it sits between New Testament and
 * Topics in the same selector, and a reader looking for Jesus opens the same list they open for
 * a book.
 *
 * Two modes, mirroring `BookSelector`:
 *  - idle: the Jesus home's own list (the same groups, in the same order, with the same counts
 *    and the same line under each title), drawn as the drawer's rows. The tab used to show a
 *    list of its own, so back from a page opened here landed on a home that looked like nothing
 *    the reader had seen. Now back returns to this drawer, on this tab, where the list was left
 *    (`from=drawer`, see `lib/jesus/drawer-return`).
 *  - searching: facets, not events, because someone typing "born again" wants the saying rather
 *    than the scene that contains it. That is the entries family (`/jesus/entries`), a different
 *    endpoint from the home's. Back from a searched page goes to the Jesus home (`from=search`).
 */
import { router } from 'expo-router';
import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { useJesusEntrySearch, useJesusOverview } from '@/hooks/jesus';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { jesusDrawerReturn } from '@/lib/jesus/drawer-return';
import { SERMONS } from '@/lib/jesus/sermons';
import {
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSpecs,
  interaction,
  lineHeights,
  spacing,
  typography,
} from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

interface NavRow {
  label: string;
  blurb?: string | null;
  count: number;
  to: string;
  testID: string;
}

interface NavGroup {
  key: string;
  title?: string;
  rows: NavRow[];
}

export function JesusNavTab({ query, onNavigate }: { query: string; onNavigate: () => void }) {
  const { colors } = useElevatedTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const overview = useJesusOverview();
  const search = useJesusEntrySearch(query);
  const term = query.trim();

  // Coming back from a page opened here, the list returns to where it was left
  const listRef = useRef<ScrollViewInstance>(null);
  const restoreY = useRef(jesusDrawerReturn.takeScroll());

  const groups = useMemo<NavGroup[]>(() => {
    const data = overview.data;
    if (!data) return [];
    const lifeCount = (data.periods ?? []).reduce((n, p) => n + (p.event_count ?? 0), 0);
    const all: NavGroup[] = [
      {
        key: 'top',
        rows: [
          {
            label: t('jesus.hub.life', 'Follow His Life'),
            blurb: t('jesus.hub.lifeBlurb', 'A chronological journey through His ministry'),
            count: lifeCount,
            to: '/jesus/life',
            testID: 'jesus-tab-follow-his-life',
          },
          {
            label: t('jesus.sermons.title', 'Sermons'),
            blurb: t(
              'jesus.sermons.hubBlurb',
              'The Sermon on the Mount and His other great teachings'
            ),
            count: SERMONS.length,
            to: '/jesus/sermons',
            testID: 'jesus-tab-sermons',
          },
        ],
      },
      ...(data.sections ?? []).map((section) => ({
        key: section.section,
        title: section.label ?? section.section,
        rows: (section.types ?? [])
          .filter((type) => (type.facet_count ?? 0) > 0)
          .map((type) => ({
            label: type.label,
            blurb: type.blurb,
            count: type.facet_count ?? 0,
            to: `/jesus/browse/${type.slug}`,
            testID: `jesus-tab-kind-${type.slug}`,
          })),
      })),
      {
        key: 'themes',
        title: t('jesus.hub.themes', 'Explore by Topic'),
        rows: (data.themes ?? []).map((theme) => ({
          label: theme.name,
          count: theme.event_count ?? 0,
          to: `/jesus/theme/${theme.slug}`,
          testID: `jesus-tab-theme-${theme.slug}`,
        })),
      },
      {
        key: 'studies',
        title: t('jesus.hub.studies', 'Popular Studies'),
        rows: (data.collections ?? []).map((collection) => ({
          label: collection.name,
          blurb: collection.subtitle,
          count: collection.event_count ?? 0,
          to: `/jesus/study/${collection.slug}`,
          testID: `jesus-tab-study-${collection.slug}`,
        })),
      },
    ];
    return all.filter((group) => group.rows.length > 0);
  }, [overview.data, t]);

  const open = (to: string) => {
    onNavigate();
    router.push(to as never);
  };
  // `from=drawer`: back from a page opened from the list returns to this drawer
  const go = (to: string) => {
    jesusDrawerReturn.opening();
    open(`${to}?from=drawer`);
  };

  if (term) {
    const entries = search.data ?? [];
    if (search.isPending) {
      return (
        <View style={styles.center}>
          <ActivityIndicator color={colors.goldText} />
        </View>
      );
    }
    if (entries.length === 0) {
      return (
        <View style={styles.center}>
          <Text style={styles.empty}>
            {t('jesus.hub.noResults', 'Nothing matches “{{query}}”', { query: term })}
          </Text>
        </View>
      );
    }
    return (
      <ScrollView testID="jesus-tab-results" keyboardShouldPersistTaps="handled">
        {entries.map((entry) => (
          <Pressable
            key={entry.slug}
            // The EVENT page, as the hub's own search opens — not /jesus/entry.
            // That screen read the entry off the top level of a response that
            // wraps it (`{ entry, passages, … }`), so every field was undefined:
            // a blank page with an empty title, which is how this search looked
            // broken while the same search from the hub worked. The events
            // endpoint resolves a facet slug to the event that carries it.
            // `from=search`: back from a searched page goes to the hub.
            onPress={() => open(`/jesus/event/${entry.slug}?from=search`)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            testID={`jesus-tab-entry-${entry.slug}`}
            accessibilityRole="button"
          >
            <View style={styles.rowText}>
              <Text style={styles.rowLabel} numberOfLines={1}>
                {entry.title}
              </Text>
              <Text style={styles.rowMeta}>
                {entry.kind_label}
                {entry.references?.[0] ? ` · ${entry.references[0].display}` : ''}
              </Text>
            </View>
            <Icon
              name="chevron-forward"
              size={iconSpecs.chevronSize}
              color={colors.textSecondary}
            />
          </Pressable>
        ))}
      </ScrollView>
    );
  }

  if (overview.isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.goldText} />
      </View>
    );
  }

  return (
    <ScrollView
      ref={listRef}
      testID="jesus-tab-list"
      keyboardShouldPersistTaps="handled"
      style={styles.fill}
      scrollEventThrottle={32}
      onScroll={(e) => jesusDrawerReturn.rememberScroll(e.nativeEvent.contentOffset.y)}
      onContentSizeChange={() => {
        if (restoreY.current === null) return;
        listRef.current?.scrollTo({ y: restoreY.current, animated: false });
        restoreY.current = null;
      }}
    >
      {groups.map((group) => (
        <View key={group.key}>
          {group.title ? (
            <View style={styles.header}>
              <Text style={styles.headerText} accessibilityRole="header">
                {group.title}
              </Text>
            </View>
          ) : null}
          {group.rows.map((row) => (
            <Pressable
              key={row.to}
              onPress={() => go(row.to)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              testID={row.testID}
              accessibilityRole="button"
            >
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                {row.blurb ? (
                  <Text style={styles.rowBlurb} numberOfLines={2}>
                    {row.blurb}
                  </Text>
                ) : null}
              </View>
              {row.count > 0 ? <Text style={styles.rowCount}>{row.count}</Text> : null}
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    fill: { flex: 1 },
    center: { padding: spacing.xxxl, alignItems: 'center' },
    empty: { fontSize: fontSizes.bodySmall, color: colors.textTertiary, textAlign: 'center' },
    // The drawer's own row, as on the Old, New and Topics tabs
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: controlSpecs.height,
      paddingVertical: spacing.sm,
      paddingHorizontal: drawerSpecs.sidePadding,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    pressed: { opacity: interaction.pressedOpacity },
    rowText: { flex: 1, gap: spacing.xs },
    // The small line under a title, as under a topic on the Topics tab
    rowBlurb: {
      fontSize: fontSizes.bodySmall,
      lineHeight: lineHeights.bodySmall,
      color: colors.textSecondary,
    },
    rowLabel: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      lineHeight: lineHeights.body,
      color: colors.textPrimary,
    },
    rowMeta: { fontSize: fontSizes.caption, color: colors.textTertiary },
    rowCount: { fontSize: fontSizes.bodySmall, color: colors.textTertiary },
    // The drawer's own group header, as "Recents" and "All books"
    header: {
      minHeight: controlSpecs.height,
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerText: { ...typography.eyebrow, color: colors.textSecondary, textAlign: 'center' },
  });
}

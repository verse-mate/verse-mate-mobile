/**
 * The Jesus tab inside the book selector.
 *
 * This is how the feature is reached — on web it sits between New Testament and
 * Topics in the same selector, and it is what the first mobile port replaced
 * with a hamburger-menu item. A reader looking for Jesus opens the same list
 * they open for a book.
 *
 * Two modes, mirroring `BookSelector`:
 *  - idle: browse rows — Follow His Life, Sermons, then every kind, then every study,
 *    each with its count — with "Open the Jesus section →" for the hub fixed under the list.
 *  - searching: facets, not events, because someone typing "born again" wants
 *    the saying rather than the scene that contains it. That is the entries
 *    family (`/jesus/entries`), a different endpoint from the hub's.
 */
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { useJesusEntriesOverview, useJesusEntrySearch } from '@/hooks/jesus';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { SERMONS } from '@/lib/jesus/sermons';
import {
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSpecs,
  interaction,
  spacing,
} from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

interface NavRow {
  label: string;
  count: number;
  to: string;
  testID: string;
}

export function JesusNavTab({ query, onNavigate }: { query: string; onNavigate: () => void }) {
  const { colors } = useElevatedTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const overview = useJesusEntriesOverview();
  const search = useJesusEntrySearch(query);
  const term = query.trim();

  const rows = useMemo<NavRow[]>(() => {
    const data = overview.data;
    if (!data) return [];
    const lifeCount = (data.periods ?? []).reduce((n, p) => n + (p.entry_count ?? 0), 0);
    return [
      {
        label: t('jesus.hub.life', 'Follow His Life'),
        count: lifeCount,
        to: '/jesus/life',
        testID: 'jesus-tab-follow-his-life',
      },
      // Curated in the app (lib/jesus/sermons) rather than served as a kind:
      // the corpus has no sermon grouping, and this is where a whole sermon
      // is read.
      {
        label: t('jesus.sermons.title', 'Sermons'),
        count: SERMONS.length,
        to: '/jesus/sermons',
        testID: 'jesus-tab-sermons',
      },
      ...(data.sections ?? []).flatMap((section) =>
        (section.kinds ?? []).map((kind) => ({
          label: kind.label,
          count: kind.entry_count,
          to: `/jesus/browse/${kind.slug}`,
          testID: `jesus-tab-kind-${kind.slug}`,
        }))
      ),
      ...(data.collections ?? []).map((collection) => ({
        label: collection.name,
        count: collection.entry_count,
        to: `/jesus/study/${collection.slug}`,
        testID: `jesus-tab-study-${collection.slug}`,
      })),
    ];
  }, [overview.data, t]);

  const go = (to: string) => {
    onNavigate();
    router.push(to as never);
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
            onPress={() => go(`/jesus/event/${entry.slug}?from=search`)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            testID={`jesus-tab-entry-${entry.slug}`}
            accessibilityRole="button"
          >
            <View style={{ flex: 1 }}>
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
    <View style={styles.fill}>
      <ScrollView testID="jesus-tab-list" keyboardShouldPersistTaps="handled" style={styles.fill}>
        {rows.map((row) => (
          <Pressable
            key={row.to}
            onPress={() => go(row.to)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            testID={row.testID}
            accessibilityRole="button"
          >
            <Text style={styles.rowLabel}>{row.label}</Text>
            {row.count > 0 ? <Text style={styles.rowCount}>{row.count}</Text> : null}
            <Icon
              name="chevron-forward"
              size={iconSpecs.chevronSize}
              color={colors.textSecondary}
            />
          </Pressable>
        ))}
      </ScrollView>
      {/*
        The way to the Jesus page stays in view under the list. As the list's last row it was only
        found after scrolling past some twenty rows.
      */}
      <Pressable
        onPress={() => go('/jesus')}
        style={({ pressed }) => [styles.hubRow, pressed && styles.pressed]}
        testID="jesus-tab-open-hub"
        accessibilityRole="button"
      >
        <Text style={styles.hubText}>{t('jesus.tab.openHub', 'Open the Jesus section →')}</Text>
      </Pressable>
    </View>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    center: { padding: spacing.xxxl, alignItems: 'center' },
    empty: { fontSize: fontSizes.bodySmall, color: colors.textTertiary, textAlign: 'center' },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      // The drawer's own margin, like the search field above and the book rows on the other
      // tabs. Padded, not inset: the hairline under the row runs edge to edge
      paddingHorizontal: drawerSpecs.sidePadding,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSecondary,
    },
    pressed: { opacity: interaction.pressedOpacity },
    rowLabel: { flex: 1, fontSize: fontSizes.body, color: colors.textPrimary },
    rowMeta: { fontSize: fontSizes.caption, color: colors.textTertiary, marginTop: 2 },
    rowCount: { fontSize: fontSizes.bodySmall, color: colors.textTertiary },
    fill: { flex: 1 },
    // Fixed under the list: as tall as a button, with the rows' own hairline where they pass under
    hubRow: {
      height: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSecondary,
    },
    hubText: {
      fontSize: fontSizes.bodySmall,
      color: colors.goldText,
      fontWeight: fontWeights.regular,
    },
  });
}

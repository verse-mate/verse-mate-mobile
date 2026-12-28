import { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  Card,
  Chevron,
  PlanCover,
  PrimaryButton,
  RowCard,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Tappable } from '@/components/ui/Tappable';
import type { PlanCard, PlanShelf } from '@/lib/reading-plans/types';
import { fontWeights, interaction, pageSpecs, radii, spacing } from '@/theme/tokens';
import { daysOf, Heading, Home, openNothing, Picture, RunLines, Scroll, Search } from './parts';

const FITS_WITHOUT_SEE_ALL = 3;
const NEXT_CARD_SHOWS = 24;
const TILE_PICTURE = 44;

export const FindShelves = () => (
  <Home
    option="shelves"
    tab="find"
    render={({ shelves }) => {
      const featured = shelves.find((s) => s.slug === 'featured')?.plans ?? [];
      const topics = shelves.find((s) => s.slug === 'by-theme')?.plans ?? [];
      const rest = shelves.filter((s) => s.slug !== 'featured' && s.slug !== 'by-theme');
      return (
        <Scroll>
          <Carousel plans={featured} />
          <Search />
          <Topics plans={topics} />
          {rest.map((shelf) => (
            <Shelf key={shelf.slug} shelf={shelf} />
          ))}
        </Scroll>
      );
    }}
  />
);

function Carousel({ plans }: { plans: PlanCard[] }) {
  const { colors } = usePalette();
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(0);
  const card = width - pageSpecs.sidePadding * 2 - NEXT_CARD_SHOWS;
  const step = card + pageSpecs.itemGap;
  return (
    <View style={styles.carousel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          const end = contentOffset.x >= contentSize.width - layoutMeasurement.width - 1;
          setAt(end ? plans.length - 1 : Math.round(contentOffset.x / step));
        }}
        contentContainerStyle={styles.row}
      >
        {plans.map((plan, i) => (
          <Tappable
            key={plan.slug}
            accessibilityRole="button"
            accessibilityLabel={`${plan.title}, ${daysOf(plan)}, ${i + 1} of ${plans.length}`}
            onPress={openNothing}
            style={{ width: card }}
          >
            <PlanCover slug={plan.slug} title={plan.title} detail={daysOf(plan)} size="hero" />
          </Tappable>
        ))}
      </ScrollView>
      <View style={styles.dots} accessible={false}>
        {plans.map((plan, i) => (
          <View
            key={plan.slug}
            style={[
              styles.dot,
              { backgroundColor: i === at ? colors.gold : colors.control },
              i === at && styles.dotOn,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function Topics({ plans }: { plans: PlanCard[] }) {
  const { colors } = usePalette();
  const rows = [plans.filter((_, i) => i % 2 === 0), plans.filter((_, i) => i % 2 === 1)];
  return (
    <View style={styles.section}>
      <View style={styles.side}>
        <Heading>Topics</Heading>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.tiles}>
          {rows.map((row) => (
            <View key={row[0]?.slug} style={styles.tileRow}>
              {row.map((plan) => (
                <Tappable
                  key={plan.slug}
                  accessibilityRole="button"
                  accessibilityLabel={plan.title}
                  onPress={openNothing}
                  style={[
                    styles.tile,
                    { backgroundColor: colors.card, borderColor: colors.control },
                  ]}
                >
                  <Picture slug={plan.slug} style={styles.tilePicture} />
                  <Text style={[text.body, { color: colors.textPrimary }]}>{plan.title}</Text>
                </Tappable>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Shelf({ shelf }: { shelf: PlanShelf }) {
  const { colors } = usePalette();
  return (
    <View style={styles.section}>
      <View style={[styles.side, styles.headingRow]}>
        <Heading>{shelf.title}</Heading>
        {shelf.plans.length > FITS_WITHOUT_SEE_ALL ? (
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={`See all, ${shelf.title}`}
            onPress={openNothing}
            hitSlop={{ top: 8, bottom: 8 }}
            style={styles.seeAll}
          >
            <Text style={[text.label, { color: colors.goldText }]}>See All</Text>
          </Tappable>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {shelf.plans.map((plan) => (
          <Tappable
            key={plan.slug}
            accessibilityRole="button"
            accessibilityLabel={`${plan.title}, ${daysOf(plan)}`}
            onPress={openNothing}
            style={styles.card}
          >
            <Picture slug={plan.slug} style={styles.cardPicture} />
            <Text
              numberOfLines={2}
              style={[text.body, styles.cardTitle, { color: colors.textPrimary }]}
            >
              {plan.title}
            </Text>
            <Text style={[text.label, { color: colors.textSecondary }]}>{daysOf(plan)}</Text>
          </Tappable>
        ))}
      </ScrollView>
    </View>
  );
}

export const MyShelves = () => (
  <Home
    option="shelves"
    tab="my-plans"
    render={({ active: [latest, ...others] }) => (
      <Scroll>
        <View style={[styles.side, styles.mine]}>
          <Latest run={latest} />
          <Card>
            {others.map((run, i) => (
              <RowCard
                cover
                key={run.slug}
                last={i === others.length - 1}
                label={run.title}
                onPress={openNothing}
              >
                <PlanCover slug={run.slug} title={run.title} size="row" />
                <View style={styles.rowBody}>
                  <RunTitle title={run.title} />
                  <RunLines run={run} />
                </View>
                <Chevron />
              </RowCard>
            ))}
          </Card>
        </View>
      </Scroll>
    )}
  />
);

function RunTitle({ title }: { title: string }) {
  const { colors } = usePalette();
  return (
    <Text numberOfLines={2} style={[text.rowTitle, { color: colors.textPrimary }]}>
      {title}
    </Text>
  );
}

function Latest({ run }: { run: Parameters<typeof RunLines>[0]['run'] }) {
  return (
    <Card>
      <PlanCover slug={run.slug} title={run.title} size="hero" />
      <View style={styles.latestBody}>
        <RunLines run={run} />
        <View style={styles.latestButton}>
          <PrimaryButton title="Go to Today" onPress={openNothing} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  side: { paddingHorizontal: pageSpecs.sidePadding },
  row: { paddingHorizontal: pageSpecs.sidePadding, gap: pageSpecs.itemGap },
  section: { gap: pageSpecs.labelGap },
  carousel: { gap: spacing.md },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radii.full },
  dotOn: { width: 24 },
  tiles: { paddingHorizontal: pageSpecs.sidePadding, gap: spacing.sm },
  tileRow: { flexDirection: 'row', gap: spacing.sm },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingLeft: spacing.sm,
    paddingRight: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  tilePicture: { width: TILE_PICTURE, height: TILE_PICTURE, borderRadius: radii.full },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  seeAll: { minHeight: 28, minWidth: interaction.minTapSize, justifyContent: 'center' },
  card: { width: 216 },
  cardPicture: { width: 216, height: 144, borderRadius: radii.lg },
  cardTitle: { fontWeight: fontWeights.semibold, marginTop: spacing.sm },
  mine: { gap: pageSpecs.itemGap },
  rowBody: { flex: 1, gap: spacing.xs },
  latestBody: { padding: pageSpecs.boxPadding, gap: spacing.sm },
  latestButton: { marginTop: spacing.sm },
});

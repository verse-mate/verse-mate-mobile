import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import type { PlanCard, PlanShelf } from '@/lib/reading-plans/types';
import {
  fontWeights,
  iconSizes,
  labelWeightOf,
  pageSpecs,
  pillSpecs,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';
import {
  daysOf,
  everyPlanOnce,
  Home,
  openNothing,
  Picture,
  RunLines,
  Scroll,
  Search,
} from './parts';

const ALL = 'all';

export const FindWall = () => (
  <Home option="wall" tab="find" render={({ shelves }) => <Wall shelves={shelves} />} />
);

function Wall({ shelves }: { shelves: PlanShelf[] }) {
  const [chosen, setChosen] = useState(ALL);
  const filters = [
    { slug: ALL, title: 'All' },
    ...shelves.filter((shelf) => shelf.slug !== 'featured'),
  ];
  const plans =
    chosen === ALL
      ? everyPlanOnce(shelves)
      : (shelves.find((shelf) => shelf.slug === chosen)?.plans ?? []);
  const leads = plans.length % 2 === 1;
  return (
    <Scroll>
      <View style={styles.tools}>
        <Search />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {filters.map(({ slug, title }) => (
            <Chip key={slug} title={title} on={slug === chosen} onPress={() => setChosen(slug)} />
          ))}
        </ScrollView>
      </View>
      <View style={styles.wall}>
        {plans.map((plan, i) => (
          <Tile key={plan.slug} plan={plan} wide={leads && i === 0} />
        ))}
      </View>
    </Scroll>
  );
}

function Chip({ title, on, onPress }: { title: string; on: boolean; onPress: () => void }) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={[styles.chip, { backgroundColor: on ? colors.gold : colors.control }]}
    >
      {on ? <Icon name="checkmark" size={iconSizes.small} color={colors.onGold} /> : null}
      <Text
        style={[
          text.label,
          on
            ? { color: colors.onGold, fontWeight: fontWeights.onGold }
            : { color: colors.textPrimary, fontWeight: labelWeightOf(colors) },
        ]}
      >
        {title}
      </Text>
    </Tappable>
  );
}

function Tile({ plan, wide }: { plan: PlanCard; wide: boolean }) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={`${plan.title}, ${daysOf(plan)}`}
      onPress={openNothing}
      style={wide ? styles.wide : styles.half}
    >
      <Picture slug={plan.slug} style={wide ? styles.widePicture : styles.halfPicture}>
        <View style={wide ? styles.wideWords : styles.words}>
          <Text
            numberOfLines={3}
            style={[wide ? typography.title : styles.name, { color: colors.white }]}
          >
            {plan.title}
          </Text>
          <Text style={[text.label, { color: colors.white }]}>{daysOf(plan)}</Text>
        </View>
      </Picture>
    </Tappable>
  );
}

export const MyWall = () => {
  const { colors } = usePalette();
  return (
    <Home
      option="wall"
      tab="my-plans"
      render={({ active, onFind }) => (
        <Scroll>
          <View style={[styles.wall, styles.mine]}>
            {active.map((run) => (
              <Tappable
                key={run.slug}
                accessibilityRole="button"
                accessibilityLabel={run.title}
                onPress={openNothing}
                style={[styles.half, styles.run]}
              >
                <Picture slug={run.slug} style={styles.halfPicture} />
                <Text numberOfLines={2} style={[styles.name, { color: colors.textPrimary }]}>
                  {run.title}
                </Text>
                <RunLines run={run} />
              </Tappable>
            ))}
            <Tappable
              accessibilityRole="button"
              onPress={onFind}
              style={[
                styles.half,
                styles.halfPicture,
                styles.find,
                { backgroundColor: colors.card, borderColor: colors.control },
              ]}
            >
              <Icon name="add" size={iconSizes.large} color={colors.goldText} />
              <Text style={[text.body, { color: colors.goldText }]}>Find a plan</Text>
            </Tappable>
          </View>
        </Scroll>
      )}
    />
  );
};

const styles = StyleSheet.create({
  tools: { gap: spacing.lg },
  chips: { paddingHorizontal: pageSpecs.sidePadding, gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: pillSpecs.chip.height,
    paddingHorizontal: pillSpecs.chip.paddingHorizontal,
    borderRadius: pillSpecs.radius,
  },
  wall: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: pageSpecs.itemGap,
    paddingHorizontal: pageSpecs.sidePadding,
    marginTop: -spacing.md,
  },
  mine: { rowGap: spacing.xxl, marginTop: 0 },
  wide: { width: '100%' },
  half: { width: '48.3%' },
  widePicture: { width: '100%', aspectRatio: 3 / 2, borderRadius: radii.lg },
  halfPicture: { width: '100%', aspectRatio: 1, borderRadius: radii.lg },
  words: { padding: spacing.md },
  wideWords: { padding: spacing.lg },
  name: { ...typography.body, fontWeight: fontWeights.semibold },
  run: { gap: spacing.xs },
  find: {
    width: '48.3%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderWidth: 1,
  },
});

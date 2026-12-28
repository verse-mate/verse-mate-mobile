import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { text, usePalette } from '@/components/reading-plans/ui';
import { Tappable } from '@/components/ui/Tappable';
import type { PlanCard, RunSummary } from '@/lib/reading-plans/types';
import { fontWeights, pageSpecs, radii, spacing, typography } from '@/theme/tokens';
import {
  daysOf,
  everyPlanOnce,
  firstDayAhead,
  Heading,
  Home,
  openNothing,
  Picture,
  RunLines,
  Scroll,
  Search,
  sentenceOf,
  todaysReadingOf,
} from './parts';

const LENGTHS = [
  { title: 'A week', upTo: 10 },
  { title: 'About a month', upTo: 45 },
  { title: 'Three months', upTo: 120 },
  { title: 'A year', upTo: 366 },
];

const byLength = (plans: PlanCard[]) =>
  LENGTHS.map(({ title, upTo }, i) => ({
    title,
    plans: plans
      .filter((p) => p.durationDays <= upTo && p.durationDays > (LENGTHS[i - 1]?.upTo ?? 0))
      .sort((a, b) => a.durationDays - b.durationDays),
  }));

export const FindTime = () => (
  <Home
    option="time"
    tab="find"
    render={({ shelves }) => {
      const plans = everyPlanOnce(shelves);
      return (
        <Scroll flush>
          <Lead plan={plans[0]} />
          <Search />
          {byLength(plans).map((group) => (
            <Group key={group.title} title={group.title}>
              {group.plans.map((plan) => (
                <PlanRow key={plan.slug} plan={plan} />
              ))}
            </Group>
          ))}
        </Scroll>
      );
    }}
  />
);

function Lead({ plan }: { plan: PlanCard }) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={`${plan.title}, ${daysOf(plan)}`}
      onPress={openNothing}
    >
      <Picture slug={plan.slug} style={styles.lead}>
        <View style={styles.leadWords}>
          <Text style={[typography.title, { color: colors.white }]}>{plan.title}</Text>
          <Text numberOfLines={3} style={[text.label, { color: colors.white }]}>
            {sentenceOf(plan.slug)}
          </Text>
        </View>
      </Picture>
    </Tappable>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Heading>{title}</Heading>
      {children}
    </View>
  );
}

function PlanRow({ plan }: { plan: PlanCard }) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={`${plan.title}, ${daysOf(plan)}`}
      onPress={openNothing}
      style={styles.row}
    >
      <Picture slug={plan.slug} style={styles.rowPicture} />
      <View style={styles.rowBody}>
        <Text style={[styles.name, { color: colors.textPrimary }]}>{plan.title}</Text>
        <Text numberOfLines={2} style={[text.label, { color: colors.textSecondary }]}>
          {sentenceOf(plan.slug)}
        </Text>
        <Text style={[text.caption, styles.days, { color: colors.textTertiary }]}>
          {daysOf(plan)}
        </Text>
      </View>
    </Tappable>
  );
}

export const MyTime = () => (
  <Home
    option="time"
    tab="my-plans"
    render={({ active }) => (
      <Scroll>
        <Group title="Read today">
          {active
            .filter((run) => !firstDayAhead(run))
            .map((run) => (
              <RunRow key={run.slug} run={run} title={todaysReadingOf(run.slug)} from={run.title} />
            ))}
        </Group>
        <Group title="Starts later">
          {active.filter(firstDayAhead).map((run) => (
            <RunRow key={run.slug} run={run} title={run.title} />
          ))}
        </Group>
      </Scroll>
    )}
  />
);

function RunRow({ run, title, from }: { run: RunSummary; title: string; from?: string }) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={from ? `${title}, ${from}` : title}
      onPress={openNothing}
      style={styles.row}
    >
      <Picture slug={run.slug} style={styles.rowPicture} />
      <View style={styles.rowBody}>
        <Text style={[from ? text.titleSm : styles.name, { color: colors.textPrimary }]}>
          {title}
        </Text>
        {from ? <Text style={[text.label, { color: colors.textPrimary }]}>{from}</Text> : null}
        <RunLines run={run} />
      </View>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  lead: { width: '100%', aspectRatio: 4 / 3 },
  leadWords: { padding: pageSpecs.sidePadding, gap: spacing.xs },
  group: { paddingHorizontal: pageSpecs.sidePadding, gap: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-start' },
  rowPicture: { width: 126, height: 84, borderRadius: radii.md },
  rowBody: { flex: 1, gap: spacing.xs },
  name: { ...typography.body, fontWeight: fontWeights.semibold },
  days: { fontVariant: ['tabular-nums'] },
});

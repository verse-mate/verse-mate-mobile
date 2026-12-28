import { Image } from 'expo-image';
import { router } from 'expo-router';
import { type ReactNode, useId, useState } from 'react';
import { ScrollView, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Completed } from '@/app/plans/index';
import { planCovers } from '@/components/reading-plans/covers';
import {
  Header,
  PlanProgress,
  StreakCounter,
  Tabs,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { SearchField } from '@/components/ui/SearchField';
import { usePlanCatalog, usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import type { PlanCard, PlanShelf, RunSummary } from '@/lib/reading-plans/types';
import { pageSpecs, pillSpecs, spacing, typography } from '@/theme/tokens';
import extra from './not-on-the-server.json';

export type OptionName = 'shelves' | 'wall' | 'time';
type HomeTab = 'my-plans' | 'find' | 'completed';

const TABS: { key: HomeTab; label: string }[] = [
  { key: 'my-plans', label: 'My Plans' },
  { key: 'find', label: 'Find Plans' },
  { key: 'completed', label: 'Completed' },
];

export const sentenceOf = (slug: string) => (extra.sentences as Record<string, string>)[slug] ?? '';
export const todaysReadingOf = (slug: string) =>
  (extra.todaysReading as Record<string, string>)[slug] ?? '';

const FIRST_DAY_AHEAD: Record<string, string> = { hope: 'January 4' };
export const firstDayAhead = (run: RunSummary) => FIRST_DAY_AHEAD[run.slug];

export const dayLine = (run: RunSummary) => {
  const ahead = firstDayAhead(run);
  return ahead ? `Starts ${ahead}` : `Day ${run.dayDue} of ${run.durationDays}`;
};
export const daysOf = (plan: PlanCard) => `${plan.durationDays} days`;

export const everyPlanOnce = (shelves: PlanShelf[]) => [
  ...new Map(shelves.flatMap((shelf) => shelf.plans).map((plan) => [plan.slug, plan])).values(),
];

export const openNothing = () => {};

export function Home({
  option,
  tab,
  render,
}: {
  option: OptionName;
  tab: 'my-plans' | 'find';
  render: (data: { shelves: PlanShelf[]; active: RunSummary[]; onFind: () => void }) => ReactNode;
}) {
  const { colors } = usePalette();
  const catalog = usePlanCatalog();
  const list = usePlanList({ enabled: true });
  const [completed, setCompleted] = useState(false);
  const go = (key: HomeTab) => {
    setCompleted(key === 'completed');
    if (key !== 'completed' && key !== tab) router.push(`/noticket-100-design/${key}/${option}`);
  };
  const ready = catalog.data && list.data;
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header
        title="Reading Plans"
        onBack={openNothing}
        right={list.data ? <StreakCounter count={list.data.currentStreak} /> : null}
      />
      <Tabs items={TABS} active={completed ? 'completed' : tab} onChange={go} />
      {completed ? <Completed list={list} onFind={() => go('find')} /> : null}
      {!completed && ready
        ? render({
            shelves: catalog.data.shelves,
            active: list.data.active,
            onFind: () => go('find'),
          })
        : null}
    </View>
  );
}

export function Scroll({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return (
    <ScrollView
      contentContainerStyle={[styles.scroll, flush && styles.scrollFlush]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Search() {
  const [typed, setTyped] = useState('');
  return (
    <View style={styles.side}>
      <SearchField value={typed} onChangeText={setTyped} placeholder="Search plans" />
    </View>
  );
}

export function Heading({ children }: { children: string }) {
  const { colors } = usePalette();
  return (
    <Text accessibilityRole="header" style={[typography.heading, { color: colors.textPrimary }]}>
      {children}
    </Text>
  );
}

export function Picture({
  slug,
  style,
  children,
}: {
  slug: string;
  style: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { colors } = usePalette();
  const shade = useId();
  return (
    <View style={[styles.picture, { backgroundColor: colors.control }, style]}>
      <Image source={planCovers[slug]} style={StyleSheet.absoluteFill} contentFit="cover" />
      {children ? (
        <View style={styles.shaded}>
          <View pointerEvents="none" style={styles.shade}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={colors.black} stopOpacity={0} />
                  <Stop offset="0.3" stopColor={colors.black} stopOpacity={0.6} />
                  <Stop offset="1" stopColor={colors.black} stopOpacity={0.8} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${shade})`} />
            </Svg>
          </View>
          {children}
        </View>
      ) : null}
    </View>
  );
}

export function RunLines({ run }: { run: RunSummary }) {
  const { colors } = usePalette();
  return (
    <>
      <Text style={[text.label, styles.tabular, { color: colors.textSecondary }]}>
        {dayLine(run)}
      </Text>
      {firstDayAhead(run) ? null : <PlanProgress percent={run.progressPercent} />}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  side: { paddingHorizontal: pageSpecs.sidePadding },
  scroll: {
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    paddingBottom: spacing.huge,
    gap: pageSpecs.sectionGap,
  },
  scrollFlush: { paddingTop: spacing.sm },
  picture: { overflow: 'hidden', justifyContent: 'flex-end' },
  shaded: { paddingTop: spacing.huge },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -1 },
  tabular: { fontVariant: ['tabular-nums'] },
});

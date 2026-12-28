import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ListFailure, NoLongerFollowed } from '@/app/plans/index';
import {
  Card,
  Chevron,
  Loading,
  Notice,
  PlanCover,
  PlanProgress,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Tappable } from '@/components/ui/Tappable';
import type { usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import type { RunSummary } from '@/lib/reading-plans/types';
import { pageSpecs, pillSpecs, spacing } from '@/theme/tokens';
import { useNewWords } from './copy';
import { TODAY } from './state';

const SIDE_BY_SIDE_FROM = 600;
const SIDE_COVER = 320;

const openRun = (run: RunSummary) => router.push(`/plans/run/${run.subscriptionId}`);
const begun = (run: RunSummary) => run.startDate <= TODAY;

export function MyPlans({
  list,
  signedIn,
  noLongerFollowed,
  onFind,
}: {
  list: ReturnType<typeof usePlanList>;
  signedIn: boolean;
  noLongerFollowed?: boolean;
  onFind: () => void;
}) {
  const { t } = useTranslation();
  if (!signedIn)
    return (
      <Notice
        icon="book-outline"
        title={t('reading_plans.home.signedOutTitle')}
        body={t('reading_plans.home.signedOutBody')}
        action={
          <View style={styles.actions}>
            <PrimaryButton
              title={t('reading_plans.home.signIn')}
              onPress={() => router.push('/auth/login')}
            />
            <SecondaryButton title={t('reading_plans.home.browsePlans')} onPress={onFind} />
          </View>
        }
      />
    );
  if (list.isPending) return <Loading />;
  if (!list.data) return <ListFailure list={list} />;
  const { active } = list.data;
  if (active.length === 0)
    return (
      <Notice
        icon="calendar-outline"
        title={t('reading_plans.home.emptyTitle')}
        body={t('reading_plans.home.emptyBody')}
        action={<PrimaryButton title={t('reading_plans.common.findAPlan')} onPress={onFind} />}
      />
    );
  const latest = active.find(begun) ?? active[0];
  const others = active.filter((run) => run !== latest);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {noLongerFollowed ? <NoLongerFollowed /> : null}
      <Latest run={latest} />
      {others.length > 0 ? (
        <Card>
          {others.map((run, i) => (
            <Row key={run.subscriptionId} run={run} last={i === others.length - 1} />
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}

function useDayLine(run: RunSummary) {
  const { t } = useTranslation();
  const words = useNewWords();
  return begun(run)
    ? t('reading_plans.common.dayOf', { day: run.dayDue, total: run.durationDays })
    : words.startsOn(run.startDate);
}

function Progress({ run }: { run: RunSummary }) {
  const { colors } = usePalette();
  const day = useDayLine(run);
  return (
    <>
      <Text style={[text.label, styles.tabular, { color: colors.textSecondary }]}>{day}</Text>
      {begun(run) || run.completedDays > 0 ? <PlanProgress percent={run.progressPercent} /> : null}
    </>
  );
}

function Latest({ run }: { run: RunSummary }) {
  const { t } = useTranslation();
  const words = useNewWords();
  const sideBySide = useWindowDimensions().width >= SIDE_BY_SIDE_FROM;
  return (
    <Card style={sideBySide ? styles.sideBySide : undefined}>
      <Tappable
        accessible={false}
        focusable={false}
        onPress={() => openRun(run)}
        style={sideBySide ? styles.sideCover : undefined}
      >
        <PlanCover slug={run.slug} title={run.title} size="hero" />
      </Tappable>
      <View style={[styles.latestBody, sideBySide && styles.flex]}>
        <Progress run={run} />
        <View style={styles.latestButton}>
          <PrimaryButton
            title={begun(run) ? t('reading_plans.plan.goToToday') : words.openDayOne}
            onPress={() => openRun(run)}
          />
        </View>
      </View>
    </Card>
  );
}

function Row({ run, last }: { run: RunSummary; last: boolean }) {
  const { colors } = usePalette();
  const day = useDayLine(run);
  return (
    <RowCard cover last={last} label={`${run.title}, ${day}`} onPress={() => openRun(run)}>
      <PlanCover slug={run.slug} title={run.title} size="row" />
      <View style={styles.rowBody}>
        <Text numberOfLines={2} style={[text.rowTitle, { color: colors.textPrimary }]}>
          {run.title}
        </Text>
        <Progress run={run} />
      </View>
      <Chevron />
    </RowCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { gap: spacing.md },
  page: {
    padding: pageSpecs.sidePadding,
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    paddingBottom: spacing.huge,
    gap: pageSpecs.itemGap,
  },
  tabular: { fontVariant: ['tabular-nums'] },
  sideBySide: { flexDirection: 'row', alignItems: 'center' },
  sideCover: { width: SIDE_COVER },
  latestBody: { padding: pageSpecs.boxPadding, gap: spacing.sm },
  latestButton: { marginTop: spacing.sm },
  rowBody: { flex: 1, gap: spacing.xs },
});

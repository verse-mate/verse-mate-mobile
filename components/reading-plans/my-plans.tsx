import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import {
  planLoadFailure,
  type usePlanList,
  usePlanToday,
} from '@/hooks/reading-plans/use-plan-progress';
import type { RunSummary } from '@/lib/reading-plans/types';
import { pageSpecs, pillSpecs, spacing } from '@/theme/tokens';
import { formatPlanDate } from './format';
import {
  Card,
  Chevron,
  LoadError,
  Loading,
  Notice,
  PlanCover,
  PlanProgress,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  text,
  usePalette,
  WrongDate,
} from './ui';

const SIDE_BY_SIDE_FROM = 600;
const SIDE_COVER = 320;

/** Why the reader is here and not in the plan they tapped: only the first is about a reminder */
export type WhyHere = 'no-longer-followed' | 'not-followed';

export type ListQuery = ReturnType<typeof usePlanList>;

const openRun = (run: RunSummary) => router.push(`/plans/run/${run.subscriptionId}`);

export function ListFailure({ list }: { list: ListQuery }) {
  const { t } = useTranslation();
  if (planLoadFailure(list.error) === 'wrong-date') return <WrongDate />;
  return (
    <LoadError what={t('reading_plans.errors.whatYourPlans')} onRetry={() => list.refetch()} />
  );
}

export function MyPlans({
  list,
  signedIn,
  restoring,
  notice,
  onFind,
}: {
  list: ListQuery;
  signedIn: boolean;
  restoring: boolean;
  notice: WhyHere | undefined;
  onFind: () => void;
}) {
  const { t } = useTranslation();
  const today = usePlanToday();
  if (restoring) return <Loading />;
  if (!signedIn) {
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
              testID="plans-sign-in"
            />
            <SecondaryButton title={t('reading_plans.home.browsePlans')} onPress={onFind} />
          </View>
        }
      />
    );
  }
  if (list.isPending) return <Loading />;
  if (list.isError && !list.data) return <ListFailure list={list} />;
  const { active } = list.data;
  if (active.length === 0)
    return (
      <View style={styles.flex}>
        {notice ? (
          <View style={styles.emptyBanner}>
            <NoLongerFollowed notice={notice} />
          </View>
        ) : null}
        <Notice
          icon="calendar-outline"
          title={t('reading_plans.home.emptyTitle')}
          body={t('reading_plans.home.emptyBody')}
          action={
            <PrimaryButton
              title={t('reading_plans.common.findAPlan')}
              onPress={onFind}
              testID="plans-find-a-plan"
            />
          }
        />
      </View>
    );
  const leading = active.find((run) => run.startDate <= today) ?? active[0];
  const others = active.filter((run) => run !== leading);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {notice ? <NoLongerFollowed notice={notice} /> : null}
      <Leading run={leading} begun={leading.startDate <= today} />
      {others.length > 0 ? (
        <Card>
          {others.map((run, i) => (
            <Row
              key={run.subscriptionId}
              run={run}
              begun={run.startDate <= today}
              last={i === others.length - 1}
            />
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}

function NoLongerFollowed({ notice }: { notice: WhyHere }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Card style={styles.banner}>
      <Icon
        name="information-circle-outline"
        size={pageSpecs.rowIconSize}
        color={colors.textSecondary}
      />
      <View style={styles.flex}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
          {t('reading_plans.home.noLongerFollowedTitle')}
        </Text>
        {notice === 'no-longer-followed' ? (
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.home.noLongerFollowedBody')}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

type RunProps = { run: RunSummary; begun: boolean };

function useDayLine({ run, begun }: RunProps) {
  const { t, i18n } = useTranslation();
  return begun
    ? t('reading_plans.common.dayOf', { day: run.dayDue, total: run.durationDays })
    : t('reading_plans.home.starts', {
        date: formatPlanDate(run.startDate, i18n.language, { month: 'long', day: 'numeric' }),
      });
}

function Progress({ run, begun }: RunProps) {
  const { colors } = usePalette();
  const day = useDayLine({ run, begun });
  return (
    <>
      <Text style={[text.label, styles.tabular, { color: colors.textSecondary }]}>{day}</Text>
      {begun || run.completedDays > 0 ? <PlanProgress percent={run.progressPercent} /> : null}
    </>
  );
}

function Leading({ run, begun }: RunProps) {
  const { t } = useTranslation();
  const sideBySide = useWindowDimensions().width >= SIDE_BY_SIDE_FROM;
  return (
    <View testID={`plans-leading-${run.slug}`}>
      <Card style={sideBySide ? styles.sideBySide : undefined}>
        <Tappable
          accessible={false}
          focusable={false}
          tabIndex={-1}
          onPress={() => openRun(run)}
          style={sideBySide ? styles.sideCover : undefined}
        >
          <PlanCover slug={run.slug} title={run.title} size="hero" />
        </Tappable>
        <View style={[styles.leadingBody, sideBySide && styles.flex]}>
          <Progress run={run} begun={begun} />
          <View style={styles.leadingButton}>
            <PrimaryButton
              title={begun ? t('reading_plans.plan.goToToday') : t('reading_plans.home.openDayOne')}
              onPress={() => openRun(run)}
              testID="plans-go-to-today"
            />
          </View>
        </View>
      </Card>
    </View>
  );
}

function Row({ run, begun, last }: RunProps & { last: boolean }) {
  const { colors } = usePalette();
  const day = useDayLine({ run, begun });
  return (
    <RowCard
      cover
      last={last}
      label={`${run.title}, ${day}`}
      onPress={() => openRun(run)}
      testID={`plans-active-${run.slug}`}
    >
      <PlanCover slug={run.slug} title={run.title} size="row" />
      <View style={styles.rowBody}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{run.title}</Text>
        <Progress run={run} begun={begun} />
      </View>
      <Chevron />
    </RowCard>
  );
}

const TOP_GAP = pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { gap: spacing.md },
  page: {
    padding: pageSpecs.sidePadding,
    paddingTop: TOP_GAP,
    paddingBottom: spacing.huge,
    gap: pageSpecs.itemGap,
  },
  emptyBanner: { paddingHorizontal: pageSpecs.sidePadding, paddingTop: TOP_GAP },
  banner: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: pageSpecs.boxPadding,
    alignItems: 'flex-start',
  },
  tabular: { fontVariant: ['tabular-nums'] },
  sideBySide: { flexDirection: 'row', alignItems: 'center' },
  sideCover: { width: SIDE_COVER },
  leadingBody: { padding: pageSpecs.boxPadding, gap: spacing.sm },
  leadingButton: { marginTop: spacing.sm },
  rowBody: { flex: 1, gap: spacing.xs },
});

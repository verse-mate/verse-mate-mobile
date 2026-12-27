import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { FirstDaySheet } from '@/components/plan-groups/first-day-sheet';
import { type PeopleStep, PeopleSteps } from '@/components/plan-groups/people-steps';
import { ReadTogether } from '@/components/plan-groups/read-together';
import { formatPlanDate } from '@/components/reading-plans/format';
import { badgesParam } from '@/components/reading-plans/plan-flow';
import {
  Card,
  Chevron,
  Header,
  LoadError,
  Loading,
  Page,
  PlanCover,
  PlanProgress,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  Section,
  Sheet,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useCanShare, usePlanGroup, useStartWithFriends } from '@/hooks/plan-groups';
import {
  planActionFailureMessage,
  usePlanDetail,
  usePlanList,
  usePlanReader,
  useStartPlan,
} from '@/hooks/reading-plans/use-plan-progress';
import {
  trackReadingPlanStarted,
  trackReadingPlanViewed,
} from '@/lib/analytics/reading-plan-events';
import type { ReadingPlanViewedProperties } from '@/lib/analytics/types';
import { startsLabel } from '@/lib/plan-groups/group';
import { dropPlanStart, holdPlanStart, takePlanStart } from '@/lib/reading-plans/pending-start';
import type { PlanDetail, PlanSegment, StartResult } from '@/lib/reading-plans/types';
import {
  controlSpecs,
  drawerSpecs,
  fontWeights,
  iconSpecs,
  pageSpecs,
  spacing,
} from '@/theme/tokens';

const PREVIEW_DAYS = 10;
const SOURCES: ReadingPlanViewedProperties['source'][] = [
  'catalog',
  'search',
  'my_plans',
  'completed',
];

type Params = { slug: string; source?: string; run?: string };

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

const openRun = (
  subscriptionId: string,
  replace: boolean,
  opens: { earned?: string; invite?: string; day?: string } = {}
) => {
  const href = {
    pathname: '/plans/run/[subscriptionId]' as const,
    params: { subscriptionId, ...opens },
  };
  if (replace) router.replace(href);
  else router.push(href);
};

function openSegment(slug: string, dayNumber: number, segment: PlanSegment) {
  if (segment.kind === 'devotional') {
    router.push({
      pathname: '/plans/devotional',
      params: { sample: slug, day: String(dayNumber) },
    });
    return;
  }
  const range =
    segment.verseStart !== null
      ? {
          verse: String(segment.verseStart),
          ...(segment.verseEnd !== null && segment.chapterEnd === segment.chapterStart
            ? { endVerse: String(segment.verseEnd) }
            : {}),
          mark: '1',
        }
      : {};
  router.push({
    pathname: '/bible/[bookId]/[chapterNumber]',
    params: {
      bookId: String(segment.bookId),
      chapterNumber: String(segment.chapterStart),
      ...range,
    },
  });
}

export default function PlanPage() {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const { isAuthenticated } = useAuth();
  const params = useLocalSearchParams<Params>();
  const slug = params.slug ?? '';
  const planQuery = usePlanDetail(slug);
  const list = usePlanList({ enabled: isAuthenticated });
  const startPlan = useStartPlan();
  const startWithFriends = useStartWithFriends();
  const canShare = useCanShare();
  const { date: today } = usePlanReader();
  const [pickingFirstDay, setPickingFirstDay] = useState(false);
  const [people, setPeople] = useState<PeopleStep | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const hideFailure = useCallback(() => setFailure(null), []);
  const [sampleDay, setSampleDay] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const viewed = useRef<string | null>(null);
  const plan = planQuery.data;
  const mine = isAuthenticated ? list.data : undefined;
  const running = mine?.active.find((r) => r.slug === slug);
  const finished = params.run
    ? mine?.completed.find((r) => r.subscriptionId === params.run)
    : undefined;
  const groupQuery = usePlanGroup(finished?.groupId ?? null);

  useEffect(() => {
    if (!plan || viewed.current === plan.slug) return;
    viewed.current = plan.slug;
    const source = SOURCES.find((s) => s === params.source) ?? 'catalog';
    trackReadingPlanViewed({ slug: plan.slug, source });
  }, [plan, params.source]);

  const openStarted = (
    result: StartResult,
    duration: number,
    replace: boolean,
    invite?: string
  ) => {
    if (result.kind === 'already-active') {
      openRun(result.subscriptionId, replace);
      return;
    }
    trackReadingPlanStarted({ slug, duration });
    const earned = badgesParam(result.badgesEarned);
    openRun(result.run.subscriptionId, replace, {
      ...(earned ? { earned } : {}),
      ...(invite ? { invite } : {}),
    });
  };

  const start = (replace: boolean) => {
    if (!plan) return;
    if (!isAuthenticated) {
      holdPlanStart(plan.slug);
      router.push({ pathname: '/auth/login', params: { returnTo: `/plans/${plan.slug}` } });
      return;
    }
    setFailure(null);
    startPlan.mutate(plan.slug, {
      onSuccess: (result) => openStarted(result, plan.durationDays, replace),
      onError: (error) => setFailure(t(planActionFailureMessage('start', error))),
    });
  };

  const startTogether = (startDate: string) => {
    if (!plan) return;
    setPickingFirstDay(false);
    setFailure(null);
    startWithFriends.mutate(
      { slug: plan.slug, startDate },
      {
        onSuccess: (result) => openStarted(result, plan.durationDays, false, '1'),
        onError: (error) => setFailure(t(planActionFailureMessage('start', error))),
      }
    );
  };

  const startRef = useRef(start);
  startRef.current = start;

  useEffect(() => {
    if (!isAuthenticated || !plan || !takePlanStart(plan.slug)) return;
    startRef.current(true);
  }, [isAuthenticated, plan]);

  useFocusEffect(
    useCallback(() => {
      if (!isAuthenticated) dropPlanStart();
    }, [isAuthenticated])
  );

  useEffect(() => dropPlanStart, []);

  const waitingForList = isAuthenticated && list.isPending;
  if (planQuery.isPending || (plan && waitingForList)) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
        <Header title="" onBack={goBack} />
        <Loading />
      </View>
    );
  }
  if (!plan) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
        <Header title={t('reading_plans.common.title')} onBack={goBack} />
        <LoadError
          what={t('reading_plans.errors.whatThisPlan')}
          onRetry={() => planQuery.refetch()}
        />
      </View>
    );
  }

  const busy = startPlan.isPending || startWithFriends.isPending;
  const together = !!finished?.groupId;
  const startButtons = (title: string) => (
    <View style={styles.buttons}>
      <PrimaryButton
        title={title}
        onPress={() => start(false)}
        disabled={busy}
        testID="plan-start"
      />
      {canShare ? (
        <SecondaryButton
          title={t('reading_plans.friends.startWithFriends')}
          onPress={() => setPickingFirstDay(true)}
          disabled={busy}
          testID="plan-start-with-friends"
        />
      ) : null}
    </View>
  );
  let footer: ReactNode;
  if (finished && running) {
    footer = (
      <PrimaryButton
        title={t('reading_plans.plan.goToCurrentRun', { day: running.dayDue })}
        onPress={() => openRun(running.subscriptionId, false)}
        testID="plan-go-to-run"
      />
    );
  } else if (finished) {
    footer = startButtons(t('reading_plans.plan.startPlanAgain'));
  } else if (running) {
    footer = (
      <PrimaryButton
        title={t(
          running.startsOn ? 'reading_plans.friends.openDay1' : 'reading_plans.plan.goToToday'
        )}
        onPress={() => openRun(running.subscriptionId, false)}
        testID="plan-go-to-run"
      />
    );
  } else {
    footer = startButtons(t('reading_plans.plan.startPlan'));
  }

  const openDay = (day: number) =>
    finished?.groupId
      ? openRun(finished.subscriptionId, false, { day: String(day) })
      : setSampleDay(day);
  const shownDays = showAll ? plan.days : plan.days.slice(0, PREVIEW_DAYS);
  const hasMore = !showAll && plan.days.length > PREVIEW_DAYS;

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title="" onBack={goBack} />
      <Page footer={footer}>
        <Section>
          <PlanCover
            slug={plan.slug}
            title={plan.title}
            detail={t('reading_plans.common.days', { count: plan.durationDays })}
            size="hero"
          />
          {finished ? (
            <Card style={styles.statusCard}>
              <View style={styles.statusLine}>
                <Icon
                  name="checkmark-circle"
                  size={pageSpecs.rowIconSize}
                  color={colors.textPrimary}
                />
                <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                  {t('reading_plans.home.finishedOn', {
                    date: finished.completedAt
                      ? formatPlanDate(finished.completedAt, i18n.language)
                      : '',
                  })}
                </Text>
              </View>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {together
                  ? t('reading_plans.friends.finishedNote')
                  : running
                    ? t('reading_plans.plan.earlierRun', {
                        day: running.dayDue,
                        total: running.durationDays,
                      })
                    : t('reading_plans.plan.finishedRun')}
              </Text>
            </Card>
          ) : null}
          {!finished && running?.startsOn ? (
            <Card style={styles.statusCard}>
              <View style={styles.statusLine}>
                <Icon
                  name="calendar-outline"
                  size={pageSpecs.rowIconSize}
                  color={colors.textSecondary}
                />
                <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                  {startsLabel(running.startsOn, today, i18n.language, t)}
                </Text>
              </View>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {t('reading_plans.friends.readAhead')}
              </Text>
            </Card>
          ) : null}
          {!finished && running && !running.startsOn ? (
            <Card style={styles.statusCard}>
              <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                {t('reading_plans.common.dayOf', {
                  day: running.dayDue,
                  total: running.durationDays,
                })}
              </Text>
              <PlanProgress percent={running.progressPercent} />
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {t('reading_plans.plan.readingThisPlan', { percent: running.progressPercent })}
              </Text>
            </Card>
          ) : null}
          <Text style={[text.body, { color: colors.textPrimary }]}>{plan.description}</Text>
          {plan.publisherName ? (
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {t('reading_plans.plan.credit', { publisher: plan.publisherName })}
            </Text>
          ) : null}
        </Section>
        {finished?.groupId ? (
          <ReadTogether
            group={groupQuery.data}
            failed={groupQuery.isError}
            onRetry={() => void groupQuery.refetch()}
            onSeePeople={() => setPeople({ kind: 'people' })}
            onSettings={() =>
              router.push({
                pathname: '/plans/run/[subscriptionId]/settings',
                params: { subscriptionId: finished.subscriptionId },
              })
            }
          />
        ) : null}
        <Section title={t('reading_plans.plan.days')}>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t(together ? 'reading_plans.friends.finishedDaysHint' : 'reading_plans.plan.daysHint')}
          </Text>
          <Card>
            {shownDays.map((d, i) => (
              <RowCard
                key={d.dayNumber}
                last={i === shownDays.length - 1 && !hasMore}
                label={t('reading_plans.plan.dayLabel', { day: d.dayNumber, title: d.title })}
                onPress={() => openDay(d.dayNumber)}
                testID={`plan-day-${d.dayNumber}`}
              >
                <Text style={[text.label, styles.dayNumber, { color: colors.textSecondary }]}>
                  {t('reading_plans.plan.dayNumber', { day: d.dayNumber })}
                </Text>
                <Text
                  style={[text.body, styles.flex, styles.dayTitle, { color: colors.textPrimary }]}
                >
                  {d.title}
                </Text>
                <Chevron />
              </RowCard>
            ))}
            {hasMore ? (
              <RowCard
                last
                label={t('reading_plans.plan.showAllDays', { count: plan.days.length })}
                onPress={() => setShowAll(true)}
                testID="plan-show-all"
              >
                <Text
                  style={[
                    text.body,
                    styles.flex,
                    { color: colors.textPrimary, fontWeight: fontWeights.regular },
                  ]}
                >
                  {t('reading_plans.plan.showAllDays', { count: plan.days.length })}
                </Text>
                <Icon
                  name="chevron-down"
                  size={iconSpecs.chevronSize}
                  color={colors.textSecondary}
                />
              </RowCard>
            ) : null}
          </Card>
        </Section>
      </Page>
      <Toast visible={failure !== null} message={failure ?? ''} kind="error" onHide={hideFailure} />
      {pickingFirstDay ? (
        <FirstDaySheet onPick={startTogether} onClose={() => setPickingFirstDay(false)} />
      ) : null}
      {finished && groupQuery.data ? (
        <PeopleSteps step={people} onStep={setPeople} group={groupQuery.data} run={finished} />
      ) : null}
      {sampleDay !== null ? (
        <SampleSheet
          plan={plan}
          dayNumber={sampleDay}
          canStart={!running && !finished}
          onClose={() => setSampleDay(null)}
          onStart={() => {
            setSampleDay(null);
            start(false);
          }}
          onOpen={(segment) => {
            setSampleDay(null);
            openSegment(plan.slug, sampleDay, segment);
          }}
        />
      ) : null}
    </View>
  );
}

function SampleSheet({
  plan,
  dayNumber,
  canStart,
  onClose,
  onStart,
  onOpen,
}: {
  plan: PlanDetail;
  dayNumber: number;
  canStart: boolean;
  onClose: () => void;
  onStart: () => void;
  onOpen: (segment: PlanSegment) => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const day = plan.days.find((d) => d.dayNumber === dayNumber);
  if (!day) return null;
  return (
    <Sheet
      title={t('reading_plans.common.dayOf', { day: day.dayNumber, total: plan.durationDays })}
      onClose={onClose}
    >
      <View style={styles.sampleBody}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>{day.title}</Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>
          {t('reading_plans.plan.sampleNote')}
        </Text>
      </View>
      {day.segments.map((s) => (
        <RowCard
          key={s.position}
          bare
          label={s.label}
          onPress={() => onOpen(s)}
          testID={`plan-sample-segment-${s.position}`}
        >
          <Icon
            name={s.kind === 'devotional' ? 'document-text-outline' : 'book-outline'}
            size={pageSpecs.rowIconSize}
            color={colors.textSecondary}
          />
          <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>{s.label}</Text>
        </RowCard>
      ))}
      {/* The drawer's close button closes it; the only button here is the action */}
      {canStart ? (
        <View style={styles.sampleActions}>
          <PrimaryButton
            title={t('reading_plans.plan.startPlan')}
            onPress={onStart}
            testID="plan-sample-start"
          />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  buttons: { gap: controlSpecs.gap },
  statusCard: { padding: spacing.lg, gap: spacing.sm },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dayNumber: { width: 64, fontVariant: ['tabular-nums'] },
  dayTitle: { paddingVertical: spacing.md },
  // The drawer sets the side margin
  sampleBody: { paddingBottom: drawerSpecs.labelToContent, gap: spacing.xs },
  sampleActions: { paddingTop: drawerSpecs.contentToActions },
});

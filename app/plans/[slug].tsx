import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { formatPlanDate } from '@/components/reading-plans/format';
import { badgesParam } from '@/components/reading-plans/plan-flow';
import {
  Card,
  Chevron,
  FailureLine,
  Header,
  LoadError,
  Loading,
  Page,
  PlanCover,
  PlanProgress,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  Sheet,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { useAuth } from '@/contexts/AuthContext';
import {
  planActionFailureMessage,
  usePlanDetail,
  usePlanList,
  useStartPlan,
} from '@/hooks/reading-plans/use-plan-progress';
import {
  trackReadingPlanStarted,
  trackReadingPlanViewed,
} from '@/lib/analytics/reading-plan-events';
import type { ReadingPlanViewedProperties } from '@/lib/analytics/types';
import { dropPlanStart, holdPlanStart, takePlanStart } from '@/lib/reading-plans/pending-start';
import type { PlanDetail, PlanSegment } from '@/lib/reading-plans/types';
import { fontWeights, spacing } from '@/theme/tokens';

const PREVIEW_DAYS = 10;
const SOURCES: ReadingPlanViewedProperties['source'][] = [
  'catalog',
  'search',
  'my_plans',
  'completed',
];

type Params = { slug: string; source?: string; run?: string };

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

const openRun = (subscriptionId: string, replace: boolean, earned?: string) => {
  const href = {
    pathname: '/plans/run/[subscriptionId]' as const,
    params: { subscriptionId, ...(earned ? { earned } : {}) },
  };
  if (replace) router.replace(href);
  else router.push(href);
};

function openSegment(segment: PlanSegment) {
  if (segment.kind !== 'passage') return;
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
  const [failure, setFailure] = useState<string | null>(null);
  const [sampleDay, setSampleDay] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const viewed = useRef<string | null>(null);
  const plan = planQuery.data;

  useEffect(() => {
    if (!plan || viewed.current === plan.slug) return;
    viewed.current = plan.slug;
    const source = SOURCES.find((s) => s === params.source) ?? 'catalog';
    trackReadingPlanViewed({ slug: plan.slug, source });
  }, [plan, params.source]);

  const start = (replace: boolean) => {
    if (!plan) return;
    if (!isAuthenticated) {
      holdPlanStart(plan.slug);
      router.push({ pathname: '/auth/login', params: { returnTo: `/plans/${plan.slug}` } });
      return;
    }
    setFailure(null);
    startPlan.mutate(plan.slug, {
      onSuccess: (result) => {
        if (result.kind === 'started') {
          trackReadingPlanStarted({ slug: plan.slug, duration: plan.durationDays });
          openRun(result.run.subscriptionId, replace, badgesParam(result.badgesEarned));
        } else {
          openRun(result.subscriptionId, replace);
        }
      },
      onError: (error) => setFailure(t(planActionFailureMessage('start', error))),
    });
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
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title="" onBack={goBack} />
        <Loading />
      </View>
    );
  }
  if (!plan) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title={t('reading_plans.common.title')} onBack={goBack} />
        <LoadError
          what={t('reading_plans.errors.whatThisPlan')}
          onRetry={() => planQuery.refetch()}
        />
      </View>
    );
  }

  const mine = isAuthenticated ? list.data : undefined;
  const running = mine?.active.find((r) => r.slug === plan.slug);
  const finished = params.run
    ? mine?.completed.find((r) => r.subscriptionId === params.run)
    : undefined;
  const busy = startPlan.isPending;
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
    footer = (
      <PrimaryButton
        title={t('reading_plans.plan.startPlanAgain')}
        onPress={() => start(false)}
        disabled={busy}
        testID="plan-start"
      />
    );
  } else if (running) {
    footer = (
      <PrimaryButton
        title={t('reading_plans.plan.goToToday')}
        onPress={() => openRun(running.subscriptionId, false)}
        testID="plan-go-to-run"
      />
    );
  } else {
    footer = (
      <PrimaryButton
        title={t('reading_plans.plan.startPlan')}
        onPress={() => start(false)}
        disabled={busy}
        testID="plan-start"
      />
    );
  }

  const shownDays = showAll ? plan.days : plan.days.slice(0, PREVIEW_DAYS);
  const hasMore = !showAll && plan.days.length > PREVIEW_DAYS;

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title="" onBack={goBack} />
      <Page
        footer={
          failure ? (
            <View style={styles.footerStack}>
              <FailureLine message={failure} />
              {footer}
            </View>
          ) : (
            footer
          )
        }
      >
        <PlanCover title={plan.title} coverStyle={plan.coverStyle} size="hero" />
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
            {plan.title}
          </Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.common.days', { count: plan.durationDays })}
          </Text>
        </View>
        {finished ? (
          <Card style={styles.statusCard}>
            <View style={styles.statusLine}>
              <Ionicons name="checkmark-circle" size={20} color={colors.textPrimary} />
              <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                {t('reading_plans.home.finishedOn', {
                  date: finished.completedAt
                    ? formatPlanDate(finished.completedAt, i18n.language)
                    : '',
                })}
              </Text>
            </View>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {running
                ? t('reading_plans.plan.earlierRun', {
                    day: running.dayDue,
                    total: running.durationDays,
                  })
                : t('reading_plans.plan.finishedRun')}
            </Text>
          </Card>
        ) : null}
        {!finished && running ? (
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
        <View style={styles.daysHead}>
          <Text accessibilityRole="header" style={[text.titleSm, { color: colors.textPrimary }]}>
            {t('reading_plans.plan.days')}
          </Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.plan.daysHint')}
          </Text>
        </View>
        <Card>
          {shownDays.map((d, i) => (
            <RowCard
              key={d.dayNumber}
              last={i === shownDays.length - 1 && !hasMore}
              label={t('reading_plans.plan.dayLabel', { day: d.dayNumber, title: d.title })}
              onPress={() => setSampleDay(d.dayNumber)}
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
                  { color: colors.textPrimary, fontWeight: fontWeights.medium },
                ]}
              >
                {t('reading_plans.plan.showAllDays', { count: plan.days.length })}
              </Text>
              <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
            </RowCard>
          ) : null}
        </Card>
      </Page>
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
            openSegment(segment);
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
      {day.segments.map((s, i) => (
        <RowCard
          key={s.position}
          last={i === day.segments.length - 1}
          label={s.label}
          onPress={s.kind === 'passage' ? () => onOpen(s) : undefined}
          testID={`plan-sample-segment-${s.position}`}
        >
          <Ionicons
            name={s.kind === 'devotional' ? 'document-text-outline' : 'book-outline'}
            size={20}
            color={colors.textSecondary}
          />
          <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>{s.label}</Text>
        </RowCard>
      ))}
      <View style={styles.sampleActions}>
        {canStart ? (
          <PrimaryButton
            title={t('reading_plans.plan.startPlan')}
            onPress={onStart}
            testID="plan-sample-start"
          />
        ) : null}
        <SecondaryButton title={t('reading_plans.common.close')} onPress={onClose} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { gap: spacing.xs },
  statusCard: { padding: spacing.lg, gap: spacing.sm },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  daysHead: { gap: 2, marginTop: spacing.sm },
  dayNumber: { width: 64, fontVariant: ['tabular-nums'] },
  dayTitle: { paddingVertical: spacing.md },
  sampleBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.xs },
  sampleActions: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md },
  footerStack: { gap: spacing.sm },
});

import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScrollViewInstance } from 'react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { addDays, formatPlanDate } from '@/components/reading-plans/format';
import {
  BadgeMoment,
  DayCompleteModal,
  PlanCompleteModal,
} from '@/components/reading-plans/moments';
import { openPlanSegment } from '@/components/reading-plans/open-segment';
import { parseBadgesParam } from '@/components/reading-plans/plan-flow';
import {
  Card,
  Chevron,
  Header,
  LoadError,
  Loading,
  Page,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  Sheet,
  StatusChip,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { Toast } from '@/components/ui/Toast';
import {
  planActionFailureMessage,
  planLoadFailure,
  useCatchUp,
  useLeaveGoneRun,
  usePlanDetail,
  usePlanRun,
  useSetSegment,
} from '@/hooks/reading-plans/use-plan-progress';
import {
  trackReadingPlanCaughtUp,
  trackReadingPlanTick,
} from '@/lib/analytics/reading-plan-events';
import type { BadgeEarned, PlanDay, PlanSegment, Run, RunDay } from '@/lib/reading-plans/types';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';

type Overlay = 'missed' | 'menu' | 'catch-up' | 'finish' | null;

const TOAST_MS = 4000;
const CELL = 52;

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

function leadingCompleteDays(run: Run): number {
  const firstOpen = run.days.findIndex((d) => !d.complete);
  return firstOpen === -1 ? run.days.length : firstOpen;
}

function catchUpEndDates(run: Run): { newEnd: string; oldEnd: string } {
  const newStart = addDays(run.today, -leadingCompleteDays(run));
  return { newEnd: addDays(newStart, run.durationDays - 1), oldEnd: run.endDate };
}

function finishesPlan(run: Run, day: PlanDay, position: number): boolean {
  const progress = run.days.find((d) => d.dayNumber === day.dayNumber);
  if (!progress) return false;
  const othersInDay = day.segments.every(
    (s) => s.position === position || progress.ticked.includes(s.position)
  );
  return othersInDay && run.days.every((d) => d.dayNumber === day.dayNumber || d.complete);
}

export default function PlanDayScreen() {
  const { t, i18n } = useTranslation();
  const { colors, header } = usePalette();
  const params = useLocalSearchParams<{
    subscriptionId: string;
    day?: string;
    done?: string;
    earned?: string;
  }>();
  const subscriptionId = params.subscriptionId ?? '';
  const runQuery = usePlanRun(subscriptionId);
  const run = runQuery.data;
  const planQuery = usePlanDetail(run?.slug ?? '');
  const plan = planQuery.data;
  const setSegment = useSetSegment();
  const catchUp = useCatchUp();
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [pendingFinish, setPendingFinish] = useState<number | null>(null);
  const [finishedByHand, setFinishedByHand] = useState<BadgeEarned[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const gone = useLeaveGoneRun(subscriptionId, runQuery.error);

  const runFailed = runQuery.isError && !run;
  const planFailed = planQuery.isError && !plan;
  if (!gone && (runFailed || planFailed)) {
    const wrongDate = runFailed && planLoadFailure(runQuery.error) === 'wrong-date';
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title={t('reading_plans.common.title')} onBack={goBack} />
        {wrongDate ? (
          <WrongDate />
        ) : (
          <LoadError
            what={t('reading_plans.errors.whatThisPlan')}
            onRetry={() => (runFailed ? runQuery.refetch() : planQuery.refetch())}
          />
        )}
      </View>
    );
  }
  if (!run || !plan) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title="" onBack={goBack} />
        <Loading />
      </View>
    );
  }

  const requested = Number(params.day);
  const dayNumber =
    Number.isInteger(requested) && requested >= 1 && requested <= run.durationDays
      ? requested
      : run.dayDue;
  const day = plan.days.find((d) => d.dayNumber === dayNumber);
  const progress = run.days.find((d) => d.dayNumber === dayNumber);
  if (!day || !progress) return null;

  const active = run.status === 'active';
  const behind = run.schedule?.kind === 'behind';
  const nextSegment = day.segments.find((s) => !progress.ticked.includes(s.position));
  const actionTitle = progress.complete
    ? t('reading_plans.day.readAgain')
    : nextSegment && progress.ticked.length > 0
      ? t('reading_plans.day.continueWith', { segment: nextSegment.label })
      : t('reading_plans.day.startReading');
  const actionSegment = progress.complete ? day.segments[0] : (nextSegment ?? day.segments[0]);

  const selectDay = (n: number) => {
    setOverlay(null);
    router.setParams({ day: String(n) });
  };

  const save = (position: number, completed: boolean) => {
    setToast(null);
    setSegment.mutate(
      { subscriptionId, dayNumber, position, completed },
      {
        onSuccess: (result) => {
          if (!completed) return;
          trackReadingPlanTick(
            {
              slug: run.slug,
              day: dayNumber,
              position,
              how: 'checkbox',
              date: progress.date,
              today: run.today,
            },
            result
          );
          if (result.planCompleted) setFinishedByHand(result.badgesEarned);
        },
        onError: (error) => setToast(t(planActionFailureMessage('tick', error))),
      }
    );
  };

  const toggle = (position: number) => {
    if (!active) return;
    const ticked = progress.ticked.includes(position);
    if (!ticked && finishesPlan(run, day, position)) {
      setPendingFinish(position);
      setOverlay('finish');
      return;
    }
    save(position, !ticked);
  };

  const confirmCatchUp = () => {
    setOverlay(null);
    setToast(null);
    const missed = run.missedDays.length;
    catchUp.mutate(subscriptionId, {
      onSuccess: () => {
        trackReadingPlanCaughtUp({ slug: run.slug, missed_days: missed });
        router.setParams({ day: undefined });
      },
      onError: (error) => setToast(t(planActionFailureMessage('catchUp', error))),
    });
  };

  const earned = parseBadgesParam(params.earned);
  const startedBadge = params.done ? undefined : earned.find((b) => b.kind === 'plan_started');
  const clearMoment = () => {
    setFinishedByHand(null);
    router.setParams({ done: undefined, earned: undefined });
  };

  const dates = catchUpEndDates(run);
  const longDate = (value: string) =>
    formatPlanDate(value, i18n.language, { month: 'long', day: 'numeric' });

  const more = active ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('reading_plans.day.moreOptions')}
      hitSlop={8}
      onPress={() => setOverlay('menu')}
      style={styles.iconButton}
      testID="plan-day-menu"
    >
      <Ionicons name="ellipsis-horizontal" size={header.iconSize} color={header.iconColor} />
    </Pressable>
  ) : null;

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title={run.title} onBack={goBack} right={more} />
      <DayStrip run={run} selected={dayNumber} onSelect={selectDay} />
      <Page
        footer={
          <PrimaryButton
            title={actionTitle}
            onPress={() => openPlanSegment(subscriptionId, dayNumber, actionSegment)}
            testID="plan-day-read"
          />
        }
      >
        <View style={styles.titleBlock}>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.day.dayHeading', {
              day: dayNumber,
              total: run.durationDays,
              date: formatPlanDate(progress.date, i18n.language, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              }),
            })}
          </Text>
          <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
            {progress.title}
          </Text>
        </View>
        {run.schedule?.kind === 'behind' ? (
          <MissedRow count={run.schedule.count} onPress={() => setOverlay('missed')} />
        ) : run.schedule ? (
          <StatusChip schedule={run.schedule} />
        ) : null}
        <Checklist
          day={day}
          progress={progress}
          editable={active}
          onToggle={toggle}
          onOpen={(segment) => openPlanSegment(subscriptionId, dayNumber, segment)}
        />
        {progress.complete ? (
          <View style={styles.doneNote}>
            <Ionicons name="checkmark-circle" size={20} color={colors.textSecondary} />
            <Text style={[text.label, styles.flex, { color: colors.textSecondary }]}>
              {t('reading_plans.day.finishedNote')}
            </Text>
          </View>
        ) : null}
      </Page>
      {overlay === 'missed' ? (
        <MissedSheet
          run={run}
          onClose={() => setOverlay(null)}
          onSelect={selectDay}
          onCatchUp={() => setOverlay('catch-up')}
        />
      ) : null}
      {overlay === 'menu' ? (
        <MenuSheet
          behind={behind}
          onClose={() => setOverlay(null)}
          onSettings={() => {
            setOverlay(null);
            router.push({
              pathname: '/plans/run/[subscriptionId]/settings',
              params: { subscriptionId },
            });
          }}
          onCatchUp={() => setOverlay('catch-up')}
          onStop={() => {
            setOverlay(null);
            router.push({
              pathname: '/plans/run/[subscriptionId]/settings',
              params: { subscriptionId, stop: '1' },
            });
          }}
        />
      ) : null}
      <ConfirmationModal
        visible={overlay === 'catch-up'}
        title={t('reading_plans.catchUp.title')}
        icon="calendar-outline"
        message={t('reading_plans.catchUp.message', {
          newEnd: longDate(dates.newEnd),
          oldEnd: longDate(dates.oldEnd),
        })}
        buttons={[
          {
            text: t('reading_plans.catchUp.cancel'),
            style: 'cancel',
            onPress: () => setOverlay(null),
          },
          { text: t('reading_plans.catchUp.confirm'), style: 'default', onPress: confirmCatchUp },
        ]}
        onClose={() => setOverlay(null)}
      />
      <ConfirmationModal
        visible={overlay === 'finish'}
        title={t('reading_plans.finish.title')}
        icon="flag-outline"
        message={t('reading_plans.finish.message', { plan: run.title })}
        buttons={[
          {
            text: t('reading_plans.finish.cancel'),
            style: 'cancel',
            onPress: () => {
              setPendingFinish(null);
              setOverlay(null);
            },
          },
          {
            text: t('reading_plans.finish.confirm'),
            style: 'default',
            onPress: () => {
              const position = pendingFinish;
              setPendingFinish(null);
              setOverlay(null);
              if (position !== null) save(position, true);
            },
          },
        ]}
        onClose={() => {
          setPendingFinish(null);
          setOverlay(null);
        }}
      />
      {params.done === 'day' ? (
        <DayCompleteModal
          run={run}
          dayNumber={dayNumber}
          onContinue={(next) =>
            router.setParams({ day: String(next), done: undefined, earned: undefined })
          }
          onBack={clearMoment}
        />
      ) : null}
      {params.done === 'plan' || finishedByHand ? (
        <PlanCompleteModal
          run={run}
          badges={finishedByHand ?? earned}
          onSeeCompleted={() => {
            setFinishedByHand(null);
            router.dismissTo({ pathname: '/plans', params: { tab: 'completed' } });
          }}
          onClose={clearMoment}
        />
      ) : null}
      {startedBadge ? (
        <BadgeMoment
          badge={startedBadge}
          onContinue={() => router.setParams({ earned: undefined })}
        />
      ) : null}
      <Toast
        visible={toast !== null}
        message={toast ?? ''}
        icon="alert-circle"
        duration={TOAST_MS}
        onHide={hideToast}
      />
    </View>
  );
}

function DayStrip({
  run,
  selected,
  onSelect,
}: {
  run: Run;
  selected: number;
  onSelect: (day: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, tabs } = usePalette();
  const scroller = useRef<ScrollViewInstance>(null);
  const offset = Math.max(0, (selected - 3) * (CELL + spacing.sm));
  const laidOut = useRef(false);
  useEffect(() => {
    if (laidOut.current) scroller.current?.scrollTo({ x: offset, animated: true });
  }, [offset]);
  return (
    <View
      style={[
        styles.stripWrap,
        { backgroundColor: colors.background, borderBottomColor: colors.borderSecondary },
      ]}
    >
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        onContentSizeChange={() => {
          laidOut.current = true;
          scroller.current?.scrollTo({ x: offset, animated: false });
        }}
        contentContainerStyle={styles.strip}
        testID="plan-day-strip"
      >
        {run.days.map((d) => (
          <StripCell
            key={d.dayNumber}
            day={d}
            on={d.dayNumber === selected}
            today={d.date === run.today}
            missed={!d.complete && d.date < run.today}
            label={`${t('reading_plans.day.stripDay', {
              day: d.dayNumber,
              date: formatPlanDate(d.date, i18n.language, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              }),
            })}${d.complete ? t('reading_plans.day.stripFinished') : ''}${
              !d.complete && d.date < run.today ? t('reading_plans.day.stripMissed') : ''
            }${d.date === run.today ? t('reading_plans.day.stripToday') : ''}`}
            shortDate={formatPlanDate(d.date, i18n.language, { month: 'short', day: 'numeric' })}
            colors={colors}
            activeText={tabs.active.textColor}
            onPress={() => onSelect(d.dayNumber)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function StripCell({
  day,
  on,
  today,
  missed,
  label,
  shortDate,
  colors,
  activeText,
  onPress,
}: {
  day: RunDay;
  on: boolean;
  today: boolean;
  missed: boolean;
  label: string;
  shortDate: string;
  colors: ReturnType<typeof usePalette>['colors'];
  activeText: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={styles.cellWrap}
      testID={`plan-strip-day-${day.dayNumber}`}
    >
      <View
        style={[
          styles.cell,
          {
            backgroundColor: on ? colors.gold : colors.background,
            borderColor: on ? colors.gold : missed ? colors.textSecondary : colors.borderSecondary,
            borderStyle: missed && !on ? 'dashed' : 'solid',
          },
        ]}
      >
        {day.complete ? (
          <Ionicons name="checkmark" size={14} color={on ? activeText : colors.textSecondary} />
        ) : null}
        <Text
          style={[
            styles.cellNumber,
            {
              color: on ? activeText : colors.textPrimary,
              fontWeight: on ? fontWeights.bold : fontWeights.regular,
            },
          ]}
        >
          {day.dayNumber}
        </Text>
      </View>
      <Text
        style={[
          text.caption,
          {
            color: today ? colors.textPrimary : colors.textSecondary,
            textDecorationLine: today ? 'underline' : 'none',
            fontWeight: today ? fontWeights.semibold : fontWeights.regular,
          },
        ]}
      >
        {shortDate}
      </Text>
    </Pressable>
  );
}

function MissedRow({ count, onPress }: { count: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Card>
      <RowCard
        last
        label={t('reading_plans.day.missedRowLabel', { count })}
        onPress={onPress}
        testID="plan-missed-row"
      >
        <Ionicons name="time-outline" size={20} color={colors.textSecondary} />
        <View style={styles.flex}>
          <Text style={[text.titleSm, { color: colors.textPrimary }]}>
            {t('reading_plans.day.missedDays', { count })}
          </Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.day.missedRowHint')}
          </Text>
        </View>
        <Chevron />
      </RowCard>
    </Card>
  );
}

function CheckControl({
  ticked,
  label,
  editable,
  onPress,
}: {
  ticked: boolean;
  label: string;
  editable: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked, disabled: !editable }}
      accessibilityLabel={t('reading_plans.day.markAsRead', { segment: label })}
      disabled={!editable}
      hitSlop={8}
      onPress={onPress}
      style={styles.checkHit}
    >
      <View
        style={[
          styles.check,
          ticked
            ? { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary }
            : { borderColor: colors.borderStrong },
        ]}
      >
        {ticked ? <Ionicons name="checkmark" size={16} color={colors.background} /> : null}
      </View>
    </Pressable>
  );
}

function Checklist({
  day,
  progress,
  editable,
  onToggle,
  onOpen,
}: {
  day: PlanDay;
  progress: RunDay;
  editable: boolean;
  onToggle: (position: number) => void;
  onOpen: (segment: PlanSegment) => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Card>
      {day.segments.map((s, i) => (
        <RowCard key={s.position} last={i === day.segments.length - 1}>
          <CheckControl
            ticked={progress.ticked.includes(s.position)}
            label={s.label}
            editable={editable}
            onPress={() => onToggle(s.position)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('reading_plans.day.openSegment', { segment: s.label })}
            onPress={() => onOpen(s)}
            style={styles.segment}
            testID={`plan-segment-${s.position}`}
          >
            <View style={styles.flex}>
              <Text
                style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.medium }]}
              >
                {s.label}
              </Text>
              {s.kind === 'devotional' ? (
                <Text style={[text.caption, { color: colors.textSecondary }]}>
                  {t('reading_plans.day.devotionalHint')}
                </Text>
              ) : null}
            </View>
            <Chevron />
          </Pressable>
        </RowCard>
      ))}
    </Card>
  );
}

function MissedSheet({
  run,
  onClose,
  onSelect,
  onCatchUp,
}: {
  run: Run;
  onClose: () => void;
  onSelect: (day: number) => void;
  onCatchUp: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  return (
    <Sheet
      title={t('reading_plans.day.missedDays', { count: run.missedDays.length })}
      onClose={onClose}
    >
      <Text style={[text.label, styles.sheetIntro, { color: colors.textSecondary }]}>
        {t('reading_plans.day.missedSheetIntro')}
      </Text>
      <ScrollView style={styles.missedList}>
        {run.missedDays.map((d, i) => (
          <RowCard
            key={d.dayNumber}
            last={i === run.missedDays.length - 1}
            label={t('reading_plans.day.missedDayLabel', {
              day: d.dayNumber,
              date: formatPlanDate(d.date, i18n.language),
              title: d.title,
            })}
            onPress={() => onSelect(d.dayNumber)}
            testID={`plan-missed-day-${d.dayNumber}`}
          >
            <View style={styles.flex}>
              <Text
                style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.medium }]}
              >
                {t('reading_plans.day.missedDayHeading', {
                  day: d.dayNumber,
                  date: formatPlanDate(d.date, i18n.language, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  }),
                })}
              </Text>
              <Text numberOfLines={1} style={[text.label, { color: colors.textSecondary }]}>
                {d.title}
              </Text>
            </View>
            <Chevron />
          </RowCard>
        ))}
      </ScrollView>
      <View style={styles.sheetAction}>
        <SecondaryButton
          title={t('reading_plans.menu.catchUp')}
          onPress={onCatchUp}
          testID="plan-missed-catch-up"
        />
      </View>
    </Sheet>
  );
}

function MenuSheet({
  behind,
  onClose,
  onSettings,
  onCatchUp,
  onStop,
}: {
  behind: boolean;
  onClose: () => void;
  onSettings: () => void;
  onCatchUp: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Sheet title={t('reading_plans.menu.title')} onClose={onClose}>
      <RowCard
        label={t('reading_plans.menu.settings')}
        onPress={onSettings}
        testID="plan-menu-settings"
      >
        <Ionicons name="settings-outline" size={20} color={colors.textSecondary} />
        <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
          {t('reading_plans.menu.settings')}
        </Text>
        <Chevron />
      </RowCard>
      {behind ? (
        <RowCard
          label={t('reading_plans.menu.catchUp')}
          onPress={onCatchUp}
          testID="plan-menu-catch-up"
        >
          <Ionicons name="calendar-outline" size={20} color={colors.textSecondary} />
          <View style={styles.flex}>
            <Text style={[text.body, { color: colors.textPrimary }]}>
              {t('reading_plans.menu.catchUp')}
            </Text>
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              {t('reading_plans.menu.catchUpHint')}
            </Text>
          </View>
          <Chevron />
        </RowCard>
      ) : null}
      <RowCard last label={t('reading_plans.menu.stop')} onPress={onStop} testID="plan-menu-stop">
        <Ionicons name="stop-circle-outline" size={20} color={colors.error} />
        <Text style={[text.body, styles.flex, { color: colors.error }]}>
          {t('reading_plans.menu.stop')}
        </Text>
      </RowCard>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stripWrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  strip: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  cellWrap: { alignItems: 'center', gap: 6 },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  cellNumber: { fontSize: fontSizes.bodyLarge, fontVariant: ['tabular-nums'] },
  titleBlock: { gap: spacing.xs },
  doneNote: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  checkHit: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.sm,
  },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52 },
  sheetIntro: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  missedList: { maxHeight: 420 },
  sheetAction: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
});

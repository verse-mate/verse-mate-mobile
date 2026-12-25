import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScrollViewInstance } from 'react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { planTierAt } from '@/components/reading-plans/badge-tiers';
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
  Section,
  Sheet,
  StatusChip,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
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
import {
  drawerSpecs,
  fontSizes,
  fontWeights,
  iconSizes,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

type Overlay = 'missed' | 'menu' | 'catch-up' | 'finish' | null;

const CELL = 52;
/** A missed day's tile: dimmed, so the days that were read and the days to come stand out */
const MISSED_OPACITY = 0.45;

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
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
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
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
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
  // The server also marks the 5th plan started, which is not a level here: nothing to announce
  const startedBadge = params.done
    ? undefined
    : earned.find((b) => b.kind === 'plan_started' && planTierAt(b.level) !== null);
  const clearMoment = () => {
    setFinishedByHand(null);
    router.setParams({ done: undefined, earned: undefined });
  };

  const dates = catchUpEndDates(run);
  const longDate = (value: string) =>
    formatPlanDate(value, i18n.language, { month: 'long', day: 'numeric' });

  const more = active ? (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={t('reading_plans.day.moreOptions')}
      hitSlop={8}
      onPress={() => setOverlay('menu')}
      style={styles.iconButton}
      testID="plan-day-menu"
    >
      <Icon name="ellipsis-horizontal" size={header.iconSize} color={header.iconColor} />
    </Tappable>
  ) : null;

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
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
        <Section>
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
              <Icon
                name="checkmark-circle"
                size={pageSpecs.rowIconSize}
                color={colors.textSecondary}
              />
              <Text style={[text.label, styles.flex, { color: colors.textSecondary }]}>
                {t('reading_plans.day.finishedNote')}
              </Text>
            </View>
          ) : null}
        </Section>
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
      <Toast visible={toast !== null} message={toast ?? ''} kind="error" onHide={hideToast} />
    </View>
  );
}

export function DayStrip({
  run,
  selected,
  since,
  onSelect,
}: {
  run: Run;
  selected: number;
  since?: string;
  onSelect: (day: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, tabs } = usePalette();
  const scroller = useRef<ScrollViewInstance>(null);
  const offset = Math.max(0, (selected - 3) * (CELL + spacing.sm));
  const laidOut = useRef(false);
  const missed = (d: RunDay) => !d.complete && d.date < run.today && d.date >= (since ?? d.date);
  useEffect(() => {
    if (laidOut.current) scroller.current?.scrollTo({ x: offset, animated: true });
  }, [offset]);
  return (
    <View
      style={[
        styles.stripWrap,
        // Same surface as the header above and the page below; the page's hairline under it
        { backgroundColor: colors.backgroundPage, borderBottomColor: colors.borderSecondary },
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
            missed={missed(d)}
            label={`${t('reading_plans.day.stripDay', {
              day: d.dayNumber,
              date: formatPlanDate(d.date, i18n.language, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              }),
            })}${d.complete ? t('reading_plans.day.stripFinished') : ''}${
              missed(d) ? t('reading_plans.day.stripMissed') : ''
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
    <Tappable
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
            // Number tile rule: grey fill, no outline, gold when current. A finished day is a
            // wash of gold with a gold number and a tick; a missed one is the plain tile, dimmed.
            // The tick sits in the tile's corner, so the number stays in the middle of every tile.
            backgroundColor: on ? colors.gold : day.complete ? colors.goldTile : colors.control,
            opacity: missed && !on ? MISSED_OPACITY : 1,
          },
        ]}
      >
        <Text
          style={[
            styles.cellNumber,
            {
              color: on ? activeText : day.complete ? colors.goldText : colors.textPrimary,
              fontWeight: on
                ? fontWeights.onGold
                : day.complete
                  ? fontWeights.semibold
                  : fontWeights.regular,
            },
          ]}
        >
          {day.dayNumber}
        </Text>
        {day.complete ? (
          <View style={styles.cellTick}>
            <Icon
              name="checkmark"
              size={iconSizes.caption}
              color={on ? activeText : colors.goldText}
            />
          </View>
        ) : null}
      </View>
      <Text
        style={[
          text.caption,
          {
            // Today's label is gold; the rest are grey
            color: today ? colors.goldText : colors.textSecondary,
            fontWeight: today ? fontWeights.semibold : fontWeights.regular,
          },
        ]}
      >
        {shortDate}
      </Text>
    </Tappable>
  );
}

export function MissedRow({
  count,
  hint,
  onPress,
}: {
  count: number;
  hint?: string;
  onPress: () => void;
}) {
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
        <Icon name="time-outline" size={pageSpecs.rowIconSize} color={colors.textSecondary} />
        <View style={[styles.flex, styles.rowText]}>
          <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
            {t('reading_plans.day.missedDays', { count })}
          </Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {hint ?? t('reading_plans.day.missedRowHint')}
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
    <Tappable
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
            ? // A reading that is done: gold, like the day it belongs to
              { backgroundColor: colors.gold, borderColor: colors.gold }
            : { borderColor: colors.border },
        ]}
      >
        {ticked ? <Icon name="checkmark" size={iconSizes.small} color={colors.onGold} /> : null}
      </View>
    </Tappable>
  );
}

export function Checklist({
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
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={t('reading_plans.day.openSegment', { segment: s.label })}
            onPress={() => onOpen(s)}
            style={styles.segment}
            testID={`plan-segment-${s.position}`}
          >
            <View style={styles.flex}>
              <Text
                style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.regular }]}
              >
                {s.label}
              </Text>
              {s.kind === 'devotional' ? (
                <Text style={[text.label, { color: colors.textSecondary }]}>
                  {t('reading_plans.day.devotionalHint')}
                </Text>
              ) : null}
            </View>
            <Chevron />
          </Tappable>
        </RowCard>
      ))}
    </Card>
  );
}

export function MissedSheet({
  run,
  note,
  onClose,
  onSelect,
  onCatchUp,
}: {
  run: Run;
  onClose: () => void;
  onSelect: (day: number) => void;
  onCatchUp?: () => void;
  note?: string;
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
        {run.missedDays.map((d) => (
          <RowCard
            key={d.dayNumber}
            bare
            label={t('reading_plans.day.missedDayLabel', {
              day: d.dayNumber,
              date: formatPlanDate(d.date, i18n.language),
              title: d.title,
            })}
            onPress={() => onSelect(d.dayNumber)}
            testID={`plan-missed-day-${d.dayNumber}`}
          >
            <View style={[styles.flex, styles.rowText]}>
              <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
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
      {note ? (
        <Text style={[text.label, styles.sheetAction, { color: colors.textSecondary }]}>
          {note}
        </Text>
      ) : null}
      {onCatchUp ? (
        <View style={styles.sheetAction}>
          <SecondaryButton
            title={t('reading_plans.menu.catchUp')}
            onPress={onCatchUp}
            testID="plan-missed-catch-up"
          />
        </View>
      ) : null}
    </Sheet>
  );
}

export function MenuSheet({
  behind,
  onInvite,
  onClose,
  onSettings,
  onCatchUp,
  onStop,
}: {
  behind: boolean;
  onInvite?: () => void;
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
        bare
        label={t('reading_plans.menu.settings')}
        onPress={onSettings}
        testID="plan-menu-settings"
      >
        <Icon name="settings-outline" size={pageSpecs.rowIconSize} color={colors.textSecondary} />
        <Text style={[text.rowTitle, styles.flex, { color: colors.textPrimary }]}>
          {t('reading_plans.menu.settings')}
        </Text>
        <Chevron />
      </RowCard>
      {onInvite ? (
        <RowCard bare label="Invite Friends" onPress={onInvite}>
          <Icon
            name="person-add-outline"
            size={pageSpecs.rowIconSize}
            color={colors.textSecondary}
          />
          <View style={[styles.flex, styles.rowText]}>
            <Text style={[text.rowTitle, { color: colors.textPrimary }]}>Invite Friends</Text>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              Read these same days together, up to five people
            </Text>
          </View>
          <Chevron />
        </RowCard>
      ) : null}
      {behind ? (
        <RowCard
          bare
          label={t('reading_plans.menu.catchUp')}
          onPress={onCatchUp}
          testID="plan-menu-catch-up"
        >
          <Icon name="calendar-outline" size={pageSpecs.rowIconSize} color={colors.textSecondary} />
          <View style={[styles.flex, styles.rowText]}>
            <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
              {t('reading_plans.menu.catchUp')}
            </Text>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {t('reading_plans.menu.catchUpHint')}
            </Text>
          </View>
          <Chevron />
        </RowCard>
      ) : null}
      {/* Ends the plan: the app's delete pattern, red icon and label on the grey button, last */}
      <View style={styles.sheetAction}>
        <DrawerWideButton
          icon="stop-circle-outline"
          label={t('reading_plans.menu.stop')}
          destructive
          onPress={onStop}
          testID="plan-menu-stop"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stripWrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  strip: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  cellWrap: { alignItems: 'center', gap: spacing.sm },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellNumber: { fontSize: fontSizes.bodyLarge, fontVariant: ['tabular-nums'] },
  cellTick: { position: 'absolute', top: spacing.xs, right: spacing.xs },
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
    borderRadius: radii.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52 },
  // A row with a supporting line under its title
  rowText: { paddingVertical: spacing.sm },
  // Inside a drawer the drawer sets the side margin
  sheetIntro: { paddingBottom: drawerSpecs.labelToContent },
  missedList: { maxHeight: 420 },
  sheetAction: { paddingTop: drawerSpecs.contentToActions },
});

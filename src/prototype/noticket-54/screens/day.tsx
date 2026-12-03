import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';
import { go, isWrongDate, type RunDay, type RunDetail, type Segment, useApi } from '../api';
import { formatDate } from '../copy';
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
  StaticToast,
  StatusChip,
  text,
  usePalette,
  WrongDate,
} from '../ui';
import { CompleteModal } from './complete';
import { BadgeMoment } from './streak';

export type DayOverlay =
  | 'badge'
  | 'missed'
  | 'menu'
  | 'catch-up-confirm'
  | 'confirm-finish'
  | 'complete-day'
  | 'complete-plan';

type Props = { selectedDay?: number; overlay?: DayOverlay; toast?: string };

export function DayScreen({ selectedDay, overlay, toast }: Props) {
  const { colors } = usePalette();
  const runQuery = useApi<RunDetail>('/reading-plans/me/run');
  const run = runQuery.data;
  const more = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="More options"
      hitSlop={8}
      onPress={() => go(run?.status.kind === 'behind' ? 'day/menu-behind' : 'day/menu-on-track')}
      style={styles.iconButton}
    >
      <Ionicons name="ellipsis-horizontal" size={24} color={colors.white} />
    </Pressable>
  );
  if (runQuery.isPending) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title="" back />
        <Loading />
      </View>
    );
  }
  if (!run) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title="Reading Plans" back />
        {isWrongDate(runQuery.error) ? (
          <WrongDate />
        ) : (
          <LoadError what="this plan" onRetry={() => runQuery.refetch()} />
        )}
      </View>
    );
  }
  const dayNumber = selectedDay ?? run.day_due;
  const day = run.days[dayNumber - 1];
  const nextSegment = day.segments.find((s) => !s.ticked);
  const action = day.complete
    ? 'Read Again'
    : day.segments.some((s) => s.ticked)
      ? `Continue with ${nextSegment?.label}`
      : 'Start Reading';
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title={run.title} back right={more} />
      <DayStrip run={run} selected={dayNumber} />
      <Page footer={<PrimaryButton title={action} onPress={() => go('reader/plan-bar')} />}>
        <View style={styles.titleBlock}>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            Day {day.number} of {run.duration} ·{' '}
            {formatDate(day.date, { weekday: 'long', month: 'short', day: 'numeric' })}
          </Text>
          <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
            {day.title}
          </Text>
        </View>
        {run.status.kind === 'behind' ? (
          <MissedRow count={run.status.count} />
        ) : (
          <StatusChip status={run.status} />
        )}
        <Checklist day={day} />
        {day.complete ? (
          <View style={styles.doneNote}>
            <Ionicons name="checkmark-circle" size={20} color={colors.textSecondary} />
            <Text style={[text.label, { color: colors.textSecondary }]}>
              You finished this day. Reading it again changes nothing.
            </Text>
          </View>
        ) : null}
      </Page>
      {overlay === 'badge' ? (
        <BadgeMoment kind="plan_started" level={1} onContinue={() => go('day/on-track')} />
      ) : null}
      {overlay === 'missed' ? <MissedSheet run={run} /> : null}
      {overlay === 'menu' ? <MenuSheet behind={run.status.kind === 'behind'} /> : null}
      <ConfirmationModal
        visible={overlay === 'catch-up-confirm'}
        title="Catch Me Up?"
        icon="calendar-outline"
        message={`Your plan's dates move so the first day you haven't finished is today. Days you've read keep their checks. It will end ${formatDate(shiftedEnd(run), { month: 'long', day: 'numeric' })} instead of ${formatDate(run.days[run.days.length - 1].date, { month: 'long', day: 'numeric' })}.`}
        buttons={[
          { text: 'Cancel', style: 'cancel', onPress: () => router.back() },
          { text: 'Shift dates', style: 'default', onPress: () => go('day/on-track') },
        ]}
        onClose={() => router.back()}
      />
      <ConfirmationModal
        visible={overlay === 'confirm-finish'}
        title="Finish this plan?"
        icon="flag-outline"
        message={`This is the last reading in ${run.title}. Checking it finishes the plan, and a finished plan can't be reopened. You can start it again any time.`}
        buttons={[
          { text: 'Not yet', style: 'cancel', onPress: () => router.back() },
          { text: 'Finish plan', style: 'default', onPress: () => go('complete/plan') },
        ]}
        onClose={() => router.back()}
      />
      {overlay === 'complete-day' ? <CompleteModal run={run} day={day} /> : null}
      {overlay === 'complete-plan' ? <CompleteModal run={run} day={day} plan /> : null}
      {toast ? <StaticToast message={toast} /> : null}
    </View>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

function shiftedEnd(run: RunDetail) {
  const firstOpen = run.days.find((d) => !d.complete);
  const end = run.days[run.days.length - 1].date;
  if (!firstOpen || firstOpen.date >= run.today) return end;
  const shift = isoDay(run.today) - isoDay(firstOpen.date);
  return new Date(isoDay(end) + shift).toISOString().slice(0, 10);
}

function DayStrip({ run, selected }: { run: RunDetail; selected: number }) {
  const { colors, tabs } = usePalette();
  const cell = 52;
  const scroller = useRef<ScrollView>(null);
  const offset = Math.max(0, (selected - 3) * (cell + spacing.sm));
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
        onContentSizeChange={() => scroller.current?.scrollTo({ x: offset, animated: false })}
        contentContainerStyle={styles.strip}
      >
        {run.days.map((d) => {
          const on = d.number === selected;
          const today = d.date === run.today;
          const missed = !d.complete && d.date < run.today;
          const label = `Day ${d.number}, ${formatDate(d.date, { weekday: 'long', month: 'long', day: 'numeric' })}${d.complete ? ', finished' : ''}${missed ? ', missed' : ''}${today ? ', today' : ''}`;
          return (
            <Pressable
              key={d.number}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              onPress={() => go(d.number === 7 ? 'day/future-selected' : 'day/on-track')}
              style={styles.cellWrap}
            >
              <View
                style={[
                  styles.cell,
                  {
                    width: cell,
                    backgroundColor: on ? colors.gold : colors.background,
                    borderColor: on
                      ? colors.gold
                      : missed
                        ? colors.textSecondary
                        : colors.borderSecondary,
                    borderStyle: missed && !on ? 'dashed' : 'solid',
                  },
                ]}
              >
                {d.complete ? (
                  <Ionicons
                    name="checkmark"
                    size={14}
                    color={on ? tabs.active.textColor : colors.textSecondary}
                  />
                ) : null}
                <Text
                  style={[
                    styles.cellNumber,
                    {
                      color: on ? tabs.active.textColor : colors.textPrimary,
                      fontWeight: on ? fontWeights.bold : fontWeights.regular,
                    },
                  ]}
                >
                  {d.number}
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
                {formatDate(d.date, { month: 'short', day: 'numeric' })}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function MissedRow({ count }: { count: number }) {
  const { colors } = usePalette();
  return (
    <Card>
      <RowCard last label={`${count} missed days. Show them`} onPress={() => go('day/missed-list')}>
        <Ionicons name="time-outline" size={20} color={colors.textSecondary} />
        <View style={styles.flex}>
          <Text style={[text.titleSm, { color: colors.textPrimary }]}>{count} missed days</Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            Read them when you can, or catch up.
          </Text>
        </View>
        <Chevron />
      </RowCard>
    </Card>
  );
}

export function CheckControl({ ticked, label }: { ticked: boolean; label: string }) {
  const { colors } = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked }}
      accessibilityLabel={`Mark ${label} as read`}
      hitSlop={8}
      onPress={() => go(ticked ? 'day/on-track' : 'day/partial')}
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

function Checklist({ day }: { day: RunDay }) {
  const { colors } = usePalette();
  return (
    <Card>
      {day.segments.map((s: Segment, i) => (
        <RowCard key={s.position} last={i === day.segments.length - 1}>
          <CheckControl ticked={!!s.ticked} label={s.label} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${s.label}`}
            onPress={() => go(s.kind === 'devotional' ? 'devotional/page' : 'reader/plan-bar')}
            style={styles.segment}
          >
            <View style={styles.flex}>
              <Text
                style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.medium }]}
              >
                {s.label}
              </Text>
              {s.kind === 'devotional' ? (
                <Text style={[text.caption, { color: colors.textSecondary }]}>
                  Read first · about 3 minutes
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

function MissedSheet({ run }: { run: RunDetail }) {
  const { colors } = usePalette();
  return (
    <Sheet title={`${run.missed_days.length} missed days`} onClose={() => router.back()}>
      <Text style={[text.label, styles.sheetIntro, { color: colors.textSecondary }]}>
        Open a day to read it now. Its check counts toward your plan whenever you finish it.
      </Text>
      <ScrollView style={styles.missedList}>
        {run.missed_days.map((d, i) => (
          <RowCard
            key={d.number}
            last={i === run.missed_days.length - 1}
            label={`Day ${d.number}, ${formatDate(d.date)}, ${d.title}`}
            onPress={() => go('day/on-track')}
          >
            <View style={styles.flex}>
              <Text
                style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.medium }]}
              >
                Day {d.number} ·{' '}
                {formatDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}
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
        <SecondaryButton title="Catch Me Up" onPress={() => go('day/catch-up-confirm')} />
      </View>
    </Sheet>
  );
}

function MenuSheet({ behind }: { behind: boolean }) {
  const { colors } = usePalette();
  return (
    <Sheet title="Plan options" onClose={() => router.back()}>
      <RowCard label="Plan settings" onPress={() => go('settings/default')}>
        <Ionicons name="settings-outline" size={20} color={colors.textSecondary} />
        <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>Plan settings</Text>
        <Chevron />
      </RowCard>
      {behind ? (
        <RowCard label="Catch Me Up" onPress={() => go('day/catch-up-confirm')}>
          <Ionicons name="calendar-outline" size={20} color={colors.textSecondary} />
          <View style={styles.flex}>
            <Text style={[text.body, { color: colors.textPrimary }]}>Catch Me Up</Text>
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              Move your dates so today is your next unread day
            </Text>
          </View>
          <Chevron />
        </RowCard>
      ) : null}
      <RowCard last label="Stop This Plan" onPress={() => go('settings/stop-confirm')}>
        <Ionicons name="stop-circle-outline" size={20} color={colors.error} />
        <Text style={[text.body, styles.flex, { color: colors.error }]}>Stop This Plan</Text>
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
    height: 52,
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

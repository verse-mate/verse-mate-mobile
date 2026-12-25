import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Checklist, DayStrip } from '@/app/plans/run/[subscriptionId]';
import { formatPlanDate } from '@/components/reading-plans/format';
import {
  Header,
  LoadError,
  Loading,
  Page,
  PrimaryButton,
  Section,
  StatusChip,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { usePlanDetail, usePlanRun } from '@/hooks/reading-plans/use-plan-progress';
import { spacing } from '@/theme/tokens';
import { type DayTalk, type Group, go, RUN_ID, useDayTalk, useGroup } from '../api';

const nothing = () => undefined;

export type DayParts = { group: Group; talk: DayTalk; day: number };

type Props = {
  underStrip?: (parts: DayParts) => ReactNode;
  underTitle?: (parts: DayParts) => ReactNode;
  afterPassages?: (parts: DayParts) => ReactNode;
};

export function DayScreen({ underStrip, underTitle, afterPassages }: Props) {
  const { colors, header } = usePalette();
  const runQuery = usePlanRun(RUN_ID);
  const run = runQuery.data;
  const plan = usePlanDetail(run?.slug ?? '').data;
  const group = useGroup().data;
  const talk = useDayTalk(run?.dayDue ?? null).data;
  const day = plan?.days.find((d) => d.dayNumber === run?.dayDue);
  const progress = run?.days.find((d) => d.dayNumber === run.dayDue);

  if (runQuery.isError) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
        <Header title="Reading Plans" onBack={nothing} />
        <LoadError what="this plan" onRetry={() => runQuery.refetch()} />
      </View>
    );
  }
  if (!run || !day || !progress || !group || !talk) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
        <Header title="" onBack={nothing} />
        <Loading />
      </View>
    );
  }

  const parts: DayParts = { group, talk, day: run.dayDue };
  const more = (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel="More options"
      hitSlop={spacing.sm}
      onPress={() => go('day/menu-shared')}
      style={styles.iconButton}
    >
      <Icon name="ellipsis-horizontal" size={header.iconSize} color={header.iconColor} />
    </Tappable>
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={run.title} onBack={nothing} right={more} />
      <DayStrip run={run} selected={run.dayDue} onSelect={nothing} />
      <Page
        footer={
          <PrimaryButton
            title={progress.complete ? 'Read Again' : 'Start Reading'}
            onPress={nothing}
          />
        }
      >
        <Section>
          {underStrip?.(parts)}
          <View style={styles.titleBlock}>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {`Day ${run.dayDue} of ${run.durationDays} · ${formatPlanDate(
                progress.date,
                'en-US',
                {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                }
              )}`}
            </Text>
            <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
              {progress.title}
            </Text>
          </View>
          {underTitle?.(parts)}
          {run.schedule && run.schedule.kind !== 'behind' ? (
            <StatusChip schedule={run.schedule} />
          ) : null}
          <Checklist day={day} progress={progress} editable onToggle={nothing} onOpen={nothing} />
        </Section>
        {afterPassages?.(parts)}
      </Page>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { gap: spacing.xs },
});

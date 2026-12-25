import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { addDays } from '@/components/reading-plans/format';
import {
  Card,
  Chevron,
  Header,
  Loading,
  Page,
  PlanCover,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  Section,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { usePlanDetail, usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import { controlSpecs, pageSpecs, spacing } from '@/theme/tokens';
import { opens, useGroup } from '../api';
import { longDate, nameList, startsLabel, TODAY, weekdayDate } from '../copy';
import { ActionRow } from '../parts';
import { PersonPicture } from '../people';
import { FirstDaySheet } from '../sheets';

const PLAN = 'hope';
const DAYS_AHEAD = 14;
const SMALL_FACE = 28;

const firstDays = (today: string) =>
  Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => {
    const date = addDays(today, i);
    const named = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : null;
    return { id: date, title: named ?? weekdayDate(date), detail: named ? weekdayDate(date) : '' };
  });

export const FirstDay = ({ today }: { today: string }) => <FirstDaySheet days={firstDays(today)} />;

function StartButtons({ again }: { again?: boolean }) {
  return (
    <View style={styles.buttons}>
      <PrimaryButton
        title={again ? 'Start Plan Again' : 'Start Plan'}
        onPress={opens('day/menu-alone')}
      />
      <SecondaryButton title="Start with Friends" onPress={opens('plan/first-day')} />
    </View>
  );
}

function Together() {
  const { colors } = usePalette();
  const people = useGroup().data?.people ?? [];
  if (people.length === 0) return null;
  return (
    <Section title="Reading together">
      <Card>
        <RowCard label={`${nameList(people)}. See them`} onPress={opens('people/list')}>
          <View style={styles.faces}>
            {people.map((person) => (
              <PersonPicture key={person.id} person={person} size={SMALL_FACE} />
            ))}
          </View>
          <Text style={[text.body, styles.flex, styles.names, { color: colors.textPrimary }]}>
            {nameList(people)}
          </Text>
          <Chevron />
        </RowCard>
        <ActionRow
          last
          icon="settings-outline"
          title="Plan settings"
          onPress={opens('settings/finished')}
        />
      </Card>
    </Section>
  );
}

export function PlanScreen({ failure, children }: { failure?: string; children?: ReactNode }) {
  const { colors } = usePalette();
  const plan = usePlanDetail(PLAN).data;
  const list = usePlanList({ enabled: true }).data;
  const finished = list?.completed.find((r) => r.slug === PLAN);
  const running = list?.active.find((r) => r.slug === PLAN);
  if (!plan || !list) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
        <Header title="" onBack={opens('plans/starts-later')} />
        <Loading />
      </View>
    );
  }
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title="" onBack={opens('plans/starts-later')} />
      <Page
        footer={
          running ? (
            <PrimaryButton title="Open Day 1" onPress={opens('day/before-start')} />
          ) : (
            <StartButtons again={!!finished} />
          )
        }
      >
        <Section>
          <PlanCover
            slug={plan.slug}
            title={plan.title}
            detail={`${plan.durationDays} days`}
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
                  {`Finished ${longDate((finished.completedAt ?? '').slice(0, 10))}`}
                </Text>
              </View>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                You can read any day again and go on talking. The checks don’t change.
              </Text>
            </Card>
          ) : null}
          {running ? (
            <Card style={styles.statusCard}>
              <View style={styles.statusLine}>
                <Icon
                  name="calendar-outline"
                  size={pageSpecs.rowIconSize}
                  color={colors.textSecondary}
                />
                <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                  {startsLabel(running.startDate, TODAY)}
                </Text>
              </View>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                You can read ahead. Every day you finish counts.
              </Text>
            </Card>
          ) : null}
          <Text style={[text.body, { color: colors.textPrimary }]}>{plan.description}</Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {`Plan by ${plan.publisherName}`}
          </Text>
        </Section>
        {finished ? <Together /> : null}
        <Section title="Days">
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {finished
              ? 'Tap a day to read it again and see its comments'
              : 'Tap a day to see its readings'}
          </Text>
          <Card>
            {plan.days.map((d, i) => (
              <RowCard
                key={d.dayNumber}
                last={i === plan.days.length - 1}
                label={`Day ${d.dayNumber}, ${d.title}`}
                onPress={finished ? opens('plan/finished-day') : () => undefined}
              >
                <Text style={[text.label, styles.dayNumber, { color: colors.textSecondary }]}>
                  {`Day ${d.dayNumber}`}
                </Text>
                <Text
                  style={[text.body, styles.flex, styles.dayTitle, { color: colors.textPrimary }]}
                >
                  {d.title}
                </Text>
                <Chevron />
              </RowCard>
            ))}
          </Card>
        </Section>
      </Page>
      <Toast visible={!!failure} message={failure ?? ''} kind="error" />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  buttons: { gap: controlSpecs.gap },
  statusCard: { padding: spacing.lg, gap: spacing.sm },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  faces: { flexDirection: 'row', gap: spacing.xs },
  names: { paddingVertical: spacing.md },
  dayNumber: { width: 64, fontVariant: ['tabular-nums'] },
  dayTitle: { paddingVertical: spacing.md },
});

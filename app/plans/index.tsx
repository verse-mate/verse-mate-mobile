import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FindPlans } from '@/components/reading-plans/find-plans';
import { formatPlanDate } from '@/components/reading-plans/format';
import {
  ListFailure,
  type ListQuery,
  MyPlans,
  type WhyHere,
} from '@/components/reading-plans/my-plans';
import { openPlan } from '@/components/reading-plans/plan-results';
import {
  Card,
  Header,
  Loading,
  Notice,
  PlanCover,
  PrimaryButton,
  RowCard,
  StreakCounter,
  Tabs,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { useAuth } from '@/contexts/AuthContext';
import { type HomeTab, useOpeningTab } from '@/hooks/reading-plans/use-opening-tab';
import { usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import { announce } from '@/lib/announce';
import type { PlanList } from '@/lib/reading-plans/types';
import { pageSpecs, pillSpecs, spacing } from '@/theme/tokens';

const TABS: HomeTab[] = ['my', 'find', 'completed'];
const NOTICES: WhyHere[] = ['no-longer-followed', 'not-followed'];

export default function PlansHome() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { isAuthenticated, isLoading: restoring } = useAuth();
  const params = useLocalSearchParams<{ tab?: string; notice?: string }>();
  const notice = NOTICES.find((key) => key === params.notice);
  const named = TABS.find((key) => key === params.tab) ?? (notice ? 'my' : null);
  const list = usePlanList({ enabled: isAuthenticated });
  const signedIn = isAuthenticated && list.error?.code !== 'unauthorized';

  const answer = (): HomeTab | null => {
    if (restoring) return null;
    if (!isAuthenticated) return 'find';
    if (list.data) return list.data.active.length > 0 ? 'my' : 'find';
    return list.isError ? 'my' : null;
  };
  const announceFind = useCallback(() => announce(t('reading_plans.home.findPlans')), [t]);
  const { tab, choose, keep } = useOpeningTab({
    named,
    answer: answer(),
    onLateSwitch: announceFind,
  });
  const active = !signedIn && tab === 'completed' ? 'my' : tab;
  const open = (key: HomeTab) => {
    choose(key);
    if (named && key !== named) router.setParams({ tab: undefined, notice: undefined });
  };

  const items: { key: HomeTab; label: string }[] = [
    { key: 'my', label: t('reading_plans.home.myPlans') },
    { key: 'find', label: t('reading_plans.home.findPlans') },
    ...(signedIn ? [{ key: 'completed' as const, label: t('reading_plans.home.completed') }] : []),
  ];
  return (
    <View
      style={[styles.flex, { backgroundColor: colors.backgroundPage }]}
      onStartShouldSetResponderCapture={() => {
        keep();
        return false;
      }}
      testID="plans-home"
    >
      <Header
        title={t('reading_plans.common.title')}
        // Reading Plans is opened from the menu like Settings or Bookmarks, so it has the same
        // back arrow, to where the reader was, and no menu button of its own
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        right={
          signedIn && list.data ? (
            <StreakCounter
              count={list.data.currentStreak}
              onPress={() => router.push('/plans/streak')}
            />
          ) : null
        }
      />
      <Tabs items={items} active={active} onChange={open} />
      {active === 'my' ? (
        <MyPlans
          list={list}
          signedIn={signedIn}
          restoring={restoring}
          notice={notice}
          onFind={() => open('find')}
        />
      ) : null}
      {active === 'find' ? <FindPlans /> : null}
      {active === 'completed' ? <Completed list={list} onFind={() => open('find')} /> : null}
    </View>
  );
}

function Completed({ list, onFind }: { list: ListQuery; onFind: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  if (list.isPending) return <Loading />;
  if (list.isError && !list.data) return <ListFailure list={list} />;
  const done: PlanList['completed'] = list.data.completed;
  if (done.length === 0)
    return (
      <Notice
        icon="ribbon-outline"
        title={t('reading_plans.home.completedEmptyTitle')}
        body={t('reading_plans.home.completedEmptyBody')}
        action={<PrimaryButton title={t('reading_plans.common.findAPlan')} onPress={onFind} />}
      />
    );
  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Card>
        {done.map((run, i) => {
          const finished = t('reading_plans.home.finishedOn', {
            date: run.completedAt ? formatPlanDate(run.completedAt, i18n.language) : '',
          });
          return (
            <RowCard
              cover
              key={run.subscriptionId}
              last={i === done.length - 1}
              label={`${run.title}, ${finished}`}
              onPress={() => openPlan(run.slug, 'completed', run.subscriptionId)}
              testID={`plans-completed-${run.subscriptionId}`}
            >
              <PlanCover slug={run.slug} title={run.title} size="row" />
              <View style={styles.rowBody}>
                <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{run.title}</Text>
                <Text style={[text.label, { color: colors.textSecondary }]}>{finished}</Text>
              </View>
              <Icon
                name="checkmark-circle"
                size={pageSpecs.rowIconSize}
                color={colors.textSecondary}
                accessibilityLabel={t('reading_plans.home.completed')}
              />
            </RowCard>
          );
        })}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Under the tab band: the band keeps part of the gap, the list adds the rest
  list: {
    padding: pageSpecs.sidePadding,
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    gap: pageSpecs.itemGap,
    flexGrow: 1,
  },
  // The row's own padding sets the space above and below, so the cover and the words share it
  rowBody: { flex: 1, gap: spacing.xs },
});

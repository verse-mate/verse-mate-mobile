import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatPlanDate } from '@/components/reading-plans/format';
import {
  Card,
  Chevron,
  Header,
  LoadError,
  Loading,
  Notice,
  PlanCover,
  PlanProgress,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  StreakCounter,
  Tabs,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { SearchField } from '@/components/ui/SearchField';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Tappable } from '@/components/ui/Tappable';
import { useAuth } from '@/contexts/AuthContext';
import {
  planLoadFailure,
  usePlanCatalog,
  usePlanList,
  usePlanReader,
  usePlanSearch,
} from '@/hooks/reading-plans/use-plan-progress';
import { startsLabel } from '@/lib/plan-groups/group';
import type { PlanCard, PlanList, RunSummary } from '@/lib/reading-plans/types';
import { fontWeights, pageSpecs, pillSpecs, spacing } from '@/theme/tokens';

type HomeTab = 'my' | 'find' | 'completed';
type ViewSource = 'catalog' | 'search' | 'my_plans' | 'completed';
type ListQuery = ReturnType<typeof usePlanList>;

const TABS: HomeTab[] = ['my', 'find', 'completed'];

/** Why the reader is here and not in the plan they tapped: only the first is about a reminder */
type WhyHere = 'no-longer-followed' | 'not-followed';
const NOTICES: WhyHere[] = ['no-longer-followed', 'not-followed'];

const openPlan = (slug: string, source: ViewSource, run?: string) =>
  router.push({ pathname: '/plans/[slug]', params: { slug, source, ...(run ? { run } : {}) } });

export default function PlansHome() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { isAuthenticated } = useAuth();
  const params = useLocalSearchParams<{ tab?: string; notice?: string }>();
  const initial = TABS.find((key) => key === params.tab) ?? 'my';
  const [tab, setTab] = useState<HomeTab>(initial);
  useEffect(() => {
    const asked = TABS.find((key) => key === params.tab);
    if (asked) setTab(asked);
  }, [params.tab]);
  const list = usePlanList({ enabled: isAuthenticated });
  const signedIn = isAuthenticated && list.error?.code !== 'unauthorized';
  const active = !signedIn && tab === 'completed' ? 'my' : tab;
  const items: { key: HomeTab; label: string }[] = [
    { key: 'my', label: t('reading_plans.home.myPlans') },
    { key: 'find', label: t('reading_plans.home.findPlans') },
    ...(signedIn ? [{ key: 'completed' as const, label: t('reading_plans.home.completed') }] : []),
  ];
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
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
      <Tabs items={items} active={active} onChange={setTab} />
      {active === 'my' ? (
        <MyPlans
          list={list}
          signedIn={signedIn}
          notice={NOTICES.find((key) => key === params.notice)}
          onFind={() => setTab('find')}
        />
      ) : null}
      {active === 'find' ? <FindPlans /> : null}
      {active === 'completed' ? <Completed list={list} onFind={() => setTab('find')} /> : null}
    </View>
  );
}

function ListFailure({ list }: { list: ListQuery }) {
  const { t } = useTranslation();
  if (planLoadFailure(list.error) === 'wrong-date') return <WrongDate />;
  return (
    <LoadError what={t('reading_plans.errors.whatYourPlans')} onRetry={() => list.refetch()} />
  );
}

function MyPlans({
  list,
  signedIn,
  notice,
  onFind,
}: {
  list: ListQuery;
  signedIn: boolean;
  notice: WhyHere | undefined;
  onFind: () => void;
}) {
  const { t } = useTranslation();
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
  const active = list.data.active;
  // The empty message sits straight on the page, like the one on Completed, so both have the
  // same width and place; inside the list it got the list's side margin on top of its own
  if (active.length === 0)
    return (
      <View style={styles.empty}>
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
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {notice ? <NoLongerFollowed notice={notice} /> : null}
      <Card>
        {active.map((run, i) => (
          <ActiveRow key={run.subscriptionId} run={run} last={i === active.length - 1} />
        ))}
      </Card>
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

function ActiveRow({ run, last }: { run: RunSummary; last: boolean }) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const { date: today } = usePlanReader();
  const day = run.startsOn
    ? startsLabel(run.startsOn, today, i18n.language, t)
    : t('reading_plans.common.dayOf', { day: run.dayDue, total: run.durationDays });
  const hasProgress = !run.startsOn || run.completedDays > 0;
  return (
    <RowCard
      cover
      last={last}
      label={`${run.title}, ${day}`}
      onPress={() => router.push(`/plans/run/${run.subscriptionId}`)}
      testID={`plans-active-${run.slug}`}
    >
      <PlanCover slug={run.slug} title={run.title} size="row" />
      <View style={styles.rowBody}>
        <Text numberOfLines={2} style={[text.rowTitle, { color: colors.textPrimary }]}>
          {run.title}
        </Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>{day}</Text>
        {hasProgress ? <PlanProgress percent={run.progressPercent} /> : null}
      </View>
      <Chevron />
    </RowCard>
  );
}

function FindPlans() {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const catalog = usePlanCatalog();
  const search = usePlanSearch(query);
  const searching = query.trim().length > 0;
  const shown = searching ? search : catalog;
  const clear = () => {
    setTyped('');
    setQuery('');
  };
  return (
    <ScrollView contentContainerStyle={styles.find} keyboardShouldPersistTaps="handled">
      <View style={styles.pad}>
        <SearchField
          value={typed}
          onChangeText={(value) => {
            setTyped(value);
            if (!value.trim()) setQuery('');
          }}
          onSubmitEditing={() => setQuery(typed)}
          onClear={clear}
          placeholder={t('reading_plans.home.searchPlans')}
          clearLabel={t('reading_plans.home.clearSearch')}
          testID="plans-search"
          clearTestID="plans-search-clear"
        />
      </View>
      {shown.isPending ? <Loading /> : null}
      {shown.isError && !shown.data ? (
        <LoadError what={t('reading_plans.errors.whatPlans')} onRetry={() => shown.refetch()} />
      ) : null}
      {searching && search.data ? (
        <Results query={query.trim()} plans={search.data} onClear={clear} />
      ) : null}
      {!searching && catalog.data
        ? catalog.data.shelves.map((shelf) => (
            <ShelfRow
              key={shelf.slug}
              title={t(`reading_plans.shelves.${shelf.slug}`, { defaultValue: shelf.title })}
              plans={shelf.plans}
            />
          ))
        : null}
    </ScrollView>
  );
}

function ShelfRow({ title, plans }: { title: string; plans: PlanCard[] }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <View>
      {/* The app's group header, 8 above the shelf */}
      <SectionLabel style={styles.pad}>{title}</SectionLabel>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shelfRow}
      >
        {plans.map((plan) => (
          <Tappable
            key={plan.slug}
            accessibilityRole="button"
            accessibilityLabel={plan.title}
            accessibilityHint={t('reading_plans.common.days', { count: plan.durationDays })}
            onPress={() => openPlan(plan.slug, 'catalog')}
            style={styles.planCard}
            testID={`plans-card-${plan.slug}`}
          >
            <PlanCover slug={plan.slug} title={plan.title} size="card" />
            <Text
              numberOfLines={2}
              style={[text.label, styles.cardTitle, { color: colors.textPrimary }]}
            >
              {plan.title}
            </Text>
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              {t('reading_plans.common.days', { count: plan.durationDays })}
            </Text>
          </Tappable>
        ))}
      </ScrollView>
    </View>
  );
}

function Results({
  query,
  plans,
  onClear,
}: {
  query: string;
  plans: PlanCard[];
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  if (plans.length === 0) {
    return (
      <Notice
        icon="search-outline"
        title={t('reading_plans.home.noMatchTitle', { query })}
        body={t('reading_plans.home.noMatchBody')}
        action={
          <SecondaryButton
            title={t('reading_plans.home.clearSearch')}
            onPress={onClear}
            testID="plans-no-match-clear"
          />
        }
      />
    );
  }
  return (
    <View style={styles.pad}>
      <Text style={[text.label, styles.count, { color: colors.textSecondary }]}>
        {t('reading_plans.home.resultCount', { count: plans.length })}
      </Text>
      <Card>
        {plans.map((plan, i) => {
          const days = t('reading_plans.common.days', { count: plan.durationDays });
          return (
            <RowCard
              cover
              key={plan.slug}
              last={i === plans.length - 1}
              label={`${plan.title}, ${days}`}
              onPress={() => openPlan(plan.slug, 'search')}
              testID={`plans-result-${plan.slug}`}
            >
              <PlanCover slug={plan.slug} title={plan.title} size="row" />
              <View style={styles.rowBody}>
                <Text numberOfLines={2} style={[text.rowTitle, { color: colors.textPrimary }]}>
                  {plan.title}
                </Text>
                <Text style={[text.label, { color: colors.textSecondary }]}>{days}</Text>
              </View>
              <Chevron />
            </RowCard>
          );
        })}
      </Card>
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
                <Text numberOfLines={2} style={[text.rowTitle, { color: colors.textPrimary }]}>
                  {run.title}
                </Text>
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
  actions: { gap: spacing.md },
  // Under the tab band: the band keeps part of the gap, the list adds the rest
  list: {
    padding: pageSpecs.sidePadding,
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    gap: pageSpecs.itemGap,
    flexGrow: 1,
  },
  empty: { flex: 1 },
  emptyBanner: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
  },
  banner: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: pageSpecs.boxPadding,
    alignItems: 'flex-start',
  },
  // The row's own padding sets the space above and below, so the cover and the words share it
  rowBody: { flex: 1, gap: spacing.xs },
  // The search field and each shelf are sections of the page
  find: {
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    paddingBottom: spacing.xxl,
    gap: pageSpecs.sectionGap,
    flexGrow: 1,
  },
  pad: { paddingHorizontal: pageSpecs.sidePadding },
  shelfRow: { paddingHorizontal: pageSpecs.sidePadding, gap: pageSpecs.itemGap },
  planCard: { width: 148, gap: spacing.xs },
  cardTitle: { fontWeight: fontWeights.semibold, marginTop: spacing.xs },
  count: { marginBottom: spacing.sm },
});

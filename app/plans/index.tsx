import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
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
import { useAuth } from '@/contexts/AuthContext';
import {
  planLoadFailure,
  usePlanCatalog,
  usePlanList,
  usePlanSearch,
} from '@/hooks/reading-plans/use-plan-progress';
import type { PlanCard, PlanList, RunSummary } from '@/lib/reading-plans/types';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';

type HomeTab = 'my' | 'find' | 'completed';
type ViewSource = 'catalog' | 'search' | 'my_plans' | 'completed';
type ListQuery = ReturnType<typeof usePlanList>;

const TABS: HomeTab[] = ['my', 'find', 'completed'];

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
  const [menuOpen, setMenuOpen] = useState(false);
  const list = usePlanList({ enabled: isAuthenticated });
  const signedIn = isAuthenticated && list.error?.code !== 'unauthorized';
  const active = !signedIn && tab === 'completed' ? 'my' : tab;
  const items: { key: HomeTab; label: string }[] = [
    { key: 'my', label: t('reading_plans.home.myPlans') },
    { key: 'find', label: t('reading_plans.home.findPlans') },
    ...(signedIn ? [{ key: 'completed' as const, label: t('reading_plans.home.completed') }] : []),
  ];
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header
        title={t('reading_plans.common.title')}
        onMenu={() => setMenuOpen(true)}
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
          noLongerFollowed={params.notice === 'no-longer-followed'}
          onFind={() => setTab('find')}
        />
      ) : null}
      {active === 'find' ? <FindPlans /> : null}
      {active === 'completed' ? <Completed list={list} onFind={() => setTab('find')} /> : null}
      <HamburgerMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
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
  noLongerFollowed,
  onFind,
}: {
  list: ListQuery;
  signedIn: boolean;
  noLongerFollowed: boolean;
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
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {noLongerFollowed ? <NoLongerFollowed /> : null}
      {active.length === 0 ? (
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
      ) : (
        <Card>
          {active.map((run, i) => (
            <ActiveRow key={run.subscriptionId} run={run} last={i === active.length - 1} />
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

function NoLongerFollowed() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Card style={styles.banner}>
      <Ionicons name="information-circle-outline" size={22} color={colors.textSecondary} />
      <View style={styles.flex}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>
          {t('reading_plans.home.noLongerFollowedTitle')}
        </Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>
          {t('reading_plans.home.noLongerFollowedBody')}
        </Text>
      </View>
    </Card>
  );
}

function ActiveRow({ run, last }: { run: RunSummary; last: boolean }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const day = t('reading_plans.common.dayOf', { day: run.dayDue, total: run.durationDays });
  return (
    <RowCard
      last={last}
      label={`${run.title}, ${day}`}
      onPress={() => router.push(`/plans/run/${run.subscriptionId}`)}
      testID={`plans-active-${run.slug}`}
    >
      <PlanCover title={run.title} coverStyle={run.coverStyle} size="row" slug={run.slug} />
      <View style={styles.rowBody}>
        <Text numberOfLines={2} style={[text.titleSm, { color: colors.textPrimary }]}>
          {run.title}
        </Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>{day}</Text>
        <PlanProgress percent={run.progressPercent} />
      </View>
      <Chevron />
    </RowCard>
  );
}

function SearchField({
  value,
  onChange,
  onSubmit,
  onClear,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <View
      style={[
        styles.search,
        { backgroundColor: colors.backgroundElevated, borderColor: colors.border },
      ]}
    >
      <Ionicons name="search" size={18} color={colors.textSecondary} />
      <TextInput
        accessibilityLabel={t('reading_plans.home.searchPlans')}
        placeholder={t('reading_plans.home.searchPlans')}
        placeholderTextColor={colors.textSecondary}
        value={value}
        onChangeText={onChange}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        autoCorrect={false}
        style={[styles.searchInput, { color: colors.textPrimary }]}
        testID="plans-search"
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('reading_plans.home.clearSearch')}
          hitSlop={8}
          onPress={onClear}
          style={styles.clear}
          testID="plans-search-clear"
        >
          <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
        </Pressable>
      ) : null}
    </View>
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
          onChange={(value) => {
            setTyped(value);
            if (!value.trim()) setQuery('');
          }}
          onSubmit={() => setQuery(typed)}
          onClear={clear}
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
    <View style={styles.shelf}>
      <Text
        accessibilityRole="header"
        style={[text.titleSm, styles.pad, { color: colors.textPrimary }]}
      >
        {title}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shelfRow}
      >
        {plans.map((plan) => (
          <Pressable
            key={plan.slug}
            accessibilityRole="button"
            accessibilityLabel={plan.title}
            accessibilityHint={t('reading_plans.common.days', { count: plan.durationDays })}
            onPress={() => openPlan(plan.slug, 'catalog')}
            style={styles.planCard}
            testID={`plans-card-${plan.slug}`}
          >
            <PlanCover
              title={plan.title}
              coverStyle={plan.coverStyle}
              size="card"
              slug={plan.slug}
            />
            <Text
              numberOfLines={2}
              style={[text.label, styles.cardTitle, { color: colors.textPrimary }]}
            >
              {plan.title}
            </Text>
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              {t('reading_plans.common.days', { count: plan.durationDays })}
            </Text>
          </Pressable>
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
              key={plan.slug}
              last={i === plans.length - 1}
              label={`${plan.title}, ${days}`}
              onPress={() => openPlan(plan.slug, 'search')}
              testID={`plans-result-${plan.slug}`}
            >
              <PlanCover
                title={plan.title}
                coverStyle={plan.coverStyle}
                size="row"
                slug={plan.slug}
              />
              <View style={styles.rowBody}>
                <Text numberOfLines={2} style={[text.titleSm, { color: colors.textPrimary }]}>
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
        action={<SecondaryButton title={t('reading_plans.common.findAPlan')} onPress={onFind} />}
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
              key={run.subscriptionId}
              last={i === done.length - 1}
              label={`${run.title}, ${finished}`}
              onPress={() => openPlan(run.slug, 'completed', run.subscriptionId)}
              testID={`plans-completed-${run.subscriptionId}`}
            >
              <PlanCover title={run.title} coverStyle={run.coverStyle} size="row" slug={run.slug} />
              <View style={styles.rowBody}>
                <Text numberOfLines={2} style={[text.titleSm, { color: colors.textPrimary }]}>
                  {run.title}
                </Text>
                <Text style={[text.label, { color: colors.textSecondary }]}>{finished}</Text>
              </View>
              <Ionicons
                name="checkmark-circle"
                size={20}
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
  list: { padding: spacing.lg, gap: spacing.lg, flexGrow: 1 },
  banner: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, alignItems: 'flex-start' },
  rowBody: { flex: 1, gap: 4, paddingVertical: spacing.md },
  find: { paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xxl, flexGrow: 1 },
  pad: { paddingHorizontal: spacing.lg },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    paddingLeft: spacing.md,
  },
  searchInput: { flex: 1, fontSize: fontSizes.body, minHeight: 44 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  shelf: { gap: spacing.md },
  shelfRow: { paddingHorizontal: spacing.lg, gap: spacing.md },
  planCard: { width: 148, gap: 4 },
  cardTitle: { fontWeight: fontWeights.semibold, marginTop: spacing.xs },
  count: { marginBottom: spacing.sm },
});

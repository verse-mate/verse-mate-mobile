import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { fontSizes, spacing } from '@/theme/tokens';
import {
  type Catalog,
  go,
  isWrongDate,
  type Me,
  type PlanCard,
  type RunSummary,
  type SearchResult,
  useApi,
} from '../api';
import { type Locale, strings } from '../copy';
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
} from '../ui';

export type HomeTab = 'my' | 'find' | 'completed';

type Props = {
  tab: HomeTab;
  query?: string;
  locale?: Locale;
  notice?: 'no-longer-followed';
  signedOutRoute?: string;
};

const tabState = (tab: HomeTab, signedIn: boolean) => {
  if (tab === 'find') return signedIn ? 'plans/find' : 'plans/find-signed-out';
  if (tab === 'completed') return 'plans/completed';
  return signedIn ? 'plans/my-plans' : 'plans/my-plans-signed-out';
};

export function PlansHome({ tab, query, locale = 'en', notice }: Props) {
  const t = strings[locale];
  const { colors } = usePalette();
  const { isAuthenticated } = useAuth();
  const me = useApi<Me>(isAuthenticated ? '/reading-plans/me' : null);
  const items: { key: HomeTab; label: string }[] = isAuthenticated
    ? [
        { key: 'my', label: t.myPlans },
        { key: 'find', label: t.findPlans },
        { key: 'completed', label: t.completed },
      ]
    : [
        { key: 'my', label: t.myPlans },
        { key: 'find', label: t.findPlans },
      ];
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header
        title={t.readingPlans}
        menu
        right={
          isAuthenticated && me.data ? (
            <StreakCounter count={me.data.streak.current} onPress={() => go('streak/view')} />
          ) : null
        }
      />
      <Tabs items={items} active={tab} onChange={(key) => go(tabState(key, isAuthenticated))} />
      {tab === 'my' ? <MyPlans t={t} me={me} signedIn={isAuthenticated} notice={notice} /> : null}
      {tab === 'find' ? <FindPlans t={t} query={query} signedIn={isAuthenticated} /> : null}
      {tab === 'completed' ? <Completed t={t} me={me} /> : null}
    </View>
  );
}

type T = (typeof strings)['en'];

function MyPlans({
  t,
  me,
  signedIn,
  notice,
}: {
  t: T;
  me: ReturnType<typeof useApi<Me>>;
  signedIn: boolean;
  notice?: string;
}) {
  if (!signedIn) {
    return (
      <Notice
        icon="book-outline"
        title={t.signedOutTitle}
        body={t.signedOutBody}
        action={
          <View style={styles.actions}>
            <PrimaryButton
              title={t.signIn}
              onPress={() => router.push('/noticket-54/auth/login-from-plan')}
            />
            <SecondaryButton title={t.browsePlans} onPress={() => go('plans/find-signed-out')} />
          </View>
        }
      />
    );
  }
  if (me.isPending) return <Loading />;
  if (isWrongDate(me.error)) return <WrongDate />;
  if (me.error) return <LoadError what={t.yourPlans} onRetry={() => me.refetch()} />;
  const active = me.data.active;
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {notice ? <NoLongerFollowed t={t} /> : null}
      {active.length === 0 ? (
        <Notice
          icon="calendar-outline"
          title={t.emptyTitle}
          body={t.emptyBody}
          action={<PrimaryButton title={t.findAPlan} onPress={() => go('plans/find')} />}
        />
      ) : (
        <Card>
          {active.map((run, i) => (
            <ActiveRow key={run.id} run={run} last={i === active.length - 1} t={t} />
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

function NoLongerFollowed({ t }: { t: T }) {
  const { colors } = usePalette();
  return (
    <Card style={styles.banner}>
      <Ionicons name="information-circle-outline" size={22} color={colors.textSecondary} />
      <View style={styles.flex}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>{t.noLongerFollowedTitle}</Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>{t.noLongerFollowedBody}</Text>
      </View>
    </Card>
  );
}

function ActiveRow({ run, last, t }: { run: RunSummary; last: boolean; t: T }) {
  const { colors } = usePalette();
  const day = t.dayOf(run.day_due, run.duration);
  return (
    <RowCard last={last} label={`${run.title}, ${day}`} onPress={() => go('day/on-track')}>
      <PlanCover title={run.title} style={run.cover_style} size="row" days={run.duration} />
      <View style={styles.rowBody}>
        <Text numberOfLines={2} style={[text.titleSm, { color: colors.textPrimary }]}>
          {run.title}
        </Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>{day}</Text>
        <PlanProgress percent={run.progress_percent} label={`${run.progress_percent}% complete`} />
      </View>
      <Chevron />
    </RowCard>
  );
}

function SearchField({ t, query }: { t: T; query?: string }) {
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
        accessibilityLabel={t.searchPlans}
        placeholder={t.searchPlans}
        placeholderTextColor={colors.textTertiary}
        defaultValue={query}
        returnKeyType="search"
        onSubmitEditing={() => go('plans/search-results')}
        style={[styles.searchInput, { color: colors.textPrimary }]}
      />
      {query ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.clearSearch}
          hitSlop={8}
          onPress={() => go('plans/find')}
          style={styles.clear}
        >
          <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
        </Pressable>
      ) : null}
    </View>
  );
}

function FindPlans({ t, query, signedIn }: { t: T; query?: string; signedIn: boolean }) {
  const catalog = useApi<Catalog>(query ? null : '/reading-plans/catalog');
  const search = useApi<SearchResult>(query ? '/reading-plans/search' : null);
  const active = query ? search : catalog;
  return (
    <ScrollView contentContainerStyle={styles.find} keyboardShouldPersistTaps="handled">
      <View style={styles.pad}>
        <SearchField t={t} query={query} />
      </View>
      {active.isPending ? <Loading /> : null}
      {active.error ? <LoadError what={t.plansWhat} onRetry={() => active.refetch()} /> : null}
      {query && search.data ? <Results t={t} result={search.data} /> : null}
      {!query && catalog.data
        ? catalog.data.shelves.map((shelf) => (
            <ShelfRow
              key={shelf.id}
              title={t.shelf(shelf.id, shelf.title)}
              plans={shelf.plans}
              t={t}
              signedIn={signedIn}
            />
          ))
        : null}
    </ScrollView>
  );
}

function ShelfRow({
  title,
  plans,
  t,
  signedIn,
}: {
  title: string;
  plans: PlanCard[];
  t: T;
  signedIn: boolean;
}) {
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
            accessibilityHint={t.days(plan.duration)}
            onPress={() => go(signedIn ? 'plan/page' : 'plan/page-signed-out')}
            style={styles.planCard}
          >
            <PlanCover title={plan.title} style={plan.cover_style} size="card" />
            <Text
              numberOfLines={2}
              style={[text.label, styles.cardTitle, { color: colors.textPrimary }]}
            >
              {plan.title}
            </Text>
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              {t.days(plan.duration)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function Results({ t, result }: { t: T; result: SearchResult }) {
  const { colors } = usePalette();
  if (result.plans.length === 0) {
    return (
      <Notice
        icon="search-outline"
        title={t.noMatchTitle(result.query)}
        body={t.noMatchBody}
        action={<SecondaryButton title={t.clearSearch} onPress={() => go('plans/find')} />}
      />
    );
  }
  return (
    <View style={styles.pad}>
      <Text style={[text.label, styles.count, { color: colors.textSecondary }]}>
        {t.resultCount(result.plans.length)}
      </Text>
      <Card>
        {result.plans.map((plan, i) => (
          <RowCard
            key={plan.slug}
            last={i === result.plans.length - 1}
            label={`${plan.title}, ${t.days(plan.duration)}`}
            onPress={() => go('plan/page')}
          >
            <PlanCover
              title={plan.title}
              style={plan.cover_style}
              size="row"
              days={plan.duration}
            />
            <View style={styles.rowBody}>
              <Text numberOfLines={2} style={[text.titleSm, { color: colors.textPrimary }]}>
                {plan.title}
              </Text>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {t.days(plan.duration)}
              </Text>
            </View>
            <Chevron />
          </RowCard>
        ))}
      </Card>
    </View>
  );
}

function Completed({ t, me }: { t: T; me: ReturnType<typeof useApi<Me>> }) {
  const { colors } = usePalette();
  if (me.isPending) return <Loading />;
  if (me.error) return <LoadError what={t.yourPlans} onRetry={() => me.refetch()} />;
  const done = me.data.completed;
  if (done.length === 0)
    return (
      <Notice
        icon="ribbon-outline"
        title={t.completedEmptyTitle}
        body={t.completedEmptyBody}
        action={<SecondaryButton title={t.findAPlan} onPress={() => go('plans/find')} />}
      />
    );
  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Card>
        {done.map((run, i) => (
          <RowCard
            key={run.id}
            last={i === done.length - 1}
            label={`${run.title}, ${t.completedOn(run.completed_on ?? '')}`}
            onPress={() => go('plan/page-completed')}
          >
            <PlanCover title={run.title} style={run.cover_style} size="row" days={run.duration} />
            <View style={styles.rowBody}>
              <Text numberOfLines={2} style={[text.titleSm, { color: colors.textPrimary }]}>
                {run.title}
              </Text>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {t.completedOn(run.completed_on ?? '')}
              </Text>
            </View>
            <Ionicons
              name="checkmark-circle"
              size={20}
              color={colors.textSecondary}
              accessibilityLabel="Completed"
            />
          </RowCard>
        ))}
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
  searchInput: { flex: 1, fontSize: fontSizes.body, paddingVertical: spacing.sm },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  shelf: { gap: spacing.md },
  shelfRow: { paddingHorizontal: spacing.lg, gap: spacing.md },
  planCard: { width: 148, gap: 4 },
  cardTitle: { fontWeight: '600', marginTop: spacing.xs },
  count: { marginBottom: spacing.sm },
});

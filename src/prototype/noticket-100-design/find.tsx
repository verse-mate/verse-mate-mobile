import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Results } from '@/app/plans/index';
import {
  Header,
  LoadError,
  Loading,
  PlanCover,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { SearchField } from '@/components/ui/SearchField';
import { Tappable } from '@/components/ui/Tappable';
import { usePlanCatalog, usePlanSearch } from '@/hooks/reading-plans/use-plan-progress';
import type { PlanCard, PlanShelf } from '@/lib/reading-plans/types';
import {
  fontWeights,
  interaction,
  pageSpecs,
  pillSpecs,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';
import { useNewWords } from './copy';
import { Fresh, go } from './state';

const FITS_WITHOUT_SEE_ALL = 3;
const CARDS_IN_A_SHELF = 10;
const TOPICS_IN_ONE_ROW = 3;
const NEXT_CARD_SHOWS = 24;
const FEATURED_MAX_WIDTH = 480;
const FEATURED_MAX_SHARE_OF_HEIGHT = 0.4;
const COVER_RATIO = 3 / 2;
const AROUND_FEATURED = 252;
const FEATURED_MIN_HEIGHT = 120;

type Topic = { slug: string; title: string; plans: PlanCard[] };
type TopicOnServer = { slug: string; title: string; plans: string[] };

export type FindProps = {
  loading?: boolean;
  query?: string;
  atEnd?: boolean;
  topics?: TopicOnServer[];
  seeAll?: string;
};

const openPlan = (slug: string) => router.push({ pathname: '/plans/[slug]', params: { slug } });

const plansOf = (shelves: PlanShelf[]) =>
  new Map(shelves.flatMap((shelf) => shelf.plans).map((plan) => [plan.slug, plan]));

const topicsOf = (shelves: PlanShelf[], onServer?: TopicOnServer[]): Topic[] => {
  const known = plansOf(shelves);
  if (onServer)
    return onServer.map((topic) => ({
      ...topic,
      plans: topic.plans.flatMap((slug) => known.get(slug) ?? []),
    }));
  const themes = shelves.find((shelf) => shelf.slug === 'by-theme')?.plans ?? [];
  return themes.map((plan) => ({ slug: plan.slug, title: plan.title, plans: [plan] }));
};

export function Find({ loading, query: asked = '', atEnd, topics: onServer, seeAll }: FindProps) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState(asked);
  const [query, setQuery] = useState(asked);
  const page = useRef<ScrollViewInstance>(null);
  const field = useRef<ViewInstance>(null);
  const showField = () => {
    const content = page.current?.getInnerViewRef();
    if (content)
      field.current?.measureLayout(content, (_, y) =>
        page.current?.scrollTo({ y: y - spacing.md })
      );
  };
  const catalog = usePlanCatalog();
  const search = usePlanSearch(query);
  const searching = query.trim().length > 0;
  const shown = searching ? search : catalog;
  const shelves = catalog.data?.shelves ?? [];
  const featured = shelves.find((shelf) => shelf.slug === 'featured')?.plans ?? [];
  const topics = topicsOf(shelves, onServer);
  const rest = shelves.filter((shelf) => shelf.slug !== 'featured' && shelf.slug !== 'by-theme');
  const clear = () => {
    setTyped('');
    setQuery('');
  };
  const pending = loading || shown.isPending;
  return (
    <ScrollView
      ref={page}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => atEnd && page.current?.scrollToEnd({ animated: false })}
    >
      {!searching && pending ? <CarouselLoading /> : null}
      {!searching && !pending && featured.length > 0 ? <Carousel plans={featured} /> : null}
      <View ref={field} style={styles.side}>
        <SearchField
          value={typed}
          onChangeText={(value) => {
            setTyped(value);
            if (!value.trim()) setQuery('');
          }}
          onFocus={showField}
          onSubmitEditing={() => setQuery(typed)}
          onClear={clear}
          placeholder={t('reading_plans.home.searchPlans')}
          clearLabel={t('reading_plans.home.clearSearch')}
          testID="plans-search"
        />
      </View>
      {pending ? <Loading /> : null}
      {!pending && shown.isError ? (
        <LoadError what={t('reading_plans.errors.whatPlans')} onRetry={() => shown.refetch()} />
      ) : null}
      {searching && search.data ? (
        <Results query={query.trim()} plans={search.data} onClear={clear} />
      ) : null}
      {!searching && !pending && catalog.data ? (
        <>
          {topics.length > 0 ? <Topics topics={topics} /> : null}
          {rest.map((shelf) => (
            <Shelf
              key={shelf.slug}
              shelf={shelf}
              onSeeAll={() => seeAll && shelf.slug === 'by-book' && go(seeAll)}
            />
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

function Heading({ children }: { children: string }) {
  const { colors } = usePalette();
  return (
    <Text
      accessibilityRole="header"
      style={[typography.heading, styles.flex, { color: colors.textPrimary }]}
    >
      {children}
    </Text>
  );
}

function useFeaturedWidth(one: boolean) {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const left = height - insets.top - insets.bottom - AROUND_FEATURED;
  const tallest =
    Math.max(FEATURED_MIN_HEIGHT, Math.min(height * FEATURED_MAX_SHARE_OF_HEIGHT, left)) *
    Math.max(1, fontScale);
  return Math.min(
    width - pageSpecs.sidePadding * 2 - (one ? 0 : NEXT_CARD_SHOWS),
    FEATURED_MAX_WIDTH,
    tallest * COVER_RATIO
  );
}

function CarouselLoading() {
  const { colors } = usePalette();
  const width = useFeaturedWidth(false);
  const fill = { backgroundColor: colors.control };
  return (
    <View style={styles.carousel}>
      <View style={[styles.waiting, fill, { width, height: width / COVER_RATIO }]} />
      <View style={styles.dots}>
        <View style={[styles.dot, fill]} />
      </View>
    </View>
  );
}

function Carousel({ plans }: { plans: PlanCard[] }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const words = useNewWords();
  const { width } = useWindowDimensions();
  const one = plans.length === 1;
  const card = useFeaturedWidth(one);
  const [at, setAt] = useState(0);
  const step = card + pageSpecs.itemGap;
  const allShown = plans.length * step + pageSpecs.sidePadding * 2 - pageSpecs.itemGap <= width;
  return (
    <View style={styles.carousel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          const end = contentOffset.x >= contentSize.width - layoutMeasurement.width - 1;
          setAt(end ? plans.length - 1 : Math.round(contentOffset.x / step));
        }}
        contentContainerStyle={styles.row}
      >
        {plans.map((plan, i) => {
          const days = t('reading_plans.common.days', { count: plan.durationDays });
          return (
            <Tappable
              key={plan.slug}
              accessibilityRole="button"
              accessibilityLabel={
                one
                  ? `${plan.title}, ${days}`
                  : `${plan.title}, ${days}, ${words.position(i + 1, plans.length)}`
              }
              onPress={() => openPlan(plan.slug)}
              style={{ width: card }}
            >
              <PlanCover slug={plan.slug} title={plan.title} detail={days} size="hero" />
            </Tappable>
          );
        })}
      </ScrollView>
      {one || allShown ? null : (
        <View style={styles.dots} accessible={false}>
          {plans.map((plan, i) => (
            <View
              key={plan.slug}
              style={[
                styles.dot,
                { backgroundColor: i === at ? colors.gold : colors.textTertiary },
                i === at && styles.dotOn,
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function Topics({ topics }: { topics: Topic[] }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const words = useNewWords();
  const rows =
    topics.length > TOPICS_IN_ONE_ROW
      ? [topics.filter((_, i) => i % 2 === 0), topics.filter((_, i) => i % 2 === 1)]
      : [topics];
  const detailOf = ({ plans }: Topic) =>
    plans.length > 1
      ? t('reading_plans.home.resultCount', { count: plans.length })
      : t('reading_plans.common.days', { count: plans[0].durationDays });
  return (
    <View style={styles.section}>
      <View style={[styles.side, styles.headingRow]}>
        <Heading>{words.topics}</Heading>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.tiles}>
          {rows.map((row) => (
            <View key={row[0].slug} style={styles.tileRow}>
              {row.map((topic) => (
                <Tappable
                  key={topic.slug}
                  accessibilityRole="button"
                  accessibilityLabel={`${topic.title}, ${detailOf(topic)}`}
                  onPress={() =>
                    topic.plans.length > 1
                      ? topic.slug === 'life-of-jesus' && go('find/topic-open')
                      : openPlan(topic.plans[0].slug)
                  }
                  style={[
                    styles.tile,
                    { backgroundColor: colors.card, borderColor: colors.control },
                  ]}
                >
                  <PlanCover slug={topic.plans[0].slug} title={topic.title} size="mini" />
                  <View>
                    <Text style={[text.body, { color: colors.textPrimary }]}>{topic.title}</Text>
                    <Text style={[text.label, { color: colors.textSecondary }]}>
                      {detailOf(topic)}
                    </Text>
                  </View>
                </Tappable>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Shelf({ shelf, onSeeAll }: { shelf: PlanShelf; onSeeAll: () => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const words = useNewWords();
  const title = t(`reading_plans.shelves.${shelf.slug}`, { defaultValue: shelf.title });
  return (
    <View style={styles.section}>
      <View style={[styles.side, styles.headingRow]}>
        <Heading>{title}</Heading>
        {shelf.plans.length > FITS_WITHOUT_SEE_ALL ? (
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={words.seeAllOf(title)}
            onPress={onSeeAll}
            style={styles.seeAll}
          >
            <Text style={[text.label, { color: colors.goldText }]}>{words.seeAll}</Text>
          </Tappable>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {shelf.plans.slice(0, CARDS_IN_A_SHELF).map((plan) => {
          const days = t('reading_plans.common.days', { count: plan.durationDays });
          return (
            <Tappable
              key={plan.slug}
              accessibilityRole="button"
              accessibilityLabel={`${plan.title}, ${days}`}
              onPress={() => openPlan(plan.slug)}
              style={styles.card}
            >
              <PlanCover slug={plan.slug} title={plan.title} size="card" />
              <Text style={[text.body, styles.cardTitle, { color: colors.textPrimary }]}>
                {plan.title}
              </Text>
              <Text style={[text.label, { color: colors.textSecondary }]}>{days}</Text>
            </Tappable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const goBack = () => (router.canGoBack() ? router.back() : go('find/shelves'));

export const PlansOf = (props: { shelf: string } | { topic: TopicOnServer }) => (
  <Fresh>
    <PlansOfScreen {...props} />
  </Fresh>
);

function PlansOfScreen(props: { shelf: string } | { topic: TopicOnServer }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const shelves = usePlanCatalog().data?.shelves;
  const group =
    shelves &&
    ('shelf' in props
      ? shelves.find((shelf) => shelf.slug === props.shelf)
      : topicsOf(shelves, [props.topic])[0]);
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header
        title={group ? t(`reading_plans.shelves.${group.slug}`, { defaultValue: group.title }) : ''}
        onBack={goBack}
      />
      {group ? (
        <ScrollView contentContainerStyle={styles.list}>
          <Results query="" plans={group.plans} onClear={goBack} />
        </ScrollView>
      ) : (
        <Loading />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: {
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    paddingBottom: spacing.huge,
    gap: pageSpecs.sectionGap,
    flexGrow: 1,
  },
  list: { paddingTop: pageSpecs.topGap, paddingBottom: spacing.huge },
  side: { paddingHorizontal: pageSpecs.sidePadding },
  row: { paddingHorizontal: pageSpecs.sidePadding, gap: pageSpecs.itemGap },
  section: { gap: pageSpecs.labelGap },
  carousel: { gap: spacing.md },
  waiting: { marginHorizontal: pageSpecs.sidePadding, borderRadius: radii.lg },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radii.full },
  dotOn: { width: 24 },
  tiles: { paddingHorizontal: pageSpecs.sidePadding, gap: spacing.sm },
  tileRow: { flexDirection: 'row', gap: spacing.sm },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.xs,
    paddingLeft: spacing.sm,
    paddingRight: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  seeAll: {
    minHeight: interaction.minTapSize,
    minWidth: interaction.minTapSize,
    marginVertical: -spacing.sm,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  card: { width: 216 },
  cardTitle: { fontWeight: fontWeights.semibold, marginTop: spacing.sm },
});

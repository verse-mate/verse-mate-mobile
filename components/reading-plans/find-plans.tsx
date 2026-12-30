import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  type TextInputInstance,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SearchField } from '@/components/ui/SearchField';
import { Tappable } from '@/components/ui/Tappable';
import { usePlanCatalog, usePlanSearch } from '@/hooks/reading-plans/use-plan-progress';
import { announce } from '@/lib/announce';
import { featuredOf, rowsOf, topicsOf } from '@/lib/reading-plans/shelves';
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
import { openPlan, PlanResults, useShelfTitle } from './plan-results';
import { LoadError, Loading, Notice, PlanCover, SecondaryButton, text, usePalette } from './ui';

const FITS_WITHOUT_SEE_ALL = 3;
const CARD_WIDTH = 216;
const CARDS_IN_A_SHELF = 10;
const TOPICS_IN_ONE_ROW = 3;
const NEXT_CARD_SHOWS = 24;
const FEATURED_MAX_WIDTH = 480;
const FEATURED_MAX_SHARE_OF_HEIGHT = 0.4;
const FEATURED_MIN_HEIGHT = 120;
const AROUND_FEATURED = 252;
const COVER_RATIO = 3 / 2;
const DOT = 8;

const keepsFocusAfterSearch = () =>
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  window.matchMedia('(pointer: fine)').matches;

const reachedByKeyboard = (target: unknown) =>
  Platform.OS !== 'web' || (target as HTMLElement).matches(':focus-visible');

const windowLostFocus = (target: unknown) =>
  Platform.OS === 'web' && document.activeElement === target;

const openList = (slug: string) =>
  router.push({ pathname: '/plans/shelf/[shelf]', params: { shelf: slug } });

export function FindPlans() {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const page = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const field = useRef<ViewInstance>(null);
  const holdFieldAtTop = useRef(false);
  const windowLeft = useRef(false);
  const reduceMotion = useReducedMotion();
  const catalog = usePlanCatalog();
  const search = usePlanSearch(query);
  const searching = query.trim().length > 0;
  const shown = searching ? search : catalog;
  const found = searching ? search.data : undefined;
  const shelves = catalog.data?.shelves ?? [];
  const featured = featuredOf(shelves);
  const topics = topicsOf(shelves);

  const showField = (animated: boolean) => {
    const content = page.current?.getInnerViewRef();
    if (!content) return;
    field.current?.measureLayout(content, (_x, y) =>
      page.current?.scrollTo({ y: Math.max(0, y - spacing.md), animated })
    );
  };
  const show = (next: string) => {
    holdFieldAtTop.current = true;
    setQuery(next);
  };
  const clear = () => {
    setTyped('');
    show('');
    input.current?.focus();
  };

  useEffect(() => {
    if (!found) return;
    announce(
      found.length > 0
        ? t('reading_plans.home.resultCount', { count: found.length })
        : t('reading_plans.home.noMatchTitle', { query: query.trim() })
    );
  }, [found, query, t]);

  return (
    <ScrollView
      ref={page}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={() => {
        holdFieldAtTop.current = false;
      }}
      onContentSizeChange={() => {
        if (!holdFieldAtTop.current) return;
        holdFieldAtTop.current = false;
        showField(false);
      }}
      testID="plans-find-page"
    >
      {!searching && catalog.isPending ? <CarouselLoading /> : null}
      {!searching && featured.length > 0 ? <Carousel plans={featured} /> : null}
      <View ref={field} style={styles.side}>
        <SearchField
          inputRef={input}
          value={typed}
          onChangeText={(value) => {
            setTyped(value);
            if (!value.trim() && searching) clear();
          }}
          onFocus={() => {
            if (!windowLeft.current) showField(!reduceMotion);
          }}
          onBlur={({ target }) => {
            windowLeft.current = windowLostFocus(target);
          }}
          blurOnSubmit={!keepsFocusAfterSearch()}
          onSubmitEditing={() => typed.trim() && show(typed)}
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
      {found && found.length > 0 ? <PlanResults plans={found} source="search" /> : null}
      {found && found.length === 0 ? (
        <Notice
          icon="search-outline"
          title={t('reading_plans.home.noMatchTitle', { query: query.trim() })}
          body={t('reading_plans.home.noMatchBody')}
          action={
            <SecondaryButton
              title={t('reading_plans.home.clearSearch')}
              onPress={clear}
              testID="plans-no-match-clear"
            />
          }
        />
      ) : null}
      {!searching && topics.length > 0 ? <Topics topics={topics} /> : null}
      {!searching ? rowsOf(shelves).map((shelf) => <Shelf key={shelf.slug} shelf={shelf} />) : null}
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

/** The width a page has: the window less the side insets every page keeps clear (iPhone Duo's rail) */
function usePageWidth() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return width - insets.left - insets.right;
}

function useFeaturedWidth(one: boolean) {
  const { height, fontScale } = useWindowDimensions();
  const width = usePageWidth();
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
    <View style={styles.carousel} testID="plans-featured-loading">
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
  const width = usePageWidth();
  const one = plans.length === 1;
  const card = useFeaturedWidth(one);
  const [at, setAt] = useState(0);
  const row = useRef<ScrollViewInstance>(null);
  const step = card + pageSpecs.itemGap;
  const minHeight = useFeaturedWidth(false) / COVER_RATIO + spacing.md + DOT;
  const allShown = plans.length * step + pageSpecs.sidePadding * 2 - pageSpecs.itemGap <= width;
  return (
    <View style={[styles.carousel, { minHeight }]}>
      <ScrollView
        ref={row}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        disableIntervalMomentum
        decelerationRate="fast"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          const end = contentOffset.x >= contentSize.width - layoutMeasurement.width - 1;
          setAt(end ? plans.length - 1 : Math.max(0, Math.round(contentOffset.x / step)));
        }}
        style={styles.pictures}
        contentContainerStyle={styles.row}
        testID="plans-featured"
      >
        {plans.map((plan, i) => {
          const days = t('reading_plans.common.days', { count: plan.durationDays });
          const name = `${plan.title}, ${days}`;
          const place = t('reading_plans.home.position', { position: i + 1, total: plans.length });
          return (
            <Tappable
              key={plan.slug}
              accessibilityRole="button"
              accessibilityLabel={one ? name : `${name}, ${place}`}
              onPress={() => openPlan(plan.slug, 'catalog')}
              onFocus={({ target }) => {
                if (reachedByKeyboard(target)) {
                  row.current?.scrollTo({ x: i * step, animated: false });
                }
              }}
              style={{ width: card }}
              testID={`plans-featured-${plan.slug}`}
            >
              <PlanCover slug={plan.slug} title={plan.title} detail={days} size="hero" />
            </Tappable>
          );
        })}
      </ScrollView>
      {one || allShown ? null : (
        <View style={styles.dots} testID="plans-featured-dots">
          {plans.map((plan, i) => (
            <View
              key={plan.slug}
              style={[
                styles.dot,
                { backgroundColor: i === at ? colors.gold : colors.textTertiary },
                i === at && styles.dotOn,
              ]}
              testID={i === at ? `plans-featured-at-${i + 1}` : undefined}
            />
          ))}
        </View>
      )}
    </View>
  );
}

export function Topics({ topics }: { topics: PlanShelf[] }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const rows =
    topics.length > TOPICS_IN_ONE_ROW
      ? [topics.filter((_, i) => i % 2 === 0), topics.filter((_, i) => i % 2 === 1)]
      : [topics];
  return (
    <View style={styles.section}>
      <View style={[styles.side, styles.headingRow]}>
        <Heading>{t('reading_plans.home.topics')}</Heading>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tiles}
      >
        {rows.map((row, i) => (
          <View key={row[0].slug} style={styles.tileRow} testID={`plans-topics-row-${i + 1}`}>
            {row.map(({ slug, title, plans }) => {
              const several = plans.length > 1;
              const detail = several
                ? t('reading_plans.home.resultCount', { count: plans.length })
                : t('reading_plans.common.days', { count: plans[0].durationDays });
              return (
                <Tappable
                  key={slug}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}, ${detail}`}
                  onPress={() => (several ? openList(slug) : openPlan(plans[0].slug, 'catalog'))}
                  style={[
                    styles.tile,
                    { backgroundColor: colors.card, borderColor: colors.control },
                  ]}
                  testID={`plans-topic-${slug}`}
                >
                  <PlanCover slug={plans[0].slug} title={title} size="mini" />
                  <View>
                    <Text style={[text.body, { color: colors.textPrimary }]}>{title}</Text>
                    <Text style={[text.label, { color: colors.textSecondary }]}>{detail}</Text>
                  </View>
                </Tappable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function Shelf({ shelf }: { shelf: PlanShelf }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const title = useShelfTitle()(shelf);
  return (
    <View style={styles.section}>
      <View style={[styles.side, styles.headingRow]}>
        <Heading>{title}</Heading>
        {shelf.plans.length > FITS_WITHOUT_SEE_ALL ? (
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={t('reading_plans.home.seeAllOf', { shelf: title })}
            onPress={() => openList(shelf.slug)}
            style={styles.seeAll}
            testID={`plans-see-all-${shelf.slug}`}
          >
            <Text style={[text.label, { color: colors.goldText }]}>
              {t('reading_plans.home.seeAll')}
            </Text>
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
              onPress={() => openPlan(plan.slug, 'catalog')}
              style={styles.card}
              testID={`plans-card-${plan.slug}`}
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: {
    paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    paddingBottom: spacing.huge,
    gap: pageSpecs.sectionGap,
    flexGrow: 1,
  },
  side: { paddingHorizontal: pageSpecs.sidePadding },
  row: { paddingHorizontal: pageSpecs.sidePadding, gap: pageSpecs.itemGap },
  section: { gap: pageSpecs.labelGap },
  carousel: { gap: spacing.md },
  pictures: { flexGrow: 0 },
  waiting: { marginHorizontal: pageSpecs.sidePadding, borderRadius: radii.lg },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: DOT, height: DOT, borderRadius: radii.full },
  dotOn: { width: 24 },
  tiles: { flexDirection: 'column', paddingHorizontal: pageSpecs.sidePadding, gap: spacing.sm },
  tileRow: { flexDirection: 'row', gap: pageSpecs.itemGap },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minWidth: CARD_WIDTH,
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
  card: { width: CARD_WIDTH },
  cardTitle: { fontWeight: fontWeights.semibold, marginTop: spacing.sm },
});

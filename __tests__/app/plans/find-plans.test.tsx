import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import {
  Dimensions,
  type MeasureLayoutOnSuccessCallback,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import PlanShelfScreen from '@/app/plans/shelf/[shelf]';
import { FindPlans, Topics } from '@/components/reading-plans/find-plans';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { announce } from '@/lib/announce';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const PHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };

let mockShelf = '';
let mockInFront = true;

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(() => {
      if (mockInFront) effect();
    }, [effect, mockInFront]),
  router: { push: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: () => ({ shelf: mockShelf }),
}));

jest.mock('@/lib/announce', () => ({ announce: jest.fn() }));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const plans = (count: number, name = 'plan') =>
  Array.from({ length: count }, (_, i) => ({
    slug: `${name}-${i + 1}`,
    title: `${name} ${i + 1}`,
    duration_days: 7,
    cover_style: 'ink',
  }));

const shelf = (slug: string, count: number, title = slug) => ({
  slug,
  title,
  plans: plans(count, slug),
});

function serve(...shelves: ReturnType<typeof shelf>[]) {
  server.use(
    http.get(`${BASE}/catalog`, () => HttpResponse.json({ language_code: 'en', shelves }))
  );
}

const topicPlans = (count: number) =>
  plans(count, 'topic').map(({ slug, title }) => ({
    slug,
    title,
    durationDays: 7,
    coverStyle: 'ink' as const,
  }));

let client: QueryClient;
const catalogRead = () =>
  client
    .getQueryCache()
    .getAll()
    .some((query) => query.state.data);

const page = (what: 'find' | 'list') => (
  <QueryClientProvider client={client}>
    <PlanProgressProvider today={() => '2026-12-28'}>
      {what === 'find' ? <FindPlans /> : <PlanShelfScreen />}
    </PlanProgressProvider>
  </QueryClientProvider>
);

const show = (what: 'find' | 'list') => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(page(what));
};

const open = (slug: string) => {
  mockShelf = slug;
  return show('list');
};

const send = (words: string) => {
  fireEvent.changeText(screen.getByTestId('plans-search'), words);
  fireEvent(screen.getByTestId('plans-search'), 'submitEditing');
};

const FIND_PLANS = { pathname: '/plans', params: { tab: 'find' } };

let web: { restore: () => void } | undefined;
const onTheWeb = () => {
  web = jest.replaceProperty(Platform, 'OS', 'web');
};

afterEach(() => {
  web?.restore();
  web = undefined;
});

beforeEach(() => {
  jest.clearAllMocks();
  mockInFront = true;
  Dimensions.set({ window: PHONE });
});

describe('the order of the page', () => {
  it('goes from the pictures to the search field, the topics and the rows, with no empty row', async () => {
    serve(
      shelf('by-book', 1, 'By book'),
      shelf('empty', 0, 'Empty'),
      shelf('by-theme', 1),
      shelf('featured', 1)
    );
    show('find');
    await screen.findByTestId('plans-featured');

    const page = JSON.stringify(screen.toJSON());
    const places = ['featured 1, 7 days', '"plans-search"', 'Topics', 'By book'].map((part) =>
      page.indexOf(part)
    );
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(screen.queryByText('Empty')).toBeNull();
  });

  it('holds the place of the pictures while the plans load, and lets it go when they cannot', async () => {
    server.use(http.get(`${BASE}/catalog`, () => HttpResponse.error()));
    show('find');
    expect(screen.getByTestId('plans-featured-loading')).toBeTruthy();

    expect(await screen.findByTestId('plans-retry')).toBeTruthy();
    expect(screen.queryByTestId('plans-featured-loading')).toBeNull();
    expect(screen.getByTestId('plans-search')).toBeTruthy();
  });
});

describe('Featured', () => {
  it('tells a screen reader each plan with its length and place, and opens it', async () => {
    serve(shelf('featured', 4));
    show('find');

    fireEvent.press(await screen.findByLabelText('featured 2, 7 days, 2 of 4'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/[slug]',
      params: { slug: 'featured-2', source: 'catalog' },
    });
  });

  it('marks the plan in front, the last one included', async () => {
    serve(shelf('featured', 4));
    show('find');
    const row = await screen.findByTestId('plans-featured');
    const card = screen.getByTestId('plans-featured-featured-1').props.style.width;
    const scrollTo = (x: number) =>
      fireEvent.scroll(row, {
        nativeEvent: {
          contentOffset: { x },
          contentSize: { width: card * 4 + 68 },
          layoutMeasurement: { width: PHONE.width },
        },
      });

    expect(screen.getByTestId('plans-featured-at-1')).toBeTruthy();
    scrollTo(card + 12);
    expect(screen.getByTestId('plans-featured-at-2')).toBeTruthy();
    scrollTo(card * 4 + 68 - PHONE.width);
    expect(screen.getByTestId('plans-featured-at-4')).toBeTruthy();
  });

  it('brings the picture a keyboard reaches into view', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    serve(shelf('featured', 4));
    show('find');
    const fourth = await screen.findByTestId('plans-featured-featured-4');
    const card = fourth.props.style.width;

    fireEvent(fourth, 'focus', { target: 1 });

    expect(scrollTo).toHaveBeenCalledWith({ x: 3 * (card + 12), animated: false });
  });

  it('stays still under a mouse on the web, so that the click opens the plan', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    scrollTo.mockClear();
    serve(shelf('featured', 4));
    show('find');
    const second = await screen.findByTestId('plans-featured-featured-2');
    onTheWeb();

    fireEvent(second, 'focus', { target: { matches: () => false } });
    expect(scrollTo).not.toHaveBeenCalled();
    fireEvent(second, 'focus', { target: { matches: () => true } });
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('shows one plan with no dots and no place', async () => {
    serve(shelf('featured', 1));
    show('find');

    expect(await screen.findByLabelText('featured 1, 7 days')).toBeTruthy();
    expect(screen.queryByTestId('plans-featured-dots')).toBeNull();
  });

  it.each([1, 4])(
    'leaves the search field where it stood while loading, with %d plans',
    async (count) => {
      serve(shelf('featured', count));
      show('find');
      const styleOf = (view: ReactTestInstance) => StyleSheet.flatten(view.props.style);
      const waiting = screen.getByTestId('plans-featured-loading');
      const [picture, dot] = waiting
        .findAll((view) => typeof view.type === 'string')
        .map((view) => styleOf(view)?.height)
        .filter(Boolean);

      const height = picture + styleOf(waiting).gap + dot;

      let area: ReactTestInstance | null = await screen.findByTestId('plans-featured');
      while (area && !styleOf(area)?.minHeight) area = area.parent;
      expect(area && styleOf(area).minHeight).toBe(height);
    }
  );

  it('has dots only when the plans do not all fit', async () => {
    serve(shelf('featured', 2));
    Dimensions.set({ window: { ...PHONE, width: 1180, height: 820 } });
    show('find');
    await screen.findByTestId('plans-featured');
    expect(screen.queryByTestId('plans-featured-dots')).toBeNull();
    screen.unmount();

    Dimensions.set({ window: PHONE });
    show('find');
    expect(await screen.findByTestId('plans-featured-dots')).toBeTruthy();
  });

  it.each([
    ['empty', [shelf('featured', 0), shelf('by-book', 1)]],
    ['missing', [shelf('by-book', 1)]],
  ])('puts nothing in its place when it is %s', async (_case, shelves) => {
    serve(...shelves);
    show('find');

    expect(await screen.findByText('by-book 1')).toBeTruthy();
    expect(screen.queryByTestId('plans-featured')).toBeNull();
    expect(screen.queryByTestId('plans-featured-loading')).toBeNull();
  });
});

describe('Topics', () => {
  it('stands in two rows from four topics, one row up to three, and is away with none', async () => {
    serve(shelf('by-theme', 5, 'By theme'));
    show('find');
    expect(await screen.findByTestId('plans-topics-row-2')).toBeTruthy();
    expect(screen.queryByText('By theme')).toBeNull();
    screen.unmount();

    serve(shelf('by-theme', 3));
    show('find');
    expect(await screen.findByTestId('plans-topics-row-1')).toBeTruthy();
    expect(screen.queryByTestId('plans-topics-row-2')).toBeNull();
    screen.unmount();

    serve(shelf('by-theme', 0), shelf('by-book', 1));
    show('find');
    await screen.findByText('by-book 1');
    expect(screen.queryByText('Topics')).toBeNull();
  });

  it('opens the plan of a topic with one, and the list of a topic with several', () => {
    render(
      <Topics
        topics={[
          { slug: 'hope', title: 'Hope', plans: topicPlans(1) },
          { slug: 'life-of-jesus', title: 'Life of Jesus', plans: topicPlans(4) },
        ]}
      />
    );

    fireEvent.press(screen.getByLabelText('Hope, 7 days'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/plans/[slug]',
      params: { slug: 'topic-1', source: 'catalog' },
    });
    fireEvent.press(screen.getByLabelText('Life of Jesus, 4 plans'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/plans/shelf/[shelf]',
      params: { shelf: 'life-of-jesus' },
    });
  });
});

describe('Shelves', () => {
  it('offers See All from four plans, and shows no more than ten in the row', async () => {
    serve(shelf('short', 3, 'Short'), shelf('four', 4, 'Four'), shelf('long', 42, 'Long'));
    show('find');

    fireEvent.press(await screen.findByLabelText('See all, Four'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/shelf/[shelf]',
      params: { shelf: 'four' },
    });
    expect(screen.queryByLabelText('See all, Short')).toBeNull();
    expect(screen.getAllByTestId(/^plans-card-long-/)).toHaveLength(10);
  });

  it('shows a shelf the app does not know, with a plan it has no cover for', async () => {
    serve(shelf('new-this-month', 1, 'New this month'));
    show('find');

    expect(await screen.findByText('New this month')).toBeTruthy();
    const card = screen.getByLabelText('new-this-month 1, 7 days');
    expect(within(card).queryByTestId('plan-cover-image')).toBeNull();
    fireEvent.press(card);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/[slug]',
      params: { slug: 'new-this-month-1', source: 'catalog' },
    });
  });

  it('lists every plan of a shelf with their number, and goes back to Find Plans', async () => {
    serve(shelf('long', 42, 'Long'));
    open('long');

    expect(await screen.findByText('42 plans')).toBeTruthy();
    expect(screen.getByText('Long')).toBeTruthy();
    expect(screen.getAllByTestId(/^plans-result-/)).toHaveLength(42);
    fireEvent.press(screen.getByLabelText('Go back'));
    expect(router.dismissTo).toHaveBeenCalledWith(FIND_PLANS);
  });

  it.each(['nothing-here', 'featured', 'by-theme', 'empty'])(
    'sends the address of %s to Find Plans',
    async (slug) => {
      serve(shelf('featured', 4), shelf('by-theme', 4), shelf('by-book', 4), shelf('empty', 0));
      open(slug);

      await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith(FIND_PLANS));
    }
  );

  it('leaves an address it does not know only once the page is in front', async () => {
    mockInFront = false;
    serve(shelf('by-book', 4));
    const { rerender } = open('nothing-here');
    await waitFor(() => expect(catalogRead()).toBe(true));
    expect(router.dismissTo).not.toHaveBeenCalled();

    mockInFront = true;
    rerender(page('list'));
    expect(router.dismissTo).toHaveBeenCalledWith(FIND_PLANS);
  });

  it('keeps the address when the list cannot load, and loads it from Retry', async () => {
    serve(shelf('by-book', 4));
    server.use(http.get(`${BASE}/catalog`, () => HttpResponse.error(), { once: true }));
    open('by-book');

    fireEvent.press(await screen.findByTestId('plans-retry'));

    expect(await screen.findByText('4 plans')).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
});

describe('Search', () => {
  const answer = (...found: ReturnType<typeof plans>) =>
    server.use(http.get(`${BASE}/search`, () => HttpResponse.json({ plans: found })));

  beforeEach(() => {
    serve(shelf('featured', 2), shelf('by-theme', 1), shelf('by-book', 1));
  });

  it('puts the results in place of the pictures, says how many, and waits for new words to be sent', async () => {
    answer(...plans(2, 'jesus'));
    show('find');
    await screen.findByTestId('plans-featured');

    send('jesus');

    expect(await screen.findByTestId('plans-result-jesus-2')).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith('2 plans');
    for (const away of ['plans-featured', 'plans-topics-row-1', 'plans-card-by-book-1']) {
      expect(screen.queryByTestId(away)).toBeNull();
    }
    fireEvent.changeText(screen.getByTestId('plans-search'), 'hope');
    expect(screen.getByTestId('plans-result-jesus-2')).toBeTruthy();
  });

  describe('where the page stands', () => {
    const FIELD_AT = 420;
    const AT_FIELD = FIELD_AT - 12;
    let scrollTo: jest.SpyInstance;
    let focus: jest.SpyInstance;

    beforeEach(() => {
      scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
      focus = jest.spyOn(TextInput.prototype, 'focus').mockImplementation(() => {});
      jest.spyOn(ScrollView.prototype, 'getInnerViewRef').mockReturnValue({} as never);
      jest
        .spyOn(View.prototype, 'measureLayout')
        .mockImplementation((_page, place) =>
          (place as MeasureLayoutOnSuccessCallback)(0, FIELD_AT, 390, 48)
        );
    });

    afterEach(() => {
      for (const spy of [scrollTo, focus]) spy.mockReset();
      jest.spyOn(ScrollView.prototype, 'getInnerViewRef').mockReset();
      jest.spyOn(View.prototype, 'measureLayout').mockReset();
    });

    const scroller = () => screen.getByTestId('plans-find-page');
    const grows = () => fireEvent(scroller(), 'contentSizeChange', 390, 900);

    it('brings the field to the top when it is tapped', async () => {
      show('find');
      await screen.findByTestId('plans-featured');

      fireEvent(screen.getByTestId('plans-search'), 'focus');

      expect(scrollTo).toHaveBeenLastCalledWith({ y: AT_FIELD, animated: true });
    });

    it('stays put when the browser window comes back, and moves when the field is really left', async () => {
      show('find');
      await screen.findByTestId('plans-featured');
      const field = screen.getByTestId('plans-search');
      const target = {};
      onTheWeb();
      const leave = (activeElement: unknown) => {
        Object.assign(globalThis, { document: { activeElement } });
        fireEvent(field, 'blur', { target });
        Object.assign(globalThis, { document: undefined });
      };

      leave(target);
      fireEvent(field, 'focus');
      expect(scrollTo).not.toHaveBeenCalled();

      leave({});
      fireEvent(field, 'focus');
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['with a mouse', true, false],
      ['touched by a finger', false, true],
    ])('after Enter in a browser %s, leaves the field: %s', async (_kind, fine, leaves) => {
      onTheWeb();
      const { matchMedia } = globalThis.window;
      Object.assign(globalThis.window, { matchMedia: () => ({ matches: fine }) });
      try {
        show('find');
        expect(screen.getByTestId('plans-search').props.blurOnSubmit).toBe(leaves);
      } finally {
        Object.assign(globalThis.window, { matchMedia });
      }
    });

    it('keeps the field at the top as the results take the place of the pictures, and once only', async () => {
      answer(...plans(2, 'jesus'));
      show('find');
      await screen.findByTestId('plans-featured');
      grows();
      expect(scrollTo).not.toHaveBeenCalled();

      send('jesus');
      grows();
      expect(scrollTo).toHaveBeenLastCalledWith({ y: AT_FIELD, animated: false });

      grows();
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('leaves the page to a reader who scrolls before the results come', async () => {
      answer(...plans(2, 'jesus'));
      show('find');
      await screen.findByTestId('plans-featured');

      send('jesus');
      fireEvent(scroller(), 'scrollBeginDrag');
      grows();

      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('clears back to the field, ready to type, with the field still at the top', async () => {
      answer(...plans(1, 'jesus'));
      show('find');
      await screen.findByTestId('plans-featured');
      send('jesus');
      await screen.findByTestId('plans-result-jesus-1');
      grows();
      scrollTo.mockClear();

      fireEvent.press(screen.getByTestId('plans-search-clear'));
      grows();

      expect(focus).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenLastCalledWith({ y: AT_FIELD, animated: false });
    });
  });

  it('says that no plan matches', async () => {
    answer();
    show('find');
    await screen.findByTestId('plans-featured');

    send('sabbath rest');

    await waitFor(() => expect(announce).toHaveBeenLastCalledWith('No plans match "sabbath rest"'));
  });

  it.each([
    ['its button', () => fireEvent.press(screen.getByTestId('plans-search-clear'))],
    [
      'deleting the last letter',
      () => fireEvent.changeText(screen.getByTestId('plans-search'), ''),
    ],
  ])('brings the pictures back when cleared by %s', async (_way, clear) => {
    answer(...plans(1, 'jesus'));
    show('find');
    await screen.findByTestId('plans-featured');
    send('jesus');
    await screen.findByTestId('plans-result-jesus-1');

    clear();

    expect(screen.getByTestId('plans-featured')).toBeTruthy();
    expect(screen.getByTestId('plans-card-by-book-1')).toBeTruthy();
    expect(screen.getByTestId('plans-search').props.value).toBe('');
  });

  it('keeps the words when the search fails, and searches again from Retry', async () => {
    answer(...plans(1, 'hope'));
    server.use(http.get(`${BASE}/search`, () => HttpResponse.error(), { once: true }));
    show('find');
    await screen.findByTestId('plans-featured');
    send('hope');

    const retry = await screen.findByTestId('plans-retry');
    expect(screen.getByTestId('plans-search').props.value).toBe('hope');
    fireEvent.press(retry);

    expect(await screen.findByTestId('plans-result-hope-1')).toBeTruthy();
  });
});

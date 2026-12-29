import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import { Dimensions } from 'react-native';
import PlanShelfScreen from '@/app/plans/shelf/[shelf]';
import { FindPlans, Topics } from '@/components/reading-plans/find-plans';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { announce } from '@/lib/announce';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const PHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };

let mockShelf = '';

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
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

const show = (what: 'find' | 'list') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PlanProgressProvider today={() => '2026-12-28'}>
        {what === 'find' ? <FindPlans /> : <PlanShelfScreen />}
      </PlanProgressProvider>
    </QueryClientProvider>
  );

const open = (slug: string) => {
  mockShelf = slug;
  return show('list');
};

const send = (words: string) => {
  fireEvent.changeText(screen.getByTestId('plans-search'), words);
  fireEvent(screen.getByTestId('plans-search'), 'submitEditing');
};

const FIND_PLANS = { pathname: '/plans', params: { tab: 'find' } };

beforeEach(() => {
  jest.clearAllMocks();
  Dimensions.set({ window: PHONE });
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

  it('shows one plan with no dots and no place', async () => {
    serve(shelf('featured', 1));
    show('find');

    expect(await screen.findByLabelText('featured 1, 7 days')).toBeTruthy();
    expect(screen.queryByTestId('plans-featured-dots')).toBeNull();
  });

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
    expect(router.push).toHaveBeenCalled();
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

  it.each(['nothing-here', 'featured', 'by-theme'])(
    'sends the address of %s to Find Plans',
    async (slug) => {
      serve(shelf('featured', 4), shelf('by-theme', 4), shelf('by-book', 4));
      open(slug);

      await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith(FIND_PLANS));
    }
  );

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

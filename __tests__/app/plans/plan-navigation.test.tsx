import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  ExpoRoot,
  router,
  Stack,
  useGlobalSearchParams,
  useLocalSearchParams,
  usePathname,
} from 'expo-router';
import { inMemoryContext } from 'expo-router/build/testing-library/context-stubs';
import { http } from 'msw';
import { BackHandler, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import PlanDevotional from '@/app/plans/devotional';
import { PlanBar } from '@/components/reading-plans/plan-bar';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { type PlanReadingParams, usePlanReading } from '@/hooks/reading-plans/use-plan-reading';
import { mockRunId, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const RUN = mockRunId(1);
const DAY = `/plans/run/${RUN}`;

jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));

function Passage() {
  const reading = usePlanReading(useLocalSearchParams<PlanReadingParams>(), () => {});
  return reading.bar ? <PlanBar {...reading.bar} /> : <Text>The Bible</Text>;
}

let here = { path: '', day: undefined as unknown };

function Address() {
  here = { path: usePathname(), day: useGlobalSearchParams().day };
  return null;
}

async function openAt(initialUrl: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const context = inMemoryContext({
    _layout: () => (
      <GestureHandlerRootView>
        <QueryClientProvider client={client}>
          <PlanProgressProvider today={() => TODAY}>
            <Address />
            <Stack screenOptions={{ headerShown: false }} />
          </PlanProgressProvider>
        </QueryClientProvider>
      </GestureHandlerRootView>
    ),
    'bible/[bookId]/[chapterNumber]': Passage,
    'plans/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'plans/index': () => <Text>Plans home</Text>,
    'plans/[slug]': () => <Text>Plan page</Text>,
    'plans/devotional': PlanDevotional,
    'plans/run/[subscriptionId]': () => <Text>The day</Text>,
  });
  render(<ExpoRoot context={context} location={initialUrl} />);
  await act(async () => {});
}

const go = (move: () => void) => act(async () => move());
const press = async (testID: string) => {
  fireEvent.press(await screen.findByTestId(testID));
};
const popped = () => go(() => router.back());

const systemBacks = new Set<Parameters<typeof BackHandler.addEventListener>[1]>();
const systemBack = () =>
  go(() => {
    if (![...systemBacks].reverse().some((handler) => handler({} as never)))
      here.path = 'left the app';
  });

const devotional = `/plans/devotional?plan=${RUN}&day=1&seg=0` as const;
const passage = `/bible/42/1?plan=${RUN}&day=1&seg=1` as const;

beforeEach(async () => {
  systemBacks.clear();
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    systemBacks.add(handler);
    return { remove: () => systemBacks.delete(handler) };
  });
  resetMockReadingPlans();
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: TODAY }),
  });
});

describe('back from a plan reading', () => {
  const openings: [string, string[]][] = [
    ['the plans home', ['/plans', `${DAY}?day=1`]],
    ['a notification', [`${DAY}?day=1`]],
  ];

  describe.each(openings)('when the day was opened from %s', (_from, path) => {
    beforeEach(async () => {
      await openAt('/bible/1/1');
      for (const href of path) await go(() => router.push(href as never));
      expect(here.path).toBe(DAY);
    });

    it('returns to the day with the devotional’s header arrow', async () => {
      await go(() => router.push(devotional));
      await press('plans-back');

      await waitFor(() => expect(here.path).toBe(DAY));
      await go(() => router.back());
      expect(here.path).toBe(path.length > 1 ? '/plans' : '/bible/1/1');
    });

    it.each([
      ['the edge swipe', popped],
      ['Android’s back', systemBack],
    ])('returns to the day with %s after the devotional led to a passage', async (_how, back) => {
      await go(() => router.push(devotional));
      await press('plan-next-reading');
      await waitFor(() => expect(here.path).toBe('/bible/42/1'));

      await back();
      expect(here).toEqual({ path: DAY, day: '1' });
      await go(() => router.back());
      expect(here.path).toBe(path.length > 1 ? '/plans' : '/bible/1/1');
    });

    it.each([
      ['the edge swipe', popped],
      ['Android’s back', systemBack],
    ])('returns to the day with %s after a passage led to the next one', async (_how, back) => {
      await go(() => router.push(passage));
      await press('plan-bar-next');
      await waitFor(() => expect(here.path).toBe('/bible/43/1'));

      await back();
      expect(here).toEqual({ path: DAY, day: '1' });
    });
  });

  it('stays where the reader went when they leave while a reading is being saved', async () => {
    let save = () => {};
    const saved = new Promise<void>((resolve) => {
      save = resolve;
    });
    server.use(
      http.put(`${BASE}/me/:id/progress`, async () => {
        await saved;
      })
    );
    const puts = jest.fn();
    server.events.on('response:mocked', ({ request }) => {
      if (request.method === 'PUT') puts();
    });
    await openAt('/plans');
    await go(() => router.push(devotional));
    await press('plan-next-reading');
    await go(() => router.back());
    expect(here.path).toBe('/plans');

    save();
    await waitFor(() => expect(puts).toHaveBeenCalledTimes(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    server.events.removeAllListeners();

    expect(here.path).toBe('/plans');
  });

  it.each([
    ['the header arrow', devotional, 'plan-devotional', () => press('plans-back')],
    ['Android’s back', devotional, 'plan-devotional', systemBack],
    ['the bar', passage, 'plan-bar', () => press('plan-bar-back')],
    ['Android’s back', passage, 'plan-bar', systemBack],
  ])('returns to the day with %s from %s opened by a link', async (_how, link, shown, back) => {
    await openAt(link);
    await screen.findByTestId(shown);
    await back();

    await waitFor(() => expect(here).toEqual({ path: DAY, day: '1' }));
  });

  it('returns to the day once a reading opened by a link led to the next', async () => {
    await openAt(devotional);
    await press('plan-next-reading');
    await waitFor(() => expect(here.path).toBe('/bible/42/1'));

    await go(() => router.back());
    expect(here).toEqual({ path: DAY, day: '1' });
  });

  it('returns a sampled devotional to the plan’s page', async () => {
    await openAt('/plans/gospels-in-30-days');
    await go(() => router.push('/plans/devotional?sample=gospels-in-30-days&day=1'));
    await screen.findByTestId('plan-devotional');
    await press('plans-back');

    await waitFor(() => expect(here.path).toBe('/plans/gospels-in-30-days'));
  });
});

/**
 * The plan screens as a small app over the mock server, for tests that walk from one to another.
 * A test file mocks `expo-router` with `mockExpoRouter` from `./trip`, and signs in as `user-1`.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import PlanPage from '@/app/plans/[slug]';
import PlansHome from '@/app/plans/index';
import PlanDayScreen from '@/app/plans/run/[subscriptionId]';
import PlanSettingsScreen from '@/app/plans/run/[subscriptionId]/settings';
import TalkScreen from '@/app/plans/run/[subscriptionId]/talk';
import { HelpOfferProvider } from '@/contexts/HelpOfferContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { featuresHandler } from './handlers/features.handlers';
import { mockFriend, shareMockRun } from './handlers/plan-groups.handlers';
import { MOCK_ACCOUNT, mockGospelsPlan, type StoredRun } from './handlers/reading-plans.handlers';
import { server } from './server';
import { type Href, mockPlaceOf, mockTrip, type Place, useMockPlace } from './trip';

const SCREENS: Record<string, () => ReactNode> = {
  '/plans': PlansHome,
  '/plans/[slug]': PlanPage,
  '/plans/run/[subscriptionId]': PlanDayScreen,
  '/plans/run/[subscriptionId]/settings': PlanSettingsScreen,
  '/plans/run/[subscriptionId]/talk': TalkScreen,
};

function App() {
  const { path } = useMockPlace();
  const Screen = SCREENS[path];
  return <Screen />;
}

export const TODAY = '2026-12-08';
export const SLUG = 'gospels-in-30-days';
export const PLAN = 'The Gospels in 30 Days';
export const LAST_DAY = 30;

export function open(href: Href) {
  mockTrip.go([{ path: '/plans', params: {} }, mockPlaceOf(href)]);
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>
        <ToastProvider>
          <HelpOfferProvider>
            <App />
          </HelpOfferProvider>
        </ToastProvider>
      </PlanProgressProvider>
    </QueryClientProvider>
  );
}

const DAY = '/plans/run/[subscriptionId]';

export const openPage = () => open({ pathname: '/plans/[slug]', params: { slug: SLUG } });

export const openDay = (run: StoredRun, params: Place['params'] = {}) =>
  open({ pathname: DAY, params: { subscriptionId: run.subscriptionId, ...params } });

const openOverTheDay = (path: string, run: StoredRun, params: Place['params']) => {
  openDay(run);
  const place = { path, params: { subscriptionId: run.subscriptionId, ...params } };
  act(() => mockTrip.go([...mockTrip.places, place]));
};

export const openSettings = (run: StoredRun, params: Place['params'] = {}) =>
  openOverTheDay(`${DAY}/settings`, run, params);

export const openTalk = (run: StoredRun, day: number) =>
  openOverTheDay(`${DAY}/talk`, run, { day: String(day) });

export const press = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));

export const allow = (features: Record<string, boolean>) => server.use(featuresHandler(features));

export function read(run: StoredRun, ...days: number[]) {
  for (const day of days) {
    const { segments } = mockGospelsPlan.days[day - 1];
    run.ticked.set(day, new Set(segments.map(({ position }) => Number(position))));
  }
}

const friendsWhoRead = (days: Record<string, number[]>) =>
  Object.entries(days).map(([name, finished_days]) => mockFriend(name, { finished_days }));

/** A plan the reader shares with these friends, and the days each of them has finished */
export const shared = (startDate: string, days: Record<string, number[]> = {}, hostId?: string) =>
  shareMockRun(MOCK_ACCOUNT, SLUG, startDate, friendsWhoRead(days), hostId);

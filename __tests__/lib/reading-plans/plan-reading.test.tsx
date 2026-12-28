import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { usePlanReading } from '@/hooks/reading-plans/use-plan-reading';
import { mockRunId, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  router: { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() },
}));

jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { track: jest.fn() },
}));

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const RUN = mockRunId(1);

async function api(method: string, path: string, body?: unknown) {
  await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function renderReading(seg: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return renderHook(
    ({ onFailure }: { onFailure: (key: string) => void }) =>
      usePlanReading({ plan: RUN, day: '1', seg }, onFailure),
    { wrapper: Wrapper, initialProps: { onFailure: jest.fn() } }
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetMockReadingPlans();
  await api('POST', '/me', { slug: 'gospels-in-30-days', today: TODAY });
});

describe('reading a plan passage', () => {
  it('keeps the same tick callback across renders, so the reader keeps its pages', async () => {
    const hook = renderReading('1');
    await waitFor(() => expect(hook.result.current.bar).not.toBeNull());
    const first = hook.result.current.tickRead;

    hook.rerender({ onFailure: jest.fn() });
    hook.rerender({ onFailure: jest.fn() });

    expect(hook.result.current.tickRead).toBe(first);
  });

  it('says it finishes the day only when it does, whichever reading is the last one left', async () => {
    const read = (position: number) =>
      api('PUT', `/me/${RUN}/progress`, { day_number: 1, position, completed: true, today: TODAY });

    const lastWithOthersUnread = renderReading('2');
    await waitFor(() =>
      expect(lastWithOthersUnread.result.current.onward?.label).toBe('Back to the plan day')
    );
    expect(lastWithOthersUnread.result.current.bar?.last).toBe(true);

    await read(1);
    await read(2);
    const firstIsTheOnlyOneLeft = renderReading('0');
    await waitFor(() =>
      expect(firstIsTheOnlyOneLeft.result.current.onward?.label).toBe('Finish Day 1')
    );
    expect(firstIsTheOnlyOneLeft.result.current.bar?.last).toBe(true);
  });

  it('brings the day-complete moment back when the bar goes back after the last passage was read', async () => {
    await api('PUT', `/me/${RUN}/progress`, {
      day_number: 1,
      position: 0,
      completed: true,
      today: TODAY,
    });
    await api('PUT', `/me/${RUN}/progress`, {
      day_number: 1,
      position: 2,
      completed: true,
      today: TODAY,
    });
    const hook = renderReading('1');
    await waitFor(() => expect(hook.result.current.bar).not.toBeNull());

    await act(async () => {
      hook.result.current.tickRead();
    });
    await waitFor(() =>
      expect(hook.result.current.bar && 'onBack' in hook.result.current.bar).toBe(true)
    );
    expect(hook.result.current.onward?.label).toBe('Finish Day 1');
    act(() => hook.result.current.bar?.onBack());

    expect(router.dismissTo).toHaveBeenCalledWith(
      {
        pathname: '/plans/run/[subscriptionId]',
        params: { subscriptionId: RUN, day: '1', done: 'day' },
      },
      { withAnchor: true }
    );
  });
});

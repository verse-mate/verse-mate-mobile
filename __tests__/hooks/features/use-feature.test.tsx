import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { FEATURES, useFeature } from '@/hooks/features/use-feature';
import { featuresHandler } from '../../mocks/handlers/features.handlers';
import { server } from '../../mocks/server';

jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));

const mockUseAuth = useAuth as jest.Mock;
const URL = 'http://localhost:4000/features';

const signedInAs = (id: string | null) =>
  mockUseAuth.mockReturnValue({ isAuthenticated: id !== null, user: id ? { id } : null });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('useFeature', () => {
  it('is off for a signed-out reader and never asks the server', async () => {
    signedInAs(null);
    let asked = 0;
    server.use(
      http.get(URL, () => {
        asked += 1;
        return HttpResponse.json({ 'reading-plans': true });
      })
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(result.current).toBe(false);
    expect(asked).toBe(0);
  });

  it('is off while loading, then on when the server says on', async () => {
    signedInAs('ana');
    server.use(featuresHandler({ 'reading-plans': true }));
    const { wrapper } = setup();
    const { result } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('is off when the request fails', async () => {
    signedInAs('ana');
    let asked = 0;
    server.use(
      http.get(URL, () => {
        asked += 1;
        return HttpResponse.json({ error: 'X', message: 'x' }, { status: 500 });
      })
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    await waitFor(() => expect(asked).toBe(1));
    expect(result.current).toBe(false);
  });

  it('is off when the server cannot be reached', async () => {
    signedInAs('ana');
    let asked = 0;
    server.use(
      http.get(URL, () => {
        asked += 1;
        return HttpResponse.error();
      })
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    await waitFor(() => expect(asked).toBe(1));
    expect(result.current).toBe(false);
  });

  it('turns off when a later refresh fails after it was on', async () => {
    signedInAs('ana');
    server.use(featuresHandler({ 'reading-plans': true }));
    let onChange: (state: string) => void = () => {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: never) => {
      onChange = cb;
      return { remove: jest.fn() };
    }) as never);
    const { wrapper } = setup();
    const { result } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    await waitFor(() => expect(result.current).toBe(true));
    server.use(http.get(URL, () => HttpResponse.error()));
    act(() => onChange('active'));
    await waitFor(() => expect(result.current).toBe(false));
  });

  it('is off when the flag is missing from the answer', async () => {
    signedInAs('ana');
    let asked = 0;
    server.use(
      http.get(URL, () => {
        asked += 1;
        return HttpResponse.json({});
      })
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    await waitFor(() => expect(asked).toBe(1));
    await act(async () => {});
    expect(result.current).toBe(false);
  });

  it('picks up a change when the app returns to the foreground', async () => {
    signedInAs('ana');
    server.use(featuresHandler({ 'reading-plans': false }));
    let onChange: (state: string) => void = () => {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: never) => {
      onChange = cb;
      return { remove: jest.fn() };
    }) as never);
    const { wrapper } = setup();
    const { result } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(result.current).toBe(false);

    server.use(featuresHandler({ 'reading-plans': true }));
    act(() => onChange('active'));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("never returns the first account's value to the next account", async () => {
    signedInAs('ana');
    server.use(featuresHandler({ 'reading-plans': true }));
    const { wrapper } = setup();
    const { result, rerender } = renderHook(() => useFeature(FEATURES.readingPlans), { wrapper });
    await waitFor(() => expect(result.current).toBe(true));

    server.use(featuresHandler({ 'reading-plans': false }));
    signedInAs('bob');
    rerender({});
    expect(result.current).toBe(false);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(result.current).toBe(false);
  });
});

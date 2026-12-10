import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { useSignup } from '@/hooks/useSignup';
import { postAuthSignup } from '@/src/api/generated/sdk.gen';
import { server } from '../../mocks/server';

const mockSignup = jest.fn(
  async (firstName: string, lastName: string, email: string, password: string) => {
    const { data, error } = await postAuthSignup({
      body: { firstName, lastName, email, password },
    });
    if (error || !data) throw new Error('Signup failed');
  }
);

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ signup: mockSignup }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('useSignup', () => {
  it('creates the account with one request and signs the reader in', async () => {
    const signups: string[] = [];
    const count = ({ request }: { request: Request }) => {
      if (request.method === 'POST' && request.url.endsWith('/auth/signup')) {
        signups.push(request.url);
      }
    };
    server.events.on('request:start', count);
    const { result } = renderHook(() => useSignup(), { wrapper });

    await act(async () => {
      await result.current
        .mutateAsync({
          body: {
            firstName: 'Plan',
            lastName: 'Reader',
            email: 'start-plan-signup@example.com',
            password: 'PlanReader1234',
          },
        })
        .catch(() => {});
    });
    server.events.removeListener('request:start', count);

    expect(signups).toHaveLength(1);
    expect(mockSignup).toHaveBeenCalledWith(
      'Plan',
      'Reader',
      'start-plan-signup@example.com',
      'PlanReader1234'
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

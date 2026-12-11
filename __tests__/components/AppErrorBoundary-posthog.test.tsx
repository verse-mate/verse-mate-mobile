import { render } from '@testing-library/react-native';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { mockPostHog } from '../mocks/posthog-mock';

function Thrower(): never {
  throw new Error('Render failed in a child');
}

describe('AppErrorBoundary', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    mockPostHog.captureException.mockClear();
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  it('reports a child render error to PostHog with its component stack and shows the fallback', () => {
    const view = render(
      <AppErrorBoundary>
        <Thrower />
      </AppErrorBoundary>
    );

    expect(view.getByText('Oops! Something went wrong')).toBeTruthy();
    expect(view.getByText('Render failed in a child')).toBeTruthy();
    expect(mockPostHog.captureException).toHaveBeenCalledTimes(1);
    const [error, context] = mockPostHog.captureException.mock.calls[0];
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('Render failed in a child');
    expect(context.componentStack).toContain('Thrower');
  });
});

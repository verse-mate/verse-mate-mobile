import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Toast } from '@/components/ui/Toast';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: () => null }));
jest.mock('@/contexts/ThemeContext', () => {
  const { getColors } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'dark', colors: getColors('dark') }) };
});
jest.mock('@/hooks/use-device-info', () => ({ useDeviceInfo: () => ({ useSplitView: false }) }));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Error: 'error' },
}));

let root: Root;
let holder: HTMLElement;

beforeEach(() => {
  jest.useFakeTimers();
  holder = document.body.appendChild(document.createElement('div'));
  root = createRoot(holder);
});
afterEach(() => {
  act(() => root.unmount());
  holder.remove();
  jest.useRealTimers();
});

it('is said once, after what the screen reader is saying', () => {
  act(() => root.render(<Toast visible message="Invitation copied" onHide={jest.fn()} />));
  act(() => jest.advanceTimersByTime(200));

  const polite = [...document.querySelectorAll('[aria-live="polite"]')];
  expect(polite.map((region) => region.textContent)).toEqual(['Invitation copied']);
  expect(document.querySelectorAll('[role="alert"], [aria-live="assertive"]')).toHaveLength(0);
  expect(holder.textContent).toBe('Invitation copied');
});

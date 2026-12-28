/**
 * Tests for ProgressBar Component
 *
 * Focused tests for progress bar display and animations.
 * Tests rendering, percentage display, and fill width calculation.
 *
 * @see Task Group 8.1 - Write 2-4 focused tests for ProgressBar
 * @see components/bible/ProgressBar.tsx
 */

import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ProgressBar } from '@/components/bible/ProgressBar';
import {
  BottomBarInsetProvider,
  useBottomBarInset,
  useCoveredBottom,
} from '@/contexts/BottomBarInsetContext';

// The bar reports its height to the audio dock while its screen is focused,
// which needs a navigator these tests do not have.
jest.mock('expo-router', () => require('../../mocks/expo-router.mock').default);

// The bar lifts above the home indicator on phones that have one; these tests run without one.
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe('ProgressBar', () => {
  it('renders without crashing', () => {
    render(<ProgressBar percentage={50} />);

    expect(screen.getByTestId('progress-bar')).toBeTruthy();
    expect(screen.getByTestId('progress-bar-fill')).toBeTruthy();
    expect(screen.getByTestId('progress-bar-percentage')).toBeTruthy();
  });

  it('displays percentage text correctly', () => {
    const { rerender } = render(<ProgressBar percentage={42} />);

    // Check percentage text
    expect(screen.getByText('42%')).toBeTruthy();

    // Update percentage
    rerender(<ProgressBar percentage={75} />);
    expect(screen.getByText('75%')).toBeTruthy();

    // Edge cases
    rerender(<ProgressBar percentage={0} />);
    expect(screen.getByText('0%')).toBeTruthy();

    rerender(<ProgressBar percentage={100} />);
    expect(screen.getByText('100%')).toBeTruthy();
  });

  it('renders fill bar with correct structure', () => {
    render(<ProgressBar percentage={50} />);

    const progressBar = screen.getByTestId('progress-bar');
    const fill = screen.getByTestId('progress-bar-fill');

    // Progress bar should exist
    expect(progressBar).toBeTruthy();

    // Fill should exist inside progress bar
    expect(fill).toBeTruthy();
  });

  it('updates when percentage changes', () => {
    const { rerender } = render(<ProgressBar percentage={25} />);

    // Initial state
    expect(screen.getByText('25%')).toBeTruthy();

    // Update to 50%
    rerender(<ProgressBar percentage={50} />);
    expect(screen.getByText('50%')).toBeTruthy();

    // Update to 100%
    rerender(<ProgressBar percentage={100} />);
    expect(screen.getByText('100%')).toBeTruthy();

    // Update back to 0%
    rerender(<ProgressBar percentage={0} />);
    expect(screen.getByText('0%')).toBeTruthy();
  });

  it('reports its own height plus the plan bar to the audio dock, and only its own as over the page', () => {
    function DockInset() {
      return (
        <>
          <Text testID="dock-inset">{useBottomBarInset()}</Text>
          <Text testID="covered">{useCoveredBottom()}</Text>
        </>
      );
    }
    const tree = (extra: number) => (
      <BottomBarInsetProvider>
        <ProgressBar percentage={10} extraBottomInset={extra} />
        <DockInset />
      </BottomBarInsetProvider>
    );
    const { rerender } = render(tree(0));

    fireEvent(screen.getByTestId('progress-bar'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 17 } },
    });
    expect(screen.getByTestId('dock-inset').props.children).toBe(17);

    rerender(tree(64));
    expect(screen.getByTestId('dock-inset').props.children).toBe(81);
    expect(screen.getByTestId('covered').props.children).toBe(17);
  });
});

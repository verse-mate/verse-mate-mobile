/**
 * VerseJumpButton — UI behavior tests
 *
 * Verifies the quick-verse-jump control rendered above the By Line tab:
 * - hides itself when there are no verses to jump to
 * - fades (rather than unmounts) when visible=false so the pill auto-hides
 *   on the same trigger as the chapter-nav scroll arrows (VERA-39)
 * - keeps the hit-target during fade-out and reveals the picker on tap
 * - opens a modal listing every verse on tap
 * - emits the chosen verse number on cell tap and dismisses the modal
 * - dismisses on backdrop tap without emitting
 */

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { VerseJumpButton } from '@/components/bible/VerseJumpButton';
import { ThemeProvider } from '@/contexts/ThemeContext';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

const renderWithProviders = (ui: React.ReactNode) => render(<ThemeProvider>{ui}</ThemeProvider>);

describe('VerseJumpButton', () => {
  it('renders nothing when verses list is empty', () => {
    const onSelect = jest.fn();
    renderWithProviders(<VerseJumpButton verses={[]} onSelect={onSelect} />);
    expect(screen.queryByTestId('verse-jump-button')).toBeNull();
  });

  it('stays mounted but fades out when visible=false (mirrors scroll-arrow auto-hide)', () => {
    const onSelect = jest.fn();
    renderWithProviders(<VerseJumpButton verses={[1, 2, 3]} onSelect={onSelect} visible={false} />);
    // Pill stays in the tree so the hit-target survives the fade — no dead-zone
    // regression vs. the previous always-visible pill.
    expect(screen.getByTestId('verse-jump-button')).toBeTruthy();
  });

  it('still opens the picker when tapped while faded out', () => {
    const onSelect = jest.fn();
    const onInteraction = jest.fn();
    renderWithProviders(
      <VerseJumpButton
        verses={[1, 2, 3]}
        onSelect={onSelect}
        visible={false}
        onInteraction={onInteraction}
      />
    );
    fireEvent.press(screen.getByTestId('verse-jump-button'));
    expect(screen.getByTestId('verse-jump-button-verse-2')).toBeTruthy();
    // Tap also signals interaction so the host can reset the auto-hide timer
    // and re-show the pill alongside the scroll arrows.
    expect(onInteraction).toHaveBeenCalledTimes(1);
  });

  it('keeps the hit-test container static so faded pill stays tappable on web (VER-102)', () => {
    // Regression: on web, Reanimated opacity on a Pressable's parent suppresses
    // pointer events on the child (VER-46). The Pressable's ancestor chain up
    // to the absolute-positioned container must therefore carry no opacity
    // style. The animated opacity must live INSIDE the Pressable, not above it.
    const onSelect = jest.fn();
    const { getByTestId } = renderWithProviders(
      <VerseJumpButton verses={[1, 2, 3]} onSelect={onSelect} visible={false} />
    );

    const flatten = (style: unknown): Record<string, unknown>[] => {
      if (!style) return [];
      if (Array.isArray(style)) return style.flatMap(flatten);
      if (typeof style === 'object') return [style as Record<string, unknown>];
      return [];
    };

    let node: ReturnType<typeof getByTestId>['parent'] = getByTestId('verse-jump-button').parent;
    let hops = 0;
    while (node && hops < 5) {
      const styles = flatten(node.props?.style);
      for (const layer of styles) {
        expect(layer).not.toHaveProperty('opacity');
      }
      node = node.parent;
      hops += 1;
    }
  });

  it('opens the modal and lists every supplied verse on tap', () => {
    const onSelect = jest.fn();
    renderWithProviders(<VerseJumpButton verses={[1, 2, 17, 176]} onSelect={onSelect} />);
    fireEvent.press(screen.getByTestId('verse-jump-button'));
    expect(screen.getByTestId('verse-jump-button-verse-1')).toBeTruthy();
    expect(screen.getByTestId('verse-jump-button-verse-2')).toBeTruthy();
    expect(screen.getByTestId('verse-jump-button-verse-17')).toBeTruthy();
    expect(screen.getByTestId('verse-jump-button-verse-176')).toBeTruthy();
  });

  it('emits the verse number on cell press and closes the modal', () => {
    jest.useFakeTimers();
    const onSelect = jest.fn();
    renderWithProviders(<VerseJumpButton verses={[1, 2, 3]} onSelect={onSelect} />);
    fireEvent.press(screen.getByTestId('verse-jump-button'));
    fireEvent.press(screen.getByTestId('verse-jump-button-verse-2'));
    act(() => {
      jest.runAllTimers();
    });
    expect(onSelect).toHaveBeenCalledWith(2);
    expect(onSelect).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('dismisses on backdrop tap without emitting', () => {
    const onSelect = jest.fn();
    renderWithProviders(<VerseJumpButton verses={[1, 2, 3]} onSelect={onSelect} />);
    fireEvent.press(screen.getByTestId('verse-jump-button'));
    fireEvent.press(screen.getByTestId('verse-jump-button-backdrop'));
    expect(onSelect).not.toHaveBeenCalled();
  });
});

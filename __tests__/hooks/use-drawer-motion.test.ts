import { act, renderHook } from '@testing-library/react-native';
import { Animated, type GestureResponderEvent } from 'react-native';
import { useDrawerMotion } from '@/hooks/use-drawer-motion';

describe('useDrawerMotion drag', () => {
  afterEach(() => jest.restoreAllMocks());

  it('springs the drawer back when a scroll view takes the drag over', () => {
    const { result } = renderHook(() => useDrawerMotion(true, jest.fn()));
    const spring = jest.spyOn(Animated, 'spring');

    act(() => {
      result.current.panHandlers.onResponderTerminate?.({
        nativeEvent: { touches: [], changedTouches: [] },
        touchHistory: {
          touchBank: [],
          numberActiveTouches: 0,
          indexOfSingleActiveTouch: 0,
          mostRecentTimeStamp: 0,
        },
      } as unknown as GestureResponderEvent);
    });

    expect(spring).toHaveBeenCalledWith(
      result.current.sheetStyle.transform[0].translateY,
      expect.objectContaining({ toValue: 0 })
    );
  });
});

describe('useDrawerMotion closing', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('tells its owner once when it begins to leave, and closes when it has left', () => {
    const [onClose, onClosing] = [jest.fn(), jest.fn()];
    const { result } = renderHook(() => useDrawerMotion(true, onClose, onClosing));

    act(() => result.current.dismiss());
    act(() => result.current.dismiss());
    expect(onClosing).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    act(() => jest.runAllTimers());
    expect(onClosing).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

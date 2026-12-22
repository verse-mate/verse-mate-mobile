import { renderHook } from '@testing-library/react-native';
import { jesusDrawerReturn, useJesusDrawerReturn } from '@/lib/jesus/drawer-return';

let mockFocus: (() => undefined | (() => void)) | undefined;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    mockFocus = effect;
  },
}));

function screenWithDrawer() {
  const setDrawerOpen = jest.fn();
  renderHook(() => useJesusDrawerReturn(setDrawerOpen));
  const focus = mockFocus as () => () => void;
  return { setDrawerOpen, focus };
}

beforeEach(() => {
  jest.useFakeTimers();
  jesusDrawerReturn.takeRequest();
  jesusDrawerReturn.takeTab();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useJesusDrawerReturn', () => {
  it('reopens the drawer when the screen comes back after the drawer opened a page', () => {
    const chapter = screenWithDrawer();
    const blur = chapter.focus();
    expect(chapter.setDrawerOpen).not.toHaveBeenCalled();

    jesusDrawerReturn.opening();
    blur();
    chapter.focus();
    expect(chapter.setDrawerOpen).toHaveBeenCalledWith(true);
    expect(jesusDrawerReturn.takeTab()).toBe(true);
  });

  it('does not reopen it for a screen left some other way', () => {
    const chapter = screenWithDrawer();
    chapter.focus()();
    chapter.focus();
    expect(chapter.setDrawerOpen).not.toHaveBeenCalled();
  });

  it('ignores an opening that no page followed', () => {
    const chapter = screenWithDrawer();
    const blur = chapter.focus();
    jesusDrawerReturn.opening();
    jest.advanceTimersByTime(5000);
    blur();
    chapter.focus();
    expect(chapter.setDrawerOpen).not.toHaveBeenCalled();
  });
});

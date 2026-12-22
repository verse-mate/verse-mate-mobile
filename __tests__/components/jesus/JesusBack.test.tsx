/**
 * Back in the Jesus section walks the TREE, not the history.
 *
 * Operator: "back from the boy in the temple should take you back to the
 * questions category, and then from there back to the Jesus feature. If
 * however you searched for that specific entry … back should take you directly
 * to the Jesus feature."
 */
import { renderHook } from '@testing-library/react-native';
import { useDrawerPageNativeBack, useJesusBack } from '@/components/jesus/JesusChrome';
import { jesusDrawerReturn } from '@/lib/jesus/drawer-return';

const mockDispatch = jest.fn();
const mockParentGoBack = jest.fn();
let mockState:
  | { index: number; routes: { name: string; key?: string; params?: object }[] }
  | undefined;
let mockParams: { from?: string } = {};

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    // biome-ignore lint/correctness/useHookAtTopLevel: this mock stands in for a hook
    require('react').useEffect(effect, [effect]);
  },
  router: { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true), push: jest.fn() },
  useNavigation: () => ({
    getState: () => mockState,
    dispatch: mockDispatch,
    getParent: () => ({ canGoBack: () => true, goBack: mockParentGoBack }),
  }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/components/bible/BibleNavigationModal', () => ({ BibleNavigationModal: () => null }));
jest.mock('@/components/bible/HamburgerMenu', () => ({ HamburgerMenu: () => null }));

const { router } = jest.requireMock('expo-router');

function stack(...names: string[]) {
  return { index: names.length - 1, routes: names.map((name) => ({ name })) };
}

/** How many screens the back press popped. */
function popped() {
  expect(mockDispatch).toHaveBeenCalledTimes(1);
  return mockDispatch.mock.calls[0][0].payload.count;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  jesusDrawerReturn.takeRequest();
  jesusDrawerReturn.takeTab();
});

describe('useJesusBack', () => {
  it('event reached through a category goes back to that category', () => {
    mockState = stack('index', 'browse/[type]', 'event/[slug]');
    renderHook(() => useJesusBack()).result.current();
    expect(popped()).toBe(1);
  });

  it('skips events opened from events — related hops do not stack up', () => {
    mockState = stack('index', 'browse/[type]', 'event/[slug]', 'event/[slug]', 'event/[slug]');
    renderHook(() => useJesusBack()).result.current();
    expect(popped()).toBe(3); // straight back to the category
  });

  it('a SEARCHED event goes straight to the hub, wherever the search was run', () => {
    mockParams = { from: 'search' };
    mockState = stack('index', 'browse/[type]', 'theme/[slug]', 'event/[slug]');
    renderHook(() => useJesusBack()).result.current();
    expect(popped()).toBe(3); // to index
  });

  it('a category goes back one page', () => {
    mockState = stack('index', 'browse/[type]');
    renderHook(() => useJesusBack()).result.current();
    expect(popped()).toBe(1);
  });

  it('a page opened from the Search drawer leaves the section and asks for the drawer again', () => {
    // The Jesus home is under every Jesus page, so with only the home underneath the drawer was
    // on a page outside the section (a chapter): back returns there, not to the home.
    mockParams = { from: 'drawer' };
    mockState = stack('index', 'browse/[type]');
    renderHook(() => useJesusBack()).result.current();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockParentGoBack).toHaveBeenCalled();
    expect(jesusDrawerReturn.takeRequest()).toBe(true);
  });

  it('opened from the drawer of a Jesus event, it goes back to that event', () => {
    mockParams = { from: 'drawer' };
    mockState = stack('index', 'browse/[type]', 'event/[slug]', 'study/[slug]');
    renderHook(() => useJesusBack()).result.current();
    expect(popped()).toBe(1);
    expect(mockParentGoBack).not.toHaveBeenCalled();
    expect(jesusDrawerReturn.takeRequest()).toBe(true);
  });

  it('an event opened from a drawer-opened list still goes back to that list first', () => {
    mockState = stack('index', 'browse/[type]', 'event/[slug]');
    renderHook(() => useJesusBack()).result.current();
    expect(popped()).toBe(1);
    expect(jesusDrawerReturn.takeRequest()).toBe(false);
  });

  it('an event hopped to from a page opened from the drawer goes back to the drawer', () => {
    mockState = {
      index: 1,
      routes: [
        { name: 'event/[slug]', params: { from: 'drawer' } },
        { name: 'event/[slug]', params: {} },
      ],
    };
    renderHook(() => useJesusBack()).result.current();
    expect(router.replace).not.toHaveBeenCalled();
    expect(mockParentGoBack).toHaveBeenCalled();
    expect(jesusDrawerReturn.takeRequest()).toBe(true);
  });

  it('the hub leaves the section', () => {
    mockState = stack('index');
    renderHook(() => useJesusBack()).result.current();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
  });
});

describe('useDrawerPageNativeBack', () => {
  it('takes the Jesus home out from under a page opened from the drawer', () => {
    mockParams = { from: 'drawer' };
    mockState = {
      index: 1,
      routes: [
        { name: 'index', key: 'home' },
        { name: 'browse/[type]', key: 'list', params: { type: 'parables', from: 'drawer' } },
      ],
    };
    renderHook(() => useDrawerPageNativeBack());
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    const reset = mockDispatch.mock.calls[0][0];
    expect(reset.type).toBe('RESET');
    expect(reset.payload.routes).toEqual([
      { key: 'list', name: 'browse/[type]', params: { type: 'parables', from: 'drawer' } },
    ]);
  });

  it('leaves the stack alone when the drawer was on a Jesus page', () => {
    mockParams = { from: 'drawer' };
    mockState = stack('index', 'browse/[type]', 'event/[slug]', 'study/[slug]');
    renderHook(() => useDrawerPageNativeBack());
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('leaves a page not opened from the drawer alone', () => {
    mockState = stack('index', 'browse/[type]');
    renderHook(() => useDrawerPageNativeBack());
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});

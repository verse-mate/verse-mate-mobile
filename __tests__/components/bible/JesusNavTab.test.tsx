/**
 * The Jesus tab inside the Search drawer.
 *
 * The tab shows the Jesus home's own list (same groups, order, counts and the line under each
 * title), and a row opened from it carries `from=drawer`, which is what sends "back" to this
 * drawer. Searching switches to FACETS rather than events, because someone typing "born again"
 * wants the saying and not the scene around it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { translateFallback as mockTranslate } from '@/__tests__/mocks/i18n';
import { JesusNavTab } from '@/components/bible/JesusNavTab';
import { jesusDrawerReturn } from '@/lib/jesus/drawer-return';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) },
  useFocusEffect: jest.fn(),
}));

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockTranslate }) }));

const mockOverview = jest.fn();
const mockSearch = jest.fn();
jest.mock('@/hooks/jesus', () => ({
  useJesusOverview: () => mockOverview(),
  useJesusEntrySearch: (q: string) => mockSearch(q),
}));

const OVERVIEW = {
  total_events: 214,
  periods: [{ slug: 'galilee', name: 'Galilee', event_count: 120 }],
  sections: [
    {
      section: 'words',
      label: 'His Words',
      types: [
        {
          slug: 'teachings',
          label: 'Teachings',
          blurb: 'What He taught, and what it means',
          facet_count: 70,
        },
        { slug: 'empty-kind', label: 'Empty', blurb: 'Nothing behind it', facet_count: 0 },
      ],
    },
  ],
  themes: [{ slug: 'kingdom', name: 'Kingdom', event_count: 57 }],
  collections: [
    {
      slug: 'the-i-am-statements',
      name: 'The I AM statements',
      subtitle: 'Seven metaphors and one bare declaration',
      event_count: 8,
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockOverview.mockReturnValue({ data: OVERVIEW, isPending: false, fetchStatus: 'idle' });
  mockSearch.mockReturnValue({ data: undefined, isPending: false, fetchStatus: 'idle' });
});

function rowIds() {
  return screen
    .getAllByRole('button')
    .map((b) => b.props.testID)
    .filter(Boolean);
}

describe('JesusNavTab', () => {
  it('lists what the Jesus home lists, in its order', () => {
    render(<JesusNavTab query="" onNavigate={jest.fn()} />);
    expect(rowIds()).toEqual([
      'jesus-tab-follow-his-life',
      'jesus-tab-sermons',
      'jesus-tab-kind-teachings',
      'jesus-tab-theme-kingdom',
      'jesus-tab-study-the-i-am-statements',
    ]);
    // The groups carry the home's own headings
    expect(screen.getByText('His Words')).toBeTruthy();
    expect(screen.getByText('Explore by Topic')).toBeTruthy();
    expect(screen.getByText('Popular Studies')).toBeTruthy();
  });

  it('leaves out a kind with nothing behind it, as the home does', () => {
    render(<JesusNavTab query="" onNavigate={jest.fn()} />);
    expect(screen.queryByTestId('jesus-tab-kind-empty-kind')).toBeNull();
  });

  it('shows the line under a title, and the count', () => {
    render(<JesusNavTab query="" onNavigate={jest.fn()} />);
    expect(screen.getByText('What He taught, and what it means')).toBeTruthy();
    expect(screen.getByText('Seven metaphors and one bare declaration')).toBeTruthy();
    expect(screen.getByText('70')).toBeTruthy();
  });

  it('sums the periods for the Follow His Life count', () => {
    // There is no total on the wire for this; the home sums it the same way.
    render(<JesusNavTab query="" onNavigate={jest.fn()} />);
    expect(screen.getByText('120')).toBeTruthy();
  });

  it('opens a row with from=drawer, so back returns to the drawer', () => {
    const onNavigate = jest.fn();
    render(<JesusNavTab query="" onNavigate={onNavigate} />);
    fireEvent.press(screen.getByTestId('jesus-tab-sermons'));
    expect(onNavigate).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/jesus/sermons?from=drawer');
    fireEvent.press(screen.getByTestId('jesus-tab-kind-teachings'));
    expect(router.push).toHaveBeenCalledWith('/jesus/browse/teachings?from=drawer');
    fireEvent.press(screen.getByTestId('jesus-tab-theme-kingdom'));
    expect(router.push).toHaveBeenCalledWith('/jesus/theme/kingdom?from=drawer');
    fireEvent.press(screen.getByTestId('jesus-tab-study-the-i-am-statements'));
    expect(router.push).toHaveBeenCalledWith('/jesus/study/the-i-am-statements?from=drawer');
  });

  it('marks the page the drawer was on, so any way back to it reopens the drawer', () => {
    const drawerPage = {};
    const pageOpenedLater = {};
    render(<JesusNavTab query="" onNavigate={jest.fn()} />);
    fireEvent.press(screen.getByTestId('jesus-tab-sermons'));
    jesusDrawerReturn.left(drawerPage);
    jesusDrawerReturn.left(pageOpenedLater);

    expect(jesusDrawerReturn.takeRequest(pageOpenedLater)).toBe(false);
    expect(jesusDrawerReturn.takeRequest(drawerPage)).toBe(true);
    expect(jesusDrawerReturn.takeTab()).toBe(true);
    expect(jesusDrawerReturn.takeRequest(drawerPage)).toBe(false);
  });

  it('a search result marks the page too, so back returns to the drawer as from a row', () => {
    const drawerPage = {};
    mockSearch.mockReturnValue({
      data: [
        {
          slug: 'you-must-be-born-again',
          title: 'You must be born again',
          kind_label: 'Claim',
          references: [{ display: 'John 3:3' }],
        },
      ],
      isPending: false,
      fetchStatus: 'idle',
    });
    render(<JesusNavTab query="born again" onNavigate={jest.fn()} />);
    fireEvent.press(screen.getByTestId('jesus-tab-entry-you-must-be-born-again'));
    jesusDrawerReturn.left(drawerPage);
    expect(jesusDrawerReturn.takeRequest(drawerPage)).toBe(true);
    expect(jesusDrawerReturn.takeTab()).toBe(true);
  });

  it('searches facets, and opens the event that carries the one picked', () => {
    // `from=search` sends "back" from a searched page to the Jesus home, not to the drawer.
    mockSearch.mockReturnValue({
      data: [
        {
          slug: 'you-must-be-born-again',
          title: 'You must be born again',
          kind_label: 'Claim',
          references: [{ display: 'John 3:3' }],
        },
      ],
      isPending: false,
      fetchStatus: 'idle',
    });
    render(<JesusNavTab query="born again" onNavigate={jest.fn()} />);
    expect(screen.getByTestId('jesus-tab-results')).toBeTruthy();
    fireEvent.press(screen.getByTestId('jesus-tab-entry-you-must-be-born-again'));
    expect(router.push).toHaveBeenCalledWith('/jesus/event/you-must-be-born-again?from=drawer');
  });

  it('says so when a search matches nothing', () => {
    mockSearch.mockReturnValue({ data: [], isPending: false, fetchStatus: 'idle' });
    render(<JesusNavTab query="zzz" onNavigate={jest.fn()} />);
    expect(screen.queryByTestId('jesus-tab-results')).toBeNull();
    expect(screen.getByText(/Nothing matches/)).toBeTruthy();
  });
});

describe('jesusDrawerReturn', () => {
  it('hands the request, the tab and the scroll place over once each', () => {
    jesusDrawerReturn.rememberScroll(340);
    expect(jesusDrawerReturn.takeRequest()).toBe(false);
    expect(jesusDrawerReturn.takeTab()).toBe(false);

    jesusDrawerReturn.request();
    expect(jesusDrawerReturn.takeRequest()).toBe(true);
    expect(jesusDrawerReturn.takeRequest()).toBe(false);
    expect(jesusDrawerReturn.takeTab()).toBe(true);
    expect(jesusDrawerReturn.takeTab()).toBe(false);
    expect(jesusDrawerReturn.takeScroll()).toBe(340);
    expect(jesusDrawerReturn.takeScroll()).toBeNull();
  });
});

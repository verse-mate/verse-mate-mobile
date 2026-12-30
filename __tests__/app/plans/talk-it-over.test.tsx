import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { HttpResponse, http } from 'msw';
import { AccessibilityInfo, ScrollView } from 'react-native';
import { initI18n } from '@/lib/i18n';
import { setFriendsActivityChoice } from '@/lib/notifications/push-token-storage';
import {
  mockCommentsServer,
  mockHelpOffered,
  mockRefused,
  mockTermsRequired,
  resetMockComments,
} from '../../mocks/handlers/comments.handlers';
import {
  mockFriend,
  mockGroupsServer,
  resetMockPlanGroups,
  writeMockComment,
} from '../../mocks/handlers/plan-groups.handlers';
import {
  MOCK_ACCOUNT,
  mockGospelsPlan,
  openMockRun,
  resetMockReadingPlans,
} from '../../mocks/handlers/reading-plans.handlers';
import {
  allow,
  LAST_DAY,
  openDay,
  openTalk,
  press,
  read,
  SLUG,
  shared,
  TODAY,
} from '../../mocks/plan-app';
import { server } from '../../mocks/server';
import { mockTrip } from '../../mocks/trip';

jest.mock('expo-router', () => jest.requireActual('../../mocks/trip').mockExpoRouter);
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, isAuthenticated: true }),
}));
jest.mock('@/utils/take-focus', () => ({ takeFocus: jest.fn() }));
jest.unmock('@/contexts/ToastContext');
jest.mock('@/components/bible/HamburgerMenu', () => ({ HamburgerMenu: () => null }));
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const TALKS = 'http://localhost:4000/plan-groups/:groupId/days/:day/comments';
const ASKED = 'Where will you make room for the Word?';
const ANYTHING = 'What stood out to you?';
const DAY_SCREEN = '/plans/run/[subscriptionId]';

const [bruno, clara] = [mockFriend('Bruno'), mockFriend('Clara')];
const you = mockFriend('Ana', { id: MOCK_ACCOUNT, you: true });

const write = async (words: string) =>
  fireEvent.changeText(await screen.findByTestId('comment-box'), words);
const box = () => screen.getByTestId('comment-box');
const comments = () =>
  screen.getAllByTestId(/^comment-[0-9a-f-]{36}$/).map((comment) => within(comment));

const devotional = mockGospelsPlan.days[0].devotional;

beforeAll(async () => {
  await initI18n();
});

beforeEach(async () => {
  await setFriendsActivityChoice('user-1', 'off');
  resetMockReadingPlans();
  resetMockPlanGroups();
  resetMockComments();
  allow({ 'reading-plans': true, 'plan-groups': true });
  mockGospelsPlan.days[0].devotional = {
    text: `In the beginning was the Word.\n\n> ${ASKED}`,
    credit: 'VerseMate',
  };
});

afterEach(() => {
  jest.useRealTimers();
  mockGospelsPlan.days[0].devotional = devotional;
});

describe('the way in, on the plan day', () => {
  it("says the day's question and how many comments it has, and opens them", async () => {
    const { run, group } = shared(TODAY, { Bruno: [], Clara: [] });
    writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    writeMockComment(group, 1, bruno, 'And on the way to work.');
    writeMockComment(group, 1, clara, 'At night.');
    writeMockComment(group, 2, clara, 'I read ahead.');
    openDay(run);

    fireEvent.press(await screen.findByLabelText(`Talk It Over. ${ASKED} 3 comments`));
    expect(mockTrip.here()).toEqual({
      path: `${DAY_SCREEN}/talk`,
      params: { subscriptionId: run.subscriptionId, day: '1' },
    });
  });

  it('asks what stood out on a day without a meditation, and says when nobody wrote', async () => {
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run, { day: '2' });
    expect(await screen.findByLabelText(`Talk It Over. ${ANYTHING} No comments yet`)).toBeTruthy();
  });

  it('is there for the host alone, and on a finished plan', async () => {
    const { run } = shared('2026-11-01');
    read(run, ...Array.from({ length: LAST_DAY }, (_, i) => i + 1));
    run.status = 'completed';
    openDay(run, { day: '2' });
    expect(await screen.findByTestId('plan-talk')).toBeTruthy();
  });

  it('is not there on a plan read alone, or with comments turned off', async () => {
    const alone = openMockRun(MOCK_ACCOUNT, SLUG, TODAY).run;
    openDay(alone);
    await screen.findByTestId('plan-day-read');
    expect(screen.queryByTestId('plan-talk')).toBeNull();
    screen.unmount();

    resetMockReadingPlans();
    mockGroupsServer.commentsOn = false;
    openDay(shared(TODAY, { Bruno: [] }).run);
    await screen.findByTestId('plan-people');
    expect(screen.queryByTestId('plan-talk')).toBeNull();
  });
});

describe('the conversation', () => {
  it('opens with the question and what was written, the oldest first', async () => {
    const { run, group } = shared(TODAY, { Bruno: [], Clara: [] });
    writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    writeMockComment(group, 1, clara, 'At night.');
    writeMockComment(group, 2, clara, 'I read ahead.');
    openTalk(run, 1);

    expect(await screen.findByRole('header', { name: ASKED })).toBeTruthy();
    expect(screen.getByText('Day 1 · The Word became flesh')).toBeTruthy();
    const [first, second, ...more] = comments();
    expect(first.getByText('Here, at breakfast.')).toBeTruthy();
    expect(first.getByText('Bruno')).toBeTruthy();
    expect(second.getByText('At night.')).toBeTruthy();
    expect(more).toEqual([]);
    expect(screen.getByText('Everyone in this plan can read it, now and later.')).toBeTruthy();
  });

  it('invites the first comment, on any day of the plan', async () => {
    openTalk(shared(TODAY, { Bruno: [] }).run, 9);
    expect(await screen.findByText('No comments yet. Yours can be the first.')).toBeTruthy();
    expect(screen.getByRole('header', { name: ANYTHING })).toBeTruthy();
  });

  describe('where it is scrolled to', () => {
    const [WINDOW, LONG] = [400, 900];
    let toEnd: jest.SpyInstance;
    const layOut = (window: number, content: number) => {
      const talk = screen.getByTestId('talk');
      fireEvent(talk, 'layout', { nativeEvent: { layout: { height: window } } });
      fireEvent(talk, 'contentSizeChange', 390, content);
    };
    const scrollTo = (y: number) =>
      fireEvent.scroll(screen.getByTestId('talk'), {
        nativeEvent: {
          contentOffset: { y },
          layoutMeasurement: { height: WINDOW },
          contentSize: { height: LONG },
        },
      });
    const openLong = async (status: 'published' | 'refused') => {
      const { run, group } = shared(TODAY, { Bruno: [] });
      writeMockComment(group, 1, you, 'In the car.', { status });
      openTalk(run, 1);
      await screen.findByText('In the car.');
      layOut(WINDOW, LONG);
    };

    beforeEach(() => {
      toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => {});
    });
    afterEach(() => toEnd.mockRestore());

    it('starts at the question, and stays where the reader is when a comment arrives', async () => {
      await openLong('published');
      layOut(WINDOW, LONG + 80);
      expect(toEnd).not.toHaveBeenCalled();
    });

    it('starts at the end when a comment of yours needs you', async () => {
      await openLong('refused');
      expect(toEnd).toHaveBeenCalled();
    });

    it('follows what arrives, and the keyboard, for a reader who is at the end', async () => {
      await openLong('published');
      scrollTo(LONG - WINDOW);
      layOut(WINDOW, LONG + 80);
      expect(toEnd).toHaveBeenCalled();
      toEnd.mockClear();
      layOut(WINDOW / 2, LONG + 80);
      expect(toEnd).toHaveBeenCalled();
    });

    it('goes to the end with what you send', async () => {
      await openLong('published');
      await write('And at work.');
      await press('comment-send');
      await screen.findByText('And at work.');
      layOut(WINDOW, LONG + 80);
      expect(toEnd).toHaveBeenCalled();
    });
  });

  it('shows a comment that arrives while it is open, without saying it aloud', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    const { run, group } = shared(TODAY, { Bruno: [] });
    openTalk(run, 1);
    await screen.findByText(/^No comments yet/);
    said.mockClear();

    writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(await screen.findByText('Here, at breakfast.')).toBeTruthy();
    expect(said).not.toHaveBeenCalled();
  });

  it('puts what you send at the end, and in the number on the day', async () => {
    const { run, group } = shared(TODAY, { Bruno: [] });
    writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    openTalk(run, 1);
    await write('In the car, with the radio off.');
    await press('comment-send');

    expect(await screen.findByText('In the car, with the radio off.')).toBeTruthy();
    await waitFor(() => expect(box()).toHaveProp('value', ''));
    expect(comments()[1].getByText('You')).toBeTruthy();
    act(() => mockTrip.go(mockTrip.places.slice(0, -1)));
    expect(await screen.findByLabelText(/2 comments$/)).toBeTruthy();
  });

  it('keeps the text in the box when there is no connection, and says so', async () => {
    openTalk(shared(TODAY, { Bruno: [] }).run, 1);
    await write('In the car.');
    const connection = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    await press('comment-send');

    expect(await screen.findByText(/Not sent\. Check your connection/)).toBeTruthy();
    expect(box()).toHaveProp('value', 'In the car.');
    connection.mockRestore();
  });

  it('asks for the agreement before the first comment, and sends it once it is given', async () => {
    server.use(
      http.post(TALKS, () =>
        mockCommentsServer.agreedTo.includes(mockCommentsServer.termsVersion)
          ? undefined
          : mockTermsRequired()
      )
    );
    mockCommentsServer.termsVersion = 3;
    openTalk(shared(TODAY, { Bruno: [] }).run, 1);
    await write('In the car.');
    await press('comment-send');
    await press('comment-agreement-agree');

    expect(await screen.findByText('In the car.')).toBeTruthy();
    expect(mockCommentsServer.agreedTo).toEqual([3]);
    await waitFor(() => expect(box()).toHaveProp('value', ''));
  });

  it('keeps the text in the box when the community rules refuse it', async () => {
    server.use(http.post(TALKS, mockRefused));
    openTalk(shared(TODAY, { Bruno: [] }).run, 1);
    await write('In the car.');
    await press('comment-send');

    expect(await screen.findByTestId('comment-refused')).toBeTruthy();
    expect(box()).toHaveProp('value', 'In the car.');
    expect(screen.getByText(/^No comments yet/)).toBeTruthy();
  });

  it('offers help to a person whose words say they need it', async () => {
    server.use(http.post(TALKS, mockHelpOffered));
    openTalk(shared(TODAY, { Bruno: [] }).run, 1);
    await write('I can’t go on.');
    await press('comment-send');

    expect(await screen.findByTestId('comment-help')).toBeTruthy();
    expect(box()).toHaveProp('value', '');
  });

  it('sends again a comment of yours that was not sent, in the place of the old one', async () => {
    const { run, group } = shared(TODAY, { Bruno: [] });
    const { id } = writeMockComment(group, 1, you, 'In the car.', { status: 'unsent' });
    openTalk(run, 1);
    expect(await screen.findByText('Not sent. Only you can see it.')).toBeTruthy();
    await press(`comment-${id}-send-again`);

    await waitFor(() => expect(!!screen.queryByText(/^Not sent/)).toBe(false));
    expect(comments()).toHaveLength(1);
    expect(screen.getByText('In the car.')).toBeTruthy();
    expect(mockCommentsServer.deleted).toEqual([id]);
  });

  it('says that the comments did not load, and tries again', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    const { run, group } = shared(TODAY, { Bruno: [] });
    writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    server.use(http.get(TALKS, () => HttpResponse.error(), { once: true }));
    openTalk(run, 1);

    expect(await screen.findByText(/load the comments/)).toBeTruthy();
    expect(said).toHaveBeenCalledWith(
      expect.stringMatching(/load the comments/),
      expect.anything()
    );
    await press('plans-retry');
    expect(await screen.findByText('Here, at breakfast.')).toBeTruthy();
  });

  it('deletes a comment of yours', async () => {
    const { run, group } = shared(TODAY, { Bruno: [] });
    const { id } = writeMockComment(group, 1, you, 'Never mind.');
    openTalk(run, 1);
    await press(`comment-${id}-options`);
    await press('comment-options-delete');
    await press('comment-delete-confirm');

    expect(await screen.findByText(/^No comments yet/)).toBeTruthy();
    expect(mockCommentsServer.deleted).toEqual([id]);
  });
});

describe('the people who wrote', () => {
  it('opens the person, whom the host can remove', async () => {
    const { run, group } = shared(TODAY, { Bruno: [] });
    const { id } = writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    openTalk(run, 1);
    await press(`comment-${id}-person`);
    expect(await screen.findByTestId('person-remove')).toBeTruthy();
  });

  it('opens the comment of someone who is no longer in the plan', async () => {
    const { run, group } = shared(TODAY, { Bruno: [] });
    const { id } = writeMockComment(group, 1, clara, 'I had to stop.');
    openTalk(run, 1);
    await press(`comment-${id}-person`);
    expect(await screen.findByText('Clara’s comment')).toBeTruthy();
    expect(screen.queryByTestId('person-remove')).toBeNull();
  });

  it('hides the words of a person you block, and stays when you stay', async () => {
    const { run, group } = shared(TODAY, { Bruno: [], Clara: [] }, 'friend-clara');
    const { id } = writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    writeMockComment(group, 1, clara, 'At night.');
    openTalk(run, 1);
    await press(`comment-${id}-options`);
    await press('comment-options-block');
    await press('block-confirm');
    await press('blocked-stay');

    await waitFor(() => expect(screen.queryByText('Here, at breakfast.')).toBeNull());
    expect(screen.getByText('At night.')).toBeTruthy();
  });

  it('goes back to the plan alone when you leave after blocking', async () => {
    const { run, group } = shared(TODAY, { Bruno: [] }, 'friend-bruno');
    const { id } = writeMockComment(group, 1, bruno, 'Here, at breakfast.');
    openTalk(run, 1);
    await press(`comment-${id}-options`);
    await press('comment-options-block');
    await press('block-confirm');
    await press('blocked-end');
    await press('comments-choice-confirm');

    await waitFor(() => expect(mockTrip.here().path).toBe(DAY_SCREEN));
    expect(mockTrip.places).toHaveLength(2);
    expect(await screen.findByText('You left the shared plan')).toBeTruthy();
    expect(screen.queryByTestId('plan-talk')).toBeNull();
  });
});

describe('a conversation that is no longer there', () => {
  it('loses its way in within a minute or two, on a day that stays open', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    openDay(shared(TODAY, { Bruno: [] }).run);
    await screen.findByTestId('plan-talk');
    mockGroupsServer.commentsOn = false;
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    await waitFor(() => expect(screen.queryByTestId('plan-talk')).toBeNull());
  });

  it('goes back to the day, without the way in, when comments are turned off', async () => {
    const { run } = shared(TODAY, { Bruno: [] });
    openTalk(run, 1);
    await write('In the car.');
    mockGroupsServer.commentsOn = false;
    await press('comment-send');

    await waitFor(() => expect(mockTrip.here().path).toBe(DAY_SCREEN));
    await screen.findByTestId('plan-people');
    await waitFor(() => expect(screen.queryByTestId('plan-talk')).toBeNull());
  });
});

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { getLocales } from 'expo-localization';
import { HttpResponse, http } from 'msw';
import { useState } from 'react';
import { AccessibilityInfo, Linking, ScrollView, Text } from 'react-native';
import { CommentBlock } from '@/components/comments/comment-block';
import { CommentOptions, OptionsSheet } from '@/components/comments/options-sheet';
import { ActionRow } from '@/components/reading-plans/rows';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useBlockedPeople } from '@/hooks/comments';
import type { Comment } from '@/lib/comments/comment';
import type { Person } from '@/lib/comments/person';
import { changeLanguage, initI18n } from '@/lib/i18n';
import { client } from '@/src/api/generated/client.gen';
import { mockCommentsServer, resetMockComments } from '../../mocks/handlers/comments.handlers';
import { server } from '../../mocks/server';

const mockShowToast = jest.fn();

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'en', regionCode: 'US' }]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/hooks/use-drawer-motion', () => ({
  useDrawerMotion: (mounted: boolean, onClose: () => void) => ({
    mounted,
    backdropStyle: {},
    sheetStyle: {},
    panHandlers: {},
    dismiss: onClose,
  }),
}));
jest.mock('@/components/ui/BlurredBackdrop', () => ({ BlurredBackdrop: () => null }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ana' } }) }));
jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));

const SERVER = 'http://localhost:4000';

const ana: Person = {
  id: 'ana',
  firstName: 'Ana',
  fullName: 'Ana Ribeiro',
  picture: null,
  hidden: false,
  you: true,
};
const bruno: Person = {
  ...ana,
  id: 'bruno',
  firstName: 'Bruno',
  fullName: 'Bruno Lima',
  you: false,
};

const said = (id: string, person: Person, text: string): Comment => ({
  id,
  person,
  text,
  sentAt: '2026-12-26T08:02:00Z',
  status: 'published',
});
const INSULT = said('insult', bruno, 'You read like a fool.');
const SAD = said('sad', bruno, 'I do not see the point any more.');
const MINE = said('mine', ana, 'I read it out loud tonight.');

const hiddenFromReporter = (id: string) => {
  const report = mockCommentsServer.commentReports[id];
  return !!report && report.reason !== 'worried';
};
const stillThere = ({ id, person }: Comment) =>
  !hiddenFromReporter(id) &&
  !mockCommentsServer.deleted.includes(id) &&
  !mockCommentsServer.blocked.some((blocked) => blocked.id === person.id);

const own = { busy: () => false, onSendAgain: jest.fn(), onEdit: jest.fn(), onDiscard: jest.fn() };
const blocked = jest.fn();

function Conversation() {
  const [options, setOptions] = useState<Comment | null>(null);
  const talk = useQuery({
    queryKey: ['talk'],
    queryFn: async () => {
      const { data } = await client.get<{ 200: Comment[] }, unknown, true>({
        url: '/talk',
        throwOnError: true,
      });
      return data;
    },
  });
  const readAgain = () => void talk.refetch();
  return (
    <>
      {talk.data?.map((comment) => (
        <CommentBlock key={comment.id} comment={comment} own={own} onOptions={setOptions} />
      ))}
      {options ? (
        <CommentOptions
          comment={options}
          onClose={() => setOptions(null)}
          onChanged={readAgain}
          onBlocked={(person) => {
            blocked(person);
            readAgain();
          }}
        />
      ) : null}
    </>
  );
}

function PersonPage({ onClose = () => {} }: { onClose?: () => void }) {
  return (
    <OptionsSheet
      about={{ kind: 'person', person: bruno }}
      title="Reading together"
      onClose={onClose}
      onBlocked={blocked}
    >
      {({ report }) => (
        <ActionRow icon="flag-outline" title="Report" onPress={report} testID="go" />
      )}
    </OptionsSheet>
  );
}

const show = (screenful: React.ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
    >
      <ThemeProvider>{screenful}</ThemeProvider>
    </QueryClientProvider>
  );

const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};
const optionsOf = async ({ id }: Comment) => {
  show(<Conversation />);
  fireEvent.press(await screen.findByTestId(`comment-${id}-options`));
};
const startReport = async (comment: Comment) => {
  await optionsOf(comment);
  await press('comment-options-report');
};
const isOff = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled;
const isPicked = (reason: string) =>
  screen.getByTestId(`report-reason-${reason}`).props.accessibilityState?.checked;
const writeNote = (text: string) => fireEvent.changeText(screen.getByTestId('report-note'), text);
const leaves = (text: string) =>
  waitFor(() => {
    if (screen.queryByText(text)) throw new Error(`Still on the screen: ${text}`);
  });
const inRegion = (languageCode: string, regionCode: string) =>
  (getLocales as jest.Mock).mockReturnValue([{ languageCode, regionCode }]);

beforeAll(() => initI18n('en'));

beforeEach(async () => {
  resetMockComments();
  mockShowToast.mockClear();
  blocked.mockClear();
  inRegion('en', 'US');
  await changeLanguage('en');
  server.use(
    http.get(`${SERVER}/talk`, () => HttpResponse.json([INSULT, SAD, MINE].filter(stillThere)))
  );
});

afterEach(() => jest.useRealTimers());

describe('the options of a comment', () => {
  it('offers to report it or block its writer, and shows which comment it is', async () => {
    await optionsOf(INSULT);

    expect(screen.getByText('Bruno’s comment')).toBeTruthy();
    expect(screen.getAllByText(INSULT.text)).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'Report. Our team looks at it. They aren’t told.' })
    ).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Block Bruno. You stop seeing each other’s comments',
      })
    ).toBeTruthy();
    expect(screen.queryByTestId('comment-options-delete')).toBeNull();
  });

  it('offers a writer only to delete their own', async () => {
    await optionsOf(MINE);

    expect(screen.getByTestId('comment-options-delete')).toBeTruthy();
    expect(screen.queryByTestId('comment-options-report')).toBeNull();
    expect(screen.queryByTestId('comment-options-block')).toBeNull();
  });
});

describe('reporting a comment', () => {
  it.each([
    ['insult', 'Insult or bullying'],
    ['hatred', 'Hatred'],
    ['sexual', 'Sexual content'],
    ['violence', 'Violence'],
    ['spam', 'Spam'],
    ['worried', 'I’m worried about this person'],
    ['other', 'Something else'],
  ])('sends the reason %s', async (reason, words) => {
    await startReport(INSULT);
    expect(isOff('report-send')).toBe(true);

    fireEvent.press(screen.getByRole('radio', { name: words }));
    expect(isPicked(reason)).toBe(true);
    await press('report-send');

    await waitFor(() => expect(mockCommentsServer.commentReports).toEqual({ insult: { reason } }));
  });

  it('sends one report on a second tap', async () => {
    let received = 0;
    server.use(
      http.post(`${SERVER}/comments/:id/reports`, () => {
        received += 1;
        return HttpResponse.json({ success: true });
      })
    );
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-insult'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('report-send'));
      fireEvent.press(screen.getByTestId('report-send'));
    });

    expect(await screen.findByText('Thank you')).toBeTruthy();
    expect(received).toBe(1);
  });

  it('sends the note, without the spaces around it', async () => {
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-insult'));
    writeNote('  He does this every day.\n');
    await press('report-send');

    await waitFor(() =>
      expect(mockCommentsServer.commentReports).toEqual({
        insult: { reason: 'insult', note: 'He does this every day.' },
      })
    );
  });

  it('keeps one reason at a time', async () => {
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-spam'));
    fireEvent.press(screen.getByTestId('report-reason-hatred'));

    expect(isPicked('spam')).toBe(false);
    expect(isPicked('hatred')).toBe(true);
  });

  it('counts the note, says the count once typing pauses, and stops at 500', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockClear();
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-insult'));
    expect(screen.queryByText(/of 500/)).toBeNull();

    jest.useFakeTimers();
    writeNote('He does');
    writeNote('He does this');
    expect(screen.getByText('12 of 500')).toBeTruthy();
    expect(announce).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1500));
    expect(announce.mock.calls).toEqual([['12 of 500', { queue: true }]]);

    writeNote('👍'.repeat(500));
    expect(isOff('report-send')).toBe(false);
    writeNote('👍'.repeat(501));
    expect(screen.getByText('501 of 500')).toBeTruthy();
    expect(isOff('report-send')).toBe(true);
    announce.mockRestore();
  });

  it('thanks the person, and the comment leaves their screen', async () => {
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-insult'));
    await press('report-send');

    expect(await screen.findByText('Thank you')).toBeTruthy();
    expect(
      screen.getByText('Our team looks at reports within 24 hours. You no longer see this comment.')
    ).toBeTruthy();
    await press('report-done');

    await leaves(INSULT.text);
    expect(screen.queryByText('Thank you')).toBeNull();
    expect(screen.getByText(SAD.text)).toBeTruthy();
  });

  it('offers to block right after, and blocks', async () => {
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-insult'));
    await press('report-send');
    fireEvent.press(await screen.findByTestId('report-block'));

    expect(screen.getByText('Block Bruno?')).toBeTruthy();
    expect(mockCommentsServer.blocked).toEqual([]);
    await press('block-confirm');

    await waitFor(() => expect(mockCommentsServer.blocked).toHaveLength(1));
    await leaves(SAD.text);
  });

  const offline = () => {
    throw new Error('fetch failed: The Internet connection appears to be offline.');
  };
  it.each([
    [
      'too many reports',
      () => {
        mockCommentsServer.reportsLeft = 0;
        return () => {
          mockCommentsServer.reportsLeft = 1;
        };
      },
      'Not sent. Try again later.',
    ],
    [
      'no connection',
      () => {
        client.interceptors.request.use(offline);
        return () => client.interceptors.request.eject(offline);
      },
      'Not sent. Check your connection and try again.',
    ],
  ])('keeps the choice and the note after %s', async (_, fail, words) => {
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-insult'));
    writeNote('He does this every day.');
    const recover = fail();
    await press('report-send');

    expect(await screen.findByText(words)).toBeTruthy();
    expect(isPicked('insult')).toBe(true);
    expect(screen.getByTestId('report-note').props.value).toBe('He does this every day.');

    recover();
    await press('report-send');
    expect(await screen.findByText('Thank you')).toBeTruthy();
  });

  it('keeps the note in sight while it is written, and leaves the list alone otherwise', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => {});
    await startReport(INSULT);
    const keyboardShrinksSheet = () =>
      fireEvent(screen.getByTestId('report-reasons'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 200 } },
      });
    keyboardShrinksSheet();
    expect(toEnd).not.toHaveBeenCalled();

    fireEvent(screen.getByTestId('report-note'), 'focus');
    keyboardShrinksSheet();
    expect(toEnd).toHaveBeenCalled();
    toEnd.mockRestore();
  });

  it('says so when the comment was deleted in the meantime', async () => {
    await startReport(INSULT);
    server.use(
      http.post(`${SERVER}/comments/:id/reports`, () =>
        HttpResponse.json(
          { error: 'NOT_FOUND', message: 'There is no such comment' },
          { status: 404 }
        )
      )
    );
    mockCommentsServer.deleted.push(INSULT.id);
    fireEvent.press(screen.getByTestId('report-reason-spam'));
    await press('report-send');

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('This comment is no longer here.', {
        kind: 'info',
      })
    );
    await leaves(INSULT.text);
    expect(screen.queryByTestId('report-send')).toBeNull();
  });

  it('goes back to the options and forward again without losing what was chosen', async () => {
    await startReport(INSULT);
    fireEvent.press(screen.getByTestId('report-reason-hatred'));
    writeNote('Every day.');
    await press('plans-sheet-back');
    expect(screen.getByText('Bruno’s comment')).toBeTruthy();

    await press('comment-options-report');
    expect(isPicked('hatred')).toBe(true);
    expect(screen.getByTestId('report-note').props.value).toBe('Every day.');
  });
});

describe('worried about someone', () => {
  const report = async () => {
    await startReport(SAD);
    fireEvent.press(screen.getByTestId('report-reason-worried'));
    await press('report-send');
    await screen.findByTestId('comment-help-emergency');
  };

  it('shows where to find help, keeps the comment and does not offer to block', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await report();

    expect(screen.getByText('Thank you for telling us')).toBeTruthy();
    expect(screen.getByText(/reach out to Bruno now\.$/)).toBeTruthy();
    expect(screen.getByText(/^If Bruno is in immediate danger, call 911 or/)).toBeTruthy();
    expect(screen.getByText(/^988 also helps people who are worried/)).toBeTruthy();
    expect(screen.queryByTestId('report-block')).toBeNull();
    await press('comment-help-call');
    expect(openURL).toHaveBeenCalledWith('tel:988');
    openURL.mockRestore();

    await press('plans-sheet-close');
    expect(screen.getByText(SAD.text)).toBeTruthy();
  });

  it('only speaks of 988 where 988 answers', async () => {
    inRegion('en', 'GB');
    await report();

    expect(screen.queryByText(/988/)).toBeNull();
    expect(screen.getByText('VerseMate is not an emergency service.')).toBeTruthy();
  });
});

describe('reporting a person', () => {
  it.each([
    ['name', 'Their name'],
    ['picture', 'Their picture'],
    ['behavior', 'Their behavior'],
  ])('sends the reason %s and the note', async (reason, words) => {
    show(<PersonPage />);
    await press('go');
    expect(screen.getByText('Report Bruno')).toBeTruthy();
    fireEvent.press(screen.getByRole('radio', { name: words }));
    writeNote('Look at it.');
    await press('report-send');

    expect(
      await screen.findByText(
        'Our team looks at reports within 24 hours. Nothing changes on your screen until they decide.'
      )
    ).toBeTruthy();
    expect(mockCommentsServer.personReports).toEqual({
      bruno: { reason, note: 'Look at it.' },
    });
    expect(screen.getByTestId('report-block')).toBeTruthy();
  });
});

describe('blocking', () => {
  it('asks first, says what it does, and tells the page once it is done', async () => {
    await optionsOf(INSULT);
    await press('comment-options-block');

    expect(
      screen.getByText(
        'You won’t see each other’s comments any more, in any plan. Bruno won’t be told.'
      )
    ).toBeTruthy();
    expect(mockCommentsServer.blocked).toEqual([]);
    await press('block-confirm');

    await waitFor(() => expect(blocked).toHaveBeenCalledWith(bruno));
    await leaves(INSULT.text);
    expect(screen.queryByText('Block Bruno?')).toBeNull();
  });

  it('puts the person in the list of Settings', async () => {
    function BlockedCount() {
      const { people } = useBlockedPeople();
      return <Text>{`${people?.length ?? 'no'} blocked`}</Text>;
    }
    show(
      <>
        <BlockedCount />
        <Conversation />
      </>
    );
    expect(await screen.findByText('0 blocked')).toBeTruthy();
    fireEvent.press(await screen.findByTestId(`comment-${INSULT.id}-options`));
    await press('comment-options-block');
    await press('block-confirm');

    expect(await screen.findByText('1 blocked')).toBeTruthy();
  });

  it('does nothing when it is cancelled', async () => {
    await optionsOf(INSULT);
    await press('comment-options-block');
    await press('block-cancel');

    expect(screen.queryByText('Block Bruno?')).toBeNull();
    expect(mockCommentsServer.blocked).toEqual([]);
    expect(blocked).not.toHaveBeenCalled();
  });

  it('says so when it did not work', async () => {
    server.use(
      http.put(`${SERVER}/people/:id/block`, () =>
        HttpResponse.json({ error: 'INTERNAL' }, { status: 500 })
      )
    );
    await optionsOf(INSULT);
    await press('comment-options-block');
    await press('block-confirm');

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('Bruno wasn’t blocked. Try again.', {
        kind: 'error',
        masked: true,
      })
    );
    expect(blocked).not.toHaveBeenCalled();
    expect(screen.getByText(INSULT.text)).toBeTruthy();
  });
});

describe('deleting a comment', () => {
  const askToDelete = async () => {
    await optionsOf(MINE);
    await press('comment-options-delete');
    expect(screen.getByText('Delete this comment?')).toBeTruthy();
    expect(mockCommentsServer.deleted).toEqual([]);
  };

  it('asks first, and then it is gone', async () => {
    await askToDelete();
    await press('comment-delete-confirm');

    await waitFor(() => expect(mockCommentsServer.deleted).toEqual([MINE.id]));
    await leaves(MINE.text);
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('takes one already deleted on another device as deleted', async () => {
    await askToDelete();
    mockCommentsServer.deleted.push(MINE.id);
    await press('comment-delete-confirm');

    await leaves(MINE.text);
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('says so when it did not work', async () => {
    await askToDelete();
    server.use(
      http.delete(`${SERVER}/comments/:id`, () =>
        HttpResponse.json({ error: 'INTERNAL' }, { status: 500 })
      )
    );
    await press('comment-delete-confirm');

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('The comment wasn’t deleted. Try again.', {
        kind: 'error',
      })
    );
    expect(screen.getByText(MINE.text)).toBeTruthy();
  });
});

describe('what a writer is told', () => {
  it.each([
    ['en', /report/i],
    ['pt', /den[uú]nc/i],
    ['es', /denunc|report/i],
    ['fr', /signal/i],
    ['de', /meld/i],
  ])('is never that someone reported them, in %s', async (language, word) => {
    await changeLanguage(language);
    show(
      <>
        <Text>{language}</Text>
        <CommentBlock comment={{ ...MINE, status: 'removed' }} own={own} onOptions={jest.fn()} />
        <CommentOptions
          comment={{ ...MINE, status: 'removed' }}
          onClose={jest.fn()}
          onChanged={jest.fn()}
          onBlocked={jest.fn()}
        />
      </>
    );

    expect(screen.getByTestId('comment-mine-rules')).toBeTruthy();
    expect(screen.queryByText(word)).toBeNull();
    expect(screen.queryByLabelText(word)).toBeNull();
  });
});

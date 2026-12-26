import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { getLocales } from 'expo-localization';
import { HttpResponse, http } from 'msw';
import { Linking, ScrollView } from 'react-native';
import { CommentBlock } from '@/components/comments/comment-block';
import { Composer } from '@/components/comments/composer';
import { HelpOfferProvider } from '@/contexts/HelpOfferContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useSendComment } from '@/hooks/comments';
import type { Comment } from '@/lib/comments/comment';
import { changeLanguage, initI18n } from '@/lib/i18n';
import { client } from '@/src/api/generated/client.gen';
import {
  mockCommentsServer,
  mockHelpOffered,
  mockRefused,
  mockStopped,
  mockTermsRequired,
  mockTooMany,
  resetMockComments,
} from '../../mocks/handlers/comments.handlers';
import { server } from '../../mocks/server';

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

const TALK = 'http://localhost:4000/talk';
const AUDIENCE = 'Everyone in this plan can read it, now and later.';
const WORDS = 'I read it out loud tonight.';

const sent: string[] = [];
let answers: (() => Response)[] = [];
let connected = true;

const published = () => HttpResponse.json({ waiting: false });
const waiting = () => HttpResponse.json({ waiting: true });

const agreedToCurrent = () => mockCommentsServer.agreedTo.includes(mockCommentsServer.termsVersion);

const send = async (text: string) => {
  if (!connected) throw new Error('fetch failed: The Internet connection appears to be offline.');
  const { data } = await client.post<{ 200: { waiting: boolean } }, unknown, true>({
    url: '/talk',
    body: { text },
    headers: { 'Content-Type': 'application/json' },
    throwOnError: true,
  });
  return data;
};

const ana = {
  id: 'ana',
  firstName: 'Ana',
  fullName: 'Ana Ribeiro',
  picture: null,
  hidden: false,
  you: true,
};

const own = (status: Comment['status']): Comment => ({
  id: 'c1',
  person: ana,
  text: 'The one from this morning.',
  sentAt: '2026-12-26T08:02:00Z',
  status,
});

const onChanged = jest.fn();

function Conversation({ comments = [] }: { comments?: Comment[] }) {
  const talk = useSendComment({ send, onChanged });
  return (
    <ScrollView>
      {comments.map((comment) => (
        <CommentBlock key={comment.id} comment={comment} own={talk.own} />
      ))}
      <Composer talk={talk} audience={AUDIENCE} />
    </ScrollView>
  );
}

const open = (comments?: Comment[]) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
    >
      <ThemeProvider>
        <HelpOfferProvider>
          <Conversation comments={comments} />
        </HelpOfferProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );

const box = () => screen.getByTestId('comment-box');
const write = (text: string) => fireEvent.changeText(box(), text);
const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};
const writeAndSend = async (text = WORDS) => {
  write(text);
  await press('comment-send');
};
const closeSheet = () => press('plans-sheet-close');
const sendIsOff = () => screen.getByTestId('comment-send').props.accessibilityState?.disabled;
const answersArrive = async () => {
  for (let turn = 0; turn < 20; turn++)
    await new Promise<void>((next) => {
      setImmediate(next);
    });
};
const minutesPass = async (minutes: number) => {
  for (let tenSeconds = 0; tenSeconds < minutes * 6; tenSeconds++) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
      await answersArrive();
    });
  }
};
const inRegion = (languageCode: string, regionCode: string | null) =>
  (getLocales as jest.Mock).mockReturnValue([{ languageCode, regionCode }]);

let openURL: jest.SpyInstance;

beforeAll(() => initI18n('en'));

beforeEach(async () => {
  resetMockComments();
  mockCommentsServer.agreedTo.push(1);
  sent.length = 0;
  answers = [];
  connected = true;
  onChanged.mockClear();
  inRegion('en', 'US');
  await changeLanguage('en');
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  server.use(
    http.post(TALK, async ({ request }) => {
      if (!agreedToCurrent()) return mockTermsRequired();
      sent.push(((await request.json()) as { text: string }).text);
      return (answers.shift() ?? published)();
    })
  );
});

afterEach(() => {
  jest.useRealTimers();
  openURL.mockRestore();
});

describe('the agreement before the first comment', () => {
  it.each([
    ['en', 'I’m 13 or older and I agree', 'Someone from our team may read one'],
    ['pt', 'Tenho 13 anos ou mais e concordo', 'Alguém da nossa equipe pode ler'],
    ['es', 'Tengo 13 años o más y acepto', 'Alguien de nuestro equipo puede leer'],
    ['fr', 'J’ai 13 ans ou plus et j’accepte', 'Une personne de notre équipe peut lire'],
    ['de', 'Ich bin mindestens 13 und stimme zu', 'Jemand aus unserem Team liest vielleicht'],
  ])('names OpenAI, the team and the age in %s', async (language, age, team) => {
    mockCommentsServer.agreedTo = [];
    await changeLanguage(language);
    open();
    await writeAndSend();

    expect(await screen.findByText(age)).toBeTruthy();
    expect(screen.getByText(new RegExp(`OpenAI.*${team}`))).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('sends the same text once the person agrees, and does not ask again', async () => {
    mockCommentsServer.agreedTo = [];
    open();
    await writeAndSend();
    await press('comment-agreement-agree');

    await waitFor(() => expect(sent).toEqual([WORDS]));
    await waitFor(() => expect(box().props.value).toBe(''));
    expect(screen.queryByTestId('comment-agreement')).toBeNull();

    await writeAndSend('And again today.');
    await waitFor(() => expect(sent).toEqual([WORDS, 'And again today.']));
    expect(mockCommentsServer.agreedTo).toEqual([1]);
  });

  it('sends nothing and keeps the text when the person closes it', async () => {
    mockCommentsServer.agreedTo = [];
    open();
    await writeAndSend();
    await closeSheet();

    expect(box().props.value).toBe(WORDS);
    expect(mockCommentsServer.agreedTo).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('asks again when the terms changed, and records the new version', async () => {
    mockCommentsServer.termsVersion = 2;
    open();
    await writeAndSend();

    expect(await screen.findByText('Before you comment')).toBeTruthy();
    await press('comment-agreement-agree');
    await waitFor(() => expect(sent).toEqual([WORDS]));
    expect(mockCommentsServer.agreedTo).toEqual([1, 2]);
  });

  it('stays open and says so when agreeing does not go through', async () => {
    mockCommentsServer.agreedTo = [];
    server.use(http.post('http://localhost:4000/comments/terms', () => HttpResponse.error()));
    open();
    await writeAndSend();
    await press('comment-agreement-agree');

    expect(
      await screen.findByText('That didn’t work. Check your connection and try again.')
    ).toBeTruthy();
    expect(sent).toEqual([]);
  });
});

describe('what the server answers', () => {
  it('empties the box when the comment is taken', async () => {
    open();
    await writeAndSend();

    await waitFor(() => expect(box().props.value).toBe(''));
    expect(onChanged).toHaveBeenCalled();
    expect(screen.getByText(AUDIENCE)).toBeTruthy();
  });

  it('explains a refusal, and sends again only once the text changed', async () => {
    answers = [mockRefused];
    open();
    await writeAndSend('You are all idiots.');

    expect(
      await screen.findByText('We can’t publish this comment because of our community rules.')
    ).toBeTruthy();
    expect(box().props.value).toBe('You are all idiots.');
    expect(sendIsOff()).toBe(true);

    await press('comment-refused-rules');
    expect(openURL).toHaveBeenCalledWith('https://versemate.org/terms');

    write('I see it differently.');
    expect(sendIsOff()).toBeFalsy();
    await press('comment-send');
    await waitFor(() => expect(sent).toEqual(['You are all idiots.', 'I see it differently.']));
    expect(screen.queryByTestId('comment-refused')).toBeNull();
  });

  it.each([
    ['too many', mockTooMany, /That’s a lot of comments in a few minutes/],
    [
      'a server that breaks',
      () => HttpResponse.json({}, { status: 500 }),
      'Not sent. Try again later.',
    ],
  ])('keeps the text after %s', async (_, answer, message) => {
    answers = [answer];
    open();
    await writeAndSend();

    expect(await screen.findByText(message)).toBeTruthy();
    expect(box().props.value).toBe(WORDS);
    expect(sendIsOff()).toBeFalsy();
  });

  it('keeps the text when there is no connection, and sends it once there is', async () => {
    connected = false;
    open();
    await writeAndSend();

    expect(await screen.findByText('Not sent. Check your connection and try again.')).toBeTruthy();
    expect(box().props.value).toBe(WORDS);

    connected = true;
    await press('comment-send');
    await waitFor(() => expect(sent).toEqual([WORDS]));
  });

  it('keeps the text of a stopped person to copy, with no way to send', async () => {
    answers = [mockStopped];
    open();
    await writeAndSend();

    expect(await screen.findByText('Commenting is turned off for your account.')).toBeTruthy();
    expect(screen.getByTestId('comment-box-kept')).toHaveTextContent(WORDS);
    expect(screen.getByTestId('comment-box-kept').props.selectable).toBe(true);
    expect(screen.queryByTestId('comment-send')).toBeNull();

    await press('comment-stopped-contact');
    expect(openURL).toHaveBeenCalledWith('mailto:info@versemate.org');
  });
});

describe('the length of a comment', () => {
  it('does not send only spaces, or 1,001 characters', () => {
    open();
    write('   ');
    expect(screen.getByText('Write something first.')).toBeTruthy();
    expect(sendIsOff()).toBe(true);

    write(` ${'🙏'.repeat(1001)} `);
    expect(screen.getByText('1,001 of 1,000 characters. Take out 1 to send it.')).toBeTruthy();
    expect(sendIsOff()).toBe(true);

    write('🙏'.repeat(1000));
    expect(sendIsOff()).toBeFalsy();
  });
});

describe('help for someone in danger', () => {
  const offerHelp = async () => {
    answers = [mockHelpOffered];
    open();
    await writeAndSend('I don’t want to be alive anymore');
  };

  it('offers 988 by call and by text in the United States, never the refusal', async () => {
    await offerHelp();

    expect(await screen.findByText('You’re not alone')).toBeTruthy();
    expect(screen.queryByText(/community rules/)).toBeNull();
    await press('comment-help-call');
    await press('comment-help-text');
    await press('comment-help-emergency');
    expect(openURL.mock.calls.map(([url]) => url)).toEqual(['tel:988', 'sms:988', 'tel:911']);
  });

  it('keeps the ways to get help beside the empty box after it is closed', async () => {
    await offerHelp();
    await screen.findByText('You’re not alone');
    await closeSheet();

    expect(screen.getByText('We didn’t post your comment.')).toBeTruthy();
    expect(box().props.value).toBe('');
    await press('comment-help-text-again');
    expect(openURL).toHaveBeenCalledWith('sms:988');
  });

  it('offers 188 in Brazil', async () => {
    inRegion('pt', 'BR');
    await changeLanguage('pt');
    await offerHelp();

    expect(await screen.findByText('Ligar para 188')).toBeTruthy();
    expect(screen.queryByTestId('comment-help-text')).toBeNull();
    await press('comment-help-emergency');
    expect(openURL).toHaveBeenCalledWith('tel:192');
  });

  it('offers the international directory in Germany, in German', async () => {
    inRegion('de', 'DE');
    await changeLanguage('de');
    await offerHelp();

    expect(await screen.findByText('Du bist nicht allein')).toBeTruthy();
    expect(screen.queryByText(/988/)).toBeNull();
    await press('comment-help-find');
    expect(openURL).toHaveBeenCalledWith('https://findahelpline.com');
  });

  it('gives no number it does not know', async () => {
    inRegion('en', 'KE');
    await offerHelp();

    expect(
      await screen.findByText('If you’re in immediate danger, call your local emergency number.')
    ).toBeTruthy();
    expect(screen.getByTestId('comment-help-find')).toBeTruthy();
  });
});

describe('an answer that came late', () => {
  it('shows help over whatever is open, and tells the server once it is closed', async () => {
    mockCommentsServer.lateHelp = ['c7'];
    open();

    expect(await screen.findByText('You’re not alone')).toBeTruthy();
    expect(mockCommentsServer.lateHelp).toEqual(['c7']);
    await closeSheet();
    await waitFor(() => expect(mockCommentsServer.lateHelp).toEqual([]));
    expect(screen.getByTestId('comment-helped')).toBeTruthy();
  });

  it('asks every minute while a comment waits, and not otherwise', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    let asked = 0;
    server.use(
      http.get('http://localhost:4000/comments/late-help', () => {
        asked += 1;
        return HttpResponse.json({ comments: asked > 2 ? ['c1'] : [] });
      })
    );
    answers = [waiting];
    open();
    await minutesPass(3);
    expect(asked).toBe(1);

    write(WORDS);
    fireEvent.press(screen.getByTestId('comment-send'));
    await minutesPass(2.5);
    expect(asked).toBe(3);
    expect(screen.getByText('You’re not alone')).toBeTruthy();
  });

  it('puts a refused comment back in the box without losing what is there', async () => {
    open([own('refused')]);
    expect(screen.getByText(/can’t be published.*Only you can see it/)).toBeTruthy();
    write('Something new.');
    await press('comment-c1-edit');

    expect(box().props.value).toBe('The one from this morning.\nSomething new.');
    await waitFor(() => expect(mockCommentsServer.deleted).toEqual(['c1']));
  });

  it('discards a refused comment', async () => {
    open([own('refused')]);
    await press('comment-c1-discard');

    await waitFor(() => expect(mockCommentsServer.deleted).toEqual(['c1']));
    expect(box().props.value).toBe('');
    expect(onChanged).toHaveBeenCalled();
  });

  it('sends again a comment that was not sent, in place of the old one', async () => {
    open([own('notSent')]);
    write('Something new.');
    await press('comment-c1-send-again');

    await waitFor(() => expect(mockCommentsServer.deleted).toEqual(['c1']));
    expect(sent).toEqual(['The one from this morning.']);
    expect(box().props.value).toBe('Something new.');
  });

  it('keeps the old one when it could not be sent again', async () => {
    connected = false;
    open([own('notSent')]);
    await press('comment-c1-send-again');

    expect(await screen.findByText(/Check your connection/)).toBeTruthy();
    expect(mockCommentsServer.deleted).toEqual([]);
  });
});

describe('a comment in the conversation', () => {
  const bruno = { ...ana, id: 'bruno', firstName: 'Bruno', fullName: 'Bruno Lima', you: false };

  it('shows a web address as text', () => {
    open([{ ...own('published'), person: bruno, text: 'See https://example.com' }]);

    fireEvent.press(screen.getByText('See https://example.com'));
    expect(screen.queryByRole('link')).toBeNull();
    expect(openURL).not.toHaveBeenCalled();
  });

  it('shows no name or initials of a person the team hid, and shows them to themselves', () => {
    open([
      { ...own('published'), person: { ...bruno, hidden: true } },
      { ...own('published'), id: 'c2', person: { ...ana, hidden: true } },
    ]);

    expect(screen.getByText('VerseMate reader')).toBeTruthy();
    expect(screen.queryByText(/Bruno|BL/, { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('AR', { includeHiddenElements: true })).toBeTruthy();
  });

  it('says a comment was removed, with the rules and the address', async () => {
    open([own('removed')]);

    expect(screen.getByText(/Removed because of our community rules/)).toBeTruthy();
    await press('comment-c1-rules');
    await press('comment-c1-contact');
    expect(openURL.mock.calls.map(([url]) => url)).toEqual([
      'https://versemate.org/terms',
      'mailto:info@versemate.org',
    ]);
  });
});

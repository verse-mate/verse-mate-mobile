import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { getLocales } from 'expo-localization';
import { HttpResponse, http } from 'msw';
import { AccessibilityInfo, AppState, Keyboard, Linking, ScrollView } from 'react-native';
import { CommentBlock } from '@/components/comments/comment-block';
import { Composer } from '@/components/comments/composer';
import { HelpOfferProvider } from '@/contexts/HelpOfferContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useSendComment } from '@/hooks/comments';
import type { useDrawerMotion } from '@/hooks/use-drawer-motion';
import { type Comment, commentTime } from '@/lib/comments/comment';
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
let mockSheetsMove = false;
type Motion = typeof useDrawerMotion;
const mockAtOnce = (mounted: boolean, onClose: () => void, onClosing?: () => void) => ({
  mounted,
  backdropStyle: {},
  sheetStyle: {},
  panHandlers: {},
  dismiss: () => {
    onClosing?.();
    onClose();
  },
});
jest.mock('@/hooks/use-drawer-motion', () => ({
  useDrawerMotion: (...given: Parameters<Motion>) => {
    const { useDrawerMotion: moving } = jest.requireActual('@/hooks/use-drawer-motion');
    return (mockSheetsMove ? moving : mockAtOnce)(...given);
  },
}));
jest.mock('@/components/ui/BlurredBackdrop', () => ({ BlurredBackdrop: () => null }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ana' } }) }));

const mockShowToast = jest.fn();
jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));

const TALK = 'http://localhost:4000/talk';
const COMMENTS = 'http://localhost:4000/comments';
const HOUR = 60 * 60 * 1000;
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
const pressTwice = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
    fireEvent.press(screen.getByTestId(testID));
  });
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
const settle = () => act(answersArrive);
const slow = (path: string, method: 'post' | 'delete', answer: () => Response) => {
  let release = () => {};
  const released = new Promise<void>((done) => {
    release = done;
  });
  let asked = 0;
  server.use(
    http[method](path, async () => {
      asked += 1;
      await released;
      return answer();
    })
  );
  return { release: () => release(), asked: () => asked };
};
const broken = () => HttpResponse.json({ error: 'INTERNAL' }, { status: 500 });
const countLateHelp = (comments: () => string[] = () => []) => {
  const count = { asked: 0 };
  server.use(
    http.get(`${COMMENTS}/late-help`, () => {
      count.asked += 1;
      return HttpResponse.json({ comments: comments() });
    })
  );
  return count;
};
const minutesPass = async (minutes: number) => {
  for (let tenSeconds = 0; tenSeconds < minutes * 6; tenSeconds++) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
      await answersArrive();
    });
  }
};
const listenToAnnouncements = () =>
  jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockClear();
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
  onChanged.mockReset();
  mockShowToast.mockClear();
  await AsyncStorage.clear();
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
    server.use(http.post(`${COMMENTS}/terms`, () => HttpResponse.error()));
    open();
    await writeAndSend();
    await press('comment-agreement-agree');

    expect(
      await screen.findByText('That didn’t work. Check your connection and try again.')
    ).toBeTruthy();
    expect(sent).toEqual([]);
  });
});

describe('an agreement closed while its answer is on the way', () => {
  beforeEach(() => {
    mockCommentsServer.agreedTo = [];
  });

  it('sends nothing and keeps the text', async () => {
    const terms = slow(`${COMMENTS}/terms`, 'post', () => {
      mockCommentsServer.agreedTo.push(1);
      return HttpResponse.json({ success: true });
    });
    open();
    await writeAndSend();
    await press('comment-agreement-agree');
    await closeSheet();
    terms.release();
    await settle();

    expect(sent).toEqual([]);
    expect(box().props.value).toBe(WORDS);
    await press('comment-send');
    await waitFor(() => expect(sent).toEqual([WORDS]));
  });

  it.each([
    ['fails', broken],
    ['asks for a newer version', mockTermsRequired],
  ])('stays closed when the answer %s', async (_, answer) => {
    const terms = slow(`${COMMENTS}/terms`, 'post', answer);
    open();
    await writeAndSend();
    await press('comment-agreement-agree');
    await closeSheet();
    terms.release();
    await settle();

    expect(screen.queryByTestId('comment-agreement')).toBeNull();
    expect(box().props.value).toBe(WORDS);
  });

  it('can be agreed to in the next one, whose answer is its own', async () => {
    const first = slow(`${COMMENTS}/terms`, 'post', () => HttpResponse.json({ success: true }));
    open();
    await writeAndSend();
    await press('comment-agreement-agree');
    await waitFor(() => expect(first.asked()).toBe(1));
    await closeSheet();
    await press('comment-send');
    await screen.findByTestId('comment-agreement');

    first.release();
    await settle();
    expect(screen.getByTestId('comment-agreement')).toBeTruthy();
    expect(sent).toEqual([]);

    server.use(
      http.post(`${COMMENTS}/terms`, () => {
        mockCommentsServer.agreedTo.push(1);
        return HttpResponse.json({ success: true });
      })
    );
    await press('comment-agreement-agree');
    await waitFor(() => expect(sent).toEqual([WORDS]));
  });

  it('can be agreed to in the next one while the first is still on the way', async () => {
    const terms = slow(`${COMMENTS}/terms`, 'post', () => HttpResponse.json({ success: true }));
    open();
    await writeAndSend();
    await press('comment-agreement-agree');
    await closeSheet();
    await press('comment-send');
    await screen.findByTestId('comment-agreement');
    await press('comment-agreement-agree');

    await waitFor(() => expect(terms.asked()).toBe(2));
    terms.release();
    await settle();
  });
});

describe('an agreement on its way out of the screen', () => {
  beforeEach(() => {
    mockSheetsMove = true;
    mockCommentsServer.agreedTo = [];
  });
  afterEach(() => {
    mockSheetsMove = false;
  });
  const isShown = () => screen.queryByTestId('comment-agreement') !== null;
  const isGone = () => waitFor(() => expect(isShown()).toBe(false));

  it('sends nothing when its answer arrives', async () => {
    const terms = slow(`${COMMENTS}/terms`, 'post', () => {
      mockCommentsServer.agreedTo.push(1);
      return HttpResponse.json({ success: true });
    });
    open();
    await writeAndSend();
    await press('comment-agreement-agree');
    await waitFor(() => expect(terms.asked()).toBe(1));
    await closeSheet();
    terms.release();
    await settle();

    expect(isShown()).toBe(true);
    await isGone();
    await settle();
    expect(sent).toEqual([]);
    expect(box().props.value).toBe(WORDS);
  });

  it('takes no agreement any more', async () => {
    open();
    await writeAndSend();
    await closeSheet();
    await press('comment-agreement-agree');
    await isGone();
    await settle();

    expect(mockCommentsServer.agreedTo).toEqual([]);
    expect(sent).toEqual([]);
  });
});

describe('a second tap', () => {
  it('on Send sends one comment', async () => {
    open();
    write(WORDS);
    await pressTwice('comment-send');
    await settle();

    expect(sent).toEqual([WORDS]);
  });

  it('on the agreement sends one comment', async () => {
    mockCommentsServer.agreedTo = [];
    open();
    await writeAndSend();
    await pressTwice('comment-agreement-agree');
    await settle();

    expect(mockCommentsServer.agreedTo).toEqual([1]);
    expect(sent).toEqual([WORDS]);
  });

  it('on Send Again sends one, for as long as the old comment is still there', async () => {
    const erasing = slow(`${COMMENTS}/:id`, 'delete', () => HttpResponse.json({ success: true }));
    open([own('notSent')]);
    await pressTwice('comment-c1-send-again');
    await waitFor(() => expect(erasing.asked()).toBe(1));
    await press('comment-c1-send-again');
    erasing.release();
    await settle();

    expect(sent).toEqual(['The one from this morning.']);
    expect(erasing.asked()).toBe(1);
  });

  const conversationTakesLong = () => {
    let readAgain = () => {};
    onChanged.mockReturnValue(
      new Promise<void>((done) => {
        readAgain = done;
      })
    );
    return () => act(async () => readAgain());
  };

  it('on Send Again is off until the conversation comes without the old comment', async () => {
    const conversationArrives = conversationTakesLong();
    const isOff = () =>
      screen.getByTestId('comment-c1-send-again').props.accessibilityState?.disabled;
    open([own('notSent')]);
    await press('comment-c1-send-again');
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(isOff()).toBe(true);

    await conversationArrives();
    expect(isOff()).toBeFalsy();
  });

  it('on Send Again works at once when the old comment was kept', async () => {
    const conversationArrives = conversationTakesLong();
    answers = [mockTooMany];
    open([own('notSent')]);
    await press('comment-c1-send-again');
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await settle();
    await press('comment-c1-send-again');

    await waitFor(() => expect(sent).toHaveLength(2));
    await conversationArrives();
  });

  it('is a second comment once the first was taken, before the conversation arrives', async () => {
    const conversationArrives = conversationTakesLong();
    open();
    await writeAndSend();
    await waitFor(() => expect(box().props.value).toBe(''));
    await writeAndSend('And again today.');

    await waitFor(() => expect(sent).toEqual([WORDS, 'And again today.']));
    await conversationArrives();
  });

  it('on Send Again only takes away an old comment that could not be erased before', async () => {
    server.use(http.delete(`${COMMENTS}/:id`, broken, { once: true }));
    open([own('notSent')]);
    await press('comment-c1-send-again');
    await settle();
    await press('comment-c1-send-again');

    await waitFor(() => expect(mockCommentsServer.deleted).toEqual(['c1']));
    expect(sent).toEqual(['The one from this morning.']);
  });

  it('on Edit Comment leaves the box as it is when the text is already in it', async () => {
    open([own('refused')]);
    write('Again: The one from this morning.');
    await press('comment-c1-edit');

    expect(box().props.value).toBe('Again: The one from this morning.');
    await waitFor(() => expect(mockCommentsServer.deleted).toEqual(['c1']));
  });

  it('on Edit Comment puts the text in the box once', async () => {
    const erasing = slow(`${COMMENTS}/:id`, 'delete', () => HttpResponse.json({ success: true }));
    open([own('refused')]);
    await pressTwice('comment-c1-edit');
    await press('comment-c1-edit');
    erasing.release();
    await settle();

    expect(box().props.value).toBe('The one from this morning.');
    expect(erasing.asked()).toBe(1);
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

  it.each([
    ['taken', published, 'Comment sent'],
    ['kept to be checked', waiting, 'Being checked. Only you can see it.'],
  ])('is said to who does not see the screen when it is %s', async (_, answer, words) => {
    const said = listenToAnnouncements();
    answers = [answer];
    open();
    await writeAndSend();

    await waitFor(() =>
      expect(said.mock.calls.map(([message]) => message)).toEqual(['Checking your comment', words])
    );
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

  it('is said once the typing pauses, not at every letter past the limit', () => {
    jest.useFakeTimers();
    const said = listenToAnnouncements();
    open();
    for (const over of [1, 2, 3]) {
      write('a'.repeat(1000 + over));
      act(() => jest.advanceTimersByTime(200));
    }
    expect(said).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(1500));
    expect(said.mock.calls.map(([words]) => words)).toEqual([
      '1,003 of 1,000 characters. Take out 3 to send it.',
    ]);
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

  it('is not shown as a window that an iPhone refuses to open over another', async () => {
    await offerHelp();
    const inside: unknown[] = [];
    for (let part = (await screen.findByTestId('comment-help')).parent; part; part = part.parent) {
      inside.push(part.type);
    }

    expect(inside).toContain('RNSFullWindowOverlay');
    expect(inside).not.toContain('Modal');
  });

  it('says the number in the message when this device cannot call it', async () => {
    openURL.mockRejectedValue(new Error('No app can open it'));
    await offerHelp();
    await screen.findByText('You’re not alone');

    await press('comment-help-call');
    expect(
      await screen.findByText('This device can’t do that. Use a phone to reach 988.')
    ).toBeTruthy();
    await press('comment-help-emergency');
    expect(
      await screen.findByText('This device can’t do that. Use a phone to reach 911.')
    ).toBeTruthy();
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('puts the keyboard away, which an iPhone would leave over it', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockClear();
    await offerHelp();
    await screen.findByText('You’re not alone');

    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('says the number beside the box too when this device cannot call it', async () => {
    openURL.mockRejectedValue(new Error('No app can open it'));
    await offerHelp();
    await screen.findByText('You’re not alone');
    await closeSheet();
    await press('comment-help-call-again');

    expect(
      await screen.findByText('This device can’t do that. Use a phone to reach 988.')
    ).toBeTruthy();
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

  it.each([
    ['GB', 'tel:999'],
    ['AU', 'tel:000'],
    ['NZ', 'tel:111'],
    ['PT', 'tel:112'],
    ['MX', 'tel:911'],
  ])('calls the emergency number of %s', async (region, url) => {
    inRegion('en', region);
    await offerHelp();
    await screen.findByTestId('comment-help-find');
    await press('comment-help-emergency');
    expect(openURL).toHaveBeenCalledWith(url);
  });

  it.each(['PR', 'GU', 'VI', 'AS', 'MP'])('offers 988 and 911 in %s too', async (region) => {
    inRegion('en', region);
    await offerHelp();
    await screen.findByText('You’re not alone');
    await press('comment-help-call');
    await press('comment-help-emergency');
    expect(openURL.mock.calls.map(([url]) => url)).toEqual(['tel:988', 'tel:911']);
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
    const lateHelp = countLateHelp(() => (lateHelp.asked > 2 ? ['c1'] : []));
    answers = [waiting];
    open();
    await minutesPass(3);
    expect(lateHelp.asked).toBe(1);

    write(WORDS);
    fireEvent.press(screen.getByTestId('comment-send'));
    await minutesPass(2.5);
    expect(lateHelp.asked).toBe(3);
    expect(screen.getByText('You’re not alone')).toBeTruthy();
  });

  it('goes on asking after the app was closed, and stops once the wait is over', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    const lateHelp = countLateHelp();
    answers = [waiting];
    const before = open();
    write(WORDS);
    fireEvent.press(screen.getByTestId('comment-send'));
    await minutesPass(0.5);
    before.unmount();
    lateHelp.asked = 0;

    jest.setSystemTime(Date.now() + 25 * HOUR - 2.5 * 60_000);
    open();
    await minutesPass(1.5);
    expect(lateHelp.asked).toBe(2);

    await minutesPass(6);
    expect(lateHelp.asked).toBe(3);
  });

  it('asks when the person comes back, and does not open again what was closed', async () => {
    const watch = jest.spyOn(AppState, 'addEventListener').mockClear();
    server.use(http.post(`${COMMENTS}/late-help/:id/shown`, broken));
    const lateHelp = countLateHelp(() => (lateHelp.asked > 1 ? ['c7'] : []));
    open();
    await settle();
    const become = (state: 'active' | 'background') =>
      act(async () => {
        for (const [event, listener] of watch.mock.calls) {
          if (event === 'change') listener(state);
        }
        await answersArrive();
      });

    await become('background');
    expect(lateHelp.asked).toBe(1);
    await become('active');
    expect(lateHelp.asked).toBe(2);
    expect(await screen.findByText('You’re not alone')).toBeTruthy();

    await closeSheet();
    await become('active');
    expect(lateHelp.asked).toBe(3);
    expect(screen.queryByText('You’re not alone')).toBeNull();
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

  it.each(['edit', 'discard'])(
    'takes one already deleted on another device as gone on %s',
    async (action) => {
      mockCommentsServer.deleted.push('c1');
      open([own('refused')]);
      await press(`comment-c1-${action}`);

      await waitFor(() => expect(onChanged).toHaveBeenCalled());
      expect(mockShowToast).not.toHaveBeenCalled();
    }
  );

  it('says so when a comment could not be discarded', async () => {
    server.use(http.delete(`${COMMENTS}/:id`, broken));
    open([own('refused')]);
    await press('comment-c1-discard');

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('That didn’t work. Try again.', {
        kind: 'error',
      })
    );
  });

  it('puts one sent again and refused in the box, and takes the old one away', async () => {
    answers = [mockRefused];
    open([own('notSent')]);
    await press('comment-c1-send-again');

    expect(await screen.findByTestId('comment-refused')).toBeTruthy();
    expect(box().props.value).toBe('The one from this morning.');
    await waitFor(() => expect(mockCommentsServer.deleted).toEqual(['c1']));
  });

  it('offers help at once for one sent again, without waiting for the old one to go', async () => {
    const erasing = slow(`${COMMENTS}/:id`, 'delete', () => HttpResponse.json({ success: true }));
    answers = [mockHelpOffered];
    open([own('notSent')]);
    await press('comment-c1-send-again');

    expect(await screen.findByText('You’re not alone')).toBeTruthy();
    erasing.release();
    await settle();
  });

  it('keeps the old one of a person who was stopped', async () => {
    answers = [mockStopped];
    open([own('notSent')]);
    await press('comment-c1-send-again');

    expect(await screen.findByText('Commenting is turned off for your account.')).toBeTruthy();
    expect(mockCommentsServer.deleted).toEqual([]);
  });

  it('keeps the old one until the person agrees to the new terms', async () => {
    mockCommentsServer.agreedTo = [];
    open([own('notSent')]);
    await press('comment-c1-send-again');
    await screen.findByTestId('comment-agreement');
    expect(mockCommentsServer.deleted).toEqual([]);

    await press('comment-agreement-agree');
    await waitFor(() => expect(mockCommentsServer.deleted).toEqual(['c1']));
    expect(sent).toEqual(['The one from this morning.']);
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

describe('when a comment of this person changes', () => {
  it.each<[Comment['status'], RegExp]>([
    ['published', /^Comment sent$/],
    ['notSent', /^Not sent\./],
    ['refused', /can’t be published/],
  ])('says it when it becomes %s, and says nothing before', async (status, words) => {
    const said = listenToAnnouncements();
    const block = (now: Comment['status']) => (
      <ThemeProvider>
        <CommentBlock
          comment={own(now)}
          own={{
            busy: () => false,
            onSendAgain: jest.fn(),
            onEdit: jest.fn(),
            onDiscard: jest.fn(),
          }}
        />
      </ThemeProvider>
    );
    const talk = render(block('waiting'));
    expect(said).not.toHaveBeenCalled();

    talk.rerender(block(status));
    expect(said).toHaveBeenCalledTimes(1);
    expect(said.mock.calls[0][0]).toMatch(words);
  });
});

describe('the time of a comment', () => {
  const now = new Date(2027, 0, 7, 12, 0);
  const written = (year: number, month: number, day: number) =>
    commentTime(new Date(year, month, day, 8, 2).toISOString(), 'en', now).replace(/\s/g, ' ');

  it('is the hour today, with the date before today, and the year before this one', () => {
    expect(written(2027, 0, 7)).toBe('8:02 AM');
    expect(written(2027, 0, 6)).toBe('Jan 6, 8:02 AM');
    expect(written(2026, 11, 31)).toBe('Dec 31, 2026, 8:02 AM');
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

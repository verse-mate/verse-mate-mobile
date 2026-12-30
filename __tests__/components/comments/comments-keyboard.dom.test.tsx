import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CommentBlock } from '@/components/comments/comment-block';
import { Composer } from '@/components/comments/composer';
import { EmergencyLine } from '@/components/comments/help-sheet';
import { CommentOptions } from '@/components/comments/options-sheet';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useSendComment } from '@/hooks/comments';
import type { Comment } from '@/lib/comments/comment';
import { initI18n } from '@/lib/i18n';
import { drawerSpecs } from '@/theme/tokens';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', regionCode: 'US' }],
}));
jest.mock('@/components/ui/BlurredBackdrop', () => ({ BlurredBackdrop: () => null }));
jest.mock('@/components/ui/Icon', () => ({ Icon: () => null }));
jest.mock('@/contexts/HelpOfferContext', () => ({
  useHelpOffer: () => ({ offerHelp: jest.fn(), expectLateAnswer: jest.fn(), timesClosed: 0 }),
}));

jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: jest.fn() }) }));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

const COMMENT: Comment = {
  id: 'c1',
  person: {
    id: 'bruno',
    firstName: 'Bruno',
    fullName: 'Bruno Lima',
    picture: null,
    hidden: false,
    you: false,
  },
  text: 'Praying for you.',
  sentAt: '2026-12-26T08:02:00Z',
  status: 'published',
};
const own = { busy: () => false, onSendAgain: jest.fn(), onEdit: jest.fn(), onDiscard: jest.fn() };

let host: HTMLElement;
let root: Root;
let answer: object;

const find = (testID: string) =>
  document.querySelector(`[data-testid="${testID}"]`) as HTMLInputElement;
const draw = (screen: ReactNode) =>
  act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>{screen}</ThemeProvider>
      </QueryClientProvider>
    )
  );
const pause = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));

function Conversation() {
  const talk = useSendComment({ send: () => Promise.reject(answer), onChanged: () => {} });
  return <Composer talk={talk} audience="Everyone in this plan can read it." />;
}

const pressFocused = async (testID: string) => {
  await act(async () => {
    find(testID).focus();
    find(testID).click();
  });
  await pause(20);
};

async function writeAndSend() {
  await draw(<Conversation />);
  const box = find('comment-box');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      box,
      'I read it out loud tonight.'
    );
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    find('comment-send').focus();
    find('comment-send').click();
  });
}

beforeAll(() => initI18n('en'));

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('comments with a keyboard', () => {
  it('calls the emergency number from a real link', async () => {
    await draw(<EmergencyLine />);

    const number = find('comment-help-emergency');
    expect(number.tagName).toBe('A');
    expect(number.getAttribute('href')).toBe('tel:911');
  });

  it('opens the options of a person from a real button', async () => {
    await draw(<CommentBlock comment={COMMENT} own={own} onPerson={jest.fn()} />);

    expect(find('comment-c1-person').tagName).toBe('BUTTON');
    expect(find('comment-c1-person').tabIndex).toBe(0);
  });

  it('goes back to the box when the agreement is closed', async () => {
    answer = { error: 'TERMS_REQUIRED', details: { version: 1 } };
    await writeAndSend();
    expect(find('comment-agreement')).not.toBeNull();

    await act(async () => find('plans-sheet-close').click());
    await pause(drawerSpecs.motion.closeMs + 100);

    expect(find('comment-agreement')).toBeNull();
    expect(document.activeElement).toBe(find('comment-box'));
  });

  it('is in the box after a refusal, ready to change the text', async () => {
    answer = { error: 'COMMENT_REFUSED' };
    await writeAndSend();

    expect(find('comment-refused')).not.toBeNull();
    expect(document.activeElement).toBe(find('comment-box'));
  });

  it('is on the message when commenting was turned off and the box is gone', async () => {
    answer = { error: 'COMMENTING_STOPPED' };
    await writeAndSend();
    await pause(50);

    expect(find('comment-box')).toBeNull();
    expect(document.activeElement?.getAttribute('role')).toBe('alert');
    expect(document.activeElement?.textContent).toContain('Commenting is turned off');
  });

  describe('on the options of a comment', () => {
    function Talk() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <CommentBlock comment={COMMENT} own={own} onOptions={() => setOpen(true)} />
          {open ? (
            <CommentOptions
              comment={COMMENT}
              onClose={() => setOpen(false)}
              onChanged={jest.fn()}
              onBlocked={jest.fn()}
            />
          ) : null}
        </>
      );
    }
    const heading = () => document.activeElement?.closest('h1,h2,[role="heading"]')?.textContent;
    const startOptions = async () => {
      await draw(<Talk />);
      await pressFocused('comment-c1-options');
      await pause(50);
    };

    it('follows the sheet from one step to the next and back', async () => {
      await startOptions();
      expect(heading()).toBe('Bruno’s comment');

      await pressFocused('comment-options-report');
      await pause(50);
      expect(heading()).toBe('Report comment');

      await pressFocused('plans-sheet-back');
      await pause(50);
      expect(heading()).toBe('Bruno’s comment');
    });

    it('goes to the question before blocking, and back to the comment when cancelled', async () => {
      await startOptions();
      await pressFocused('comment-options-block');
      await pause(50);
      expect(heading()).toBe('Block Bruno?');

      await pressFocused('block-cancel');
      await pause(400);
      expect(document.activeElement).toBe(find('comment-c1-options'));
    });
  });
});

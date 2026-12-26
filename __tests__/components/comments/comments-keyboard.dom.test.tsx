import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CommentBlock } from '@/components/comments/comment-block';
import { Composer } from '@/components/comments/composer';
import { EmergencyLine } from '@/components/comments/help-sheet';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useSendComment } from '@/hooks/comments';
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
  useHelpOffer: () => ({ offerHelp: jest.fn(), setWaiting: jest.fn(), timesClosed: 0 }),
}));

jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: jest.fn() }) }));

let host: HTMLElement;
let root: Root;
let answer: object;

const find = (testID: string) =>
  document.querySelector(`[data-testid="${testID}"]`) as HTMLInputElement;
const draw = (screen: ReactNode) =>
  act(async () => root.render(<ThemeProvider>{screen}</ThemeProvider>));
const pause = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));

function Conversation() {
  const talk = useSendComment({ send: () => Promise.reject(answer), onChanged: () => {} });
  return <Composer talk={talk} audience="Everyone in this plan can read it." />;
}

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
    await draw(
      <CommentBlock
        comment={{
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
        }}
        own={{ busy: false, onSendAgain: jest.fn(), onEdit: jest.fn(), onDiscard: jest.fn() }}
        onPerson={jest.fn()}
      />
    );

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
});

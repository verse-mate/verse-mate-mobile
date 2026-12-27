import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import BlockedPeopleScreen from '@/app/blocked-people';
import CoachScreen from '@/app/coach';
import { BlockDialog } from '@/components/comments/block-dialog';
import { CommentBlock } from '@/components/comments/comment-block';
import { Composer } from '@/components/comments/composer';
import { HelpSheet } from '@/components/comments/help-sheet';
import { HiddenNameNote } from '@/components/comments/hidden-name-note';
import { CommentOptions } from '@/components/comments/options-sheet';
import { Sheet } from '@/components/reading-plans/ui';
import { Toast } from '@/components/ui/Toast';
import { ThemeProvider } from '@/contexts/ThemeContext';
import type { SendComment } from '@/hooks/comments';
import { watchRecorder } from '@/lib/analytics/recording';
import type { Comment } from '@/lib/comments/comment';
import { initI18n } from '@/lib/i18n';
import {
  mockBruno,
  mockCommentsServer,
  resetMockComments,
} from '../../mocks/handlers/comments.handlers';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: jest.fn(),
  Stack: { Screen: () => null },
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
jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
jest.mock('@/lib/auth/token-storage', () => ({ getAccessToken: async () => 'app-session' }));

const recorder = {
  isSessionReplayActive: async () => true,
  onFeatureFlags: () => () => {},
  startSessionRecording: jest.fn(async () => {}),
  stopSessionRecording: jest.fn(async () => {}),
};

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
const nothing = () => {};
const own = { busy: () => false, onSendAgain: nothing, onEdit: nothing, onDiscard: nothing };
const talk = {
  box: { current: null },
  draft: 'I read it out loud tonight.',
  problem: null,
  answer: null,
  agreement: null,
} as unknown as SendComment;

const show = (screenful: ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
    >
      <ThemeProvider>{screenful}</ThemeProvider>
    </QueryClientProvider>
  );

let forget: () => void;

beforeAll(async () => {
  process.env.EXPO_PUBLIC_WEB_URL ??= 'https://app.versemate.org';
  await initI18n('en');
});

beforeEach(() => {
  resetMockComments();
  mockCommentsServer.blocked = [mockBruno];
  recorder.stopSessionRecording.mockClear();
  forget = watchRecorder(recorder);
});

afterEach(() => forget());

it.each<[string, ReactElement, RegExp | string]>([
  ['a comment', <CommentBlock key="1" comment={COMMENT} own={own} />, COMMENT.text],
  ['what is being written', <Composer key="2" talk={talk} audience="All read it" />, 'All read it'],
  [
    'the options of a comment',
    <CommentOptions
      key="3"
      comment={COMMENT}
      onClose={nothing}
      onChanged={nothing}
      onBlocked={nothing}
    />,
    COMMENT.text,
  ],
  [
    'the question before blocking a person',
    <BlockDialog key="4" person={COMMENT.person} onClose={nothing} onBlocked={nothing} />,
    'Block Bruno?',
  ],
  ['the offer of help', <HelpSheet key="5" onClose={nothing} />, 'You’re not alone'],
  ['the note to a person whose name is hidden', <HiddenNameNote key="6" />, /VerseMate reader/],
  ['the people someone blocked', <BlockedPeopleScreen key="7" />, 'Bruno Lima'],
  [
    'a message with a person’s name',
    <Toast key="8" visible masked message="Bruno is no longer in this plan" />,
    'Bruno is no longer in this plan',
  ],
])('stops the recording while %s is shown', async (_, screenful, words) => {
  show(screenful);
  expect(await screen.findByText(words)).toBeTruthy();

  expect(recorder.stopSessionRecording).toHaveBeenCalled();
});

it('stops the recording while the coaching portal is shown', async () => {
  show(<CoachScreen />);
  expect(await screen.findByTestId('coach-portal')).toBeTruthy();

  expect(recorder.stopSessionRecording).toHaveBeenCalled();
});

it('leaves the recording alone on a sheet with nobody’s words', async () => {
  show(
    <Sheet title="Plan options" onClose={nothing}>
      {null}
    </Sheet>
  );
  await act(async () => {});

  expect(screen.getByText('Plan options')).toBeTruthy();
  expect(recorder.stopSessionRecording).not.toHaveBeenCalled();
});

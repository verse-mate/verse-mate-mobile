import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import BlockedPeopleScreen from '@/app/blocked-people';
import CoachScreen from '@/app/coach';
import InvitationScreen from '@/app/join/[code]';
import { BlockDialog } from '@/components/comments/block-dialog';
import { CommentBlock } from '@/components/comments/comment-block';
import { Composer } from '@/components/comments/composer';
import { HelpSheet } from '@/components/comments/help-sheet';
import { HiddenNameNote } from '@/components/comments/hidden-name-note';
import { CommentOptions } from '@/components/comments/options-sheet';
import { CommentsChoiceDialog } from '@/components/plan-groups/comments-choice';
import { FinishedToo, NobodyYet, PeopleRow } from '@/components/plan-groups/people';
import { PeopleSheet } from '@/components/plan-groups/people-sheet';
import { PeopleSteps } from '@/components/plan-groups/people-steps';
import { ReadTogether } from '@/components/plan-groups/read-together';
import { PeopleSection } from '@/components/plan-groups/settings-sections';
import { TalkDoor } from '@/components/plan-groups/talk-door';
import { Sheet } from '@/components/reading-plans/ui';
import { Toast } from '@/components/ui/Toast';
import { ThemeProvider } from '@/contexts/ThemeContext';
import type { SendComment } from '@/hooks/comments';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { watchRecorder } from '@/lib/analytics/recording';
import type { Comment } from '@/lib/comments/comment';
import { initI18n } from '@/lib/i18n';
import type { Member, PlanGroup } from '@/lib/plan-groups/group';
import {
  mockBruno,
  mockCommentsServer,
  resetMockComments,
} from '../../mocks/handlers/comments.handlers';
import {
  mockFriend,
  openMockGroup,
  resetMockPlanGroups,
} from '../../mocks/handlers/plan-groups.handlers';
import { resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';

let mockCode = '';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ code: mockCode }),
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
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'ana' }, isAuthenticated: true }),
}));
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
const ana: Member = {
  id: 'ana',
  firstName: 'Ana',
  fullName: 'Ana Lima',
  picture: null,
  hidden: false,
  you: true,
  host: true,
  finishedDays: [1],
};
const bruno: Member = { ...COMMENT.person, host: false, finishedDays: [1] };
const group: PlanGroup = {
  id: 'group-1',
  slug: 'gospels-in-30-days',
  startDate: '2026-12-08',
  people: [ana, bruno],
  inviteCode: null,
  comments: null,
};
const nothing = () => {};
const steps = {
  group,
  run: { subscriptionId: 'run-1', status: 'active' as const },
  onStep: nothing,
};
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
      <ThemeProvider>
        <PlanProgressProvider today={() => '2026-12-08'}>{screenful}</PlanProgressProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );

let forget: () => void;

beforeAll(async () => {
  process.env.EXPO_PUBLIC_WEB_URL ??= 'https://app.versemate.org';
  await initI18n('en');
});

beforeEach(() => {
  resetMockComments();
  resetMockReadingPlans();
  resetMockPlanGroups();
  mockCode = openMockGroup(group.slug, '2026-12-10', [mockFriend('Bruno')]).code;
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
  ['an invitation', <InvitationScreen key="9" />, /^Bruno invited you to read/],
  [
    'the people of a shared plan, on its day',
    <PeopleRow key="10" people={group.people} day={1} onPress={nothing} />,
    'Bruno',
  ],
  [
    'the host alone, on the day of a shared plan',
    <NobodyYet key="11" person={ana} day={1} />,
    'Nobody has joined yet.',
  ],
  ['who else finished a shared plan', <FinishedToo key="12" people={[bruno]} />, /Bruno/],
  [
    'the people of a shared plan, in its settings',
    <PeopleSection key="13" group={group} focused={undefined} onOpen={nothing} />,
    'Bruno Lima',
  ],
  [
    'the people a finished plan was read with',
    <ReadTogether
      key="14"
      group={group}
      failed={false}
      onRetry={nothing}
      onSeePeople={nothing}
      onSettings={nothing}
    />,
    /Bruno/,
  ],
  [
    'who wrote on a day of a shared plan',
    <TalkDoor
      key="15"
      question="What stood out to you?"
      count={1}
      comments={[COMMENT]}
      onPress={nothing}
    />,
    'What stood out to you?',
  ],
  [
    'the list of people, over the day',
    <PeopleSheet key="16" group={group} onClose={nothing} onBlocked={nothing} onRemove={nothing} />,
    'Bruno Lima',
  ],
  [
    'the question before removing a person',
    <PeopleSteps key="17" {...steps} step={{ kind: 'remove', person: bruno }} />,
    'Remove Bruno?',
  ],
  [
    'what a person who was blocked still reads',
    <PeopleSteps key="18" {...steps} step={{ kind: 'blocked', person: bruno }} />,
    'Bruno is blocked',
  ],
  [
    'the question about the comments left behind',
    <CommentsChoiceDialog
      key="19"
      icon="log-out-outline"
      words={{
        title: 'Leave?',
        message: 'Bruno becomes the host.',
        confirm: 'Leave',
        confirmDeleting: 'Leave and Delete',
      }}
      onConfirm={nothing}
      onClose={nothing}
    />,
    'Bruno becomes the host.',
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

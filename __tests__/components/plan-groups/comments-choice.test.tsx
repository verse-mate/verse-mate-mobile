import { fireEvent, render, screen } from '@testing-library/react-native';
import { CommentsChoiceDialog } from '@/components/plan-groups/comments-choice';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { initI18n } from '@/lib/i18n';
import { announce } from '@/utils/announce';

jest.mock('@/utils/announce', () => ({ announce: jest.fn() }));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default
);
jest.mock('@/components/ui/BlurredBackdrop', () => ({ BlurredBackdrop: () => null }));

const WORDS = {
  title: 'Leave this shared plan?',
  message: 'You keep the plan.',
  confirm: 'Leave',
  confirmDeleting: 'Delete and Leave',
  cancel: 'Cancel',
};
const CHOICE = 'Also delete my comments';
const STAY = 'If you don’t, they stay for the others';
const GO = 'They disappear for everyone, and can’t be brought back';

const show = (props: { onConfirm?: jest.Mock; onClose?: jest.Mock } = {}) =>
  render(
    <ThemeProvider>
      <CommentsChoiceDialog
        icon="log-out-outline"
        words={WORDS}
        onConfirm={props.onConfirm ?? jest.fn()}
        onClose={props.onClose ?? jest.fn()}
      />
    </ThemeProvider>
  );

beforeAll(async () => {
  await initI18n();
});
beforeEach(() => jest.clearAllMocks());

it('keeps the comments unless the reader says otherwise', () => {
  const onConfirm = jest.fn();
  show({ onConfirm });
  expect(screen.getByRole('checkbox', { name: `${CHOICE}, ${STAY}`, checked: false })).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Leave' }));
  expect(onConfirm).toHaveBeenCalledWith(false);
});

it('says what deleting them means, politely, and changes the button', () => {
  const onConfirm = jest.fn();
  show({ onConfirm });
  fireEvent.press(screen.getByRole('checkbox'));

  expect(screen.getByRole('checkbox', { name: `${CHOICE}, ${GO}`, checked: true })).toBeTruthy();
  expect(announce).toHaveBeenCalledWith(GO);
  expect(screen.queryByRole('button', { name: 'Leave' })).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'Delete and Leave' }));
  expect(onConfirm).toHaveBeenCalledWith(true);

  fireEvent.press(screen.getByRole('checkbox'));
  expect(announce).toHaveBeenLastCalledWith(STAY);
  expect(screen.getByRole('button', { name: 'Leave' })).toBeTruthy();
});

it('does nothing when it is closed', () => {
  const [onConfirm, onClose] = [jest.fn(), jest.fn()];
  show({ onConfirm, onClose });
  fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
});

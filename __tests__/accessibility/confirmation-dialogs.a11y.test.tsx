import { fireEvent, render, screen } from '@testing-library/react-native';
import { DeleteConfirmationModal } from '@/components/bible/DeleteConfirmationModal';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';

jest.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: new Proxy({}, { get: () => '#000000' }),
  }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

describe('confirmation dialogs announce their actions as buttons', () => {
  it('gives every ConfirmationModal action the button role and its text as the name', () => {
    const onShift = jest.fn();
    render(
      <ConfirmationModal
        visible
        title="Catch Me Up?"
        message="Your plan's dates move."
        buttons={[
          { text: 'Cancel', style: 'cancel', onPress: jest.fn() },
          { text: 'Shift dates', style: 'default', onPress: onShift },
        ]}
      />
    );

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Shift dates' }));
    expect(onShift).toHaveBeenCalledTimes(1);
  });

  it('gives the delete dialog actions the button role, and marks them disabled while deleting', () => {
    render(
      <DeleteConfirmationModal
        visible
        isDeleting
        title="Delete note?"
        message="This cannot be undone."
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'Cancel', disabled: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Deleting...', disabled: true })).toBeTruthy();
  });
});

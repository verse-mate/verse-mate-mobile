import { fireEvent, render, screen } from '@testing-library/react-native';
import { KeyboardAvoidingView } from 'react-native';
import { DeleteAccountPasswordModal } from '@/components/account/DeleteAccountPasswordModal';
import { ThemeProvider } from '@/contexts/ThemeContext';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const renderModal = (onConfirm = jest.fn(), isLoading = false) => {
  render(
    <ThemeProvider>
      <DeleteAccountPasswordModal
        visible
        onCancel={jest.fn()}
        onConfirm={onConfirm}
        isLoading={isLoading}
      />
    </ThemeProvider>
  );
  return onConfirm;
};

describe('Delete account password dialog with the keyboard open', () => {
  it('moves the dialog up out of the keyboard on both platforms', () => {
    renderModal();
    const avoider = screen.UNSAFE_getByType(KeyboardAvoidingView);
    expect(avoider.props.behavior).toBe('padding');
  });

  it('confirms from the keyboard once a password is typed', () => {
    const onConfirm = renderModal();
    fireEvent.changeText(screen.getByLabelText('Password input'), 'secret123');
    fireEvent(screen.getByLabelText('Password input'), 'submitEditing');
    expect(onConfirm).toHaveBeenCalledWith('secret123');
  });

  it('ignores the keyboard with only spaces typed', () => {
    const onConfirm = renderModal();
    fireEvent.changeText(screen.getByLabelText('Password input'), '   ');
    fireEvent(screen.getByLabelText('Password input'), 'submitEditing');
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

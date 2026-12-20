/**
 * AuthScreen: the dialog it becomes on a tablet-sized window, and what a tap outside the card does.
 */

import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Keyboard, Text, TextInput } from 'react-native';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { useTabletWindow } from '@/hooks/use-page-margin';

jest.mock('expo-router', () => ({
  router: {
    dismiss: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
}));

jest.mock('@/hooks/use-page-margin', () => ({
  useTabletWindow: jest.fn(),
  usePageMargin: () => 16,
}));

function renderScreen(props: { standalone?: boolean; dismissible?: boolean } = {}) {
  return render(
    <AuthScreen title="Welcome back" subtitle="Sign in" {...props}>
      <Text>The form</Text>
    </AuthScreen>
  );
}

describe('AuthScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useTabletWindow as jest.Mock).mockReturnValue(true);
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is a full page on a phone-sized window, with nothing to tap outside', () => {
    (useTabletWindow as jest.Mock).mockReturnValue(false);
    renderScreen();
    expect(screen.queryByTestId('auth-backdrop')).toBeNull();
  });

  it('stays a full page straight after onboarding, even on a tablet', () => {
    renderScreen({ standalone: true });
    expect(screen.queryByTestId('auth-backdrop')).toBeNull();
  });

  it('closes on a tap outside the card on a tablet-sized window', () => {
    renderScreen();
    fireEvent.press(screen.getByTestId('auth-backdrop'));
    expect(router.dismiss).toHaveBeenCalledTimes(1);
  });

  it('names the area outside the card for screen readers', () => {
    renderScreen();
    expect(screen.getByLabelText('Close')).toBe(screen.getByTestId('auth-backdrop'));
  });

  it('only puts the keyboard away when the tap comes while it is up', () => {
    const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss');
    (Keyboard.isVisible as jest.Mock).mockReturnValue(true);
    renderScreen();

    fireEvent.press(screen.getByTestId('auth-backdrop'));

    expect(dismissKeyboard).toHaveBeenCalledTimes(1);
    expect(router.dismiss).not.toHaveBeenCalled();
  });

  it('only leaves the field when one is being typed in without the on-screen keyboard', () => {
    const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss');
    (TextInput.State.currentlyFocusedInput as jest.Mock).mockReturnValue({});
    renderScreen();

    fireEvent.press(screen.getByTestId('auth-backdrop'));

    expect(dismissKeyboard).toHaveBeenCalledTimes(1);
    expect(router.dismiss).not.toHaveBeenCalled();
  });

  it('ignores the tap while the form is being sent', () => {
    const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss');
    renderScreen({ dismissible: false });

    fireEvent.press(screen.getByTestId('auth-backdrop'));

    expect(dismissKeyboard).not.toHaveBeenCalled();
    expect(router.dismiss).not.toHaveBeenCalled();
  });
});

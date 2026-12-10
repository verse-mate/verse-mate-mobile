import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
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

function hidesDescendants(props: ReactTestInstance['props']): boolean {
  return (
    props.accessible === true ||
    props.accessibilityElementsHidden === true ||
    props.importantForAccessibility === 'no-hide-descendants' ||
    props['aria-hidden'] === true
  );
}

function groupingAncestor(element: ReactTestInstance): ReactTestInstance | null {
  let node = element.parent;
  while (node) {
    if (typeof node.type === 'string' && hidesDescendants(node.props)) return node;
    node = node.parent;
  }
  return null;
}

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

  it('leaves each ConfirmationModal action reachable on its own, not inside one grouped element', () => {
    render(
      <ConfirmationModal
        visible
        title="Stop this plan?"
        message="Your progress will be lost."
        onClose={jest.fn()}
        buttons={[
          { text: 'Keep reading', style: 'cancel', onPress: jest.fn() },
          {
            text: 'Stop plan',
            style: 'destructive',
            onPress: jest.fn(),
            testID: 'plan-stop-confirm',
          },
        ]}
      />
    );

    expect(screen.getByRole('header', { name: 'Stop this plan?' })).toBeTruthy();
    expect(groupingAncestor(screen.getByRole('button', { name: 'Keep reading' }))).toBeNull();
    expect(groupingAncestor(screen.getByTestId('plan-stop-confirm'))).toBeNull();
  });

  it('leaves each delete dialog action reachable on its own, not inside one grouped element', () => {
    render(
      <DeleteConfirmationModal
        visible
        title="Delete note?"
        message="This cannot be undone."
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
      />
    );

    expect(screen.getByRole('header', { name: 'Delete note?' })).toBeTruthy();
    expect(groupingAncestor(screen.getByRole('button', { name: 'Cancel' }))).toBeNull();
    expect(groupingAncestor(screen.getByRole('button', { name: 'Delete' }))).toBeNull();
  });
});

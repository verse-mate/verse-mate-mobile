import { render, screen, waitFor } from '@testing-library/react-native';
import { ScrollView, Text } from 'react-native';
import { Sheet } from '@/components/reading-plans/ui';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe('reading plans sheet', () => {
  it('is dragged by its header only, so a list inside it keeps its scroll', async () => {
    render(
      <Sheet title="Missed days" onClose={jest.fn()}>
        <ScrollView testID="sheet-list">
          <Text>Day 1</Text>
        </ScrollView>
      </Sheet>
    );
    await waitFor(() => expect(screen.getByText('Missed days')).toBeTruthy());

    const sheet = screen.UNSAFE_root.findAll(
      (node) => node.props.accessibilityViewIsModal === true && typeof node.type === 'string'
    )[0];
    expect(sheet.props.onStartShouldSetResponder).toBeUndefined();
    expect(sheet.props.onMoveShouldSetResponder).toBeUndefined();

    const header = screen.UNSAFE_root.findAll(
      (node) =>
        typeof node.type === 'string' && typeof node.props.onMoveShouldSetResponder === 'function'
    );
    expect(header.length).toBeGreaterThan(0);
  });
});

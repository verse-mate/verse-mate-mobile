import { render, screen, waitFor, within } from '@testing-library/react-native';
import { ScrollView, Text } from 'react-native';
import { Sheet } from '@/components/reading-plans/ui';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe('reading plans sheet', () => {
  it('is dragged by its header only, so its content keeps its scroll', async () => {
    render(
      <Sheet title="Missed days" onClose={jest.fn()}>
        <Text>Day 1</Text>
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

  it('adds no second scroll around a list', async () => {
    render(
      <Sheet title="First day" onClose={jest.fn()} scrolls={false}>
        <ScrollView>
          <Text>Monday</Text>
        </ScrollView>
      </Sheet>
    );
    await waitFor(() => expect(screen.getByText('Monday')).toBeTruthy());

    expect(screen.UNSAFE_getAllByType(ScrollView)).toHaveLength(1);
  });

  it('scrolls its content under the header, with no bounce when it fits', async () => {
    render(
      <Sheet title="Plan options" onClose={jest.fn()}>
        <Text>Stop This Plan</Text>
      </Sheet>
    );
    await waitFor(() => expect(screen.getByText('Stop This Plan')).toBeTruthy());

    const scrollers = screen.UNSAFE_getAllByType(ScrollView);
    expect(scrollers).toHaveLength(1);
    expect(within(scrollers[0]).getByText('Stop This Plan')).toBeTruthy();
    expect(within(scrollers[0]).queryByText('Plan options')).toBeNull();
    expect(scrollers[0].props.alwaysBounceVertical).toBe(false);
    expect(scrollers[0].props.keyboardShouldPersistTaps).toBe('handled');
  });

  it('shows a long title whole', async () => {
    render(
      <Sheet title="Configurações do plano de leitura" onClose={jest.fn()}>
        <Text>Row</Text>
      </Sheet>
    );
    const title = await waitFor(() => screen.getByText('Configurações do plano de leitura'));

    expect(title.props.numberOfLines).toBeUndefined();
  });
});

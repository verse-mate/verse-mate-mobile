import { render, screen } from '@testing-library/react-native';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';

describe('DrawerWideButton', () => {
  it('wraps a label that does not fit instead of cutting it off ("Diesen Pla…" at the largest text)', () => {
    render(
      <DrawerWideButton icon="trash-outline" label="Diesen Plan stoppen" onPress={jest.fn()} />
    );
    expect(screen.getByText('Diesen Plan stoppen').props.numberOfLines).toBeUndefined();
  });
});

import { render, screen } from '@testing-library/react-native';
import { DrawerActionButton } from '@/components/ui/DrawerActionButton';

describe('DrawerActionButton', () => {
  it('shrinks its label to fit on one line instead of cutting it off ("Memor…" on the closed iPhone Duo)', () => {
    render(<DrawerActionButton icon="book-heart-outline" label="Memorize" onPress={jest.fn()} />);
    const label = screen.getByText('Memorize');
    expect(label.props.numberOfLines).toBe(1);
    expect(label.props.adjustsFontSizeToFit).toBe(true);
    expect(label.props.minimumFontScale).toBeGreaterThan(0);
  });
});

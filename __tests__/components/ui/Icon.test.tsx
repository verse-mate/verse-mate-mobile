import { render } from '@testing-library/react-native';
import { Path } from 'react-native-svg';
import { Icon } from '@/components/ui/Icon';
import { ThemeProvider } from '@/contexts/ThemeContext';

const shapes = (root: ReturnType<typeof render>) =>
  root.UNSAFE_getAllByType(Path).map((shape) => ({
    fill: shape.props.fill,
    stroke: shape.props.stroke,
  }));

describe('Icon switching between its solid and line forms', () => {
  it('clears the fill when a solid bookmark becomes a line bookmark again', () => {
    const root = render(
      <ThemeProvider>
        <Icon name="bookmark" color="#111111" />
      </ThemeProvider>
    );
    expect(shapes(root)).toEqual([{ fill: '#111111', stroke: '#111111' }]);

    root.rerender(
      <ThemeProvider>
        <Icon name="bookmark-outline" color="#111111" />
      </ThemeProvider>
    );
    expect(shapes(root)).toEqual([{ fill: 'none', stroke: '#111111' }]);
  });

  it('puts the knocked-out marks back in the line colour', () => {
    const root = render(
      <ThemeProvider>
        <Icon name="document-text" color="#111111" knockout="#ffffff" />
      </ThemeProvider>
    );
    const [page, ...marks] = shapes(root);
    expect(page).toEqual({ fill: '#111111', stroke: '#111111' });
    for (const mark of marks) {
      expect(mark).toEqual({ fill: 'none', stroke: '#ffffff' });
    }

    root.rerender(
      <ThemeProvider>
        <Icon name="document-text-outline" color="#111111" knockout="#ffffff" />
      </ThemeProvider>
    );
    for (const shape of shapes(root)) {
      expect(shape).toEqual({ fill: 'none', stroke: '#111111' });
    }
  });
});

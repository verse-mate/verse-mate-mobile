import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Tabs } from '@/components/reading-plans/ui';
import { FontSizeSelector } from '@/components/settings/FontSizeSelector';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { interaction } from '@/theme/tokens';

const boxOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe('what a finger can hit', () => {
  it("is at least 44 around a sheet's close button", () => {
    render(
      <ThemeProvider>
        <DrawerHeader title="Plan options" onClose={jest.fn()} closeTestID="close" />
      </ThemeProvider>
    );

    expect(boxOf('close').width).toBeGreaterThanOrEqual(interaction.minTapSize);
    expect(boxOf('close').height).toBeGreaterThanOrEqual(interaction.minTapSize);
  });

  it('is at least 44 tall on a plan tab', () => {
    render(
      <ThemeProvider>
        <Tabs
          items={[
            { key: 'mine', label: 'My Plans' },
            { key: 'find', label: 'Find Plans' },
          ]}
          active="mine"
          onChange={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(boxOf('plans-tab-find').height).toBeGreaterThanOrEqual(interaction.minTapSize);
  });

  it.each(['font-size-decrease', 'font-size-increase'])('is at least 44 on %s', (button) => {
    render(
      <ThemeProvider>
        <FontSizeSelector />
      </ThemeProvider>
    );

    expect(boxOf(button).width).toBeGreaterThanOrEqual(interaction.minTapSize);
    expect(boxOf(button).height).toBeGreaterThanOrEqual(interaction.minTapSize);
  });
});

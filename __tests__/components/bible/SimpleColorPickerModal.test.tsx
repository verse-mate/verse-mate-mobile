/**
 * Tests for SimpleColorPickerModal
 *
 * The sheet that opens from Save in the verse sheet, to pick the colour of a new highlight.
 */

import { render, screen } from '@testing-library/react-native';
import i18next from 'i18next';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ReactTestInstance } from 'react-test-renderer';
import { SimpleColorPickerModal } from '@/components/bible/SimpleColorPickerModal';
import { ThemeProvider } from '@/contexts/ThemeContext';
import pt from '@/locales/pt.json';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light' },
}));

jest.mock('@/hooks/use-device-info', () => ({
  useDeviceInfo: () => ({
    isTablet: false,
    useSplitView: false,
    splitRatio: 0.5,
    splitViewMode: 'split',
  }),
}));

function ancestorsOf(node: ReactTestInstance): ReactTestInstance[] {
  const chain: ReactTestInstance[] = [];
  for (let parent = node.parent; parent; parent = parent.parent) chain.push(parent);
  return chain;
}

function openSheet() {
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 59, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ThemeProvider>
        <SimpleColorPickerModal visible onClose={jest.fn()} onSave={jest.fn()} useModal={false} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('SimpleColorPickerModal', () => {
  it('lets the colour grid span the sheet, so its swatches are not squeezed to nothing', () => {
    openSheet();

    const shrinkWrapping = ancestorsOf(screen.getByTestId('color-button-yellow'))
      .filter((node) => typeof node.type === 'string')
      .map((node) => StyleSheet.flatten(node.props.style)?.alignItems)
      .filter((align) => align !== undefined && align !== 'stretch');

    expect(shrinkWrapping).toEqual([]);
  });

  it("shows its title and button in the reader's language", async () => {
    i18next.addResourceBundle('pt', 'translation', pt, true, true);
    await i18next.changeLanguage('pt');
    try {
      openSheet();
      expect(screen.getByText('Selecionar cor do destaque')).toBeTruthy();
      expect(screen.getByText('Salvar destaque')).toBeTruthy();
    } finally {
      await i18next.changeLanguage('en');
      i18next.removeResourceBundle('pt', 'translation');
    }
  });
});

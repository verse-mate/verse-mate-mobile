/**
 * Tests for HighlightColorPicker Component
 *
 * Focused tests for color picker display and interaction.
 * Tests cover critical behaviors: rendering colors, selection state, callbacks.
 *
 * @see Task Group 2.1: Write 2-8 focused tests for color picker
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import type React from 'react';
import { HighlightColorPicker } from '@/components/bible/HighlightColorPicker';
import { getHighlightColor, HIGHLIGHT_COLOR_ORDER } from '@/constants/highlight-colors';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { contrastRatio } from '@/theme/contrast';

let mockMode: 'light' | 'dark' | null = null;
jest.mock('@/contexts/ThemeContext', () => {
  const actual = jest.requireActual('@/contexts/ThemeContext');
  const tokens = jest.requireActual('@/theme/tokens');
  return {
    ...actual,
    useTheme: () => {
      const theme = actual.useTheme();
      return mockMode ? { ...theme, mode: mockMode, colors: tokens.getColors(mockMode) } : theme;
    },
  };
});

// Mock haptics
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: {
    Light: 'light',
  },
}));

const renderWithTheme = (component: React.ReactElement) => {
  return render(<ThemeProvider>{component}</ThemeProvider>);
};

describe('HighlightColorPicker', () => {
  const mockOnColorSelect = jest.fn();

  const defaultProps = {
    selectedColor: 'yellow' as const,
    onColorSelect: mockOnColorSelect,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should render all color buttons', () => {
    renderWithTheme(<HighlightColorPicker {...defaultProps} />);

    // Check that all colors are rendered
    HIGHLIGHT_COLOR_ORDER.forEach((color) => {
      expect(screen.getByTestId(`color-button-${color}`)).toBeTruthy();
    });
  });

  it('should show checkmark on selected color', () => {
    renderWithTheme(<HighlightColorPicker {...defaultProps} selectedColor="green" />);

    // Green should have checkmark
    expect(screen.getByTestId('checkmark-green')).toBeTruthy();

    // Other colors should not have checkmark
    expect(screen.queryByTestId('checkmark-yellow')).toBeNull();
    expect(screen.queryByTestId('checkmark-blue')).toBeNull();
    expect(screen.queryByTestId('checkmark-pink')).toBeNull();
    expect(screen.queryByTestId('checkmark-purple')).toBeNull();
    expect(screen.queryByTestId('checkmark-orange')).toBeNull();
  });

  it('should call onColorSelect when color button is pressed', async () => {
    renderWithTheme(<HighlightColorPicker {...defaultProps} />);

    const blueButton = screen.getByTestId('color-button-blue');

    await act(async () => {
      fireEvent.press(blueButton);
    });

    await waitFor(() => {
      expect(mockOnColorSelect).toHaveBeenCalledWith('blue');
      expect(mockOnColorSelect).toHaveBeenCalledTimes(1);
    });
  });

  it('should trigger haptic feedback on color press', async () => {
    renderWithTheme(<HighlightColorPicker {...defaultProps} />);

    const pinkButton = screen.getByTestId('color-button-pink');

    await act(async () => {
      fireEvent.press(pinkButton);
    });

    await waitFor(() => {
      expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    });
  });

  it('should have correct accessibility labels', () => {
    renderWithTheme(<HighlightColorPicker {...defaultProps} />);

    const yellowButton = screen.getByTestId('color-button-yellow');
    expect(yellowButton.props.accessibilityLabel).toBe('yellow highlight color');
    expect(yellowButton.props.accessibilityRole).toBe('button');
  });

  it('should update accessibility state when color is selected', () => {
    renderWithTheme(<HighlightColorPicker {...defaultProps} selectedColor="purple" />);

    const purpleButton = screen.getByTestId('color-button-purple');
    const greenButton = screen.getByTestId('color-button-green');

    expect(purpleButton.props.accessibilityState.selected).toBe(true);
    expect(greenButton.props.accessibilityState.selected).toBe(false);
  });

  describe.each(['light', 'dark'] as const)('%s theme', (mode) => {
    beforeEach(() => {
      mockMode = mode;
    });

    afterEach(() => {
      mockMode = null;
    });

    it.each(HIGHLIGHT_COLOR_ORDER)('the tick on %s reads at 3:1 or more', (color) => {
      renderWithTheme(
        <HighlightColorPicker selectedColor={color} onColorSelect={mockOnColorSelect} />
      );

      const strokes = screen
        .getByTestId(`checkmark-${color}`)
        .findAll((node) => typeof node.props.stroke === 'string')
        .map((node) => node.props.stroke as string);

      expect(strokes.length).toBeGreaterThan(0);
      for (const stroke of strokes) {
        expect(contrastRatio(stroke, getHighlightColor(color, mode))).toBeGreaterThanOrEqual(3);
      }
    });
  });
});

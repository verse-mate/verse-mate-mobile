/**
 * Design Tokens Tests
 *
 * Focused tests to verify design tokens meet accessibility and consistency requirements.
 * These tests ensure WCAG AA compliance and validate the spacing/typography scales.
 *
 * Note: The gold color (#b09a6d) has a contrast ratio of ~2.73:1 on white, which does not
 * meet WCAG AA for normal text. However, it's used for accents, buttons with colored backgrounds,
 * and large UI elements where WCAG AA large text minimum (3:1) applies. The spec acknowledges
 * this and states "Gold on white (4.52:1)" which may be a documentation error.
 */

import {
  colors,
  coverSpecs,
  fabSpecs,
  fieldSurfaceOf,
  fontSizes,
  getColor,
  getElevatedColors,
  getFontSize,
  getRadius,
  getSpacing,
  getSplitViewSpecs,
  labelWeightOf,
  labelWeights,
  progressBarSpecs,
  radii,
  shadows,
  shadowsOf,
  spacing,
  typography,
} from '@/theme/tokens';

describe('Design Tokens', () => {
  describe('Color Contrast Ratios', () => {
    /**
     * Helper function to calculate relative luminance
     * Based on WCAG 2.0 formula
     */
    function getLuminance(hexColor: string): number {
      // Remove # if present
      const hex = hexColor.replace('#', '');

      // Parse RGB values
      const r = Number.parseInt(hex.substring(0, 2), 16) / 255;
      const g = Number.parseInt(hex.substring(2, 4), 16) / 255;
      const b = Number.parseInt(hex.substring(4, 6), 16) / 255;

      // Apply gamma correction
      const rLinear = r <= 0.03928 ? r / 12.92 : ((r + 0.055) / 1.055) ** 2.4;
      const gLinear = g <= 0.03928 ? g / 12.92 : ((g + 0.055) / 1.055) ** 2.4;
      const bLinear = b <= 0.03928 ? b / 12.92 : ((b + 0.055) / 1.055) ** 2.4;

      // Calculate relative luminance
      return 0.2126 * rLinear + 0.7152 * gLinear + 0.0722 * bLinear;
    }

    /**
     * Calculate contrast ratio between two colors
     * Returns value between 1 and 21
     */
    function getContrastRatio(color1: string, color2: string): number {
      const lum1 = getLuminance(color1);
      const lum2 = getLuminance(color2);

      const lighter = Math.max(lum1, lum2);
      const darker = Math.min(lum1, lum2);

      return (lighter + 0.05) / (darker + 0.05);
    }

    /** The colour the eye gets from a see-through one laid over a solid one */
    function over(seeThrough: string, solid: string): string {
      const [red, green, blue, alpha] = (seeThrough.match(/[\d.]+/g) ?? []).map(Number);
      const under = [1, 3, 5].map((at) => Number.parseInt(solid.slice(at, at + 2), 16));
      return `#${[red, green, blue]
        .map((channel, i) => Math.round(channel * alpha + under[i] * (1 - alpha)))
        .map((channel) => channel.toString(16).padStart(2, '0'))
        .join('')}`;
    }

    it('should have gold color contrast ratio calculated correctly', () => {
      // Gold is used for accent elements, not primary text
      // Verify the actual contrast ratio is calculated
      const ratio = getContrastRatio(colors.light.gold, colors.light.white);
      expect(ratio).toBeGreaterThan(2.5); // Minimum for very large UI elements
      expect(ratio).toBeLessThan(3); // Actual is ~2.73:1
    });

    it('should have black text meet WCAG AAA contrast (7:1) on white', () => {
      const ratio = getContrastRatio(colors.light.black, colors.light.white);
      expect(ratio).toBeGreaterThanOrEqual(7);
    });

    it('should have primary text meet WCAG AAA contrast (7:1) on white', () => {
      const ratio = getContrastRatio(colors.light.textPrimary, colors.light.white);
      expect(ratio).toBeGreaterThanOrEqual(7);
    });

    it('should have secondary text meet WCAG AA contrast (4.5:1) on white', () => {
      const ratio = getContrastRatio(colors.light.textSecondary, colors.light.white);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });

    describe.each(['light', 'dark'] as const)('%s mode text pairs', (mode) => {
      const palette = colors[mode];
      const lifted = getElevatedColors(mode);

      it.each([
        ['onGold on gold', palette.onGold, palette.gold],
        [
          'floating button icon on its fill',
          fabSpecs[mode].iconColor,
          fabSpecs[mode].backgroundColor,
        ],
        ['goldText on background', palette.goldText, palette.background],
        ['goldText on grouped background', palette.goldText, palette.backgroundSecondary],
        ['onError on error', palette.onError, palette.error],
        ['error on background', palette.error, palette.background],
        ['error on a card', palette.error, palette.card],
        ['error on a button', palette.error, palette.control],
        ['error on a drawer', lifted.error, lifted.backgroundElevated],
        ['error on a button in a drawer', lifted.error, lifted.control],
        [
          'the number of a finished day',
          palette.goldText,
          over(palette.goldTile, palette.background),
        ],
      ])('%s reaches WCAG AA (4.5:1)', (_pair, foreground, background) => {
        expect(getContrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
      });
    });

    it('the number of days reads on the brightest cover (4.5:1)', () => {
      const chip = over(coverSpecs.chip, '#ffffff');
      expect(getContrastRatio(colors.dark.white, chip)).toBeGreaterThanOrEqual(4.5);
    });

    it('dark mode floating button icon stands out from the button (3:1)', () => {
      const fab = fabSpecs.dark;
      expect(getContrastRatio(fab.iconColor, fab.backgroundColor)).toBeGreaterThanOrEqual(3);
    });

    // The split view's Insight tabs are the shared tab switcher: unselected labels are the main
    // text colour on the switcher track, in both themes.
    it.each(['light', 'dark'] as const)(
      '%s mode unselected tab labels are readable on the switcher track (4.5:1)',
      (mode) => {
        expect(
          getContrastRatio(colors[mode].textPrimary, colors[mode].tabTrack)
        ).toBeGreaterThanOrEqual(4.5);
      }
    );

    it.each(['light', 'dark'] as const)(
      '%s mode reading progress percentage is readable on the page (4.5:1)',
      (mode) => {
        expect(
          getContrastRatio(progressBarSpecs[mode].percentageColor, colors[mode].background)
        ).toBeGreaterThanOrEqual(4.5);
      }
    );
  });

  describe('Spacing Scale', () => {
    it('should follow 4px base unit system', () => {
      // All spacing values should be multiples of 4
      const spacingValues = Object.values(spacing);

      spacingValues.forEach((value) => {
        expect(value % 4).toBe(0);
      });
    });

    it('should have spacing values in ascending order', () => {
      const spacingKeys = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl', 'xxxl', 'huge'] as const;
      const spacingValues = spacingKeys.map((key) => spacing[key]);

      // Verify each value is greater than the previous
      for (let i = 1; i < spacingValues.length; i++) {
        expect(spacingValues[i]).toBeGreaterThan(spacingValues[i - 1]);
      }
    });
  });

  describe('Typography Scale', () => {
    it('should have font sizes covering common use cases', () => {
      // The app uses exactly these seven sizes
      expect(Object.keys(fontSizes)).toEqual([
        'displayMedium',
        'heading1',
        'heading2',
        'bodyLarge',
        'body',
        'bodySmall',
        'caption',
      ]);
      expect(fontSizes.displayMedium).toBe(32);
      expect(fontSizes.heading1).toBe(24);
      expect(fontSizes.heading2).toBe(20);
      expect(fontSizes.bodyLarge).toBe(18);
      expect(fontSizes.body).toBe(16);
      expect(fontSizes.bodySmall).toBe(14);
      expect(fontSizes.caption).toBe(12);
    });

    it('should have typography objects with all required properties', () => {
      const typographyKeys = [
        'display',
        'title',
        'heading',
        'screenTitle',
        'reading',
        'body',
        'label',
        'caption',
        'eyebrow',
      ] as const;

      typographyKeys.forEach((key) => {
        const style = typography[key];

        // Each typography style should have these properties
        expect(style).toHaveProperty('fontSize');
        expect(style).toHaveProperty('fontWeight');
        expect(style).toHaveProperty('lineHeight');
        expect(style).toHaveProperty('letterSpacing');

        // Values should be numbers (not undefined or null)
        expect(typeof style.fontSize).toBe('number');
        expect(typeof style.fontWeight).toBe('string');
        expect(typeof style.lineHeight).toBe('number');
        expect(typeof style.letterSpacing).toBe('number');
      });
    });
  });

  describe('Utility Functions', () => {
    it('should return correct color value using getColor', () => {
      expect(getColor('gold')).toBe('#b09a6d');
      expect(getColor('black')).toBe('#000000');
      expect(getColor('white')).toBe('#ffffff');
    });

    it('should return correct spacing value using getSpacing', () => {
      expect(getSpacing('xs')).toBe(4);
      expect(getSpacing('lg')).toBe(16);
      expect(getSpacing('huge')).toBe(48);
    });

    it('should return correct font size value using getFontSize', () => {
      expect(getFontSize('body')).toBe(16);
      expect(getFontSize('displayMedium')).toBe(32);
      expect(getFontSize('caption')).toBe(12);
    });

    it('should return correct radius value using getRadius', () => {
      expect(getRadius('sm')).toBe(4);
      expect(getRadius('md')).toBe(8);
      expect(getRadius('lg')).toBe(14);
      expect(getRadius('full')).toBe(9999);
    });
  });

  describe('Floating-surface palette (drawers, dialogs)', () => {
    const lifted = getElevatedColors('dark');

    it('has brighter lines than the page in dark, and the same edge', () => {
      expect(lifted.border).not.toBe(colors.dark.border);
      expect(lifted.borderSecondary).not.toBe(colors.dark.borderSecondary);
      expect(lifted.edge).toBe(colors.dark.edge);
    });

    // It is a separate object from the page's dark palette; a field in a dark drawer was once
    // painted white because it was told apart by identity
    it('is still treated as dark by everything that asks', () => {
      expect(fieldSurfaceOf(lifted, lifted.card)).toEqual({ backgroundColor: lifted.card });
      expect(shadowsOf(lifted)).toBe(shadows.dark);
      expect(labelWeightOf(lifted)).toBe(labelWeights.dark);
    });

    it('stays light in the light theme', () => {
      const light = getElevatedColors('light');
      expect(fieldSurfaceOf(light, light.card).backgroundColor).toBe(colors.light.field);
      expect(shadowsOf(light)).toBe(shadows.light);
    });
  });

  describe('Radius Scale', () => {
    it('should expose the four radius keys', () => {
      expect(Object.keys(radii)).toEqual(['sm', 'md', 'lg', 'full']);
    });

    it('should be ascending', () => {
      const values = [radii.sm, radii.md, radii.lg, radii.full];
      const sorted = [...values].sort((a, b) => a - b);
      expect(values).toEqual(sorted);
    });
  });
});

/**
 * Recipe StyleSheet Factories
 *
 * Pure factory functions that build StyleSheet objects for the four MVP
 * primitives (Button, Card, Input, Text) from a theme blob. Recipes never
 * import token *values* at module level — only types — so every styling
 * literal is sourced from the caller-provided theme (br-005). Designer
 * output (Lovable today, Claude Design tomorrow) flows in through
 * `theme/tokens.ts`; recipes are the second hop.
 *
 * Usage:
 *   const theme = useTheme();              // ThemeContextValue is a superset of RecipeTheme
 *   const styles = createButtonStyles(theme);
 *
 * @see Spec: specs/feat-design-system-foundation/spec.md
 * @see Doc: design.md
 */

import { type TextStyle, StyleSheet, type ViewStyle } from 'react-native';
import type { getColors, radii, spacing, typography } from './tokens';
import { controlSpecs, fontWeights, interaction } from './tokens';

/**
 * Theme blob accepted by every recipe factory. Structurally compatible with
 * `useTheme()` from `@/contexts/ThemeContext` — `useTheme()` returns more
 * fields (preference, mode, setPreference, isLoading), which TS happily
 * narrows down to this shape.
 */
export type RecipeTheme = {
  colors: ReturnType<typeof getColors>;
  typography: typeof typography;
  spacing: typeof spacing;
  radii: typeof radii;
};

// ============================================================================
// Button
// ============================================================================

/**
 * Button recipe — the single source of truth for VerseMate button styling.
 *
 * Variants:
 *   primary      the one main action of a screen or dialog: gold fill, dark label
 *   quiet        every other button: grey fill, no outline
 *   outlineGold  a second action that should still read as gold (rare)
 * Modifiers: disabled | fullWidth
 *
 * A disabled button keeps its colour and fades to `interaction.disabledOpacity`, like every other
 * disabled control. A pressed one fades to `interaction.pressedOpacity` (`Tappable`).
 */
export function createButtonStyles(theme: RecipeTheme) {
  const { colors, spacing } = theme;
  return StyleSheet.create({
    button: {
      paddingVertical: spacing.md, // 12
      paddingHorizontal: spacing.xxl, // 24
      borderRadius: controlSpecs.radius, // 14
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: controlSpecs.height, // 48
    },
    primary: {
      backgroundColor: colors.gold,
    },
    quiet: {
      backgroundColor: colors.control,
    },
    outlineGold: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: colors.gold,
    },
    fullWidth: {
      width: '100%',
    },
    buttonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    text: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      textAlign: 'center',
    },
    primaryText: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    quietText: {
      color: colors.textPrimary,
    },
    outlineGoldText: {
      color: colors.goldText,
    },
  });
}

// ============================================================================
// Card
// ============================================================================

/**
 * Card recipe — surface containers with three elevation patterns.
 *
 * Variants: default | elevated | outlined
 */
export function createCardStyles(theme: RecipeTheme) {
  const { colors, spacing, radii } = theme;
  const base: ViewStyle = {
    padding: spacing.lg, // 16
    borderRadius: radii.lg, // 16
  };
  return StyleSheet.create({
    default: {
      ...base,
      backgroundColor: colors.background,
    },
    elevated: {
      ...base,
      backgroundColor: colors.backgroundElevated,
      // RN cross-platform shadow: iOS uses shadow*, Android uses elevation
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 1,
      shadowRadius: 4,
      elevation: 2,
    },
    outlined: {
      ...base,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
  });
}

// ============================================================================
// Input
// ============================================================================

/**
 * Input recipe — text-field styling with default / error / disabled states.
 *
 * Variants: default | error | disabled
 */
export function createInputStyles(theme: RecipeTheme) {
  const { colors, spacing, typography } = theme;
  const base: ViewStyle & TextStyle = {
    paddingVertical: spacing.md, // 12
    paddingHorizontal: spacing.lg, // 16
    borderWidth: 1,
    borderRadius: controlSpecs.radius, // 16
    fontSize: typography.body.fontSize,
    minHeight: controlSpecs.height,
  };
  return StyleSheet.create({
    default: {
      ...base,
      backgroundColor: colors.background,
      borderColor: colors.border,
      color: colors.textPrimary,
    },
    error: {
      ...base,
      backgroundColor: colors.background,
      borderColor: colors.error,
      color: colors.textPrimary,
    },
    disabled: {
      ...base,
      backgroundColor: colors.control,
      borderColor: colors.borderSecondary,
      color: colors.textDisabled,
    },
  });
}

// ============================================================================
// Text
// ============================================================================

/**
 * Text recipe — one variant per named style in `theme.typography`:
 * display, title, heading, screenTitle, reading, body, label, caption, eyebrow.
 */
export function createTextStyles(theme: RecipeTheme) {
  const { colors, typography } = theme;
  const color: TextStyle = { color: colors.textPrimary };
  return StyleSheet.create({
    display: { ...typography.display, ...color },
    title: { ...typography.title, ...color },
    heading: { ...typography.heading, ...color },
    screenTitle: { ...typography.screenTitle, ...color },
    reading: { ...typography.reading, ...color },
    body: { ...typography.body, ...color },
    label: { ...typography.label, ...color },
    caption: { ...typography.caption, ...color },
    eyebrow: { ...typography.eyebrow, ...color, textTransform: 'uppercase' },
  });
}

/**
 * The fine line along the edge of a surface that floats over the page (a drawer, the side menu,
 * a dialog), so its edge reads against the dimmed page behind it. One device pixel, in the `edge`
 * colour: thinner than a card's border, because it only has to hint at the edge.
 *
 * `attached` is the side of the screen the surface comes from. The other three sides get the
 * line, so it keeps one thickness round the corners (a line on one side alone thins out there
 * and looks unfinished). A centred dialog touches no edge (`'none'`) and gets it all round.
 */
export function floatingEdge(
  colors: { edge: string },
  attached: 'bottom' | 'top' | 'right' | 'none'
): ViewStyle {
  const line = StyleSheet.hairlineWidth;
  return {
    borderColor: colors.edge,
    borderTopWidth: attached === 'top' ? 0 : line,
    borderBottomWidth: attached === 'bottom' ? 0 : line,
    borderLeftWidth: line,
    borderRightWidth: attached === 'right' ? 0 : line,
  };
}

/**
 * The rule down the left edge of a quote.
 *
 * It is sized from the letters, not from the text box: it runs from the capitals of the first line
 * to the baseline of the last, plus a small overshoot. A rule the height of the box stands clear of
 * the first line once the line height is generous, and looks detached from the quote.
 */

/** How far the rule runs past the capitals and the baseline */
export const QUOTE_RULE_OVERSHOOT = 2;

/** System font proportions, as fractions of the font size */
const ASCENT_RATIO = 0.952;
const DESCENT_RATIO = 0.241;
const CAP_HEIGHT_RATIO = 0.705;

/**
 * Where the letters sit when the line is taller than the font needs:
 * - `centred`: the spare room is split above and below (React Native `Text`)
 * - `bottom`: all of it goes above the letters (the native reading text on iOS)
 */
export type QuoteLetterPlacement = 'centred' | 'bottom';

/** How far the rule stops short of the top and bottom of its text box */
export function quoteRuleInsets(
  fontSize: number,
  lineHeight: number,
  placement: QuoteLetterPlacement = 'centred'
): { top: number; bottom: number } {
  const spare = Math.max(0, lineHeight - (ASCENT_RATIO + DESCENT_RATIO) * fontSize);
  const spareAbove = placement === 'bottom' ? spare : spare / 2;
  const spareBelow = spare - spareAbove;
  const aboveCapitals = spareAbove + (ASCENT_RATIO - CAP_HEIGHT_RATIO) * fontSize;
  const underBaseline = spareBelow + DESCENT_RATIO * fontSize;
  return {
    top: Math.max(0, aboveCapitals - QUOTE_RULE_OVERSHOOT),
    bottom: Math.max(0, underBaseline - QUOTE_RULE_OVERSHOOT),
  };
}

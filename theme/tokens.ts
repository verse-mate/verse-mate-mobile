/**
 * VerseMate Design Tokens
 *
 * Single source of truth for visual values across iOS, Android, and web.
 * Pure values + types — no React imports. Component code consumes these via
 * `useTheme()` (see `contexts/ThemeContext.tsx`) and the recipes module
 * (`theme/recipes.ts`). Designer output (currently Lovable in
 * `verse-mate-web/`) is mechanically diffed against this file by
 * `scripts/extract-design-tokens.ts` — the script never writes here.
 *
 * Accessibility: every color carries its WCAG contrast ratio in the JSDoc
 * (against #ffffff for light, #1b1b1b/#121212 for dark).
 *
 * @see Spec: specs/feat-design-system-foundation/spec.md
 * @see Companion doc: design.md (semantic intent)
 */

// ============================================================================
// Theme Types
// ============================================================================

/**
 * Theme mode type for light and dark modes
 */
export type ThemeMode = 'light' | 'dark';

// ============================================================================
// Color System
// ============================================================================

/**
 * Color palette for the Bible reading interface
 *
 * Contrast ratios are calculated against white (#ffffff) and black (#000000)
 * to ensure WCAG AA compliance (minimum 4.5:1 for normal text, 3:1 for large text)
 */
export const colors = {
  light: {
    // Brand/Accent Colors
    /** Gold as a fill (selected tab, main button, progress, ticks). Its label is `onGold`, dark ink in both themes. Too pale for text or thin lines on white: those use `goldText` */
    gold: '#b09a6d',
    /** Gold as text, small icons and thin lines on a light surface: 5.6:1 on white, 5.1:1 on a card */
    goldText: '#7A6639',
    /** A see-through wash of gold behind text that should stand out (chapter theme, a chosen row). Stronger than the dark theme's: on white a 12% wash is barely there */
    goldTint: 'rgba(176,154,109,0.2)',
    onGold: '#121212',
    onError: '#ffffff',

    // Neutrals
    /** Pure black for header background and primary text - Contrast ratio: 21:1 on white (WCAG AAA) */
    black: '#000000',
    /** Pure white for content background - Contrast ratio: 21:1 on black (WCAG AAA) */
    white: '#ffffff',

    // Figma-specific colors
    /** Book background - warm cream from Figma design */
    bookBackground: '#f6f3ec',

    // Semantic Colors
    /** Success green: 5.1:1 on white */
    success: '#2E7D32',
    error: '#c62828',
    /** Warning orange - Contrast ratio: 3.05:1 on white (WCAG AA for large text) */
    warning: '#ff9800',
    /** Info blue - Contrast ratio: 4.99:1 on white (WCAG AA) */
    info: '#2196f3',

    // Overlay Colors
    /** Behind a drawer or dialog */
    backdrop: 'rgba(0, 0, 0, 0.4)',
    /** Shadow color - 15% opacity black */
    shadow: 'rgba(0, 0, 0, 0.15)',

    // Semantic Aliases for Components
    /** The page. One colour for every page, as in the dark theme */
    background: '#ffffff',
    /** The side menu's panel: white, like every drawer, with soft grey rows */
    backgroundSecondary: '#FFFFFF',
    /** Background of a page of cards (Settings, Notes, Reading Plans): the page colour; the cards are one step grey */
    backgroundPage: '#ffffff',
    /** Surfaces that float above a page (drawers, dialogs, popovers, the plan bar): white, like the page. The dimmed, blurred page behind sets them apart. What sits on them is one soft grey: see `getElevatedColors` */
    backgroundElevated: '#FFFFFF',
    /** A row of the side menu: the soft grey of a card, on the white panel */
    menuRow: '#F5F5F5',
    /** A toast: white, lifted by its shadow and a hairline */
    toast: '#FFFFFF',
    /** A switch that is off: a step darker than a button, so it still reads on a grey card */
    switchTrack: '#DCDCDC',
    /** A text field inside a dialog: the soft grey of every fill on a white surface */
    dialogField: '#F5F5F5',
    /** Anything you type into or pick from (text fields, search, selects): white with a stroke, so it reads as ready to use. A grey fill looked switched off. See `fieldSurfaceOf` */
    field: '#FFFFFF',
    /** The stroke of a field: a step stronger than a hairline, so the field holds its shape on white */
    fieldBorder: '#DCDCDC',
    /** A card, box or field that sits on a page: one step grey on the white page, the mirror of the dark theme */
    card: '#F5F5F5',
    /** A box inside reading content (Study, Jesus pages): the card colour, like every box on a page */
    contentBox: '#F5F5F5',
    /** A content box on a drawer (Analysis, definitions): the soft grey of a card */
    backgroundTint: '#F5F5F5',
    /** Fill of buttons, chips, number tiles, and of tab tracks and search pills inside a drawer */
    control: '#E9E9E9',
    /** A search pill on a page: the same fill as the tab track it sits under */
    searchField: '#F5F5F5',
    /** Track of a row of tabs on a page */
    tabTrack: '#F5F5F5',
    /** Words of Jesus (red-letter text) */
    redLetter: '#C1121F',
    /** Text selection */
    selection: '#3390FF40',
    /** The outline of a text field or search field while it is being typed in, and its cursor */
    focus: '#806b42',
    /** Underline under words that open the lexicon: gold at 55% so it reads thinner */
    lexiconUnderline: 'rgba(176,154,109,0.55)',
    /** The same underline when the word belongs to a highlighted theme: a brighter gold */
    lexiconUnderlineStrong: 'rgba(199,176,116,0.75)',
    /** Primary text color */
    textPrimary: '#1a1a1a',
    /** Reading pages: titles and headings, and running text. On light both are the primary text colour. */
    textHeading: '#1a1a1a',
    textBody: '#1a1a1a',
    /** Secondary text: 8.9:1 on white. Dark text on white looks thinner than white on dark, so the light greys sit a step darker than a straight mirror of the dark theme */
    textSecondary: '#4A4A4A',
    /** Tertiary text: 5.7:1 on white, 5.3:1 on a card */
    textTertiary: '#666666',
    /** Disabled text color */
    textDisabled: '#B8B8B8',
    /** Hairline inside a card or drawer */
    border: '#E0E0E0',
    /** The edge line and the handle of a floating surface (drawer, menu, dialog). See `floatingEdge` */
    edge: '#E0E0E0',
    /**
     * Hairline on a page, and the outline of a card. Dark enough to show at a hairline's width on
     * white: a paler line left a page of rows reading as one white sheet
     */
    borderSecondary: '#DCDCDC',
  },
  dark: {
    // Brand/Accent Colors (adjusted for dark backgrounds)
    /** Primary gold color - Matches Figma design - Contrast ratio: 4.52:1 on #1b1b1b (WCAG AA compliant) */
    gold: '#b09a6d',
    goldText: '#b09a6d',
    /** A see-through wash of gold behind text that should stand out (chapter theme, a chosen row) */
    goldTint: 'rgba(176,154,109,0.12)',
    onGold: '#121212',
    onError: '#121212',

    // Neutrals (Material Design 3 dark theme)
    /** Pure white for icons on dark backgrounds */
    black: '#000000',
    /** Pure black for very dark elements */
    white: '#ffffff',


    // Semantic Colors (adjusted for dark backgrounds)
    /** Success green - Contrast ratio: 4.8:1 on #121212 (WCAG AA) */
    success: '#66BB6A',
    /** Error red - Contrast ratio: 4.7:1 on #121212 (WCAG AA) */
    error: '#F26B68',
    /** Warning orange - Contrast ratio: 5.1:1 on #121212 (WCAG AA) */
    warning: '#FFA726',
    /** Info blue - Contrast ratio: 5.5:1 on #121212 (WCAG AA) */
    info: '#42A5F5',

    // Overlay Colors
    /** Modal backdrop - 70% opacity black (darker for dark mode) */
    backdrop: 'rgba(0, 0, 0, 0.7)',
    /** Shadow color - 40% opacity black (more opaque for dark mode) */
    shadow: 'rgba(0, 0, 0, 0.4)',

    // Semantic Aliases for Components (Material Design 3 elevation system)
    /** Background color for main content - Base elevation */
    background: '#121212',
    /** Background color for secondary containers (like drawers) */
    backgroundSecondary: '#1A1A1A',
    /**
     * Background of a page of cards (Settings, Notes, Reading Plans). In the dark theme every
     * page has the main background; only things on top of a page (cards, the menu, drawers) are lighter
     */
    backgroundPage: '#121212',
    /**
     * Background color for surfaces that float above a page (menu, drawers, dialogs, popovers):
     * the lightest surface, so they read as above everything on the page
     */
    backgroundElevated: '#222222',
    /** A row of the side menu: one step lighter than its panel */
    menuRow: '#222222',
    /** A toast: the floating surface colour */
    toast: '#222222',
    /** A switch that is off: the button grey */
    switchTrack: '#2D2D2D',
    /** A text field inside a dialog: set into the dialog, darker than it */
    dialogField: '#121212',
    /** Fields on the dark theme keep the fill of the surface they sit on: see `fieldSurfaceOf` */
    field: '#1C1C1C',
    fieldBorder: '#2D2D2D',
    /**
     * A card, box or field that sits on a page. One step above the page (#121212) and one below
     * the floating surfaces, so there are three clear levels: page, on the page, above the page
     */
    card: '#1C1C1C',
    /** A box inside reading content (Study, Jesus pages): the card colour, like every box on a page */
    contentBox: '#1C1C1C',
    /** A content box on a card or drawer (Analysis, definitions): slightly darker than the surface */
    backgroundTint: '#1E1E1E',
    /** Fill of buttons, chips and tab-switcher tracks: one step lighter than a card */
    control: '#2D2D2D',
    /**
     * A search pill on a page: the tab track's fill, not a button's. It is something you type
     * into, like a text field, and it sits right under the tab track, so the two pills match
     */
    searchField: '#1C1C1C',
    /**
     * Track of a switcher that sits on the page itself (content tabs, the header Bible / Insight
     * toggle), and the small pills on a page (reference pills, tags, number circles, filter
     * chips): quieter than a control, the card grey. Inside a card or drawer they use `control`.
     */
    tabTrack: '#1C1C1C',
    /** Words of Jesus (red-letter text) */
    redLetter: '#FF6B6B',
    /** Text selection */
    selection: '#3390FF40',
    /** The outline of a text field or search field while it is being typed in, and its cursor */
    focus: '#b09a6d',
    /** Underline under words that open the lexicon: gold at 55% so it reads thinner */
    lexiconUnderline: 'rgba(176,154,109,0.55)',
    /** The same underline when the word belongs to a highlighted theme: a brighter gold */
    lexiconUnderlineStrong: 'rgba(199,176,116,0.75)',
    /** Primary text color - 87% white */
    textPrimary: '#E8E8E8',
    /**
     * Reading pages, three levels of text: titles, section headings and bold words are the brightest
     * (`textHeading`), running text is one step softer (`textBody`) so the headings stand out and long
     * reading glares less, and quoted verses stay on `textSecondary`. Buttons, rows and labels keep
     * `textPrimary`.
     */
    textHeading: '#F5F5F5',
    textBody: '#D9D9D9',
    /** Secondary text color - 60% white */
    textSecondary: '#B8B8B8',
    /** Tertiary text color - 38% white */
    textTertiary: '#909090',
    /** Disabled text color */
    textDisabled: '#606060',
    /** Border color: lines and edges. A tenth brighter than #3A3A3A, so hairlines hold on dark */
    border: '#404040',
    /** Secondary border color for buttons/cards and quieter hairlines. A tenth brighter than #2D2D2D */
    borderSecondary: '#323232',
    /** The edge line and the handle of a floating surface (drawer, menu, dialog). See `floatingEdge` */
    edge: '#404040',
  },
} as const;

// ============================================================================
// Typography System
// ============================================================================

/**
 * Text sizes: the only seven sizes the app uses.
 * Screens never type a size as a raw number; they take one of these, or a
 * whole named style from `typography` below.
 */
export const fontSizes = {
  /** Display - 32px: chapter title in the reader, onboarding headline */
  displayMedium: 32,
  /** Title - 24px: screen and section titles, big numbers */
  heading1: 24,
  /** Heading - 20px: headings inside a screen or drawer */
  heading2: 20,
  /** 18px: scripture and commentary, and the screen title in the top bar */
  bodyLarge: 18,
  /** Body - 16px: app text, buttons, list rows */
  body: 16,
  /** Label - 14px: tabs, secondary text, small section labels */
  bodySmall: 14,
  /** Caption - 12px: meta, footnotes, pills and badges */
  caption: 12,
} as const;

/**
 * Font weights: regular and semibold only.
 */
export const fontWeights = {
  regular: '400' as const,
  /**
   * Only for a label on gold (gold buttons, the selected tab): dark ink on a mid-tone fill, one
   * step up to stay crisp.
   */
  onGold: '500' as const,
  semibold: '600' as const,
} as const;

/**
 * The weight of small interface labels that are plain text on the surface: header titles and the
 * labels of tabs and chips that are not selected.
 *
 * Optical correction: dark text on white reads thinner than light text on dark at the same weight,
 * so these go one step up on the light theme. Reading text, body copy and buttons do not change.
 */
export const labelWeights = {
  light: '500' as const,
  dark: fontWeights.regular,
} as const;

/**
 * Line heights.
 * One fixed line height (in px) per text size, keyed like `fontSizes`, plus two
 * multipliers for text that follows the reader's font-size setting.
 */
export const lineHeights = {
  displayMedium: 40,
  heading1: 32,
  heading2: 28,
  bodyLarge: 24,
  body: 24,
  bodySmall: 20,
  caption: 16,
  /** Multiplier for scripture and commentary (scaled text) */
  /** Bible text: set more open than commentary, room for verse numbers, highlights and underlines */
  scripture: 2.0,
  reading: 1.6,
  /** Multiplier for headings inside scaled reading text */
  readingHeading: 1.3,
} as const;

/**
 * Letter spacing (in pixels): none, except the uppercase eyebrow label.
 */
export const letterSpacing = {
  none: 0,
  eyebrow: 1,
} as const;

/**
 * Named text styles. Spread one into a StyleSheet entry and add the colour.
 *
 *   title: { ...typography.heading, color: colors.textPrimary }
 */
export const typography = {
  /** Chapter title in the reader, onboarding headline */
  display: {
    fontSize: fontSizes.displayMedium,
    fontWeight: fontWeights.semibold,
    lineHeight: lineHeights.displayMedium,
    letterSpacing: letterSpacing.none,
  },
  /** Screen and section titles, big numbers */
  title: {
    fontSize: fontSizes.heading1,
    fontWeight: fontWeights.semibold,
    lineHeight: lineHeights.heading1,
    letterSpacing: letterSpacing.none,
  },
  /** Headings inside a screen or drawer */
  heading: {
    fontSize: fontSizes.heading2,
    fontWeight: fontWeights.semibold,
    lineHeight: lineHeights.heading2,
    letterSpacing: letterSpacing.none,
  },
  /** The title in the top bar of every screen */
  screenTitle: {
    fontSize: fontSizes.bodyLarge,
    fontWeight: fontWeights.regular,
    lineHeight: lineHeights.bodyLarge,
    letterSpacing: letterSpacing.none,
  },
  /** Scripture and commentary at the default reader size */
  reading: {
    fontSize: fontSizes.bodyLarge,
    fontWeight: fontWeights.regular,
    lineHeight: Math.round(fontSizes.bodyLarge * lineHeights.reading),
    letterSpacing: letterSpacing.none,
  },
  /** App text, buttons, list rows */
  body: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.regular,
    lineHeight: lineHeights.body,
    letterSpacing: letterSpacing.none,
  },
  /** Tabs, secondary text, small section labels */
  label: {
    fontSize: fontSizes.bodySmall,
    fontWeight: fontWeights.regular,
    lineHeight: lineHeights.bodySmall,
    letterSpacing: letterSpacing.none,
  },
  /** Meta, footnotes, pills and badges */
  caption: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
    lineHeight: lineHeights.caption,
    letterSpacing: letterSpacing.none,
  },
  /**
   * Quiet small capitals, always grey: a label inside a drawer, and details (a count, a card's
   * reference, a table's column names). Never the header of a section on a page: that is
   * `SectionLabel` (grey, sentence case) in a grouped list and `heading` on a reading page.
   */
  eyebrow: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    lineHeight: lineHeights.caption,
    letterSpacing: letterSpacing.eyebrow,
    textTransform: 'uppercase',
  },
} as const;

// ============================================================================
// Spacing System
// ============================================================================

/**
 * Spacing scale based on 4px base unit
 * All values follow a consistent 4px grid system
 *
 * Usage examples:
 * - Screen padding: spacing.lg (16px) horizontal
 * - Section spacing: spacing.xxxl (32px) vertical
 * - Component spacing: spacing.md (12px)
 * - List item padding: spacing.lg (16px) vertical, spacing.xl (20px) horizontal
 */
export const spacing = {
  /** Minimal spacing - 4px */
  xs: 4,
  /** Small spacing - 8px */
  sm: 8,
  /** Medium spacing - 12px */
  md: 12,
  /** Standard spacing - 16px */
  lg: 16,
  /** Large spacing - 20px */
  xl: 20,
  /** Extra large spacing - 24px */
  xxl: 24,
  /** Section spacing - 32px */
  xxxl: 32,
  /** Major section spacing - 48px */
  huge: 48,
} as const;

/**
 * Screens (RN-only). Everything on a page sits this far from the left and right edges:
 * the header's label and icons, titles, text, tab tracks, lists and cards. A tap target may
 * reach into the margin; what you see lines up on it. Drawers use `drawerSpecs.sidePadding`.
 */
/**
 * The navigation icons that repeat on every screen, so they are the same glyph and size everywhere.
 * Colour comes from the surface: the header's icon colour in a header, `textSecondary` on a row.
 */
export const iconSpecs = {
  /** "Back" in a header: an arrow, never a chevron */
  back: 'arrow-back',
  backSize: 24,
  /** A chevron on a row: "this opens" (forward) or "this expands" (down, up when open) */
  chevronSize: 20,
  /** The small chevron after a header title that opens a picker */
  titleChevronSize: 16,
} as const;

/**
 * Icon sizes: the only ones the app uses. Every icon is drawn by `components/ui/Icon.tsx`, one
 * family (line icons) at one line weight, so an icon looks the same wherever it appears.
 *
 *   caption  beside 12 pt text, inside a small pill or a day circle
 *   small    beside small text: a label, a tag, the chevron after a header title
 *   control  on a row, in a button, in a text field: the default
 *   header   in a header or on a round button: back, menu, close, the reader's title icons
 *   dialog   above the title of a dialog or a short notice
 *   empty    the picture of an empty page
 */
export const iconSizes = {
  /** beside a caption or inside a small pill */
  caption: 14,
  small: 16,
  control: 20,
  header: 24,
  /** A large control or mark: the play button of the full-screen player, a tick on a medal */
  large: 32,
  dialog: 48,
  empty: 64,
} as const;

/**
 * How thick an icon's lines are, in points, whatever its size: a big icon is not a heavier one.
 * Small icons get a slightly lighter line so they stay open; the large ones a slightly stronger
 * line so they do not look faint.
 */
export function iconStroke(size: number, mode: ThemeMode = 'dark'): number {
  // Optical correction: a dark line on white looks thinner than a white line on dark
  const lift = mode === 'light' ? 0.25 : 0;
  if (size <= 14) return 1.25 + lift;
  if (size <= 24) return 1.5 + lift;
  if (size <= 40) return 1.75 + lift;
  return 2 + lift;
}

/**
 * What a control does when it is touched or cannot be used: one answer for the whole app.
 * A pressed control fades to `pressedOpacity` for as long as the finger is down (`Tappable` does
 * this); a disabled one stays at `disabledOpacity`. A list row or a card fades the same way.
 */
export const interaction = {
  pressedOpacity: 0.7,
  disabledOpacity: 0.4,
  /** The smallest box a finger is asked to hit; smaller pictures get the difference as hit slop */
  minTapSize: 44,
} as const;

/** Hit slop that makes a control of the given size as easy to hit as a 44 pt one */
export function tapSlop(size: number): number {
  return Math.max(0, Math.ceil((interaction.minTapSize - size) / 2));
}

/**
 * Shadows (RN-only): four, by how far above the page a thing floats. The colour is plain black
 * and the strength is here, so a shadow is never two opacities multiplied together.
 */
const SHADOW_COLOR = '#000000';
export const shadows = {
  light: {
    /** A card or bar that lifts a little off the page */
    raised: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
      elevation: 3,
    },
    /** Round buttons and bars that float over content (next / previous, the plan bar, a toast) */
    floating: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.14,
      shadowRadius: 12,
      elevation: 6,
    },
    /** Dialogs and popovers in the middle of the screen */
    dialog: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.16,
      shadowRadius: 24,
      elevation: 10,
    },
    /** Drawers and docked bars: the shadow falls upwards onto the page */
    sheet: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.08,
      shadowRadius: 16,
      elevation: 12,
    },
  },
  dark: {
    raised: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      elevation: 3,
    },
    floating: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.4,
      shadowRadius: 12,
      elevation: 6,
    },
    dialog: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.5,
      shadowRadius: 24,
      elevation: 10,
    },
    sheet: {
      shadowColor: SHADOW_COLOR,
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.3,
      shadowRadius: 16,
      elevation: 12,
    },
  },
} as const;

export function getShadows(mode: ThemeMode) {
  return shadows[mode];
}

/**
 * Whether a palette is a dark one: the page's, or the one for floating surfaces
 * (`getElevatedColors`), which is a separate object. Told by the page colour, which both share,
 * so a palette is never mistaken for light because it is not the very same object.
 */
function isDarkPalette(palette: (typeof colors)[ThemeMode]) {
  return palette.background === colors.dark.background;
}

/**
 * The shadows that go with a palette, for style factories that are handed `colors` and nothing
 * else: `...shadowsOf(colors).dialog`.
 */
export function shadowsOf(palette: (typeof colors)[ThemeMode]) {
  return isDarkPalette(palette) ? shadows.dark : shadows.light;
}

/** The weight of a small interface label for a palette (`labelWeights`): `fontWeight: labelWeightOf(colors)` */
export function labelWeightOf(palette: (typeof colors)[ThemeMode]) {
  return isDarkPalette(palette) ? labelWeights.dark : labelWeights.light;
}

/**
 * The fill and stroke of anything you type into or pick from: text fields, search fields, selects.
 * Spread it LAST in the field's style, after its own border lines:
 *
 *   input: { borderWidth: 1, borderColor: colors.borderSecondary, ...fieldSurfaceOf(colors, colors.card) }
 *
 *   light  white with a grey stroke, on every surface
 *   dark   the fill you pass in (it differs by surface: page, drawer, dialog); the stroke is the
 *          field's own
 *
 * The gold focus outline (`useInputFocus`) is applied on top of this, so it still wins.
 */
export function fieldSurfaceOf(palette: (typeof colors)[ThemeMode], darkFill: string) {
  return isDarkPalette(palette)
    ? { backgroundColor: darkFill }
    : { backgroundColor: colors.light.field, borderColor: colors.light.fieldBorder };
}

/** Dialogs in the middle of the screen: one width, one padding, one corner */
export const dialogSpecs = {
  maxWidth: 340,
  /** A dialog with a form in it (sign in, create account) */
  formMaxWidth: 400,
  /** A whole page shown as a dialog on a tablet-sized window (Log In, Create Account) */
  pageMaxWidth: 560,
  /**
   * A tall form shown as a dialog (Create Account) closes up its gaps a little when the window is
   * shorter than this, so the whole card fits a tablet held sideways without scrolling
   */
  pageCompactBelowHeight: 900,
  padding: 24,
  /** The same corner as a drawer (`shapeSpecs.drawerRadius`): both are surfaces that float over a page */
  radius: 32,
} as const;

/** What sits on a plan's cover picture */
export const coverSpecs = {
  /** The see-through dark pill behind the number of days: white on it reads over any picture (4.7:1 over white) */
  chip: 'rgba(0, 0, 0, 0.55)',
} as const;

export const pageSpecs = {
  sidePadding: spacing.lg,
  /** The same margin on a tablet-sized window, where the phone's looks tight. See `usePageMargin` */
  sidePaddingTablet: spacing.xxl,
  /**
   * The button under an empty page's message is as wide as the page on a phone and stops growing
   * here, so it does not stretch across a tablet
   */
  emptyActionMaxWidth: 400,
  /**
   * How far below the header's hairline the first thing on a page starts, whatever it is: the tab
   * track, a title, a search field, the first card. (Under a tab track, content starts
   * `pillSpecs.switcher.contentGap` below it.) A full-width picture may start at the hairline.
   */
  topGap: spacing.lg,
  /**
   * Pages made of labelled sections (Settings, About, Help, lists grouped under a label): one
   * rhythm. A section's label is `SectionLabel`; a field's own label sits `fieldLabelGap` above it.
   */
  /** Between one section and the next */
  sectionGap: spacing.xxxl,
  /** From a section's label to the first thing in the section: the same 8 as under any heading */
  labelGap: spacing.sm,
  /** Between boxes, rows or buttons in one section */
  itemGap: spacing.md,
  /** Between labelled fields in a form */
  fieldGap: spacing.lg,
  /** From a field's own label to the field */
  fieldLabelGap: spacing.sm,
  /**
   * The picture that opens a section on About and Giving: full width between the page margins,
   * with the soft, very round corners that are VerseMate's own.
   */
  heroImageHeight: 358,
  heroImageRadius: 50,
  /** Inside a box or row */
  boxPadding: spacing.lg,
  /** Icon at the start of a row */
  rowIconSize: 20,
} as const;

// ============================================================================
// Radius System
// ============================================================================

/**
 * Border radius scale
 *
 * Recipe-level rounding for primitives (Button, Card, Input, Text). Component-
 * specific rounding (FAB pill at 28, modal corners at the modal-specific value)
 * stays in `*Specs` exports below — those are RN-only and not part of the
 * cross-platform design contract diffed against `verse-mate-web`.
 */
export const radii = {
  /** Small radius - 4px (skeleton blocks, tight chips) */
  sm: 4,
  /** Medium radius - 8px (Button default, Input default — recipe-level rounding) */
  md: 8,
  /** Large radius - 14px (cards and content boxes; the same as buttons and inputs) */
  lg: 14,
  /** Full pill — radius high enough to render fully rounded at any common width */
  full: 9999,
} as const;

// ============================================================================
// Animation Specifications
// ============================================================================

/**
 * Animation durations in milliseconds
 * Used for React Native Animated API and Reanimated
 */
export const animationDurations = {
  /** Fast animations - 150ms (button taps, quick transitions) */
  fast: 150,
  /** Normal animations - 300ms (most UI transitions) */
  normal: 300,
  /** Slow animations - 500ms (complex transitions) */
  slow: 500,
} as const;

/**
 * Spring animation configuration
 * Used with React Native Reanimated's withSpring()
 */
export const springConfig = {
  /** Damping coefficient - higher = less bouncy */
  damping: 30,
  /** Stiffness coefficient - higher = faster */
  stiffness: 150,
} as const;

/**
 * Combined animation specifications
 * Maps animation type to duration and easing
 */
export const animations = {
  /** Modal open/close - Spring animation (300-400ms) */
  modal: {
    duration: animationDurations.normal,
    config: springConfig,
  },
  /** Tab switch - Crossfade (200ms) */
  tabSwitch: {
    duration: 200,
  },
  /**
   * Tab switcher - the gold selected pill stretches towards the tab that was tapped, then its back
   * edge follows on a soft spring and settles: the front edge eases out over `duration`, the back
   * edge starts `trailDelay` later. The spring overshoots by a few points only, so it reads as a
   * gentle squeeze into place, not a bounce. `spring` overshoots by a share of the distance
   * travelled (3.5%), so on a wide switcher the back edge is given more damping and passes its
   * place by at most `overshoot` points: the squeeze of the narrow header toggle, at any width.
   */
  tabSlide: {
    duration: 280,
    trailDelay: 70,
    spring: { damping: 19, stiffness: 170, mass: 1 },
    overshoot: 2.5,
  },
  /** Page transition - Slide + fade (300ms) */
  pageTransition: {
    duration: animationDurations.normal,
  },
  /** Skeleton shimmer - Continuous pulse (1500ms loop) */
  shimmer: {
    duration: 1500,
  },
  /** Progress bar - Ease-in-out (200ms) */
  progressBar: {
    duration: 200,
  },
} as const;

// ============================================================================
// Component Specifications
// ============================================================================

/**
 * Header component specifications
 */
export const headerSpecs = {
  light: {
    height: 56,
    /**
     * Height of the row inside a reading header (title, Bible / Insight toggle, menu), so the
     * hairline and the tabs under it sit at the same height on a chapter, a topic and a Jesus page
     */
    rowHeight: 46,
    backgroundColor: colors.light.background,
    /** Header on list pages (Reading Plans): the page's own colour */
    listBackgroundColor: colors.light.backgroundPage,
    /** Hairline under the header */
    lineColor: colors.light.borderSecondary,
    titleFontSize: typography.screenTitle.fontSize,
    /** One step up from the dark theme's: see `labelWeights` */
    titleFontWeight: labelWeights.light,
    subtitleFontWeight: labelWeights.light,
    /** The label of the Bible / Insight toggle when it is not the selected one */
    toggleLabelFontWeight: labelWeights.light,
    titleColor: colors.light.textPrimary,
    /** The small line under a reading header's title (the Bible version) */
    subtitleColor: colors.light.textTertiary,
    iconSize: 24,
    iconColor: colors.light.textPrimary,
    /**
     * Bible / Insight toggle: the same track as the content tabs right below it, so the two
     * switchers read as one family.
     */
    toggleTrackColor: colors.light.tabTrack,
    toggleLabelColor: colors.light.textPrimary,
    padding: spacing.lg,
    maxFontScale: 1.3,
  },
  dark: {
    height: 56,
    /**
     * Height of the row inside a reading header (title, Bible / Insight toggle, menu), so the
     * hairline and the tabs under it sit at the same height on a chapter, a topic and a Jesus page
     */
    rowHeight: 46,
    /** Same as the page under it, so the header and the text read as one surface */
    backgroundColor: colors.dark.background,
    /** Header on list pages (Reading Plans), whose page is `backgroundPage` */
    listBackgroundColor: colors.dark.backgroundPage,
    /** Hairline under the header: a faint grey that separates it from the page of the same colour */
    lineColor: colors.dark.borderSecondary,
    titleFontSize: typography.screenTitle.fontSize,
    titleFontWeight: labelWeights.dark,
    subtitleFontWeight: labelWeights.dark,
    /** The label of the Bible / Insight toggle when it is not the selected one */
    toggleLabelFontWeight: labelWeights.dark,
    titleColor: colors.dark.white,
    /** The small line under a reading header's title (the Bible version) */
    subtitleColor: colors.dark.textTertiary,
    iconSize: 24,
    iconColor: colors.dark.white,
    /**
     * Bible / Insight toggle: the header is dark in both themes, so its track and labels are too.
     * Same track as the content tabs right below it, so the two switchers read as one family.
     */
    toggleTrackColor: colors.dark.tabTrack,
    toggleLabelColor: colors.dark.textPrimary,
    padding: spacing.lg,
    maxFontScale: 1.3,
  },
} as const;

export function getHeaderSpecs(mode: ThemeMode) {
  return headerSpecs[mode];
}

/**
 * Corner radii for drawers and controls (RN-only, like the other `*Specs`, so the
 * `radii` scale shared with verse-mate-web stays as it is).
 *
 * Pills (tabs, chips, pill search fields, round icon buttons) keep `radii.full`
 * or half their height, so they stay fully rounded.
 */
export const shapeSpecs = {
  /** Drawers and bottom sheets: the corners facing the page (top corners; bottom ones for the book picker, which drops down) */
  drawerRadius: 32,
  /** The gold rule down the left edge of every quoted verse and quote block */
  quoteRuleWidth: 2,
  /** From the left edge of that rule to the quoted text (rule + gap) */
  quoteIndent: 16,
} as const;

/**
 * Buttons and one-line text inputs (RN-only). Text buttons use the same height
 * so every tap target in a group lines up.
 */
/**
 * Spacing inside drawers and bottom sheets (RN-only).
 */
/** Left and right margin of everything inside a drawer; the close button sits this far from the top too */
const DRAWER_SIDE_PADDING = 24;
const DRAWER_HANDLE_TOP = 8;
const DRAWER_HANDLE_HEIGHT = 4;

export const drawerSpecs = {
  /** Drawer top edge to the handle */
  handleTop: DRAWER_HANDLE_TOP,
  /** Thickness of the handle */
  handleHeight: DRAWER_HANDLE_HEIGHT,
  /**
   * Handle to the header row (drawer label and close button). Worked out, not chosen: it puts
   * the close button as far from the drawer's top edge as it is from the right edge.
   */
  handleToTitle: DRAWER_SIDE_PADDING - DRAWER_HANDLE_TOP - DRAWER_HANDLE_HEIGHT,
  /** Left and right margin of everything inside the drawer */
  sidePadding: DRAWER_SIDE_PADDING,
  /** In landscape a drawer is a centred column this wide; in portrait it fills the width. See `useDrawerFrame` */
  maxWidth: 640,
  /** In the two-panel view, the panel a drawer opens over. On trial: 'left' */
  splitViewSide: 'right' as 'left' | 'right',
  /** The least page that must show on each side of that column; with less, the drawer fills the width */
  minGutter: 48,
  /** A drawer is as tall as its content, up to this share of the screen */
  maxHeight: '85%',
  /** Side menu: how much of the page stays visible beside it (the strip you tap to close it) */
  menuPageStrip: 56,
  /** Side menu: never wider than this, however wide the screen */
  menuMaxWidth: 400,
  /**
   * How every bottom drawer comes in and goes out: it rises on a soft spring that settles without a
   * bounce while the dimmed, blurred page fades in behind it, and leaves the same way.
   */
  motion: {
    spring: { damping: 20, stiffness: 90 },
    backdropInMs: 200,
    backdropOutMs: 300,
    /** After this long a closing drawer is off the screen and is taken away */
    closeMs: 300,
    /** Dragging the drawer down further than this closes it */
    swipeToClose: 100,
  },
  /** Header row to the first content */
  titleToContent: 24,
  /** A heading or label to its own content (reference to quote, label to box) */
  labelToContent: 8,
  /** Between two content sections */
  sectionGap: 24,
  /** Last content to the buttons */
  contentToActions: 24,
  /** Minimum space under the last button. Matches the side margin; the home-indicator safe area is used instead when it is larger. */
  bottomGap: 24,
} as const;

/**
 * Buttons and one-line text inputs (RN-only). Text buttons use the same height
 * so every tap target in a group lines up.
 */
export const controlSpecs = {
  /** Height of buttons and one-line inputs (also the minimum tap size) */
  height: 48,
  /** Height of buttons with the icon stacked above the label (drawer actions such as Copy, Share, Save) */
  stackedHeight: 64,
  /** Corner radius of buttons and inputs */
  radius: 14,
  /** Space between neighbouring buttons, side by side or stacked */
  gap: 12,
  /** Button label: one size and weight for every button, text buttons included */
  labelFontSize: fontSizes.body,
  labelFontWeight: fontWeights.regular,
} as const;

/**
 * A text input that sits beside a symbol or icon inside a field (the "$" in Giving, the magnifier
 * in a search field). The rule: the input fills the field's height, with no vertical padding of
 * its own, so its text is centred on the same line as the symbol. An input left at its own
 * height draws its text about 2 pt lower than the symbol next to it.
 */
export const inlineInput = {
  flex: 1,
  alignSelf: 'stretch',
  paddingVertical: 0,
} as const;

/**
 * Pills (RN-only): fully rounded shapes. One spec per kind.
 * Buttons are not pills; they follow `controlSpecs`.
 */
export const pillSpecs = {
  radius: 9999,
  /** Tab switcher (Bible / Insight, Summary / By Line / Study / Visuals, Old / New / Jesus / Topics) */
  switcher: {
    /** Height of the track */
    height: 44,
    /** Gap between the track edge and a tab */
    inset: 4,
    /** Height of one tab and of the gold selected indicator */
    tabHeight: 36,
    labelFontSize: fontSizes.bodySmall,
    labelFontWeight: fontWeights.regular,
    /** From the header to the top of the track: the tabs belong to the content, not to the header */
    topGap: 16,
    /** From the bottom of the track to the first line of content, on every screen with tabs */
    contentGap: 20,
    /** The part of that gap a fixed tab band keeps under its track; the scrolling content adds the rest */
    bandGap: 8,
  },
  /** Tag: verse range, count, language, badge. Sits on its own line above a title, `titleGap` apart */
  tag: {
    height: 24,
    paddingHorizontal: 8,
    labelFontSize: fontSizes.caption,
    labelFontWeight: fontWeights.semibold,
    titleGap: 8,
  },
  /** Chip: a selectable filter or choice */
  chip: {
    height: 32,
    paddingHorizontal: 12,
    labelFontSize: fontSizes.bodySmall,
    labelFontWeight: fontWeights.regular,
  },
  /** Search field: a pill, as tall as every other input and button (`controlSpecs.height`) */
  search: {
    height: 48,
    paddingHorizontal: 16,
    fontSize: fontSizes.body,
  },
} as const;

/**
 * Reading pages with content tabs (a chapter's Summary, By Line, Study and Visuals): one header,
 * one heading scale and one vertical rhythm, so switching tabs keeps the reader in the same place.
 *
 * Sizes are the type scale, not new values:
 *   title            `fontSizes.heading1` (24) semibold
 *   section heading  `fontSizes.heading2` (20) semibold
 *   sub-heading      `fontSizes.bodyLarge` (18) semibold
 *   body             `fontSizes.bodyLarge` (18) regular
 *   supporting text  `fontSizes.bodySmall` (14) regular, secondary colour
 *
 * Gold has three jobs on these pages: the selected tab, text that can be tapped, and the quote rule.
 */
export const readingSpecs = {
  /** Title-row icons (share, copy): icon size, and the tap box that is centred on the first line */
  titleIconSize: iconSizes.control,
  titleIconBox: interaction.minTapSize,
  /** Title to the line under it (subtitle on the left, text action on the right) */
  metaGap: spacing.xs,
  /** Header to the first line of content */
  headerGap: spacing.xxl,
  /** Above a section heading */
  sectionGap: spacing.xxxl,
  /** Above a sub-heading */
  subheadingGap: spacing.xxl,
  /** Below any heading */
  headingGap: spacing.sm,
  /** Between paragraphs */
  paragraphGap: spacing.md,
  /** Chevron of a row that folds */
  chevronSize: iconSpecs.chevronSize,
} as const;

/**
 * Bottom sheet modal specifications
 */
export const modalSpecs = {
  light: {
    height: '80%',
    borderTopLeftRadius: shapeSpecs.drawerRadius,
    borderTopRightRadius: shapeSpecs.drawerRadius,
    backgroundColor: colors.light.backgroundElevated,
    backdropColor: colors.light.backdrop,
    handleWidth: 40,
    handleHeight: 4,
    handleColor: colors.light.edge,
  },
  dark: {
    height: '80%',
    borderTopLeftRadius: shapeSpecs.drawerRadius,
    borderTopRightRadius: shapeSpecs.drawerRadius,
    backgroundColor: colors.dark.backgroundElevated,
    backdropColor: colors.dark.backdrop,
    handleWidth: 40,
    handleHeight: 4,
    handleColor: colors.dark.edge,
  },
} as const;

export function getModalSpecs(mode: ThemeMode) {
  return modalSpecs[mode];
}

/**
 * Content tabs (pills) specifications
 */
export const tabSpecs = {
  light: {
    active: {
      backgroundColor: colors.light.gold,
      textColor: colors.light.onGold,
    },
    inactive: {
      backgroundColor: colors.light.textSecondary,
      textColor: colors.light.textSecondary,
    },
    borderRadius: 20,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  dark: {
    active: {
      backgroundColor: colors.dark.gold,
      textColor: colors.dark.onGold,
    },
    inactive: {
      backgroundColor: colors.dark.backgroundElevated,
      textColor: colors.dark.textSecondary,
    },
    borderRadius: 20,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
} as const;

export function getTabSpecs(mode: ThemeMode) {
  return tabSpecs[mode];
}

/**
 * Floating action button specifications
 */
export const fabSpecs = {
  light: {
    size: 56,
    borderRadius: 28,
    backgroundColor: colors.light.gold,
    iconColor: colors.light.onGold,
    iconSize: 24,
    bottomOffset: 60,
    sideOffset: 20,
  },
  dark: {
    size: 56,
    borderRadius: 28,
    backgroundColor: colors.dark.gold,
    iconColor: colors.dark.onGold,
    iconSize: 24,
    bottomOffset: 60,
    sideOffset: 20,
  },
} as const;

export function getFabSpecs(mode: ThemeMode) {
  return fabSpecs[mode];
}

/**
 * Progress bar specifications
 */
export const progressBarSpecs = {
  light: {
    height: 6,
    backgroundColor: colors.light.control,
    /** The track when the bar sits on a card: the card's own hairline colour, so it still shows */
    onCardBackgroundColor: colors.light.border,
    fillColor: colors.light.gold,
    percentageFontSize: fontSizes.caption,
    percentageColor: colors.light.goldText,
    /** The reader's bar at the bottom of the screen: thin, and clear of the rounded corners */
    readerHeight: 3,
    /** Side inset: wider than the screen's corner curve at this height, so nothing is clipped */
    readerSidePadding: 48,
    /** Gap under the bar on phones with rounded corners */
    readerBottomGap: 2,
  },
  dark: {
    height: 6,
    backgroundColor: colors.dark.backgroundElevated,
    /** The track when the bar sits on a card: the card's own hairline colour, so it still shows */
    onCardBackgroundColor: colors.dark.border,
    fillColor: colors.dark.gold,
    percentageFontSize: fontSizes.caption,
    percentageColor: colors.dark.goldText,
    /** The reader's bar at the bottom of the screen: thin, and clear of the rounded corners */
    readerHeight: 3,
    /** Side inset: wider than the screen's corner curve at this height, so nothing is clipped */
    readerSidePadding: 48,
    /** Gap under the bar on phones with rounded corners */
    readerBottomGap: 2,
  },
} as const;

export function getProgressBarSpecs(mode: ThemeMode) {
  return progressBarSpecs[mode];
}

/**
 * Skeleton loader specifications
 */
export const skeletonSpecs = {
  light: {
    backgroundColor: colors.light.control,
    shimmerColor: colors.light.card,
    borderRadius: 4,
    animationDuration: 1500,
    titleHeight: 32,
    subtitleHeight: 20,
    paragraphHeight: 16,
  },
  dark: {
    backgroundColor: colors.dark.backgroundElevated,
    shimmerColor: colors.dark.control,
    borderRadius: 4,
    animationDuration: 1500,
    titleHeight: 32,
    subtitleHeight: 20,
    paragraphHeight: 16,
  },
} as const;

export function getSkeletonSpecs(mode: ThemeMode) {
  return skeletonSpecs[mode];
}

// ============================================================================
// Type Exports
// ============================================================================

/**
 * Type-safe access to color keys
 */
export type ColorKey = keyof typeof colors.light;

/**
 * Type-safe access to font size keys
 */
export type FontSizeKey = keyof typeof fontSizes;

/**
 * Type-safe access to spacing keys
 */
export type SpacingKey = keyof typeof spacing;

/**
 * Type-safe access to radius keys
 */
export type RadiusKey = keyof typeof radii;

/**
 * Type-safe access to animation keys
 */
export type AnimationKey = keyof typeof animations;

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Get colors for a specific theme mode
 */
export function getColors(mode: ThemeMode) {
  return colors[mode];
}

/**
 * Light theme, on a floating surface (drawer, dialog, popover): the surface is white, and every
 * fill on it (buttons, boxes, fields, tab tracks, number tiles) is the one soft grey of a card, so a
 * drawer never shows two greys side by side. On a page a button is a step darker than that,
 * because there it can sit on a card. The dark theme needs no such change.
 */
const elevatedLight = {
  ...colors.light,
  control: '#F5F5F5',
} as unknown as (typeof colors)['light'];

/**
 * Dark theme, on a floating surface: the surface (#222222) is lighter than the page (#121212), so
 * the page's line colours lose half their contrast on it. Lines here are brighter by the same
 * amount the surface is, which keeps a hairline as visible in a drawer as on a page. The surface's
 * own edge and handle keep `edge`.
 */
const elevatedDark = {
  ...colors.dark,
  border: '#505050',
  borderSecondary: '#424242',
} as unknown as (typeof colors)['dark'];

/** Colours for what sits on a floating surface. Use through `useElevatedTheme()` */
export function getElevatedColors(mode: ThemeMode) {
  return mode === 'dark' ? elevatedDark : elevatedLight;
}

/**
 * Get color value by key with type safety (deprecated - use getColors)
 * @deprecated Use getColors(mode) instead for theme-aware colors
 */
export function getColor(key: keyof typeof colors.light): string {
  return colors.light[key];
}

/**
 * Get spacing value by key with type safety
 */
export function getSpacing(key: SpacingKey): number {
  return spacing[key];
}

/**
 * Get font size value by key with type safety
 */
export function getFontSize(key: FontSizeKey): number {
  return fontSizes[key];
}

/**
 * Get radius value by key with type safety
 */
export function getRadius(key: RadiusKey): number {
  return radii[key];
}

// ============================================================================
// Split View / Landscape / Tablet Specifications
// ============================================================================

/**
 * Split view layout specifications
 *
 * Based on Figma design:
 * - Left panel: 640px (Bible references/content)
 * - Right panel: 554px (Commentary/Explanations)
 * - Total: 1194px
 * - Default ratio: 640/1194 = 0.536
 *
 * @see Spec: agent-os/specs/landscape-tablet-optimization/plan.md
 */
export const splitViewSpecs = {
  light: {
    // Panel dimensions
    /** Default split ratio (left panel proportion) - from Figma 640/(640+554) */
    defaultSplitRatio: 0.536,
    /** Minimum panel width to prevent unusable narrow panels */
    minPanelWidth: 320,
    /** Maximum panel width on very wide screens */
    maxPanelWidth: 700,
    /** Minimum screen width to enable split view */
    minSplitViewWidth: 900,

    // Divider
    /** Divider line width */
    dividerWidth: 1,
    /** Divider drag handle size */
    dividerHandleSize: 28,
    /** Divider line color */
    dividerColor: colors.light.border,
    /** Divider handle background when pressed */
    dividerHandleActiveColor: colors.light.borderSecondary,

    // Header
    /** Panel header height (matches main header) */
    headerHeight: 56,
    /** Panel header background - dark grey from Figma */
    headerBackground: colors.light.background,
    /** Panel header text color */
    headerTextColor: colors.light.textPrimary,


    // Progress bar (bottom of left panel)
    /** Progress bar container height: just enough for the thin bar and its small percentage */
    progressBarHeight: spacing.xl,
    /** Progress bar track color */
    progressBarTrackColor: colors.light.control,
    /** Progress bar fill color */
    progressBarFillColor: colors.light.gold,

    // Navigation buttons (floating on left panel)
    /** Navigation button size */
    navButtonSize: 44,
    /** Navigation button background */
    navButtonBackground: colors.dark.backdrop,
    /** Navigation button icon color */
    navButtonIconColor: colors.light.white,
  },
  dark: {
    // Panel dimensions (same as light)
    defaultSplitRatio: 0.536,
    minPanelWidth: 320,
    maxPanelWidth: 700,
    minSplitViewWidth: 900,

    // Divider
    dividerWidth: 1,
    dividerHandleSize: 28,
    dividerColor: colors.dark.border,
    dividerHandleActiveColor: colors.dark.control,

    // Header
    headerHeight: 56,
    headerBackground: colors.dark.backgroundSecondary,
    headerTextColor: colors.dark.white,


    // Progress bar
    progressBarHeight: spacing.xl,
    progressBarTrackColor: colors.dark.backgroundElevated,
    progressBarFillColor: colors.dark.gold,

    // Navigation buttons
    navButtonSize: 44,
    navButtonBackground: colors.dark.backdrop,
    navButtonIconColor: colors.dark.white,
  },
} as const;

/**
 * Get split view specs for a specific theme mode
 */
export function getSplitViewSpecs(mode: ThemeMode) {
  return splitViewSpecs[mode];
}

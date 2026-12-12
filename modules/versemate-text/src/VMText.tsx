/**
 * `<VMText>` — render a string with decorated character ranges.
 *
 * One native view per block, instead of one or two RN `<Text>` nodes per word.
 * See `docs/native-text-rendering-plan.md`.
 */

import { type ReactNode, useCallback, useMemo } from 'react';
import { StyleSheet, Text, type TextStyle } from 'react-native';
import { perfAdd } from '@/lib/perf';
import type {
  TextLineLayout,
  TextPressEvent,
  TextRange,
  TextSelectionAction,
  TextSelectionActionEvent,
  TextSelectionRange,
} from './types';
import { getNativeVMTextView, isNativeTextAvailable, type NativeVMTextProps } from './VMTextModule';

export interface VMTextProps {
  text: string;
  /**
   * Decorations, applied in array order so a later range wins on any attribute
   * it sets. `lib/text` emits them pre-sorted by an explicit layer constant.
   */
  ranges?: TextRange[];
  style?: TextStyle | TextStyle[];
  /**
   * Height in dp, from `measureTextHeight`. Supplying it lets Yoga size the view
   * correctly on the FIRST layout pass — which is the entire point of measuring
   * synchronously. Omitting it makes the view size itself, costing a reflow frame
   * per mount; acceptable for a one-off, wrong for a chapter of paragraphs.
   */
  height?: number;
  /** Width the text was measured against, in dp. Must match `height`'s measurement. */
  width?: number;
  /** Fired when an `interactive` range is tapped, with its index in `ranges`. */
  onRangeTap?: (index: number, charOffset: number) => void;
  /** Fired for a tap that hit no interactive range. */
  onPress?: (event: TextPressEvent) => void;
  /** Line geometry after layout, for anchoring popovers. */
  onTextLayout?: (lines: TextLineLayout[]) => void;
  /**
   * Native selection changed. `start`/`end` are -1 when nothing is selected.
   *
   * The platform draws the selection itself, along with handles and the Copy
   * menu; this is for the app's own affordances on top of it, e.g. the Define
   * button for a dictionary lookup.
   */
  onSelectionChange?: (selection: TextSelectionRange) => void;
  /**
   * The app's items in the platform's selection menu, in order, ahead of Copy. Hold a word to
   * select it, drag to extend, and the menu offers these.
   */
  selectionActions?: TextSelectionAction[];
  /** One of `selectionActions` was chosen. The selection is cleared natively right after. */
  onSelectionAction?: (event: TextSelectionActionEvent) => void;
  testID?: string;
  accessibilityLabel?: string;
}

/**
 * Encode selection-menu items for the native prop: `id~label|id~label~more` (`~more` = behind
 * the "more" arrow).
 *
 * A string for the same reason as `encodeRanges`. A label containing `~` or `|` would split, so
 * both are dropped from it; no translation uses either.
 */
export function encodeSelectionActions(actions: TextSelectionAction[] | undefined): string {
  if (!actions || actions.length === 0) return '';
  return actions
    .map((a) => `${a.id}~${a.label.replace(/[~|]/g, '')}${a.more ? '~more' : ''}`)
    .join('|');
}

/**
 * Encode decoration ranges as a single string for the native prop.
 *
 * ## Why not just pass the array
 *
 * An array prop crashed the native setter:
 *
 *   Cannot set prop 'ranges' on view VMTextView
 *   -> IllegalStateException: Already in the pool!
 *   -> NullPointerException: null cannot be cast to non-null type T of
 *      androidx.core.util.Pools.SimplePool
 *
 * Expo converts array props element by element through React Native `Dynamic` objects,
 * which come from a pool, and under rapid mount/unmount that pool sees a double release
 * and a null acquire. When the setter throws, the view never receives its decorations and
 * the app's error boundary catches it — a blank screen with a perfectly normal-looking
 * view hierarchy. A single string touches none of that machinery.
 *
 * Format: ranges separated by `|`, fields by `~`, fixed order, empty means absent. `~`
 * and `|` cannot appear in any value — every field is a number, a CSS colour or a
 * keyword. `decodeRanges` in VMTextModule.kt is the other half and must change with it.
 */
export function encodeRangesForTest(ranges: TextRange[] | undefined): string {
  return encodeRanges(ranges);
}

const HEX_WITH_ALPHA = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

function nativeColor(value: string | undefined): string | undefined {
  const match = value?.trim().match(HEX_WITH_ALPHA);
  if (!match) return value;
  const [r, g, b, a] = match.slice(1).map((byte) => Number.parseInt(byte, 16));
  const alpha = Math.ceil((a / 255) * 10000) / 10000;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function encodeRanges(ranges: TextRange[] | undefined): string {
  if (!ranges || ranges.length === 0) return '';
  const parts: string[] = [];
  for (const range of ranges) {
    parts.push(
      [
        range.start,
        range.end,
        range.underline?.style ?? '',
        nativeColor(range.underline?.color) ?? '',
        range.underline?.thickness ?? '',
        nativeColor(range.backgroundColor) ?? '',
        nativeColor(range.color) ?? '',
        range.fontWeight ?? '',
        range.fontScale ?? '',
        range.baselineShift ?? '',
        range.interactive ? '1' : '0',
        // APPEND-ONLY. Field positions are the contract with `decodeRanges` in VMTextModule.kt
        // and `vmDecodeRanges` in VMTextSpec.swift; inserting a field instead of appending
        // makes every later field decode as its neighbour's value, which shows up as wrong
        // colours rather than as an error.
        range.fontStyle ?? '',
        // Slot 12 was briefly a `hitSlop` on this branch and is reused here rather
        // than appended. Safe only because that field never reached main and the
        // app version moves with this change, so no published bundle can carry
        // the old meaning into a new binary. The slot is NOT free in general.
        range.advanceScale ?? '',
      ].join('~')
    );
  }
  return parts.join('|');
}

export function VMText(props: VMTextProps) {
  const {
    text,
    ranges,
    style,
    height,
    width,
    onRangeTap,
    onPress,
    onTextLayout,
    onSelectionChange,
    selectionActions,
    onSelectionAction,
    testID,
    accessibilityLabel,
  } = props;

  // Gate on the module being present too, not just the view. `requireNativeView-
  // Manager` does not throw when the view is unregistered — under jest-expo and
  // in Expo Go it warns and hands back a STUB component that renders nothing.
  // Branching on the view alone therefore silently produces blank text. The
  // module is the honest signal, and it is needed anyway: without it there is no
  // synchronous measurement, so the native view could not be sized.
  const NativeView = isNativeTextAvailable() ? getNativeVMTextView() : null;
  const flat = useMemo(() => StyleSheet.flatten(style) as TextStyle | undefined, [style]);

  // Flatten `underline` for the bridge.
  //
  // The public TS type nests it (`underline: { style, color, thickness }`) because
  // that reads better and makes "no underline" a single absent key. The Kotlin
  // Record declares the three fields flat. Sending the nested shape meant
  // `underlineStyle` arrived null for every range and NOTHING was ever underlined
  // — the native reader rendered with no lexicon underlines at all while the
  // legacy path underlined nearly every phrase. Caught by diffing device
  // screenshots of the two arms.
  const rangesEncoded = useMemo(() => encodeRanges(ranges), [ranges]);

  const selectionActionsEncoded = useMemo(
    () => encodeSelectionActions(selectionActions),
    [selectionActions]
  );

  const handleSelectionAction = useCallback(
    (event: { nativeEvent: TextSelectionActionEvent }) => {
      onSelectionAction?.(event.nativeEvent);
    },
    [onSelectionAction]
  );

  const handleRangeTap = useCallback(
    (event: { nativeEvent: { index: number; charOffset: number } }) => {
      onRangeTap?.(event.nativeEvent.index, event.nativeEvent.charOffset);
    },
    [onRangeTap]
  );

  const handlePress = useCallback(
    (event: { nativeEvent: TextPressEvent }) => {
      onPress?.(event.nativeEvent);
    },
    [onPress]
  );

  const handleSelectionChange = useCallback(
    (event: { nativeEvent: TextSelectionRange }) => {
      // Counted unconditionally: the operator reports a slow horizontal drag
      // starting a word selection, and a selection that fires during a SWIPE is
      // invisible from JS otherwise — the haptic is Android's, not ours. This is
      // the only signal that says whether selection is happening at all.
      const range = event.nativeEvent;
      perfAdd('text.selectionEvent', 1);
      if (range && range.end > range.start) perfAdd('text.selectionNonEmpty', 1);
      onSelectionChange?.(range);
    },
    [onSelectionChange]
  );

  const handleTextLayout = useCallback(
    (event: { nativeEvent: { lines: TextLineLayout[] } }) => {
      onTextLayout?.(event.nativeEvent.lines);
    },
    [onTextLayout]
  );

  if (!NativeView) {
    return (
      <FallbackText
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        ranges={ranges}
        style={style}
        testID={testID}
        text={text}
      />
    );
  }

  const nativeProps: NativeVMTextProps = {
    text,
    rangesEncoded,
    // Text attributes are forwarded as explicit props rather than left in
    // `style`. RN's Android view bridge pre-processes colour strings into ints
    // and then tries to set them on the same-named prop, which collides with a
    // string-typed binding and fails with "Cannot cast Double to String".
    fontSize: numberOr(flat?.fontSize),
    fontFamily: flat?.fontFamily,
    fontWeight: flat?.fontWeight != null ? String(flat.fontWeight) : undefined,
    lineHeight: numberOr(flat?.lineHeight),
    letterSpacing: numberOr(flat?.letterSpacing),
    textAlign: flat?.textAlign,
    color: typeof flat?.color === 'string' ? nativeColor(flat.color) : undefined,
    style: buildLayoutStyle(flat, width, height),
    testID,
    // The NATIVE event is onTextPress; the public prop stays onPress. Naming
    // the native one onPress made Expo map it to topPress, which React Native
    // already registers as bubbling, and the view config registry threw.
    onTextPress: onPress ? handlePress : undefined,
    onRangeTap: onRangeTap ? handleRangeTap : undefined,
    onTextLayout: onTextLayout ? handleTextLayout : undefined,
    // Always attached so the dev-only selection counters see every event, not
    // only the ones a consumer happened to subscribe to.
    onSelectionChange: handleSelectionChange,
    selectionActions: selectionActionsEncoded || undefined,
    onSelectionAction: onSelectionAction ? handleSelectionAction : undefined,
  };

  return <NativeView {...nativeProps} />;
}

/**
 * Layout-only style for the native view.
 *
 * Text attributes are stripped — they travel as explicit props (see above) — and
 * the measured width/height are pinned so Yoga needs no measurement pass.
 */
function buildLayoutStyle(
  flat: TextStyle | undefined,
  width: number | undefined,
  height: number | undefined
): Record<string, unknown> {
  const {
    color: _color,
    fontSize: _fontSize,
    fontFamily: _fontFamily,
    fontWeight: _fontWeight,
    lineHeight: _lineHeight,
    letterSpacing: _letterSpacing,
    textAlign: _textAlign,
    textDecorationLine: _decoration,
    textDecorationColor: _decorationColor,
    textDecorationStyle: _decorationStyle,
    ...layout
  } = flat ?? {};

  const out: Record<string, unknown> = { ...layout };
  if (width != null) out.width = width;
  if (height != null) out.height = height;
  return out;
}

function numberOr(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

/**
 * RN `<Text>` fallback for web, Expo Go and Jest.
 *
 * Renders the same decorations as nested `<Text>` — so it looks close but pays
 * the per-range node cost the native path exists to avoid, and cannot draw dotted
 * underlines on Android. It is a compatibility path, not a second implementation:
 * correctness of the *decoration set* is guaranteed by sharing `ranges` with the
 * native path, so the two cannot disagree about what should be decorated, only
 * about how faithfully it is drawn.
 */
function FallbackText({
  text,
  ranges,
  style,
  onPress,
  testID,
  accessibilityLabel,
}: Pick<VMTextProps, 'text' | 'ranges' | 'style' | 'onPress' | 'testID' | 'accessibilityLabel'>) {
  const nodes = useMemo(() => buildFallbackNodes(text, ranges), [text, ranges]);
  return (
    <Text
      accessibilityLabel={accessibilityLabel}
      onPress={onPress ? () => onPress({ charOffset: 0, x: 0, y: 0 }) : undefined}
      selectable
      style={style}
      testID={testID}
    >
      {nodes}
    </Text>
  );
}

/**
 * Split `text` at every range boundary and emit one `<Text>` per resulting run
 * with the merged style of the ranges covering it.
 *
 * Boundary-splitting rather than nesting, because ranges can overlap partially
 * (a lexicon underline crossing the edge of a highlight) and nesting cannot
 * express that.
 */
function buildFallbackNodes(text: string, ranges: TextRange[] | undefined): ReactNode {
  if (!ranges || ranges.length === 0) return text;

  const boundaries = new Set<number>([0, text.length]);
  for (const range of ranges) {
    if (range.start > 0 && range.start < text.length) boundaries.add(range.start);
    if (range.end > 0 && range.end < text.length) boundaries.add(range.end);
  }
  const points = [...boundaries].sort((a, b) => a - b);

  const nodes: ReactNode[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    if (to <= from) continue;

    const merged: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {};
    for (const range of ranges) {
      if (range.start > from || range.end < to) continue;
      if (range.backgroundColor) merged.backgroundColor = range.backgroundColor;
      if (range.color) merged.color = range.color;
      if (range.fontWeight) merged.fontWeight = range.fontWeight as TextStyle['fontWeight'];
      if (range.fontStyle) merged.fontStyle = range.fontStyle;
      if (range.underline) {
        merged.textDecorationLine = 'underline';
        merged.textDecorationColor = range.underline.color;
      }
    }

    const slice = text.slice(from, to);
    nodes.push(
      Object.keys(merged).length === 0 ? (
        slice
      ) : (
        <Text key={`${from}-${to}`} style={merged}>
          {slice}
        </Text>
      )
    );
  }
  return nodes;
}

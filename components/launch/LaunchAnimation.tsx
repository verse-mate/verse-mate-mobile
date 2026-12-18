/**
 * The launch animation: the VERSE|MATE wordmark draws itself on the page colour.
 *
 *   blank page -> a dot in the exact middle of the screen -> the dot stretches into the
 *   wordmark's line -> VERSE slides out to the left and MATE to the right from behind the line,
 *   while the whole mark drifts sideways so that the finished wordmark ends centred (the line is
 *   not in the middle of the wordmark: VERSE is wider than MATE)
 *
 * Then the finished wordmark is held for a moment and the overlay fades to show the app.
 *
 * iOS cannot animate its launch screen, so that screen is the plain page colour (app.config.js)
 * and this overlay takes over from it: it covers the app from the first frame and starts moving
 * when `playing` turns true, which is when the launch screen has been hidden. The app is still
 * putting its first screen on the display for about half a second after that, and whatever is
 * moving then stands still for a quarter of a second. So the page stays blank a little longer and
 * the drawing starts when that is over. (A dot that came at once and rested was tried: it felt
 * wrong.)
 *
 * With Reduce Motion on nothing moves: the finished wordmark is there for a second, then the app.
 */

import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  type EasingFunction,
  type EasingFunctionFactory,
  interpolate,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/contexts/ThemeContext';
import { animationDurations } from '@/theme/tokens';

const darkLogo = require('@/assets/images/logo/white-large-logo.png');
const lightLogo = require('@/assets/images/logo/large-logo.png');

/**
 * How long the page stays blank before the dot. It covers the moment the app puts its first
 * screen on the display, which freezes anything that is moving (see above).
 */
export const LAUNCH_PAUSE_MS = 400;
/** How long the wordmark takes to draw itself, and how long it then stays before the app shows */
export const LAUNCH_ANIMATION_MS = 1500;
export const LAUNCH_HOLD_MS = 450;
/** How long the overlay takes to fade and show the app */
export const LAUNCH_FADE_MS = 250;
/**
 * With Reduce Motion on nothing is drawn, so the finished wordmark is all there is to see. It
 * stays this long: for the short hold alone it would be a flash.
 */
export const LAUNCH_STILL_MS = 1000;

/**
 * The wordmark picture is 828 x 226. In it VERSE ends where the line starts, at 449; the line is 7
 * wide (449 to 456, centre 452.5); MATE runs from 456 to the right edge. Shown 220 wide, the size
 * of the launch screen's wordmark before this animation replaced it.
 */
const ART = { width: 828, height: 226, lineStart: 449, lineEnd: 456 };
const WIDTH = 220;
const SCALE = WIDTH / ART.width;
const HEIGHT = ART.height * SCALE;
const LINE_WIDTH = (ART.lineEnd - ART.lineStart) * SCALE;
const LINE_CENTRE = ((ART.lineStart + ART.lineEnd) / 2) * SCALE;
const VERSE_WIDTH = ART.lineStart * SCALE;
const MATE_LEFT = ART.lineEnd * SCALE;
const MATE_WIDTH = WIDTH - MATE_LEFT;
/** How far the line sits to the right of the wordmark's middle: the mark starts this far left */
const DRIFT = LINE_CENTRE - WIDTH / 2;
/**
 * While a word is still behind the line its picture is parked this much further out. Parked
 * exactly at the window's edge, a sliver of it showed where the edge falls between two pixels:
 * the ends of the letters, as specks above and below the dot.
 */
const PARKED = 4;
/** The line starts as short as the dot is tall, as a part of its full height */
const LINE_START = LINE_WIDTH / HEIGHT;

/**
 * The steps, as parts of the drawing's length; all of them start `LAUNCH_PAUSE_MS` later than
 * written here. The dot does not rest: the line starts to grow while the dot is still fading in.
 */
const STEP = {
  dot: { from: 0, to: 0.07 },
  line: { from: 0.035, to: 0.475 },
  words: { from: 0.45, to: 1 },
} as const;

const glide = Easing.bezier(0.65, 0, 0.35, 1);
/** For the line: moving from its first frame, then a long soft landing. `glide` starts too slowly
 * here and reads as a pause after the dot. */
const grow = Easing.bezier(0.25, 0.1, 0.25, 1);

export interface LaunchAnimationProps {
  /** False while the system launch screen is still up: the overlay waits as a blank page */
  playing: boolean;
  /** Called once the overlay has faded out, so it can be taken off the screen */
  onDone: () => void;
}

export function LaunchAnimation({ playing, onDone }: LaunchAnimationProps) {
  const { colors, mode } = useTheme();
  const reduceMotion = useReducedMotion();
  /** The wordmark's own ink, as in its two pictures: black on the light page, white on the dark */
  const lineInk = mode === 'dark' ? colors.white : colors.black;

  const dot = useSharedValue(0);
  const line = useSharedValue(0);
  const words = useSharedValue(0);
  const shown = useSharedValue(1);

  useEffect(() => {
    if (!playing) return;
    // With Reduce Motion on, the finished wordmark is simply there, and for longer than the hold
    const length = reduceMotion ? 0 : LAUNCH_ANIMATION_MS;
    const pause = reduceMotion ? 0 : LAUNCH_PAUSE_MS;
    const hold = reduceMotion ? LAUNCH_STILL_MS : LAUNCH_HOLD_MS;
    if (reduceMotion) {
      dot.value = 1;
      line.value = 1;
      words.value = 1;
    } else {
      const step = (
        part: { from: number; to: number },
        easing: EasingFunction | EasingFunctionFactory = glide
      ) =>
        withDelay(
          pause + part.from * length,
          withTiming(1, { duration: (part.to - part.from) * length, easing })
        );
      dot.value = step(STEP.dot, Easing.out(Easing.cubic));
      line.value = step(STEP.line, grow);
      words.value = step(STEP.words);
    }
    // The hold and the fade are not motion and must not be skipped. With Reduce Motion on the
    // animation library ends every delay at once and jumps every animation to its end, unless
    // told otherwise: the overlay was gone before the wordmark had been seen
    shown.value = withDelay(
      pause + length + hold,
      withTiming(0, { duration: LAUNCH_FADE_MS, reduceMotion: ReduceMotion.Never }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
      ReduceMotion.Never
    );
    // If the fade is cut short (the app is sent to the background mid-way), the overlay must
    // still go: nothing under it can be touched while it is up
    const lastResort = setTimeout(
      onDone,
      pause + length + hold + LAUNCH_FADE_MS + animationDurations.slow
    );
    return () => clearTimeout(lastResort);
  }, [playing, reduceMotion, dot, line, words, shown, onDone]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(words.value, [0, 1], [-DRIFT, 0]) }],
  }));
  // Only opacity and transforms move here. A height that changes has to wait for the app's own
  // layout work, and the first screen is being built under this page at that very moment: the
  // line stood still for a third of a second after the dot, then jumped.
  const dotStyle = useAnimatedStyle(() => ({ opacity: dot.value }));
  const lineStyle = useAnimatedStyle(() => ({
    opacity: line.value > 0 ? 1 : 0,
    transform: [{ scaleY: interpolate(line.value, [0, 1], [LINE_START, 1]) }],
  }));
  const verseStyle = useAnimatedStyle(() => ({
    opacity: words.value > 0 ? 1 : 0,
    transform: [{ translateX: interpolate(words.value, [0, 1], [VERSE_WIDTH + PARKED, 0]) }],
  }));
  const mateStyle = useAnimatedStyle(() => ({
    opacity: words.value > 0 ? 1 : 0,
    transform: [{ translateX: interpolate(words.value, [0, 1], [-MATE_WIDTH - PARKED, 0]) }],
  }));

  const logo = mode === 'dark' ? darkLogo : lightLogo;

  return (
    <Animated.View
      style={[styles.overlay, { backgroundColor: colors.background }, overlayStyle]}
      // Nothing under it can be used until it is gone
      pointerEvents="auto"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="launch-animation"
    >
      <Animated.View style={[styles.mark, markStyle]}>
        {/* Each word is the wordmark picture seen through a window that stops at the line, so
            the word appears to come out from behind it */}
        <View style={styles.verseWindow}>
          <Animated.View style={[styles.picture, verseStyle]}>
            <Image source={logo} style={styles.picture} contentFit="fill" />
          </Animated.View>
        </View>
        <View style={styles.mateWindow}>
          <Animated.View style={[styles.picture, styles.matePicture, mateStyle]}>
            <Image source={logo} style={styles.picture} contentFit="fill" />
          </Animated.View>
        </View>
        {/* The dot is as wide as the line is thick; the line grows out of it, up and down */}
        <Animated.View style={[styles.dot, { backgroundColor: lineInk }, dotStyle]} />
        <Animated.View style={[styles.line, { backgroundColor: lineInk }, lineStyle]} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { width: WIDTH, height: HEIGHT },
  verseWindow: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: VERSE_WIDTH,
    height: HEIGHT,
    overflow: 'hidden',
  },
  mateWindow: {
    position: 'absolute',
    left: MATE_LEFT,
    top: 0,
    width: MATE_WIDTH,
    height: HEIGHT,
    overflow: 'hidden',
  },
  picture: { width: WIDTH, height: HEIGHT },
  matePicture: { marginLeft: -MATE_LEFT },
  dot: {
    position: 'absolute',
    left: LINE_CENTRE - LINE_WIDTH / 2,
    top: (HEIGHT - LINE_WIDTH) / 2,
    width: LINE_WIDTH,
    height: LINE_WIDTH,
    borderRadius: LINE_WIDTH / 2,
  },
  line: {
    position: 'absolute',
    left: LINE_CENTRE - LINE_WIDTH / 2,
    top: 0,
    width: LINE_WIDTH,
    height: HEIGHT,
  },
});

/**
 * TASK-017: persistent mini-player pinned to the bottom of the screen
 * (br-audio-011: cross-nav continuity — survives screen changes
 * because it's mounted above the navigator).
 *
 * It sits flush on whatever the current screen pins to `bottom: 0` — the
 * reader's progress bar, nothing elsewhere — reported through
 * BottomBarInsetContext. See the comment on `bottomBarInset` below.
 *
 * DELIBERATELY SPARSE. The first version carried the reference, the live
 * verse, the version name, a progress track, an elapsed/duration readout, a
 * speed control, play/pause and a close button — three rows of information and
 * three buttons, pinned over the text you were trying to read. The tester
 * asked to "make this a bit cleaner" and specified what survives:
 *
 *     Mark 8            ▶            1.25×
 *
 * with a hairline progress line, and nothing else. Tap the
 * play button to play/pause, tap the speed to cycle it, tap anywhere else on
 * the bar to expand. Everything that was dropped — scrubber, timings, skip, voice, sleep
 * timer, close — lives in the expanded player, which is one tap away.
 *
 * It is drawn as a small drawer: the drawer's top corners, edge line and handle, because it
 * behaves as one (drag it down to close it, tap it to open it fully). The progress line was on the
 * bar's top edge; a rounded top cannot carry it, so it sits under the controls.
 */
import { usePathname } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nextSpeed, SPEED_OPTIONS } from '@/components/bible/AudioInlineEntry';
import { DrawerHandle } from '@/components/ui/DrawerHeader';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { trackDisplayLabel, useAudioPlayer } from '@/contexts/AudioPlayerContext';
import { useBottomBarInset, useReportAudioDockHeight } from '@/contexts/BottomBarInsetContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useModalSheetSides } from '@/hooks/use-modal-side-insets';
import { useBibleTestaments } from '@/src/api';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontWeights,
  iconSizes,
  interaction,
  radii,
  shadowsOf,
  shapeSpecs,
  typography,
} from '@/theme/tokens';

/** Space kept above the bar for its shadow (the shadow's blur plus its upward offset). */
const SHADOW_ROOM = 24;

/**
 * The height of the row of controls: the smallest size a control may be tapped at. With the
 * drawer's handle above it and the progress line under it the bar comes to about 60, before the
 * safe-area inset. Tester asked for ~56–64.
 */
const BAR_HEIGHT = interaction.minTapSize;

/** How far (dp) or how fast a downward drag must go to dismiss the bar. */
const DISMISS_DISTANCE = 40;
const DISMISS_VELOCITY = 0.5;

/** Whether a released drag is a dismissal: far enough, or flicked fast enough, downward. */
export function isDismissDrag(dy: number, vy: number): boolean {
  return dy > DISMISS_DISTANCE || vy > DISMISS_VELOCITY;
}

/** Whether a released drag opens the full player: far enough, or flicked fast enough, upward. */
export function isExpandDrag(dy: number, vy: number): boolean {
  return dy < -DISMISS_DISTANCE || vy < -DISMISS_VELOCITY;
}

/** Whether a move is ours to claim: clearly vertical, up or down, so taps still land. */
export function claimsDrag(dx: number, dy: number): boolean {
  return Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx);
}

/**
 * Screens the dock stays out of. Playback PAUSES there (see below).
 *
 * - `/jesus`: its own reader, with its own passages on screen.
 * - Settings and the pages opened from it: "the audio bottom prob shouldn't
 *   transfer over to settings" (Andy, build 119) — it sat over the bottom of
 *   the page, and a settings screen is not somewhere you are listening.
 */
const HIDDEN_ROUTE_PREFIXES = [
  '/jesus',
  '/settings',
  '/blocked-people',
  '/manage-downloads',
  '/widget-info',
];

export function dockHiddenOn(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return HIDDEN_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function formatSpeed(speed: number): string {
  return `${speed % 1 === 0 ? speed.toFixed(0) : speed}×`;
}

export function AudioDockBar() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  /**
   * Sit flush on whatever the screen pins to its bottom edge — the reader's
   * progress bar, or nothing at all elsewhere — so no strip of the page shows
   * through underneath the player. The safe-area inset becomes padding inside
   * the bar instead of a gap below it, for the same reason.
   */
  const bottomBarInset = useBottomBarInset();
  // The bar is mounted beside the pages, not inside them, so it keeps clear of the side insets
  // itself (iPhone Duo's system rail) and ends where the page under it ends, like every drawer
  const sheetSides = useModalSheetSides();
  const styles = useMemo(
    () => createStyles(colors, bottomBarInset, bottomBarInset > 0 ? 0 : insets.bottom),
    [colors, bottomBarInset, insets.bottom]
  );
  const player = useAudioPlayer();
  const track = player.currentTrack;
  const state = player.playbackState;

  /**
   * "Mark 8", not "MRK 8".
   *
   * `book_usfm` is the code the Bible Brain fileset is ADDRESSED by; it is not
   * a label, and shipping it put "JHN 19" under the reader. The books metadata
   * is already cached for the navigation modal, so resolving `book_id` through
   * it costs nothing and gives the same name the header shows. Falls back to
   * the code if the metadata has not landed — a slightly wrong label beats an
   * empty bar.
   */
  const { data: books = [] } = useBibleTestaments(undefined, {});
  const bookName = useMemo(
    () => books.find((b) => b.id === track?.book_id)?.name ?? null,
    [books, track?.book_id]
  );

  /**
   * Routes the dock stays out of.
   *
   * The dock is deliberately mounted above the navigator so playback survives
   * screen changes (br-audio-011), and that is right for the reader and the
   * hub — you keep listening while you move around. `HIDDEN_ROUTE_PREFIXES`
   * lists the exceptions: the Jesus feature (its OWN reader — a bar reading
   * "JHN 19" pinned under a Luke 2 event contradicts it) and settings.
   *
   * Paused, not stopped. Audio playing on with no control on screen was the
   * wrong half of "hidden": you could not pause it from where you were. So
   * entering one of these screens pauses playback and keeps the track; back
   * in the reader the bar is there again, paused where it left off, one tap
   * from resuming. Ending the track entirely is the swipe-down, below.
   */
  const pathname = usePathname();
  const hiddenHere = dockHiddenOn(pathname);
  const pauseRef = useRef(player.pause);
  pauseRef.current = player.pause;
  const stateRef = useRef(state);
  stateRef.current = state;
  // Only on the way IN. Playback started while already on one of these
  // screens — from the lock screen, Control Center or headphones — is a
  // deliberate choice and must not be paused straight back.
  const wasHiddenRef = useRef(false);
  useEffect(() => {
    if (hiddenHere && !wasHiddenRef.current) {
      const now = stateRef.current;
      if (now === 'playing' || now === 'loading') void pauseRef.current();
    }
    wasHiddenRef.current = hiddenHere;
  }, [hiddenHere]);

  /**
   * Swipe down to dismiss — stops playback and removes the bar.
   *
   * "No way to swipe it away to make it disappear (even on bible page)" /
   * "swipe down to eliminate". Until now the only way out was the full player.
   * Claimed only on a clearly vertical drag, so a tap still reaches
   * play, speed and expand; a short or sideways drag springs back.
   *
   * Swipe up to open the full player, as a drawer opens. The bar does not follow the finger
   * upward (the full player is a drawer of its own and rises in its place): the full player
   * opens as soon as the drag has gone far enough, or on a quick flick.
   */
  const dragY = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(player.close);
  closeRef.current = player.close;
  const expandRef = useRef(player.openFullScreen);
  expandRef.current = player.openFullScreen;
  /** Set once an upward drag has opened the full player, so one drag opens it once */
  const expandedByDragRef = useRef(false);
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => claimsDrag(g.dx, g.dy),
        onPanResponderGrant: () => {
          expandedByDragRef.current = false;
        },
        onPanResponderMove: (_, g) => {
          dragY.setValue(Math.max(0, g.dy));
          if (!expandedByDragRef.current && isExpandDrag(g.dy, 0)) {
            expandedByDragRef.current = true;
            expandRef.current();
          }
        },
        onPanResponderRelease: (_, g) => {
          if (!expandedByDragRef.current && isExpandDrag(g.dy, g.vy)) {
            expandRef.current();
            Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
          } else if (isDismissDrag(g.dy, g.vy)) {
            Animated.timing(dragY, {
              toValue: BAR_HEIGHT * 3,
              duration: 160,
              useNativeDriver: true,
            }).start(() => {
              void closeRef.current();
              dragY.setValue(0);
            });
          } else {
            Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [dragY]
  );

  const onScreen = !!track && player.dockVisible && !hiddenHere;
  const reportHeight = useReportAudioDockHeight();
  useEffect(() => {
    if (!onScreen) reportHeight(0);
  }, [onScreen, reportHeight]);

  if (!track || !onScreen) return null;

  const progress =
    player.durationSeconds > 0 ? Math.min(1, player.elapsedSeconds / player.durationSeconds) : 0;

  const label = trackDisplayLabel(track);
  const isPlaying = state === 'playing';
  const isBuffering = state === 'loading';

  return (
    <Animated.View
      style={[styles.shadowClip, sheetSides, { transform: [{ translateY: dragY }] }]}
      pointerEvents="box-none"
    >
      <View
        accessibilityRole="toolbar"
        accessibilityLabel="Audio player"
        accessibilityHint="Swipe up to open the full player. Swipe down to stop and close the player"
        style={styles.container}
        onLayout={(event) => reportHeight(event.nativeEvent.layout.height)}
        testID="audio-dock"
        {...panResponder.panHandlers}
      >
        {/* Tapping anywhere on the bar that is not a control expands the player: this lies under
          everything else, and only the play button and the speed take a touch of their own. The
          rest lets it through (`pointerEvents`), down to the bar's bottom edge. */}
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={`Open full audio player. ${label.primary}, ${label.secondary}`}
          feedback="none"
          style={StyleSheet.absoluteFill}
          onPress={() => player.openFullScreen()}
          testID="audio-dock-expand"
        />

        <View style={styles.handleSlot} pointerEvents="none">
          <DrawerHandle />
        </View>

        {/*
        Three columns of EQUAL width, so play sits on the true centre line of
        the bar rather than wherever the reference happens to end. Asked for as
        "let's just put play in middle" — speed deliberately stays on the right,
        which is the half of that question the tester answered explicitly.
      */}
        <View pointerEvents="box-none">
          <View style={styles.row} pointerEvents="box-none">
            <View style={styles.body} pointerEvents="none">
              {/* The reference alone. The version name is in the expanded player,
              where there is room for it — "English Standard Version®" was long
              enough to eat this whole line. */}
              <Text style={styles.title} numberOfLines={1}>
                {bookName ? `${bookName} ${track.chapter_number}` : label.secondary}
              </Text>
            </View>

            <View style={styles.centreSlot} pointerEvents="box-none">
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={isBuffering ? 'Buffering' : isPlaying ? 'Pause' : 'Play'}
                accessibilityState={{ busy: isBuffering }}
                style={styles.iconButton}
                disabled={isBuffering}
                onPress={() => (isPlaying ? player.pause() : player.play())}
                testID="audio-dock-play-toggle"
              >
                {isBuffering ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.textPrimary}
                    testID="audio-dock-buffering-indicator"
                  />
                ) : (
                  <Icon
                    name={isPlaying ? 'pause' : 'play'}
                    size={iconSizes.header}
                    color={colors.textPrimary}
                  />
                )}
              </Tappable>
            </View>

            <View style={styles.endSlot} pointerEvents="box-none">
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={`Playback speed ${formatSpeed(player.speed)}, tap to change`}
                accessibilityHint={`Cycles through ${SPEED_OPTIONS.map(formatSpeed).join(', ')}`}
                style={styles.speedButton}
                onPress={() => player.setSpeed(nextSpeed(player.speed))}
                testID="audio-dock-speed"
              >
                <Text style={styles.speedText}>{formatSpeed(player.speed)}</Text>
              </Tappable>
            </View>
          </View>

          {/* Progress as a fine line under the controls, as wide as they are: the drawer's
            rounded top has no straight edge to carry it. */}
          <View style={styles.progressTrack} pointerEvents="none" testID="audio-dock-progress">
            <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  bottomOffset: number,
  safeAreaPadding: number
) {
  return StyleSheet.create({
    /**
     * Holds the bar and cuts its shadow off at the bar's bottom edge. The shadow is for lifting
     * the bar off the page above it; left alone it also fell on the reader's progress strip
     * underneath, which has the bar's fill, and darkened it into a separate band. The room above
     * the bar is where the shadow shows; touches pass through it to the page.
     */
    shadowClip: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: bottomOffset,
      paddingTop: SHADOW_ROOM,
      overflow: 'hidden',
    },
    container: {
      // Clear of the home indicator AND the screen's bottom curve: the safe
      // area alone still left the controls sitting on the curve on a phone
      // with rounded corners ("raise up a bit so it's not on the curve of
      // phones"). The extra only applies where there IS a curve — a device
      // reporting no bottom inset is flat-edged and needs none.
      paddingBottom: safeAreaPadding > 0 ? safeAreaPadding + 8 : 8,
      backgroundColor: colors.backgroundElevated,
      // The drawer's shape: its top corners and the fine line round its edge
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderTopRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      // shadow for elevation feel
      ...shadowsOf(colors).sheet,
    },
    handleSlot: {
      paddingTop: drawerSpecs.handleTop,
    },
    row: {
      height: BAR_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    // Equal thirds: the play button lands on the bar's centre line no matter
    // how long the reference is.
    body: {
      flex: 1,
      justifyContent: 'center',
      alignSelf: 'stretch',
    },
    centreSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    endSlot: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
    title: {
      ...typography.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    progressTrack: {
      height: 2,
      marginHorizontal: drawerSpecs.sidePadding,
      borderRadius: radii.full,
      backgroundColor: colors.control,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: colors.gold,
    },
    iconButton: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // The label ends on the drawer's side margin, where the title starts on the other side
    speedButton: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    // A text button: the button label size and weight, so the reference stays the title.
    speedText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
  });
}

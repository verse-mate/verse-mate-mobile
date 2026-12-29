/**
 * TASK-017: the full audio player (mobile equivalent of web's
 * AudioFullSheet). Opens from the dock bar tap. Provides ±15s skip,
 * speed menu, scrubber, and resume chip when applicable.
 *
 * It rises from the bottom, so it is built as a drawer like every other one:
 * the shared header (handle, gold name, round button: a down chevron here, because
 * it folds the player back into its bar rather than ending anything), the drawer
 * corner and fill, the blurred page behind it, and the shared motion. It is
 * as tall as its content rather than a full page.
 *
 * Only the header is the drag area for swipe-to-close: the scrubber below it
 * is dragged sideways, and a drawer that also moved under that finger would
 * slide away mid-scrub.
 *
 * Wires AUDIO_PLAYBACK_SEEK + AUDIO_SPEED_CHANGED analytics events
 * (br-audio-014).
 */
import Slider from '@react-native-community/slider';
import { useMemo } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { trackDisplayLabel, useAudioPlayer } from '@/contexts/AudioPlayerContext';
import { useDrawerMotion } from '@/hooks/use-drawer-motion';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSheetSides } from '@/hooks/use-modal-side-insets';
import { trackAudioSeek, trackAudioSpeedChanged } from '@/lib/analytics/audio-events';
import type { ResumeProgress } from '@/lib/audio/audioApi';
import { useRatingPromptBlocker } from '@/lib/rating-prompt/blockers';
import { useBibleTestaments } from '@/src/api';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontWeights,
  iconSizes,
  radii,
  shapeSpecs,
  typography,
} from '@/theme/tokens';

const SPEEDS = [0.5, 1, 1.25, 1.5, 2];

function formatTime(seconds: number): string {
  const mm = Math.floor(seconds / 60);
  const ss = Math.floor(seconds % 60);
  return `${mm}:${ss.toString().padStart(2, '0')}`;
}

export interface AudioFullScreenProps {
  /** Resume position from the AudioPlayerRoot wrapper, may be null. */
  resumeProgress: ResumeProgress | null;
  consumeResume: () => ResumeProgress | null;
  dismissResume: () => void;
}

export function AudioFullScreen(props: AudioFullScreenProps) {
  const { colors } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const modalSheetSides = useModalSheetSides();
  const styles = useMemo(() => createStyles(colors, insets.bottom), [colors, insets.bottom]);
  const player = useAudioPlayer();
  const track = player.currentTrack;
  const isOpen = player.fullScreenOpen;
  const close = () => player.closeFullScreen();
  const motion = useDrawerMotion(isOpen && !!track, close);
  useRatingPromptBlocker(isOpen && !!track);
  const label = track ? trackDisplayLabel(track) : null;
  /**
   * "Mark 8", not "MRK 8". `book_usfm` is the code the Bible Brain fileset is
   * addressed by, not a label. Falls back to the code so a slow catalogue
   * never leaves the headline blank.
   */
  const { data: books = [] } = useBibleTestaments(undefined, {});
  const headline = useMemo(() => {
    const name = books.find((b) => b.id === track?.book_id)?.name;
    return name && track ? `${name} ${track.chapter_number}` : (label?.secondary ?? '');
  }, [books, track, label?.secondary]);
  /**
   * Audio analytics events are keyed on an explanation id. Scripture narration
   * (Bible Brain) has no explanation row, so these events are emitted only for
   * explanation playback rather than invented for scripture.
   */
  const explanationId = track?.kind === 'explanation' ? track.explanation_id : null;
  const seekAnalytics = (args: Omit<Parameters<typeof trackAudioSeek>[0], 'explanationId'>) => {
    if (explanationId === null) return;
    trackAudioSeek({ explanationId, ...args });
  };
  const speedAnalytics = (
    args: Omit<Parameters<typeof trackAudioSpeedChanged>[0], 'explanationId'>
  ) => {
    if (explanationId === null) return;
    trackAudioSpeedChanged({ explanationId, ...args });
  };

  if (!motion.mounted) return null;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible
      transparent
      animationType="none"
      onRequestClose={close}
    >
      <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}>
        <Pressable
          accessibilityLabel="Close full audio player"
          style={StyleSheet.absoluteFill}
          onPress={close}
          testID="audio-player-backdrop"
        >
          <BlurredBackdrop />
        </Pressable>
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[styles.sheet, modalSheetSides, motion.sheetStyle]}
      >
        <DrawerHeader
          title="Now Playing"
          onClose={close}
          panHandlers={motion.panHandlers}
          closeIcon="chevron-down"
          closeAccessibilityLabel="Close full audio player"
          closeTestID="audio-player-close"
        />
        <View style={styles.container}>
          {/* Reference first, version second — "Mark 8" then the version. The
              reference is what the listener is tracking; the version is
              provenance, and leading with it made the big line read as the
              least specific thing on screen.

              The book NAME, not the USFM code: `label.secondary` is
              "<book_usfm> <chapter>", which rendered "MRK 8" here exactly as it
              rendered "JHN 19" in the dock. Same catalogue lookup, same
              fallback when it has not landed. */}
          <View style={styles.titleBlock}>
            <Text style={styles.type}>{headline}</Text>
            <Text style={styles.chapter}>{label?.primary ?? ''}</Text>
          </View>

          <Slider
            style={styles.scrubber}
            minimumValue={0}
            maximumValue={player.durationSeconds || 0}
            step={0.1}
            value={player.elapsedSeconds}
            minimumTrackTintColor={colors.gold}
            maximumTrackTintColor={colors.border}
            onSlidingComplete={(to) => {
              const from = player.elapsedSeconds;
              player.seek(to);
              seekAnalytics({
                fromSeconds: from,
                toSeconds: to,
                direction: to >= from ? 'forward' : 'backward',
              });
            }}
            accessibilityLabel="Playback position"
          />
          {/* Elapsed under the scrubber's start, length under its end */}
          <View style={styles.timesRow}>
            <Text style={styles.times}>{formatTime(player.elapsedSeconds)}</Text>
            <Text style={styles.times}>{formatTime(player.durationSeconds)}</Text>
          </View>

          <View style={styles.controlsRow}>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel="Rewind 15 seconds"
              style={styles.iconButton}
              onPress={() => {
                const from = player.elapsedSeconds;
                player.seekRelative(-15).then(() => {
                  seekAnalytics({
                    fromSeconds: from,
                    toSeconds: Math.max(0, from - 15),
                    direction: 'backward',
                  });
                });
              }}
            >
              <Text style={styles.skipText}>−15s</Text>
            </Tappable>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={player.playbackState === 'playing' ? 'Pause' : 'Play'}
              style={[styles.iconButton, styles.playLarge]}
              onPress={() => (player.playbackState === 'playing' ? player.pause() : player.play())}
            >
              <Icon
                name={player.playbackState === 'playing' ? 'pause' : 'play'}
                size={iconSizes.large}
                color={colors.textPrimary}
              />
            </Tappable>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel="Forward 15 seconds"
              style={styles.iconButton}
              onPress={() => {
                const from = player.elapsedSeconds;
                player.seekRelative(15).then(() => {
                  seekAnalytics({
                    fromSeconds: from,
                    toSeconds: Math.min(player.durationSeconds, from + 15),
                    direction: 'forward',
                  });
                });
              }}
            >
              <Text style={styles.skipText}>+15s</Text>
            </Tappable>
          </View>

          {props.resumeProgress && player.playbackState !== 'playing' ? (
            <View style={styles.resumeRow}>
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={`Resume at ${formatTime(props.resumeProgress.position_seconds)}`}
                style={[styles.button, styles.buttonPrimary]}
                onPress={async () => {
                  const r = props.consumeResume();
                  if (!r) return;
                  await player.seek(r.position_seconds);
                  await player.play();
                }}
              >
                <Text style={styles.buttonPrimaryText}>
                  Resume at {formatTime(props.resumeProgress.position_seconds)}
                </Text>
              </Tappable>
              <Tappable
                accessibilityRole="button"
                accessibilityLabel="Restart from beginning"
                style={styles.button}
                onPress={async () => {
                  props.dismissResume();
                  await player.seek(0);
                  await player.play();
                }}
              >
                <Text style={styles.buttonText}>Restart</Text>
              </Tappable>
            </View>
          ) : null}

          <View style={styles.speedRow}>
            {SPEEDS.map((s) => {
              const active = player.speed === s;
              return (
                <Tappable
                  key={s}
                  accessibilityRole="button"
                  accessibilityLabel={`Set playback speed to ${s} times`}
                  accessibilityState={{ selected: active }}
                  style={[styles.speedButton, active && styles.speedButtonActive]}
                  onPress={() => {
                    const from = player.speed;
                    if (from === s) return;
                    player.setSpeed(s);
                    speedAnalytics({
                      fromSpeed: from,
                      toSpeed: s,
                    });
                  }}
                >
                  <Text style={[styles.speedText, active && styles.speedTextActive]}>{s}×</Text>
                </Tappable>
              );
            })}
          </View>

          {/* The one way out of listening that is on screen: the chevron above only folds
              this drawer back into the bar, and the bar's swipe-down is a gesture nobody is told
              about. Slides the drawer away first, then stops playback and removes the bar. */}
          <View style={styles.stopRow}>
            <DrawerWideButton
              icon="stop-circle-outline"
              label="Stop and Close"
              accessibilityLabel="Stop playing and close the player"
              onPress={() =>
                motion.dismiss(() => {
                  player.closeFullScreen();
                  void player.close();
                })
              }
              testID="audio-player-stop"
            />
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

function createStyles(colors: ReturnType<typeof useElevatedTheme>['colors'], bottomInset: number) {
  return StyleSheet.create({
    sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderTopRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    container: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
      gap: 16,
    },
    titleBlock: {
      alignItems: 'center',
    },
    type: {
      ...typography.heading,
      color: colors.textPrimary,
    },
    chapter: {
      ...typography.label,
      color: colors.textTertiary,
      marginTop: 4,
    },
    scrubber: {
      width: '100%',
      height: 40,
    },
    controlsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 32,
    },
    skipText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
    playLarge: {
      minWidth: 64,
      minHeight: 64,
      borderRadius: radii.full,
      // The drawer's own button grey: the drawer fill would not show on itself
      backgroundColor: colors.control,
    },
    iconButton: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // The five speeds share the drawer's width, edge to edge like the button under them
    speedRow: {
      flexDirection: 'row',
      gap: controlSpecs.gap,
      marginTop: 8,
    },
    speedButton: {
      flex: 1,
      minHeight: controlSpecs.height,
      borderRadius: controlSpecs.radius,
      // Button rule: grey fill, no outline; the chosen speed is gold
      backgroundColor: colors.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    speedButtonActive: {
      backgroundColor: colors.gold,
    },
    speedText: {
      ...typography.label,
      color: colors.textPrimary,
    },
    speedTextActive: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    resumeRow: {
      flexDirection: 'row',
      gap: controlSpecs.gap,
      justifyContent: 'center',
    },
    button: {
      minHeight: controlSpecs.height,
      paddingHorizontal: 16,
      borderRadius: controlSpecs.radius,
      backgroundColor: colors.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: {
      ...typography.body,
      color: colors.textPrimary,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
    },
    buttonPrimary: {
      backgroundColor: colors.gold,
      borderColor: colors.gold,
    },
    buttonPrimaryText: {
      ...typography.body,
      color: colors.onGold,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
    },
    stopRow: {
      // Last content to the drawer's action, less the column's own gap
      marginTop: drawerSpecs.contentToActions - 16,
    },
    timesRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      // Tucked up under the scrubber it belongs to, not a row of its own
      marginTop: -12,
    },
    times: {
      ...typography.label,
      color: colors.textTertiary,
      fontVariant: ['tabular-nums'],
    },
  });
}

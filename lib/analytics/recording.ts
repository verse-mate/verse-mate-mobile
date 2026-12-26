/**
 * Stops the screen recordings while a person's words, name or picture are on the screen.
 *
 * The black box the recorder draws over a masked view is not enough: it is drawn where the view is
 * now, over a picture of where it was a moment before, so whatever moves shows for a frame.
 */

import type { PostHog } from 'posthog-react-native';

type Recorder = Pick<
  PostHog,
  'onFeatureFlags' | 'startSessionRecording' | 'stopSessionRecording'
>;

const LEAVES_THE_SCREEN_MS = 1000;

let recorder: Recorder | null = null;
let shown = 0;
let resuming: ReturnType<typeof setTimeout> | undefined;

const stopWhileShown = () => {
  if (shown > 0) void recorder?.stopSessionRecording();
};

/** The recorder starts by itself with the app and each time its flags load */
export function watchRecorder(posthog: Recorder): () => void {
  recorder = posthog;
  stopWhileShown();
  const unsubscribe = posthog.onFeatureFlags(stopWhileShown);
  return () => {
    unsubscribe();
    recorder = null;
  };
}

/** Answers the way to go on recording, once what was private has left the screen */
export function pauseRecording(): () => void {
  shown += 1;
  clearTimeout(resuming);
  if (shown === 1) stopWhileShown();
  return () => {
    shown -= 1;
    if (shown > 0) return;
    resuming = setTimeout(() => void recorder?.startSessionRecording(), LEAVES_THE_SCREEN_MS);
  };
}

/**
 * Stops the screen recordings while a person's words, name or picture are on the screen.
 *
 * The black box the recorder draws over a masked view is not enough: it is drawn where the view is
 * now, over a picture of where it was a moment before, so whatever moves shows for a frame.
 */

import type { PostHog } from 'posthog-react-native';

type Recorder = Pick<
  PostHog,
  'isSessionReplayActive' | 'onFeatureFlags' | 'startSessionRecording' | 'stopSessionRecording'
>;

const LEAVES_THE_SCREEN_MS = 1000;

let recorder: Recorder | null = null;
let shown = 0;
let stoppedHere = false;
let recorderDecided = false;
let resuming: ReturnType<typeof setTimeout> | undefined;

const stopWhileShown = () => {
  if (!recorder || shown === 0) return;
  if (recorderDecided) {
    void recorder.isSessionReplayActive().then((wasRecording) => {
      stoppedHere ||= wasRecording;
    });
  } else {
    stoppedHere = true;
  }
  void recorder.stopSessionRecording();
};

/** It takes a moment to start. Private words that come back before that must not find it "not on" */
const goOnRecording = async () => {
  if (!recorder || !stoppedHere) return;
  recorderDecided = true;
  await recorder.startSessionRecording();
  const isOn = await recorder?.isSessionReplayActive();
  if (isOn && shown === 0) stoppedHere = false;
};

/**
 * The recorder starts by itself with the app and each time its flags load, unless this person is
 * not one it records. Stopped before it could decide, it never does, so it is started from here.
 */
export function watchRecorder(posthog: Recorder): () => void {
  recorder = posthog;
  recorderDecided = false;
  stoppedHere = false;
  stopWhileShown();
  const unsubscribe = posthog.onFeatureFlags(() => {
    if (shown === 0) recorderDecided = true;
    stopWhileShown();
  });
  return () => {
    unsubscribe();
    recorder = null;
  };
}

/** Answers the way to go on with a recording it stopped, once what was private has left the screen */
export function pauseRecording(): () => void {
  shown += 1;
  clearTimeout(resuming);
  if (shown === 1) stopWhileShown();
  return () => {
    shown -= 1;
    if (shown > 0) return;
    resuming = setTimeout(() => void goOnRecording(), LEAVES_THE_SCREEN_MS);
  };
}

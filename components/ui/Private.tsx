/**
 * Private
 *
 * A container whose content stays out of the screen recordings. Whatever shows a comment, a
 * person's name or picture, or what the check answered goes inside one of these.
 */

import { NavigationContext } from 'expo-router/react-navigation';
import { PostHogMaskView } from 'posthog-react-native';
import { type ComponentProps, useContext, useEffect } from 'react';
import { Platform, View } from 'react-native';
import { pauseRecording } from '@/lib/analytics/recording';

const Mask = PostHogMaskView as typeof View;

/**
 * On a swipe back the screen below is seen from the first touch, long before it has the focus. It
 * is told when that starts, and nothing at all when the person lets go and stays where they were.
 */
type ScreenBelow = {
  addListener: (
    event: 'transitionStart',
    listener: (event: { data: { closing: boolean } }) => void
  ) => () => void;
};

const LONGEST_SWIPE_MS = 10_000;

function Unrecorded(props: ComponentProps<typeof View>) {
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    if (!navigation) return pauseRecording();
    let resume: (() => void) | undefined;
    let swiping: ReturnType<typeof setTimeout> | undefined;
    const comesIn = () => {
      resume ??= pauseRecording();
    };
    const isGone = () => {
      resume?.();
      resume = undefined;
    };
    if (navigation.isFocused()) comesIn();
    const stopListening = [
      navigation.addListener('focus', comesIn),
      navigation.addListener('blur', isGone),
      (navigation as unknown as ScreenBelow).addListener('transitionStart', ({ data }) => {
        if (data.closing) return;
        comesIn();
        clearTimeout(swiping);
        swiping = setTimeout(() => {
          if (!navigation.isFocused()) isGone();
        }, LONGEST_SWIPE_MS);
      }),
    ];
    return () => {
      clearTimeout(swiping);
      for (const stop of stopListening) stop();
      isGone();
    };
  }, [navigation]);
  return <Mask {...props} />;
}

export const Private = Platform.OS === 'web' ? View : Unrecorded;

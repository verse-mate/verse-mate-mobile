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

function Unrecorded(props: ComponentProps<typeof View>) {
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    if (!navigation) return pauseRecording();
    let resume = navigation.isFocused() ? pauseRecording() : undefined;
    const stopListening = [
      navigation.addListener('focus', () => {
        resume ??= pauseRecording();
      }),
      navigation.addListener('blur', () => {
        resume?.();
        resume = undefined;
      }),
    ];
    return () => {
      for (const stop of stopListening) stop();
      resume?.();
    };
  }, [navigation]);
  return <Mask {...props} />;
}

export const Private = Platform.OS === 'web' ? View : Unrecorded;

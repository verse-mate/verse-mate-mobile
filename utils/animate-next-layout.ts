/**
 * animateNextLayout
 *
 * Call it right before a state change that makes something appear or disappear inside a drawer.
 * The next layout then moves instead of jumping: whatever changes size or place slides there
 * (the drawer grows to fit), what is new fades in, and what is removed fades out.
 *
 * It only smooths the change. If the system skips the animation, everything still ends up where
 * it belongs.
 */

import { LayoutAnimation } from 'react-native';
import { animationDurations } from '@/theme/tokens';

export function animateNextLayout(): void {
  LayoutAnimation.configureNext({
    duration: animationDurations.normal,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
}

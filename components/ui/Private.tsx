/**
 * Private
 *
 * A container whose content stays out of the screen recordings. Whatever shows a comment, a
 * person's name or picture, or what the check answered goes inside one of these.
 */

import { PostHogMaskView } from 'posthog-react-native';
import { Platform, View } from 'react-native';

export const Private = Platform.OS === 'web' ? View : (PostHogMaskView as typeof View);

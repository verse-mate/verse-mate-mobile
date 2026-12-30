/** Whether the phone's text is so large that things side by side no longer fit */

import { useWindowDimensions } from 'react-native';

const LARGE_TEXT = 1.35;

export const useLargeText = () => useWindowDimensions().fontScale > LARGE_TEXT;

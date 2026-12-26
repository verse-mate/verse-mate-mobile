/**
 * DialogTitle
 *
 * The title of a dialog or a sheet, read as a heading. It takes the focus when the dialog opens,
 * and again when a sheet moves on to its next step.
 *
 * One frame after it appears: on the web build the modal remembers what had the focus while it
 * mounts, and gives it back when it closes.
 */

import { type ComponentRef, useEffect, useRef } from 'react';
import { Platform, Text, type TextProps } from 'react-native';
import { takeFocus } from '@/utils/take-focus';

export function DialogTitle({ style, ...rest }: TextProps) {
  const title = useRef<ComponentRef<typeof Text>>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => takeFocus(title.current));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Text ref={title} accessibilityRole="header" {...ONLY_WEB} style={[style, NO_RING]} {...rest} />
  );
}

const WEB = Platform.OS === 'web';
const ONLY_WEB = WEB ? { tabIndex: -1 as const } : null;
const NO_RING = WEB ? ({ outlineStyle: 'none' } as object) : null;

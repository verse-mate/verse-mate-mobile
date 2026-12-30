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
import { CAN_TAKE_FOCUS, takeFocus } from '@/utils/take-focus';

export function DialogTitle({ style, ...rest }: TextProps) {
  const title = useRef<ComponentRef<typeof Text>>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => takeFocus(title.current));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Text
      ref={title}
      accessibilityRole="header"
      {...CAN_TAKE_FOCUS}
      style={[style, NO_RING]}
      {...rest}
    />
  );
}

const NO_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

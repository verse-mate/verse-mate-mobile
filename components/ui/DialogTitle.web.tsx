/**
 * DialogTitle (web)
 *
 * Takes the focus one frame after the dialog opens: the modal remembers what had the focus while
 * it mounts, and gives it back when it closes.
 */

import { type ComponentRef, useEffect, useRef } from 'react';
import { Text, type TextProps } from 'react-native';

export function DialogTitle({ style, ...rest }: TextProps) {
  const title = useRef<ComponentRef<typeof Text>>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => title.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Text ref={title} accessibilityRole="header" tabIndex={-1} style={[style, NO_RING]} {...rest} />
  );
}

const NO_RING = { outlineStyle: 'none' } as object;

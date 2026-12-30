/**
 * Keeps a conversation on its last lines while the reader is there: when something is added, and
 * when the keyboard or a taller box takes room from it. Elsewhere in it nothing moves.
 */

import { useCallback, useRef } from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
} from 'react-native';

const CLOSE_ENOUGH = 40;

export function useStayAtEnd(startsThere: boolean) {
  const scroller = useRef<ScrollViewInstance>(null);
  const atEnd = useRef(startsThere);
  const shown = useRef({ window: 0, content: 0, settled: false });

  const settle = () => {
    const { window, content, settled } = shown.current;
    if (!window || !content) return;
    if (atEnd.current) scroller.current?.scrollToEnd({ animated: settled });
    else atEnd.current = content <= window;
    shown.current.settled = true;
  };

  const stayAtEnd = useCallback(() => {
    atEnd.current = true;
    scroller.current?.scrollToEnd({ animated: true });
  }, []);

  return {
    stayAtEnd,
    scrolling: {
      ref: scroller,
      scrollEventThrottle: 100,
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        shown.current.window = nativeEvent.layout.height;
        settle();
      },
      onContentSizeChange: (_width: number, height: number) => {
        shown.current.content = height;
        settle();
      },
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { contentOffset, layoutMeasurement, contentSize } = nativeEvent;
        atEnd.current =
          contentOffset.y + layoutMeasurement.height >= contentSize.height - CLOSE_ENOUGH;
      },
    },
  };
}

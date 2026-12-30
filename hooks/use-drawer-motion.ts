/**
 * useDrawerMotion
 *
 * The one way a bottom drawer comes in and goes out: it rises on a soft spring while the dimmed
 * page fades in behind it, and leaves the same way. Dragging it down closes it.
 *
 *   const motion = useDrawerMotion(visible, onClose);
 *   if (!motion.mounted) return null;
 *
 *   <Modal visible animationType="none" transparent onRequestClose={onClose}>
 *     <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}> backdrop </Animated.View>
 *     <Animated.View style={[styles.sheet, motion.sheetStyle]} {...motion.panHandlers}> ... </Animated.View>
 *
 * Closing: when `visible` turns false the drawer animates out and only then unmounts, so a close
 * button can keep calling `onClose` directly. `dismiss` is for a drawer whose owner unmounts it the
 * moment `onClose` runs: it animates out first and calls `onClose` afterwards. `onClosing` runs as
 * soon as it begins to leave, for an owner that must not wait for the animation.
 *
 * The numbers live in `drawerSpecs.motion`. Built on React Native's own `Animated`, the same as the
 * insight, note and dictionary drawers.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, PanResponder, type PanResponderInstance } from 'react-native';
import { drawerSpecs } from '@/theme/tokens';

export interface DrawerMotion {
  /** Render nothing while this is false */
  mounted: boolean;
  /** For the dimmed, blurred backdrop */
  backdropStyle: { opacity: Animated.Value };
  /** For the drawer itself */
  sheetStyle: { transform: { translateY: Animated.Value }[] };
  /** Spread on the drawer so it can be dragged down to close; on its DrawerHeader when it scrolls */
  panHandlers: PanResponderInstance['panHandlers'];
  /** Animate out, then call `onClose` (or `after`, when given) */
  dismiss: (after?: () => void) => void;
}

const { spring, backdropInMs, backdropOutMs, closeMs, swipeToClose } = drawerSpecs.motion;

export function useDrawerMotion(
  visible: boolean,
  onClose: () => void,
  onClosing?: () => void
): DrawerMotion {
  const screenHeight = Dimensions.get('window').height;
  const translateY = useRef(new Animated.Value(screenHeight)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);

  // Whether a close is under way, and whether this drawer closed itself (drag, `dismiss`) and is
  // waiting for its owner to turn `visible` off
  const closing = useRef(false);
  const dismissed = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  const onClosingRef = useRef(onClosing);
  useEffect(() => {
    onCloseRef.current = onClose;
    onClosingRef.current = onClosing;
  }, [onClose, onClosing]);

  const open = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
    closing.current = false;
    setMounted(true);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: backdropInMs,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, ...spring }),
    ]).start();
  }, [backdropOpacity, translateY]);

  const close = useCallback(
    (after?: () => void) => {
      if (closing.current) return;
      closing.current = true;
      onClosingRef.current?.();
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: backdropOutMs,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: screenHeight,
          useNativeDriver: true,
          ...spring,
          overshootClamping: true,
          restDisplacementThreshold: 40,
          restSpeedThreshold: 40,
        }),
      ]).start();
      closeTimer.current = setTimeout(() => {
        closeTimer.current = null;
        closing.current = false;
        translateY.setValue(screenHeight);
        setMounted(false);
        after?.();
      }, closeMs);
    },
    [backdropOpacity, translateY, screenHeight]
  );

  useEffect(() => {
    if (!visible) dismissed.current = false;
    if (visible && !mounted && !dismissed.current) open();
    else if (!visible && mounted) close();
  }, [visible, mounted, open, close]);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    []
  );

  const dismiss = useCallback(
    (after?: () => void) => {
      dismissed.current = true;
      close(after ?? (() => onCloseRef.current()));
    },
    [close]
  );

  const dismissRef = useRef(dismiss);
  useEffect(() => {
    dismissRef.current = dismiss;
  }, [dismiss]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 5,
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) translateY.setValue(gesture.dy);
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > swipeToClose) {
            dismissRef.current();
          } else if (gesture.dy > 0) {
            Animated.spring(translateY, { toValue: 0, useNativeDriver: true, ...spring }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true, ...spring }).start();
        },
      }),
    [translateY]
  );

  return {
    mounted,
    backdropStyle: { opacity: backdropOpacity },
    sheetStyle: { transform: [{ translateY }] },
    panHandlers: panResponder.panHandlers,
    dismiss,
  };
}

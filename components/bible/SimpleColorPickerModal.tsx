/**
 * SimpleColorPickerModal Component
 *
 * A simple bottom sheet modal for selecting a highlight color.
 * Used when saving a verse as a highlight from the verse insight tooltip.
 *
 * Features:
 * - Bottom sheet with slide-up animation
 * - Color picker grid (9 colors)
 * - Save button; the header's close button cancels
 * - Swipe-to-dismiss gesture
 * - Identical animations/UX to AutoHighlightTooltip
 */

import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Tappable } from '@/components/ui/Tappable';
import { DEFAULT_HIGHLIGHT_COLOR, type HighlightColor } from '@/constants/highlight-colors';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontWeights,
  type getColors,
  shapeSpecs,
  spacing,
} from '@/theme/tokens';
import { HighlightColorPicker } from './HighlightColorPicker';

interface SimpleColorPickerModalProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Callback to close modal */
  onClose: () => void;
  /** Callback when user saves with selected color */
  onSave: (color: HighlightColor) => void;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
}

/**
 * SimpleColorPickerModal Component
 *
 * Bottom sheet modal for selecting a highlight color.
 */
export function SimpleColorPickerModal({
  visible,
  onClose,
  onSave,
  useModal = true,
}: SimpleColorPickerModalProps) {
  const { colors } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const { isTablet, useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth } = useWindowDimensions();

  // Calculate dynamic width for tooltip positioning
  // In split view: align over the insights panel (right panel)
  // In tablet landscape full screen: position on right side with fixed 50% width
  const tooltipWidth =
    useSplitView && splitViewMode !== 'left-full'
      ? windowWidth * (1 - splitRatio)
      : isTablet
        ? windowWidth * 0.5
        : undefined;

  const styles = createStyles(colors, insets.bottom, tooltipWidth);

  // Internal visibility state to keep Modal mounted during exit animation
  const [internalVisible, setInternalVisible] = useState(visible);

  // Selected color state
  const [selectedColor, setSelectedColor] = useState<HighlightColor>(DEFAULT_HIGHLIGHT_COLOR);

  // Get screen height to start modal completely off-screen
  const screenHeight = Dimensions.get('window').height;

  // Animated values
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(screenHeight)).current;

  // Helper to animate open
  const animateOpen = () => {
    setInternalVisible(true);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        damping: 20,
        stiffness: 90,
      }),
    ]).start();
  };

  // Helper to animate close
  const animateClose = (callback?: () => void) => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: screenHeight,
        useNativeDriver: true,
        damping: 20,
        stiffness: 90,
        overshootClamping: true,
        restDisplacementThreshold: 40,
        restSpeedThreshold: 40,
      }),
    ]).start();

    // Force cleanup after 150ms to prevent "spring tail" blocking the UI
    setTimeout(() => {
      setInternalVisible(false);
      setSelectedColor(DEFAULT_HIGHLIGHT_COLOR); // Reset color
      if (callback) callback();
    }, 150);
  };

  // Watch for prop changes to trigger animations
  useEffect(() => {
    if (visible) {
      animateOpen();
    } else if (internalVisible) {
      animateClose();
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of animateOpen/animateClose
  }, [visible, animateOpen, animateClose, internalVisible]);

  // Handle explicit dismiss (user action)
  const handleDismiss = () => {
    animateClose(() => {
      onClose();
    });
  };

  // Handle save
  const handleSave = () => {
    animateClose(() => {
      onSave(selectedColor);
    });
  };

  // Keep refs for PanResponder closure
  const dismissRef = useRef(handleDismiss);
  useEffect(() => {
    dismissRef.current = handleDismiss;
  });

  // Pan responder for swipe-to-dismiss
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderMove: (_, gestureState) => {
        // Only allow downward drag
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        // Swipe Down -> Dismiss
        if (gestureState.dy > 70) {
          dismissRef.current();
        }
        // Snap back if dragged down but not enough
        else if (gestureState.dy > 0) {
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            damping: 20,
            stiffness: 90,
          }).start();
        }
      },
    })
  ).current;

  if (!internalVisible) return null;

  const content = (
    /* Main Container - positions content at bottom */
    <View key={`picker-${useModal}`} style={styles.overlay} pointerEvents="box-none">
      {/* Animated Backdrop */}
      <Animated.View
        style={[
          styles.backdrop,
          { opacity: backdropOpacity },
          // Constrain backdrop to right panel only in split view mode (left panel should stay visible)
          // In full screen tablet mode, backdrop covers whole screen
          !useModal && useSplitView && splitViewMode !== 'left-full' && tooltipWidth
            ? {
                left: windowWidth - tooltipWidth,
                width: tooltipWidth,
              }
            : undefined,
        ]}
        pointerEvents="auto"
      >
        <BlurredBackdrop />
        <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
      </Animated.View>

      {/* Animated Modal Content */}
      <Animated.View
        style={[styles.container, { transform: [{ translateY: slideAnim }] }]}
        pointerEvents="auto"
      >
        {/* Header with pan responder for swipe */}
        <DrawerHeader
          title="Select Highlight Color"
          onClose={handleDismiss}
          panHandlers={panResponder.panHandlers}
        />

        {/* Content */}
        <View style={styles.contentContainer}>
          {/* Color Picker */}
          <View style={styles.colorPickerContainer}>
            <HighlightColorPicker selectedColor={selectedColor} onColorSelect={setSelectedColor} />
          </View>

          {/* Actions */}
          <View style={styles.actionsContainer}>
            <Tappable style={styles.primaryButton} onPress={handleSave}>
              <Text style={styles.primaryButtonText}>Save Highlight</Text>
            </Tappable>
          </View>
        </View>
      </Animated.View>
    </View>
  );

  if (useModal) {
    return (
      <Modal
        supportedOrientations={MODAL_ORIENTATIONS}
        visible={internalVisible}
        transparent
        animationType="none"
        onRequestClose={handleDismiss}
      >
        {content}
      </Modal>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {content}
    </View>
  );
}

/**
 * Creates styles for SimpleColorPickerModal component
 */
const createStyles = (
  colors: ReturnType<typeof getColors>,
  bottomInset: number,
  tooltipWidth?: number
) => {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      alignItems: tooltipWidth ? 'flex-end' : 'stretch',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    container: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderTopRightRadius: tooltipWidth ? 0 : shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      maxHeight: '80%',
      width: tooltipWidth ?? '100%',
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    contentContainer: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
    },
    colorPickerContainer: {
      alignItems: 'center',
    },
    actionsContainer: {
      gap: controlSpecs.gap,
      paddingTop: drawerSpecs.contentToActions,
    },
    primaryButton: {
      backgroundColor: colors.gold,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryButtonText: {
      color: colors.onGold,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
    },
  });
};

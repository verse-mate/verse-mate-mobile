/**
 * NoteViewModal Component
 *
 * Read-only modal for viewing full note content with a close button.
 *
 * Features:
 * - Full note content display (no truncation)
 * - Close button in header
 * - Swipe-to-dismiss gesture
 * - Animated slide-in/out transitions
 * - Modal stacking support (can appear over NotesModal)
 *
 * @see Spec: agent-os/specs/2025-11-05-notes-functionality/spec.md (lines 37-44)
 * @see Task Group 5: Modal Components - NoteViewModal
 *
 * @example
 * ```tsx
 * <NoteViewModal
 *   visible={isVisible}
 *   note={noteObject}
 *   bookName="Genesis"
 *   chapterNumber={1}
 *   onClose={handleClose}
 *   onMenuPress={handleMenuPress}
 * />
 * ```
 */

import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  drawerSpecs,
  fontSizes,
  type getColors,
  getModalSpecs,
  lineHeights,
  type ThemeMode,
} from '@/theme/tokens';
import type { Note } from '@/types/notes';

/**
 * Props for NoteViewModal component
 */
export interface NoteViewModalProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Note to display */
  note: Note;
  /** Book name for header */
  bookName: string;
  /** Chapter number for header */
  chapterNumber: number;
  /** Callback when modal is closed */
  onClose: () => void;
  /** Optional edit callback (currently unused in UI) */
  onEdit?: (note: Note) => void | Promise<void>;
  /** Optional delete callback (currently unused in UI) */
  onDelete?: (note: Note) => void | Promise<void>;
}

/**
 * NoteViewModal Component
 *
 * Displays read-only note content with swipe-to-dismiss and menu button.
 */
export function NoteViewModal({
  visible,
  note,
  bookName,
  chapterNumber,
  onClose,
}: NoteViewModalProps) {
  const { colors, mode } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const modalSideInsets = useModalSideInsets();
  const styles = createStyles(colors, mode, insets.bottom);

  // Animation state for swipe-to-dismiss
  const screenHeight = Dimensions.get('window').height;
  const slideAnim = useRef(new Animated.Value(screenHeight)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [internalVisible, setInternalVisible] = useState(false);

  // Animate open/close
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
    setTimeout(() => {
      setInternalVisible(false);
      if (callback) callback();
    }, 300);
  };

  useEffect(() => {
    if (visible && !internalVisible) {
      animateOpen();
    } else if (!visible && internalVisible) {
      animateClose();
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of animateOpen/animateClose
  }, [visible, internalVisible, animateOpen, animateClose]);

  const handleDismiss = () => {
    animateClose(() => {
      onClose();
    });
  };

  // Pan responder for swipe-to-dismiss – matches tooltip/menus behavior
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => Math.abs(gestureState.dy) > 5,
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 100) {
          handleDismiss();
        } else if (gestureState.dy > 0) {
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

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={true}
      animationType="none"
      transparent={true}
      onRequestClose={handleDismiss}
    >
      <View style={[styles.modalContainer, modalSideInsets]}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <BlurredBackdrop />
          <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
        </Animated.View>

        <Animated.View
          style={[styles.modalContent, { transform: [{ translateY: slideAnim }] }]}
          {...panResponder.panHandlers}
        >
          <DrawerHeader
            title={`${bookName} ${chapterNumber}`}
            onClose={handleDismiss}
            closeTestID="view-close-button"
          />

          {/* Content */}
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            scrollEventThrottle={16}
            onScrollBeginDrag={() => {
              // Disable pan responder when user is scrolling content
            }}
          >
            <Text style={styles.noteContent}>{note.content}</Text>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (
  colors: ReturnType<typeof getColors>,
  mode: ThemeMode,
  bottomInset: number
) => {
  const modalSpecs = getModalSpecs(mode);

  return StyleSheet.create({
    modalContainer: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    modalContent: {
      height: modalSpecs.height,
      backgroundColor: modalSpecs.backgroundColor,
      borderTopLeftRadius: modalSpecs.borderTopLeftRadius,
      borderTopRightRadius: modalSpecs.borderTopRightRadius,
      ...floatingEdge(colors, 'bottom'),
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
    },
    noteContent: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },
  });
};

import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { type EdgeInsets, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerActionButton } from '@/components/ui/DrawerActionButton';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  dialogSpecs,
  drawerSpecs,
  fontWeights,
  type getColors,
  iconSizes,
  shadowsOf,
  shapeSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import type { Note } from '@/types/notes';
import { generateChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';

interface NoteOptionsModalProps {
  visible: boolean;
  onClose: () => void;
  note: Note | null;
  deleteNote: (noteId: string) => Promise<void>;
  onEdit: () => void;
  onActionComplete?: (action: string) => void;
}

const createThemedStyles = (colors: ReturnType<typeof getColors>, insets: EdgeInsets) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    backdropPressable: {
      ...StyleSheet.absoluteFill,
    },
    sheetContainer: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderTopRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      paddingBottom: Math.max(insets.bottom, drawerSpecs.bottomGap),
      ...shadowsOf(colors).sheet,
      maxHeight: Dimensions.get('window').height * 0.9,
      width: '100%',
    },
    optionsScrollView: {
      flexGrow: 0,
    },
    optionsContent: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
    },
    optionsContainer: {
      flexDirection: 'row',
      gap: controlSpecs.gap,
    },
    dialogCenterOverlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.backdrop,
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 20,
    },
    dialog: {
      backgroundColor: colors.backgroundElevated,
      borderRadius: dialogSpecs.radius,
      ...floatingEdge(colors, 'none'),
      padding: spacing.xxl,
      width: '90%',
      maxWidth: dialogSpecs.maxWidth,
      alignItems: 'center',
      ...shadowsOf(colors).dialog,
    },
    dialogIconContainer: {
      marginBottom: spacing.lg,
    },
    dialogTitle: {
      ...typography.heading,
      color: colors.textPrimary,
      marginBottom: spacing.sm,
      textAlign: 'center',
    },
    dialogMessage: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: spacing.xl,
    },
    dialogActions: {
      flexDirection: 'row',
      gap: controlSpecs.gap,
      width: '100%',
    },
    dialogButton: {
      flex: 1,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dialogCancelButton: {
      backgroundColor: colors.control,
    },
    dialogCancelButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
    dialogDestructiveButton: {
      // Rule: no red fills. A destructive button is the grey button with a red label
      backgroundColor: colors.control,
    },
    dialogDestructiveButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.error,
    },
    dialogSuccessButton: {
      backgroundColor: colors.gold,
    },
    dialogSuccessButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
    dialogErrorButton: {
      // Rule: no red fills. A destructive button is the grey button with a red label
      backgroundColor: colors.control,
    },
    dialogErrorButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
  });

export function NoteOptionsModal({
  visible,
  onClose,
  note,
  deleteNote,
  onEdit,
  onActionComplete,
}: NoteOptionsModalProps) {
  const { colors } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const modalSideInsets = useModalSideInsets();
  const styles = useMemo(() => createThemedStyles(colors, insets), [colors, insets]);

  const [internalVisible, setInternalVisible] = useState(false);
  const [isConfirmDeleteVisible, setIsConfirmDeleteVisible] = useState(false);
  const [isSuccessVisible, setIsSuccessVisible] = useState(false);
  const [isErrorVisible, setIsErrorVisible] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const screenHeight = Dimensions.get('window').height;
  const slideAnim = useRef(new Animated.Value(screenHeight)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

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
      setIsConfirmDeleteVisible(false);
      setIsSuccessVisible(false);
      setIsErrorVisible(false);
      setStatusMessage('');
      if (callback) callback();
    }, 300);
  };

  useEffect(() => {
    if (visible && !internalVisible) {
      setIsConfirmDeleteVisible(false);
      setIsSuccessVisible(false);
      setIsErrorVisible(false);
      setStatusMessage('');
      animateOpen();
    } else if (!visible && internalVisible) {
      animateClose(onClose);
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of animateOpen/animateClose
  }, [visible, internalVisible, animateOpen, animateClose, onClose]);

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
          animateClose(onClose);
        } else {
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

  const handleDismiss = () => {
    animateClose(onClose);
  };

  const handleModalClose = () => {
    onClose();
    setTimeout(() => {
      setIsConfirmDeleteVisible(false);
      setIsSuccessVisible(false);
      setIsErrorVisible(false);
      setStatusMessage('');
    }, 500);
  };

  const handleAction = async (action: string) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (!note) {
      setStatusMessage('No note selected for action.');
      setIsErrorVisible(true);
      return;
    }

    switch (action) {
      case 'copy':
        if (note.content) {
          await Clipboard.setStringAsync(note.content);
          onActionComplete?.('copy');
          handleModalClose();
        } else {
          setStatusMessage('No content to copy for this note.');
          setIsErrorVisible(true);
        }
        break;
      case 'delete':
        setIsConfirmDeleteVisible(true);
        break;
      case 'share':
        try {
          const message = `Note on ${note.book_name} ${note.chapter_number}:\n\n"${note.content}"`;

          let url: string | undefined;
          try {
            url = generateChapterShareUrl(note.book_id, note.chapter_number);
          } catch {}

          await Share.share({
            message,
            url,
            title: `Note: ${note.book_name} ${note.chapter_number}`,
          });
          // Don't close modal after sharing - user might want to do more actions
          onActionComplete?.('share');
        } catch (error) {
          console.error('Failed to share note:', error);
          setStatusMessage('Failed to share note.');
          setIsErrorVisible(true);
        }
        break;
      case 'edit':
        // For edit, we close this modal and trigger parent callback
        handleModalClose();
        // Small delay to allow close animation before opening edit modal
        setTimeout(() => {
          onEdit();
        }, 500);
        break;
      default:
        setStatusMessage(`Action "${action}" is not recognized.`);
        setIsErrorVisible(true);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!note) {
      setStatusMessage('Error: No note to delete.');
      setIsErrorVisible(true);
      return;
    }

    try {
      await deleteNote(note.note_id);
      handleModalClose();
    } catch (error) {
      setIsConfirmDeleteVisible(false);
      setStatusMessage('Failed to delete note.');
      setIsErrorVisible(true);
      console.error('Error deleting note:', error);
    }
  };

  const handleStatusModalClose = () => {
    handleModalClose();
  };

  const handleDialogEscape = () => {
    if (isConfirmDeleteVisible) {
      setIsConfirmDeleteVisible(false);
    } else {
      handleStatusModalClose();
    }
  };

  const isDialogActive = isConfirmDeleteVisible || isSuccessVisible || isErrorVisible;

  if (!internalVisible) return null;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={true}
      transparent
      animationType="none"
      onRequestClose={handleDismiss}
      statusBarTranslucent
      presentationStyle="overFullScreen"
    >
      <View
        style={[styles.overlay, modalSideInsets, isDialogActive && { justifyContent: 'center' }]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.backdrop, { opacity: backdropOpacity }]}
          pointerEvents="box-none"
        >
          <BlurredBackdrop />
          {!isDialogActive && (
            <Pressable style={styles.backdropPressable} onPress={handleDismiss} />
          )}
        </Animated.View>

        {!isDialogActive && (
          <Animated.View
            style={[styles.sheetContainer, { transform: [{ translateY: slideAnim }] }]}
          >
            <DrawerHeader
              title="Note Options"
              onClose={handleDismiss}
              panHandlers={panResponder.panHandlers}
            />

            <ScrollView
              style={styles.optionsScrollView}
              contentContainerStyle={styles.optionsContent}
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.optionsContainer}>
                <DrawerActionButton
                  icon="copy-outline"
                  label="Copy"
                  onPress={() => handleAction('copy')}
                />
                <DrawerActionButton
                  icon="share-outline"
                  label="Share"
                  onPress={() => handleAction('share')}
                />
                <DrawerActionButton
                  icon="create-outline"
                  label="Edit"
                  onPress={() => handleAction('edit')}
                />
                <DrawerActionButton
                  icon="trash-outline"
                  label="Delete"
                  destructive
                  onPress={() => handleAction('delete')}
                />
              </View>
            </ScrollView>
          </Animated.View>
        )}

        {isDialogActive && (
          <Animated.View
            style={[styles.dialogCenterOverlay, { opacity: backdropOpacity }]}
            pointerEvents="auto"
            onAccessibilityEscape={handleDialogEscape}
            testID="note-options-dialog"
          >
            <View style={styles.dialog}>
              {isConfirmDeleteVisible && (
                <>
                  <View
                    style={styles.dialogIconContainer}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <Icon name="trash-outline" size={iconSizes.dialog} color={colors.error} />
                  </View>
                  <Text style={styles.dialogTitle} accessibilityRole="header">
                    Delete Note
                  </Text>
                  <Text style={styles.dialogMessage}>
                    Are you sure you want to delete this note?
                  </Text>
                  <View style={styles.dialogActions}>
                    <Tappable
                      onPress={() => setIsConfirmDeleteVisible(false)}
                      accessibilityRole="button"
                      style={[styles.dialogButton, styles.dialogCancelButton]}
                    >
                      <Text style={styles.dialogCancelButtonText}>Cancel</Text>
                    </Tappable>
                    <Tappable
                      onPress={handleDeleteConfirm}
                      accessibilityRole="button"
                      style={[styles.dialogButton, styles.dialogDestructiveButton]}
                    >
                      <Text style={styles.dialogDestructiveButtonText}>Delete</Text>
                    </Tappable>
                  </View>
                </>
              )}

              {isSuccessVisible && (
                <>
                  <View
                    style={styles.dialogIconContainer}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <Icon
                      name="checkmark-circle-outline"
                      size={iconSizes.empty}
                      color={colors.goldText}
                    />
                  </View>
                  <Text style={styles.dialogTitle} accessibilityRole="header">
                    Success
                  </Text>
                  <Text style={styles.dialogMessage}>{statusMessage}</Text>
                  <View style={styles.dialogActions}>
                    <Tappable
                      onPress={handleStatusModalClose}
                      accessibilityRole="button"
                      style={[styles.dialogButton, styles.dialogSuccessButton]}
                    >
                      <Text style={styles.dialogSuccessButtonText}>OK</Text>
                    </Tappable>
                  </View>
                </>
              )}

              {isErrorVisible && (
                <>
                  <View
                    style={styles.dialogIconContainer}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <Icon name="alert-circle-outline" size={iconSizes.empty} color={colors.error} />
                  </View>
                  <Text style={styles.dialogTitle} accessibilityRole="header">
                    Error
                  </Text>
                  <Text style={styles.dialogMessage}>{statusMessage}</Text>
                  <View style={styles.dialogActions}>
                    <Tappable
                      onPress={handleStatusModalClose}
                      accessibilityRole="button"
                      style={[styles.dialogButton, styles.dialogErrorButton]}
                    >
                      <Text style={styles.dialogErrorButtonText}>OK</Text>
                    </Tappable>
                  </View>
                </>
              )}
            </View>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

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
import { DialogTitle } from '@/components/ui/DialogTitle';
import { DrawerActionButton } from '@/components/ui/DrawerActionButton';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import type { Highlight } from '@/hooks/bible/use-highlights';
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
import { quoteScripture } from '@/utils/bible/quoteScripture';

interface HighlightOptionsModalProps {
  visible: boolean;
  onClose: () => void;
  highlight: Highlight | null;
  bookName: string;
  chapterNumber: number;
  deleteHighlight: (highlightId: number) => Promise<void>;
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

export function HighlightOptionsModal({
  visible,
  onClose,
  highlight,
  bookName,
  chapterNumber,
  deleteHighlight,
  onActionComplete,
}: HighlightOptionsModalProps) {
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

  const handleAction = async (action: string) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (!highlight) {
      setStatusMessage('No highlight selected for action.');
      setIsErrorVisible(true);
      return;
    }

    switch (action) {
      case 'copy':
        if (highlight.selected_text) {
          await Clipboard.setStringAsync(String(highlight.selected_text));
          onActionComplete?.('copy');
          handleDismiss();
        } else {
          setStatusMessage('No text to copy for this highlight.');
          setIsErrorVisible(true);
        }
        break;
      case 'delete':
        setIsConfirmDeleteVisible(true);
        break;
      case 'share':
        if (highlight.selected_text) {
          try {
            const verseRange =
              highlight.start_verse === highlight.end_verse
                ? `${highlight.start_verse}`
                : `${highlight.start_verse}-${highlight.end_verse}`;
            const message = `${quoteScripture(String(highlight.selected_text))}\n\n${bookName} ${chapterNumber}:${verseRange}`;

            await Share.share({
              message,
            });
            handleDismiss();
          } catch (error) {
            console.error('Error sharing highlight:', error);
            setStatusMessage('Failed to share highlight.');
            setIsErrorVisible(true);
          }
        } else {
          setStatusMessage('No content to share.');
          setIsErrorVisible(true);
        }
        break;
      default:
        setStatusMessage(`Action "${action}" is not recognized.`);
        setIsErrorVisible(true);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!highlight) {
      setStatusMessage('Error: No highlight to delete.');
      setIsErrorVisible(true);
      return;
    }

    try {
      await deleteHighlight(highlight.highlight_id);
      handleDismiss();
    } catch (error) {
      setIsConfirmDeleteVisible(false);
      setStatusMessage('Failed to delete highlight.');
      setIsErrorVisible(true);
      console.error('Error deleting highlight:', error);
    }
  };

  const handleStatusModalClose = () => {
    handleDismiss();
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
              title="Highlight Options"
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
          >
            <View style={styles.dialog}>
              {isConfirmDeleteVisible && (
                <>
                  <View style={styles.dialogIconContainer}>
                    <Icon name="trash-outline" size={iconSizes.dialog} color={colors.error} />
                  </View>
                  <DialogTitle style={styles.dialogTitle}>Delete Highlight</DialogTitle>
                  <Text style={styles.dialogMessage}>
                    Are you sure you want to delete this highlight?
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
                  <View style={styles.dialogIconContainer}>
                    <Icon
                      name="checkmark-circle-outline"
                      size={iconSizes.empty}
                      color={colors.goldText}
                    />
                  </View>
                  <DialogTitle style={styles.dialogTitle}>Success</DialogTitle>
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
                  <View style={styles.dialogIconContainer}>
                    <Icon name="alert-circle-outline" size={iconSizes.empty} color={colors.error} />
                  </View>
                  <DialogTitle style={styles.dialogTitle}>Error</DialogTitle>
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

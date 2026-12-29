/**
 * NoteEditModal Component
 *
 * Unified bottom sheet modal for viewing and editing notes.
 * Replaces the previous full-screen edit modal.
 *
 * Features:
 * - Bottom sheet design with swipe gestures (like VerseMateTooltip)
 * - Editable note content with draft auto-save
 * - Integrated actions: Copy, Share, Delete
 * - Character counter
 *
 * @see Task Group 5: Modal Components - NoteEditModal
 */

import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { t } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';
import {
  Animated,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CharacterCounter } from '@/components/bible/CharacterCounter';
import { DeleteConfirmationModal } from '@/components/bible/DeleteConfirmationModal';
import { MicrophoneButton } from '@/components/bible/MicrophoneButton';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { NOTES_CONFIG } from '@/constants/notes';
import { useToast } from '@/contexts/ToastContext';
import { useNoteDraft } from '@/hooks/bible/use-note-draft';
import { useNotes } from '@/hooks/bible/use-notes';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { useSpeechToText } from '@/hooks/use-speech-to-text';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  type getColors,
  interaction,
  lineHeights,
  radii,
  shapeSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import type { Note } from '@/types/notes';
import { generateChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';

export interface NoteEditModalProps {
  visible: boolean;
  note: Note;
  bookName: string;
  chapterNumber: number;
  onClose: () => void;
  onSave?: (content: string) => void;
  onDelete?: (noteId: string) => Promise<void>;
}

export function NoteEditModal({
  visible,
  note,
  bookName,
  chapterNumber,
  onClose,
  onSave,
  onDelete,
}: NoteEditModalProps) {
  const { colors } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const modalSideInsets = useModalSideInsets();
  const styles = createStyles(colors, insets.bottom);
  const { showToast } = useToast();
  const {
    isListening,
    isAvailable: micAvailable,
    errorCount: micErrorCount,
    interimTranscript,
    startListening,
    stopListening,
  } = useSpeechToText({
    onTranscript: (text) => {
      setContent((prev) => {
        const combined = prev ? `${prev} ${text}` : text;
        if (combined.length > NOTES_CONFIG.MAX_CONTENT_LENGTH) {
          setTimeout(() => showToast('Character limit reached', { kind: 'info' }), 0);
          return combined.slice(0, NOTES_CONFIG.MAX_CONTENT_LENGTH);
        }
        return combined;
      });
    },
    onError: (message) => showToast(message, { kind: 'error' }),
  });
  const { updateNote, isUpdatingNote } = useNotes();
  const { draftContent, isDraftRestored, saveDraft, clearDraft } = useNoteDraft(
    note.book_id * 1000 + note.chapter_number,
    note.note_id
  );

  // -- Animation State --
  const [internalVisible, setInternalVisible] = useState(visible);
  const screenHeight = Dimensions.get('window').height;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(screenHeight)).current;

  // -- Editing State --
  const [content, setContent] = useState(draftContent || note.content);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const textInputRef = useRef<TextInputInstance>(null);
  const isSavingRef = useRef(false);
  const hasRestoredDraftRef = useRef(false);
  const prevNoteIdRef = useRef(note.note_id);

  // Initialize content when note changes
  useEffect(() => {
    if (prevNoteIdRef.current !== note.note_id) {
      prevNoteIdRef.current = note.note_id;
      hasRestoredDraftRef.current = false;
      isSavingRef.current = false;
      setContent(note.content);
    }
  }, [note.note_id, note.content]);

  // Apply draft if found (only once per note)
  useEffect(() => {
    if (isSavingRef.current) return;

    if (isDraftRestored && draftContent && !hasRestoredDraftRef.current) {
      setContent(draftContent);
      hasRestoredDraftRef.current = true;
    }
  }, [draftContent, isDraftRestored]);

  // Save draft on content change
  useEffect(() => {
    if (content !== note.content && !isSavingRef.current) {
      saveDraft(content);
    }
  }, [content, note.content, saveDraft]);

  // -- Animation Logic --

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
    Keyboard.dismiss();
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
    }, 200);
  };

  useEffect(() => {
    if (visible) {
      animateOpen();
    } else if (internalVisible) {
      animateClose();
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of animateOpen/animateClose
  }, [visible, animateOpen, animateClose, internalVisible]);

  // -- Gestures --

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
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

  // -- Actions --

  const handleDismiss = () => {
    animateClose(onClose);
  };

  const handleSave = async () => {
    if (!content.trim() || isUpdatingNote) return;

    // If content hasn't changed, just close
    if (content === note.content) {
      handleDismiss();
      return;
    }

    isSavingRef.current = true;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      await updateNote(note.note_id, content.trim());
      await clearDraft();
      onSave?.(content.trim());
      handleDismiss();
      // Note: we don't reset isSavingRef here because the component will unmount
    } catch (error) {
      console.error('Failed to update note:', error);
      showToast('Failed to save note', { kind: 'error' });
      isSavingRef.current = false;
    }
  };

  const _handleCopy = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Clipboard.setStringAsync(content);
    showToast('Note copied to clipboard');
  };

  const _handleShare = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    let url: string | undefined;
    try {
      url = generateChapterShareUrl(note.book_id, note.chapter_number);
    } catch {}

    const title = t('sharing.note.title', { book: bookName, chapter: chapterNumber });
    const rawMessage = t('sharing.note.body', {
      book: bookName,
      chapter: chapterNumber,
      content,
      url: url ?? '',
    });
    // If URL generation failed, strip the trailing blank URL slot so the
    // recipient doesn't see dangling whitespace at the end of the message.
    const message = url ? rawMessage : rawMessage.replace(/\s+$/, '');

    await Share.share({
      message,
      url,
      title,
    });
  };

  const _handleDelete = () => {
    setShowDeleteConfirmation(true);
  };

  const handleConfirmDelete = async () => {
    setShowDeleteConfirmation(false);
    if (onDelete) {
      animateClose(async () => {
        await onDelete(note.note_id);
      });
    }
  };

  const isSaveDisabled =
    !content.trim() || content.length > NOTES_CONFIG.MAX_CONTENT_LENGTH || isUpdatingNote;

  if (!internalVisible) return null;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={internalVisible}
      transparent
      animationType="none"
      onRequestClose={handleDismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.overlay, modalSideInsets]}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {/* Backdrop */}
        <Animated.View
          style={[styles.backdrop, { opacity: backdropOpacity }]}
          pointerEvents="box-none"
        >
          <BlurredBackdrop />
          <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
        </Animated.View>

        {/* Sheet */}
        <Animated.View style={[styles.container, { transform: [{ translateY: slideAnim }] }]}>
          {/* Header (swipe area); the close button runs the same dismiss as swipe and backdrop */}
          <DrawerHeader
            title={`${bookName} ${chapterNumber}`}
            onClose={handleDismiss}
            panHandlers={panResponder.panHandlers}
          />

          {/* Content */}
          <View style={styles.contentContainer}>
            <ScrollView style={styles.scrollContainer} keyboardShouldPersistTaps="handled">
              {isDraftRestored && (
                <View style={styles.draftIndicator}>
                  <Text style={styles.draftIndicatorText}>Draft restored</Text>
                </View>
              )}

              <Text style={styles.editNoteTitle}>Edit note</Text>

              <FocusTextInput
                ref={textInputRef}
                style={styles.textArea}
                multiline
                value={content}
                onChangeText={setContent}
                placeholder="Type your note here..."
                placeholderTextColor={colors.textTertiary}
                scrollEnabled={false} // Allow ScrollView to handle scrolling
                testID="note-edit-input"
              />

              {interimTranscript ? (
                <Text style={styles.interimText}>{`\u201C${interimTranscript}\u201D`}</Text>
              ) : null}

              <View style={styles.counterContainer}>
                {micAvailable && (
                  <MicrophoneButton
                    isListening={isListening}
                    errorCount={micErrorCount}
                    onPress={isListening ? stopListening : startListening}
                  />
                )}
                <CharacterCounter
                  currentLength={content.length}
                  maxLength={NOTES_CONFIG.MAX_CONTENT_LENGTH}
                  threshold={NOTES_CONFIG.COUNTER_DISPLAY_THRESHOLD}
                />
              </View>
            </ScrollView>

            {/* Actions Footer */}
            <View style={styles.actionsContainer}>
              <Tappable
                style={[styles.primaryButton, isSaveDisabled && styles.primaryButtonDisabled]}
                onPress={handleSave}
                disabled={isSaveDisabled}
                testID="note-save-button"
              >
                <Text style={styles.primaryButtonText}>
                  {isUpdatingNote ? 'Saving...' : 'Save Note'}
                </Text>
              </Tappable>
            </View>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>

      {/* Delete Confirmation */}
      <DeleteConfirmationModal
        visible={showDeleteConfirmation}
        onCancel={() => setShowDeleteConfirmation(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Note"
        message="Are you sure you want to delete this note?"
      />
    </Modal>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>, bottomInset: number) => {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    container: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderTopRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      maxHeight: '85%',
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    contentContainer: {
      paddingTop: drawerSpecs.titleToContent,
      flexShrink: 1,
    },
    scrollContainer: {
      paddingHorizontal: drawerSpecs.sidePadding,
      flexGrow: 0,
    },
    textArea: {
      // Multi-line input: keeps its own height, themed fill and hairline border
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: controlSpecs.radius,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textPrimary,
      minHeight: 120,
      textAlignVertical: 'top',
      ...fieldSurfaceOf(colors, colors.backgroundTint),
    },
    // The app's one section label, grey here because the drawer's title is already gold
    editNoteTitle: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    draftIndicator: {
      // A quiet note, not an alert: the grey fill, no blue
      backgroundColor: colors.control,
      borderRadius: radii.lg,
      padding: spacing.xs,
      alignItems: 'center',
      marginBottom: drawerSpecs.labelToContent,
    },
    draftIndicatorText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    interimText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
      fontStyle: 'italic',
      marginTop: spacing.xs,
      paddingHorizontal: spacing.xs,
    },
    counterContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingVertical: spacing.xs,
      gap: spacing.sm,
    },
    actionsContainer: {
      gap: controlSpecs.gap,
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.contentToActions,
    },
    primaryButton: {
      backgroundColor: colors.gold,
      paddingVertical: 14,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
    },
    // Disabled the same way as every control: the gold button, faded
    primaryButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    primaryButtonText: {
      color: colors.onGold,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
    },
  });
};

/**
 * NotesModal Component
 *
 * Modal for managing notes for a Bible chapter. Displays existing notes and
 * provides interface to add new notes.
 *
 * Features:
 * - Add New Note section with textarea and submit button
 * - Existing Notes section with list of note cards
 * - Character counter (conditional at 4500+ chars)
 * - Empty state when no notes exist
 * - KeyboardAvoidingView for proper keyboard handling
 * - Auto-focus textarea when chapter has no notes
 *
 * @see Spec: agent-os/specs/2025-11-05-notes-functionality/spec.md (lines 20-28)
 * @see Task Group 5: Modal Components - NotesModal
 */

import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CharacterCounter } from '@/components/bible/CharacterCounter';
import { MicrophoneButton } from '@/components/bible/MicrophoneButton';
import { NoteEditModal } from '@/components/bible/NoteEditModal';
import { NoteOptionsModal } from '@/components/bible/NoteOptionsModal';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { VerseQuote } from '@/components/ui/VerseQuote';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { NOTES_CONFIG } from '@/constants/notes';
import { useToast } from '@/contexts/ToastContext';
import { useNotes } from '@/hooks/bible/use-notes';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { useSpeechToText } from '@/hooks/use-speech-to-text';
import { isNoteSaving } from '@/lib/notes/saving';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  type getColors,
  getModalSpecs,
  iconSizes,
  interaction,
  lineHeights,
  radii,
  spacing,
  type ThemeMode,
  typography,
} from '@/theme/tokens';
import type { Note } from '@/types/notes';
import { quoteScripture } from '@/utils/bible/quoteScripture';

/**
 * Props for NotesModal component
 */
/** The verse a new note is on, when the reader chose Note on a selection. */
export interface NoteVerseContext {
  verseNumber: number;
  /** The selected words, shown above the box so the reader sees what the note is about. */
  quote?: string;
}

export interface NotesModalProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Book ID */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Book name for display */
  bookName: string;
  /** Callback when modal is closed */
  onClose: () => void;
  /** Write the new note on this verse instead of the whole chapter. */
  verse?: NoteVerseContext | null;
}

/**
 * NotesModal Component
 *
 * Displays modal for managing chapter notes with add form and existing notes list.
 */
export function NotesModal({
  visible,
  bookId,
  chapterNumber,
  bookName,
  onClose,
  verse,
}: NotesModalProps) {
  const { colors, mode } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const modalSideInsets = useModalSideInsets();
  const styles = createStyles(colors, mode, insets.bottom);
  const { addNote, isAddingNote, deleteNote, getNotesByChapter } = useNotes();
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
      setNewNoteContent((prev) => {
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
  const [newNoteContent, setNewNoteContent] = useState('');
  // Notes removed or reworded here, kept so the list answers at once while the saved copy catches up
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [editedContent, setEditedContent] = useState<Record<string, string>>({});

  // Every note on this chapter, newest first, read from the one saved list. A note added here is
  // already in that list (useNotes puts it there while it saves), so the drawer keeps no copy of
  // its own: a second copy showed the same note twice.
  // The notes icon in the reader is filled when the chapter has notes, so opening the drawer has
  // to show them.
  const chapterNotes = (getNotesByChapter?.(bookId, chapterNumber) ?? [])
    .filter((note) => !removedIds.includes(note.note_id))
    .map((note) =>
      note.note_id in editedContent ? { ...note, content: editedContent[note.note_id] } : note
    );
  const hasChapterNotes = chapterNotes.length > 0;
  const [activeNote, setActiveNote] = useState<Note | null>(null);
  const [showNoteOptions, setShowNoteOptions] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const textInputRef = useRef<TextInputInstance>(null);

  // Animation state for swipe-to-dismiss
  const slideAnim = useRef(new Animated.Value(0)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [internalVisible, setInternalVisible] = useState(false);

  // Auto-focus the textarea when the drawer opens with nothing to read: an empty chapter, or a note
  // being written on one verse. With notes to show, the keyboard stays down so they can be seen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: decided once, when the drawer opens
  useEffect(() => {
    if (visible && (!hasChapterNotes || verse)) {
      // Delay to ensure modal animation completes
      setTimeout(() => {
        textInputRef.current?.focus();
      }, 300);
    }
  }, [visible]);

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
        toValue: 600,
        useNativeDriver: true,
        damping: 20,
        stiffness: 90,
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

  // Pan responder for swipe-to-dismiss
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
        if (gestureState.dy > 70) {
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

  /**
   * Handle add note button press
   */
  const handleAddNote = async () => {
    if (!newNoteContent.trim()) {
      return;
    }

    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      const noteContent = newNoteContent.trim();
      await addNote(bookId, chapterNumber, noteContent, verse?.verseNumber);

      // Clear textarea after successful addition
      setNewNoteContent('');
      showToast('Note added successfully');
    } catch (error) {
      console.error('Failed to add note:', error);
    }
  };

  /**
   * Wrapper to dismiss keyboard then execute add
   */
  const handleAddNoteWithKeyboardDismiss = () => {
    Keyboard.dismiss();
    // Use setImmediate to let keyboard dismissal complete first
    setImmediate(() => {
      handleAddNote();
    });
  };

  /**
   * Handle note options menu (three dots)
   */
  const handleNoteMenuPress = async (note: Note) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveNote(note);
    setShowNoteOptions(true);
  };

  /**
   * Handle edit from options modal
   */
  const handleEdit = () => {
    setShowEditModal(true);
  };

  /**
   * Handle action complete (copy, share, etc.)
   */
  const handleActionComplete = (action: string) => {
    if (action === 'copy') {
      showToast('Note copied to clipboard');
    }
  };

  /**
   * Handle note deletion from either modal
   */
  const handleDeleteLastNote = async (noteId: string) => {
    // Hide the note at once; it comes back if the delete fails
    setRemovedIds((prev) => [...prev, noteId]);
    setShowEditModal(false);
    setShowNoteOptions(false);

    try {
      await deleteNote(noteId);
      showToast('Note deleted successfully');
    } catch (error) {
      // useNotes has already shown the error
      console.error('Failed to delete note:', error);
      setRemovedIds((prev) => prev.filter((id) => id !== noteId));
    }
  };

  /**
   * Check if Add Note button should be disabled
   */
  const isAddButtonDisabled =
    !newNoteContent.trim() ||
    newNoteContent.length > NOTES_CONFIG.MAX_CONTENT_LENGTH ||
    isAddingNote;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={true}
      animationType="none"
      transparent={true}
      onRequestClose={handleDismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.modalContainer, modalSideInsets]}
      >
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <BlurredBackdrop />
          <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
        </Animated.View>

        <Animated.View style={[styles.modalContent, { transform: [{ translateY: slideAnim }] }]}>
          {/* Header (swipe area) */}
          <DrawerHeader
            title={`Notes for ${bookName} ${chapterNumber}`}
            onClose={onClose}
            panHandlers={panResponder.panHandlers}
            closeTestID="close-button"
          />

          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="always"
          >
            {/* Add New Note Section */}
            <View>
              <Text style={styles.sectionTitle}>
                {verse ? `Note on verse ${verse.verseNumber}` : 'Add New Note'}
              </Text>
              {verse?.quote ? (
                <VerseQuote style={styles.verseQuote} numberOfLines={3} testID="note-verse-quote">
                  {quoteScripture(verse.quote, '\u201C', '\u201D')}
                </VerseQuote>
              ) : null}

              <FocusTextInput
                ref={textInputRef}
                style={styles.textarea}
                placeholder="Write your note here..."
                placeholderTextColor={colors.textTertiary}
                multiline
                numberOfLines={4}
                value={newNoteContent}
                onChangeText={setNewNoteContent}
                maxLength={NOTES_CONFIG.MAX_CONTENT_LENGTH}
                testID="note-create-input"
              />

              {interimTranscript ? (
                <Text style={styles.interimText}>{`\u201C${interimTranscript}\u201D`}</Text>
              ) : null}

              <View style={styles.addNoteFooter}>
                {micAvailable && (
                  <MicrophoneButton
                    isListening={isListening}
                    errorCount={micErrorCount}
                    onPress={isListening ? stopListening : startListening}
                  />
                )}

                <CharacterCounter
                  currentLength={newNoteContent.length}
                  maxLength={NOTES_CONFIG.MAX_CONTENT_LENGTH}
                  threshold={NOTES_CONFIG.COUNTER_DISPLAY_THRESHOLD}
                />

                <TouchableOpacity
                  onPress={handleAddNoteWithKeyboardDismiss}
                  disabled={isAddButtonDisabled}
                  style={[styles.addButton, isAddButtonDisabled && styles.addButtonDisabled]}
                  activeOpacity={interaction.pressedOpacity}
                  testID="note-create-button"
                >
                  <Text style={styles.addButtonText}>
                    {isAddingNote ? 'Adding...' : 'Add Note'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* The chapter's notes: just added first, then the saved ones */}
            {hasChapterNotes && (
              <View testID="notes-modal-chapter-notes">
                <Text style={styles.sectionTitle}>Notes on this chapter</Text>
                <View style={styles.notesList}>
                  {chapterNotes.map((note) => (
                    <View key={note.note_id} style={styles.noteCard}>
                      <View style={styles.noteBody}>
                        {typeof note.verse_number === 'number' ? (
                          <Text style={styles.noteVerse}>{`Verse ${note.verse_number}`}</Text>
                        ) : null}
                        <Text style={styles.noteContent}>{note.content}</Text>
                      </View>
                      <Tappable
                        accessibilityRole="button"
                        accessibilityLabel="More options"
                        onPress={() => handleNoteMenuPress(note)}
                        disabled={isNoteSaving(note)}
                        dimWhenDisabled
                        style={styles.noteMenuButton}
                        hitSlop={12}
                      >
                        <Icon
                          name="ellipsis-horizontal"
                          size={iconSizes.control}
                          color={colors.textSecondary}
                        />
                      </Tappable>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>

      {/* Note Options Modal (same as notes page) */}
      <NoteOptionsModal
        visible={showNoteOptions}
        onClose={() => setShowNoteOptions(false)}
        note={activeNote}
        deleteNote={handleDeleteLastNote}
        onEdit={handleEdit}
        onActionComplete={handleActionComplete}
      />

      {/* Edit Modal */}
      {activeNote && (
        <NoteEditModal
          visible={showEditModal}
          note={activeNote}
          bookName={bookName}
          chapterNumber={chapterNumber}
          onClose={() => {
            setShowEditModal(false);
          }}
          onSave={(newContent: string) => {
            setShowEditModal(false);
            // Update the local state immediately to reflect changes
            setEditedContent((prev) => ({ ...prev, [activeNote.note_id]: newContent }));
          }}
          onDelete={handleDeleteLastNote}
        />
      )}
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
      gap: drawerSpecs.sectionGap,
    },
    // The app's one section label, grey here because the drawer's title is already gold
    sectionTitle: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    verseQuote: {
      marginBottom: drawerSpecs.labelToContent,
    },
    textarea: {
      // Multi-line input: keeps its own height, themed fill and hairline border
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: controlSpecs.radius,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textPrimary,
      minHeight: 100,
      textAlignVertical: 'top',
      ...fieldSurfaceOf(colors, colors.backgroundTint),
    },
    interimText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
      fontStyle: 'italic',
      marginTop: spacing.xs,
      paddingHorizontal: spacing.xs,
    },
    addNoteFooter: {
      // Mic and counter belong to the box, so the row sits close under it
      marginTop: drawerSpecs.labelToContent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.sm,
    },
    addButton: {
      backgroundColor: colors.gold,
      paddingHorizontal: spacing.xl,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Disabled the same way as every control: the gold button, faded
    addButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    addButtonText: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
    notesList: {
      gap: spacing.md,
    },
    noteCard: {
      backgroundColor: colors.backgroundTint,
      borderRadius: radii.lg,
      padding: spacing.lg,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    noteBody: {
      flex: 1,
    },
    noteVerse: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.semibold,
      color: colors.goldText,
      marginBottom: 2,
    },
    noteContent: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },
    noteMenuButton: {
      padding: spacing.xs,
    },
  });
};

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

import { Ionicons } from '@expo/vector-icons';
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
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CharacterCounter } from '@/components/bible/CharacterCounter';
import { MicrophoneButton } from '@/components/bible/MicrophoneButton';
import { NoteEditModal } from '@/components/bible/NoteEditModal';
import { NoteOptionsModal } from '@/components/bible/NoteOptionsModal';
import { NOTES_CONFIG } from '@/constants/notes';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useNotes } from '@/hooks/bible/use-notes';
import { useSpeechToText } from '@/hooks/use-speech-to-text';
import {
  fontSizes,
  fontWeights,
  type getColors,
  getModalSpecs,
  spacing,
  type ThemeMode,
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
  const { colors, mode } = useTheme();
  const styles = createStyles(colors, mode);
  const { addNote, isAddingNote, deleteNote } = useNotes();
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
          setTimeout(() => showToast('Character limit reached'), 0);
          return combined.slice(0, NOTES_CONFIG.MAX_CONTENT_LENGTH);
        }
        return combined;
      });
    },
    onError: (message) => showToast(message),
  });
  const [newNoteContent, setNewNoteContent] = useState('');
  const [recentNotes, setRecentNotes] = useState<Note[]>([]);
  const [activeNote, setActiveNote] = useState<Note | null>(null);
  const [showNoteOptions, setShowNoteOptions] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const textInputRef = useRef<TextInputInstance>(null);

  // Animation state for swipe-to-dismiss
  const slideAnim = useRef(new Animated.Value(0)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [internalVisible, setInternalVisible] = useState(false);

  // Auto-focus textarea when modal opens
  useEffect(() => {
    if (visible) {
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
      const addedNote = await addNote(bookId, chapterNumber, noteContent, verse?.verseNumber);

      // Clear textarea after successful addition
      setNewNoteContent('');
      showToast('Note added successfully');

      if (addedNote) {
        const noteWithBookName = {
          ...addedNote,
          book_name: bookName,
        };
        setRecentNotes((prev) => [noteWithBookName, ...prev]);
      }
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
    // Optimistic update: clear UI immediately
    setRecentNotes((prev) => prev.filter((n) => n.note_id !== noteId));
    setShowEditModal(false);
    setShowNoteOptions(false);
    showToast('Note deleted successfully');

    try {
      await deleteNote(noteId);
    } catch (error) {
      console.error('Failed to delete note:', error);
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
    <Modal visible={true} animationType="none" transparent={true} onRequestClose={handleDismiss}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalContainer}
      >
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
        </Animated.View>

        <Animated.View style={[styles.modalContent, { transform: [{ translateY: slideAnim }] }]}>
          <SafeAreaView style={{ flex: 1 }}>
            {/* Header with handle */}
            <View {...panResponder.panHandlers}>
              <View style={styles.handleContainer}>
                <View style={styles.handle} />
              </View>
            </View>
            <View style={styles.header}>
              <Text style={styles.headerTitle}>
                Notes for {bookName} {chapterNumber}
              </Text>
              <Pressable onPress={onClose} style={styles.closeButton} testID="close-button">
                <Ionicons name="close" size={24} color={colors.textPrimary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="always"
            >
              {/* Add New Note Section */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {verse ? `Note on verse ${verse.verseNumber}` : 'Add New Note'}
                </Text>
                {verse?.quote ? (
                  <Text style={styles.verseQuote} numberOfLines={3} testID="note-verse-quote">
                    {quoteScripture(verse.quote, '\u201C', '\u201D')}
                  </Text>
                ) : null}

                <TextInput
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
                    activeOpacity={0.7}
                    testID="note-create-button"
                  >
                    <Text
                      style={[
                        styles.addButtonText,
                        isAddButtonDisabled && styles.addButtonTextDisabled,
                      ]}
                    >
                      {isAddingNote ? 'Adding...' : 'Add Note'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Show most recently added notes */}
              {recentNotes.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Recently Added Notes</Text>
                  <View style={{ gap: 12 }}>
                    {recentNotes.map((note) => (
                      <View key={note.note_id} style={styles.noteCard}>
                        <View style={styles.noteBody}>
                          {typeof note.verse_number === 'number' ? (
                            <Text style={styles.noteVerse}>{`Verse ${note.verse_number}`}</Text>
                          ) : null}
                          <Text style={styles.noteContent}>{note.content}</Text>
                        </View>
                        <Pressable
                          onPress={() => handleNoteMenuPress(note)}
                          style={styles.noteMenuButton}
                          hitSlop={12}
                        >
                          <Ionicons
                            name="ellipsis-horizontal"
                            size={20}
                            color={colors.textSecondary}
                          />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>
          </SafeAreaView>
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
            setRecentNotes((prev) =>
              prev.map((n) =>
                n.note_id === activeNote.note_id ? { ...n, content: newContent } : n
              )
            );
          }}
          onDelete={handleDeleteLastNote}
        />
      )}
    </Modal>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>, mode: ThemeMode) => {
  const modalSpecs = getModalSpecs(mode);

  return StyleSheet.create({
    modalContainer: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: modalSpecs.backdropColor,
    },
    modalContent: {
      height: modalSpecs.height,
      backgroundColor: modalSpecs.backgroundColor,
      borderTopLeftRadius: modalSpecs.borderTopLeftRadius,
      borderTopRightRadius: modalSpecs.borderTopRightRadius,
    },
    handleContainer: {
      alignItems: 'center',
      paddingVertical: spacing.sm,
    },
    handle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.textTertiary,
      opacity: 0.3,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      flex: 1,
    },
    closeButton: {
      padding: spacing.xs,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      padding: spacing.lg,
    },
    section: {
      marginBottom: spacing.xxl,
    },
    sectionTitle: {
      fontSize: fontSizes.heading3,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: spacing.md,
    },
    verseQuote: {
      fontSize: fontSizes.bodySmall,
      fontStyle: 'italic',
      color: colors.textSecondary,
      borderLeftWidth: 2,
      borderLeftColor: colors.gold,
      paddingLeft: spacing.sm,
      marginBottom: spacing.md,
    },
    textarea: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      padding: spacing.md,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      minHeight: 100,
      textAlignVertical: 'top',
    },
    interimText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
      fontStyle: 'italic',
      marginTop: spacing.xs,
      paddingHorizontal: spacing.xs,
    },
    addNoteFooter: {
      marginTop: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.sm,
    },
    addButton: {
      backgroundColor: colors.gold,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.xl,
      borderRadius: 8,
      marginTop: spacing.sm,
      alignItems: 'center',
    },
    addButtonDisabled: {
      backgroundColor: colors.textDisabled,
    },
    addButtonText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.onGold,
    },
    addButtonTextDisabled: {
      color: colors.textTertiary,
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: spacing.xxl,
    },
    emptyStateText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.medium,
      color: colors.textSecondary,
      marginBottom: spacing.xs,
    },
    emptyStateSubtext: {
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
      textAlign: 'center',
    },
    notesList: {
      marginTop: spacing.sm,
    },
    noteCard: {
      backgroundColor: colors.backgroundElevated,
      borderRadius: 8,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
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
      lineHeight: fontSizes.body * 1.5,
    },
    noteMenuButton: {
      padding: spacing.xs,
    },
  });
};

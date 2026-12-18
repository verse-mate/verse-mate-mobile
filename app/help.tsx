/**
 * Help & Support Screen
 *
 * Chat-based support system with conversation list and messaging.
 * Integrates with Slack for real-time support communication.
 *
 * Features:
 * - Conversation list view with past chats
 * - Real-time messaging with support team
 * - Topic selection for new conversations
 * - Message polling for live updates
 * - Authentication required
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
// NOTE: useCallback is still used for some callbacks that are dependencies in effects
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Tappable } from '@/components/ui/Tappable';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import {
  getSupportConversations,
  getSupportMessages,
  postSupportConversation,
  postSupportMessage,
  type SupportConversation,
  type SupportMessage,
} from '@/lib/api/support';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  iconSpecs,
  interaction,
  lineHeights,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

type ViewState = 'list' | 'chat' | 'newChat';

const SUPPORT_TOPICS = [
  'Report an App problem',
  'Login/Password',
  'Suggestions and ideas',
  'Other',
] as const;

export default function HelpScreen() {
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isAuthenticated } = useAuth();
  const styles = createStyles(colors);

  // -- State --
  const [view, setView] = useState<ViewState>('list');
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [currentConvId, setCurrentConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [chatFocused, setChatFocused] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  const [showTopicPicker, setShowTopicPicker] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastVisited, setLastVisited] = useState<string | null>(null);

  const flatListRef = useRef<FlatList>(null);

  // -- Data Loading --

  const loadConversations = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    try {
      const { data } = await getSupportConversations();
      setConversations(data?.conversations ?? []);
    } catch (error) {
      console.error('Failed to load conversations:', error);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  const loadMessages = useCallback(async (id: string) => {
    try {
      const { data } = await getSupportMessages(id);
      setMessages(data?.messages ?? []);
    } catch (error) {
      console.error('Failed to load messages:', error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const updateVisitTime = async () => {
        try {
          const previousVisit = await AsyncStorage.getItem('last_visited_help_at');
          setLastVisited(previousVisit);
          await AsyncStorage.setItem('last_visited_help_at', new Date().toISOString());
        } catch (error) {
          console.error('Failed to update visit time:', error);
        }
      };

      loadConversations();
      updateVisitTime();
    }, [loadConversations])
  );

  const handleBackPress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (view === 'chat' || view === 'newChat') {
      setView('list');
      setCurrentConvId(null);
      setSelectedTopic('');
      setInputText('');
      loadConversations();
      setLastVisited(new Date().toISOString());
    } else {
      router.back();
    }
  }, [view, loadConversations]);

  useEffect(() => {
    const backAction = () => {
      if (view !== 'list') {
        handleBackPress();
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);

    return () => backHandler.remove();
  }, [view, handleBackPress]);

  // Poll for new messages if in chat view
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (view === 'chat' && currentConvId) {
      interval = setInterval(() => {
        loadMessages(currentConvId);
      }, 5000); // Every 5 seconds
    }
    return () => clearInterval(interval);
  }, [view, currentConvId, loadMessages]);

  // -- Handlers --

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadConversations();
    setRefreshing(false);
  };

  const handleSelectConversation = async (id: string) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCurrentConvId(id);
    setView('chat');
    setIsLoading(true);
    await loadMessages(id);
    setIsLoading(false);
  };

  const handleStartNewConversation = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCurrentConvId(null);
    setMessages([]);
    setSelectedTopic('');
    setInputText('');
    setView('newChat');
  };

  const handleTopicSelect = (topic: string) => {
    setSelectedTopic(topic);
    setShowTopicPicker(false);
  };

  const handleSend = async () => {
    if (!inputText.trim()) return;

    // For new conversations, require topic selection
    if (!currentConvId && !selectedTopic) {
      return;
    }

    const text = inputText.trim();
    setInputText('');
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      if (currentConvId) {
        // Reply to existing conversation
        await postSupportMessage(currentConvId, text);
        await loadMessages(currentConvId);
      } else {
        // Start new conversation with selected topic
        const subject = selectedTopic || 'New Support Request';
        const response = await postSupportConversation(text, subject);
        const data = response.data;
        if (data && 'success' in data && data.success) {
          // Back to the list, with a short confirmation at the top of the screen
          showToast('Feedback sent. You can check the status in the History section.', {
            kind: 'success',
            duration: 4000,
          });
          setView('list');
          setCurrentConvId(null);
          setSelectedTopic('');
          setLastVisited(new Date().toISOString());
          loadConversations(); // Update list in background
        }
      }
    } catch (error) {
      console.error('Failed to send message:', error);
      // Give the words back, so nothing typed is lost, and say it did not go
      setInputText(text);
      showToast("Couldn't send your message. Please try again.", { kind: 'error' });
    }
  };

  // -- Render Helpers --

  const renderConversationItem = ({ item }: { item: SupportConversation }) => {
    const isUnread = (() => {
      if (!item.last_message_at) return false;
      if (!lastVisited) return true; // Assume unread if no history
      return new Date(item.last_message_at).getTime() > new Date(lastVisited).getTime();
    })();

    return (
      <Pressable
        onPress={() => handleSelectConversation(item.id)}
        style={({ pressed }) => [styles.convCard, pressed && styles.convCardPressed]}
      >
        <View style={styles.convInfo}>
          <View style={styles.convHeaderRow}>
            <Text style={[styles.convSubject, isUnread && styles.convSubjectUnread]}>
              {item.subject || 'Support Chat'}
            </Text>
            {isUnread && <View style={styles.unreadDot} />}
          </View>
          <Text style={[styles.convDate, isUnread && styles.convDateUnread]}>
            {item.last_message_at ? new Date(item.last_message_at).toLocaleDateString() : 'New'}
          </Text>
        </View>
        <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
      </Pressable>
    );
  };

  const renderMessage = ({ item }: { item: SupportMessage }) => {
    const isUser = item.sender === 'user';
    return (
      <View style={[styles.messageRow, isUser ? styles.userRow : styles.supportRow]}>
        {!isUser && (
          <View style={styles.supportAvatar}>
            <Icon name="help-buoy" size={iconSizes.small} color={colors.goldText} />
          </View>
        )}
        <View style={[styles.messageBubble, isUser ? styles.userBubble : styles.supportBubble]}>
          <Text style={[styles.messageText, isUser ? styles.userText : styles.supportText]}>
            {item.text}
          </Text>
          {item.created_at && (
            <Text style={[styles.timestamp, isUser && styles.timestampUser]}>
              {new Date(item.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          )}
        </View>
      </View>
    );
  };

  if (!isAuthenticated) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.container}>
          <PageHeader title="Help & Feedback" onBack={() => router.back()} />
          <View style={styles.centerContent}>
            <Icon name="help-circle-outline" size={iconSizes.empty} color={colors.textDisabled} />
            <Text style={styles.emptyStateTitle}>Please sign in to contact support</Text>
            <Text style={styles.emptyStateSubtitle}>
              Get personalized assistance and track your conversation history
            </Text>
            <Tappable style={styles.loginButton} onPress={() => router.push('/auth/login')}>
              <Text style={styles.loginButtonText}>Log In</Text>
            </Tappable>
          </View>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.container}>
        {/* Header */}
        <PageHeader
          title={
            view === 'chat'
              ? 'Conversation'
              : view === 'newChat'
                ? 'Send Feedback'
                : 'Help & Feedback'
          }
          onBack={handleBackPress}
        />

        {view === 'list' ? (
          <View style={{ flex: 1 }}>
            <FlatList
              data={conversations}
              renderItem={renderConversationItem}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={handleRefresh}
                  tintColor={colors.goldText}
                />
              }
              ListHeaderComponent={
                <View style={styles.listHeader}>
                  <Pressable
                    onPress={handleStartNewConversation}
                    style={({ pressed }) => [
                      styles.newChatButton,
                      pressed && { opacity: interaction.pressedOpacity },
                    ]}
                  >
                    <View style={styles.newChatIconContainer}>
                      <Icon
                        name="chatbox-ellipses-outline"
                        size={iconSizes.header}
                        color={colors.textPrimary}
                      />
                    </View>
                    <View style={styles.newChatTextContainer}>
                      <Text style={styles.newChatTitleText}>Send Feedback</Text>
                      <Text style={styles.newChatSubtitleText}>
                        Ask a question or share your thoughts
                      </Text>
                    </View>
                    <Icon
                      name="chevron-forward"
                      size={iconSpecs.chevronSize}
                      color={colors.textSecondary}
                    />
                  </Pressable>

                  {conversations.length > 0 && (
                    <View style={styles.historySection}>
                      <SectionLabel style={styles.sectionHeader}>History</SectionLabel>
                      <Text style={styles.sectionSubtitle}>
                        View your past feedback or add more details to ongoing conversations.
                      </Text>
                    </View>
                  )}
                </View>
              }
            />
            {isLoading && conversations.length === 0 && (
              <ActivityIndicator
                style={StyleSheet.absoluteFill}
                size="large"
                color={colors.goldText}
              />
            )}
          </View>
        ) : view === 'newChat' ? (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <ScrollView
              style={styles.newChatContainer}
              contentContainerStyle={styles.newChatContent}
            >
              {/* The header already says "Send Feedback": one line of intro, no second title */}
              <Text style={styles.newChatSubtitle}>
                Select a topic and tell us what happened. We appreciate your feedback!
              </Text>

              {/* Topic Selector */}
              <View style={styles.topicContainer}>
                <Text style={styles.topicLabel}>
                  Topic<Text style={styles.requiredStar}>*</Text>
                </Text>
                <Tappable
                  style={styles.topicSelector}
                  onPress={() => setShowTopicPicker(!showTopicPicker)}
                >
                  <Text
                    style={[styles.topicSelectorText, !selectedTopic && styles.topicPlaceholder]}
                  >
                    {selectedTopic || 'Select a topic'}
                  </Text>
                  <Icon
                    name={showTopicPicker ? 'chevron-up' : 'chevron-down'}
                    size={iconSpecs.chevronSize}
                    color={colors.textSecondary}
                  />
                </Tappable>

                {showTopicPicker && (
                  <View style={styles.topicPicker}>
                    {SUPPORT_TOPICS.map((topic) => (
                      <Tappable
                        key={topic}
                        style={[
                          styles.topicOption,
                          selectedTopic === topic && styles.topicOptionSelected,
                        ]}
                        onPress={() => handleTopicSelect(topic)}
                      >
                        <Text
                          style={[
                            styles.topicOptionText,
                            selectedTopic === topic && styles.topicOptionTextSelected,
                          ]}
                        >
                          {topic}
                        </Text>
                        {selectedTopic === topic && (
                          <Icon name="checkmark" size={iconSizes.control} color={colors.goldText} />
                        )}
                      </Tappable>
                    ))}
                  </View>
                )}
              </View>

              {/* Message Input */}
              <View style={styles.messageInputContainer}>
                <Text style={styles.messageLabel}>Your message</Text>
                <FocusTextInput
                  style={styles.messageInput}
                  accessibilityLabel="Your message"
                  value={inputText}
                  onChangeText={setInputText}
                  placeholder="Tell us what happened..."
                  placeholderTextColor={colors.textTertiary}
                  multiline
                  numberOfLines={6}
                  textAlignVertical="top"
                  maxLength={1000}
                />
              </View>
            </ScrollView>

            {/* Submit Button */}
            <View
              style={[
                styles.submitContainer,
                { paddingBottom: Math.max(insets.bottom, spacing.lg) },
              ]}
            >
              <Tappable
                style={[
                  styles.submitButton,
                  (!selectedTopic || !inputText.trim()) && styles.submitButtonDisabled,
                ]}
                onPress={handleSend}
                disabled={!selectedTopic || !inputText.trim()}
              >
                <Text style={styles.submitButtonText}>Send Feedback</Text>
              </Tappable>
            </View>
          </KeyboardAvoidingView>
        ) : (
          <View style={{ flex: 1 }}>
            <FlatList
              ref={flatListRef}
              data={messages}
              renderItem={renderMessage}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[styles.scrollContent, { paddingBottom: spacing.xl }]}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            />

            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
            >
              <View
                style={[styles.inputArea, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
              >
                <View style={[styles.inputWrapper, chatFocused && { borderColor: colors.focus }]}>
                  <FocusTextInput
                    onFocusChange={setChatFocused}
                    accessibilityLabel="Message"
                    style={styles.input}
                    value={inputText}
                    onChangeText={setInputText}
                    placeholder="Type a message..."
                    placeholderTextColor={colors.textTertiary}
                    multiline
                    maxLength={500}
                  />
                  <Tappable
                    accessibilityRole="button"
                    accessibilityLabel="Send"
                    hitSlop={12}
                    onPress={handleSend}
                    style={[styles.sendButton, !inputText.trim() && styles.sendButtonDisabled]}
                    disabled={!inputText.trim()}
                  >
                    <Icon
                      name="send"
                      size={iconSizes.control}
                      color={inputText.trim() ? colors.goldText : colors.textTertiary}
                    />
                  </Tappable>
                </View>
              </View>
            </KeyboardAvoidingView>
          </View>
        )}
      </View>
    </>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      // A page of cards, like Settings, Notes and Highlights: the same page colour
      backgroundColor: colors.backgroundPage,
    },
    listContent: {
      padding: pageSpecs.sidePadding,
      gap: pageSpecs.itemGap,
    },
    convCard: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: pageSpecs.boxPadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    convCardPressed: {
      opacity: interaction.pressedOpacity,
    },
    convInfo: {
      flex: 1,
    },
    convHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    convSubject: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    convSubjectUnread: {
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: radii.full,
      backgroundColor: colors.gold,
    },
    convDate: {
      fontSize: fontSizes.caption,
      color: colors.textSecondary,
    },
    convDateUnread: {
      color: colors.goldText,
      fontWeight: fontWeights.regular,
    },
    listHeader: {},
    newChatButton: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: pageSpecs.boxPadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      gap: spacing.lg,
    },
    // A grey disc with a plain icon: gold is kept for what it marks elsewhere
    newChatIconContainer: {
      width: controlSpecs.height,
      height: controlSpecs.height,
      borderRadius: radii.full,
      backgroundColor: colors.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    newChatTextContainer: {
      flex: 1,
      gap: 2,
    },
    // A row title like any other: 16 regular
    newChatTitleText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    newChatSubtitleText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    // "History": the section label, one line of supporting text, then the rows. The list's own
    // gap (12) follows it, so the text carries no bottom margin.
    sectionHeader: {
      marginBottom: spacing.xs,
    },
    sectionSubtitle: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      lineHeight: lineHeights.bodySmall,
    },
    historySection: {
      marginTop: pageSpecs.sectionGap,
    },
    centerContent: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      // The same signed-out layout as Bookmarks, Notes and Highlights
      paddingHorizontal: spacing.xl,
    },
    emptyText: {
      color: colors.textSecondary,
      fontSize: fontSizes.bodySmall,
    },
    emptyStateTitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginTop: spacing.lg,
      textAlign: 'center',
    },
    emptyStateSubtitle: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      marginTop: spacing.sm,
      textAlign: 'center',
      lineHeight: lineHeights.body,
    },
    loginButton: {
      marginTop: spacing.xl,
      paddingHorizontal: spacing.xl,
      backgroundColor: colors.gold,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loginButtonText: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
    scrollContent: {
      paddingHorizontal: pageSpecs.sidePadding,
      paddingTop: pageSpecs.topGap,
    },
    messageRow: {
      flexDirection: 'row',
      marginBottom: spacing.lg,
      maxWidth: '85%',
    },
    userRow: {
      alignSelf: 'flex-end',
      flexDirection: 'row-reverse',
    },
    supportRow: {
      alignSelf: 'flex-start',
    },
    supportAvatar: {
      width: 28,
      height: 28,
      borderRadius: radii.full,
      backgroundColor: colors.card,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    messageBubble: {
      padding: spacing.md,
      borderRadius: radii.lg,
      borderWidth: 1,
    },
    userBubble: {
      backgroundColor: colors.gold,
      borderColor: colors.gold,
      borderBottomRightRadius: 4,
    },
    supportBubble: {
      backgroundColor: colors.card,
      borderColor: colors.borderSecondary,
      borderBottomLeftRadius: 4,
    },
    messageText: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
    },
    userText: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    supportText: {
      color: colors.textPrimary,
    },
    timestamp: {
      fontSize: fontSizes.caption,
      marginTop: spacing.xs,
      alignSelf: 'flex-end',
      color: colors.textTertiary,
    },
    // On the gold bubble
    timestampUser: {
      color: colors.onGold,
      opacity: 0.7,
    },
    // On the page's own surface, like the header: no band of a different colour
    inputArea: {
      paddingHorizontal: pageSpecs.sidePadding,
      paddingTop: spacing.sm,
    },
    // A message box that grows to several lines: an input, not a pill
    inputWrapper: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      ...fieldSurfaceOf(colors, colors.card),
    },
    input: {
      flex: 1,
      maxHeight: 100,
      paddingTop: Platform.OS === 'ios' ? spacing.sm : spacing.xs,
      paddingBottom: Platform.OS === 'ios' ? spacing.sm : spacing.xs,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
    },
    sendButton: {
      marginLeft: spacing.sm,
      paddingBottom: spacing.xs,
    },
    sendButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },

    // New Chat View Styles
    // The same surface as the header and the list view (the page colour comes from the container)
    newChatContainer: {
      flex: 1,
    },
    newChatContent: {
      paddingTop: pageSpecs.topGap,
      paddingBottom: spacing.xxl,
      paddingHorizontal: pageSpecs.sidePadding,
      gap: pageSpecs.fieldGap,
    },
    // Intro line: ordinary supporting text, a little further from the form than fields are apart
    newChatSubtitle: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      lineHeight: lineHeights.body,
      marginBottom: spacing.sm,
    },
    topicContainer: {
      gap: pageSpecs.fieldLabelGap,
    },
    topicLabel: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.textSecondary,
    },
    requiredStar: {
      color: colors.error,
    },
    topicSelector: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      minHeight: controlSpecs.height,
      ...fieldSurfaceOf(colors, colors.card),
    },
    topicSelectorText: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
    },
    topicPlaceholder: {
      color: colors.textTertiary,
    },
    topicPicker: {
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      overflow: 'hidden',
      marginTop: spacing.xs,
      ...fieldSurfaceOf(colors, colors.card),
    },
    topicOption: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      minHeight: controlSpecs.height,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    // Selected: grey fill and gold text, the same as the pickers in Settings
    topicOptionSelected: {
      backgroundColor: colors.control,
    },
    topicOptionText: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
    },
    topicOptionTextSelected: {
      color: colors.goldText,
      fontWeight: fontWeights.regular,
    },
    messageInputContainer: {
      gap: pageSpecs.fieldLabelGap,
    },
    messageLabel: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.textSecondary,
    },
    messageInput: {
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      minHeight: 120,
      textAlignVertical: 'top',
      ...fieldSurfaceOf(colors, colors.card),
    },
    // On the page's own surface, like the header
    submitContainer: {
      paddingHorizontal: pageSpecs.sidePadding,
      paddingTop: spacing.lg,
    },
    submitButton: {
      backgroundColor: colors.gold,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    submitButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    submitButtonText: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
  });

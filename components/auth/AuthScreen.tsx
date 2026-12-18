/**
 * AuthScreen
 *
 * The frame Log In and Create Account share, so the two read as one pair: the VerseMate logo, a
 * centred title and line of explanation, the form, and the way out ("Continue without an
 * account") held at the bottom of the screen.
 *
 * The screen has no header of its own. It opens either as a sheet over the app or, straight after
 * onboarding, as a full screen, so it keeps clear of the status bar and the home indicator itself.
 */

import { Image } from 'expo-image';
import { type ReactNode, useEffect, useRef } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import type { getColors } from '@/theme/tokens';
import { pageSpecs, radii, spacing, typography } from '@/theme/tokens';

const darkLogo = require('@/assets/images/logo/white-large-logo.png');
const lightLogo = require('@/assets/images/logo/large-logo.png');

/** Room kept above a focused field for its label when the form scrolls up for the keyboard */
const FIELD_LABEL_ROOM = spacing.xxl + spacing.sm;

/** The logo's own proportions (828 x 226) at the size it is shown */
const LOGO = { width: 132, height: 36 };

export interface AuthScreenProps {
  title: string;
  subtitle: string;
  /** Shown above the logo (the close button and plan note when signing in to start a plan) */
  top?: ReactNode;
  /** The form: fields, the gold button and the link to the other screen */
  children: ReactNode;
  /** Held at the bottom of the screen */
  footer?: ReactNode;
  /** While the keyboard is up, scroll toward the end of the form (its button), never past the field being typed in */
  keepEndAboveKeyboard?: boolean;
}

export function AuthScreen({
  title,
  subtitle,
  top,
  children,
  footer,
  keepEndAboveKeyboard,
}: AuthScreenProps) {
  const { colors, mode } = useTheme();
  const styles = createStyles(colors);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const keyboardUp = useRef(false);
  const contentHeight = useRef(0);
  useEffect(() => {
    if (!keepEndAboveKeyboard) return;
    const showing = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hiding = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subscriptions = [
      Keyboard.addListener(showing, () => {
        keyboardUp.current = true;
      }),
      Keyboard.addListener(hiding, () => {
        keyboardUp.current = false;
      }),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [keepEndAboveKeyboard]);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
        <ScrollView
          ref={scrollRef}
          testID="auth-scroll"
          onContentSizeChange={(_width, height) => {
            contentHeight.current = height;
          }}
          onLayout={(event) => {
            const scroll = scrollRef.current;
            if (!keyboardUp.current || !scroll) return;
            const end = Math.max(0, contentHeight.current - event.nativeEvent.layout.height);
            const focused = TextInput.State.currentlyFocusedInput();
            const content = scroll.getInnerViewRef();
            if (!focused || !content) {
              scroll.scrollTo({ y: end });
              return;
            }
            focused.measureLayout(
              content,
              (_x, top) =>
                scroll.scrollTo({ y: Math.min(end, Math.max(0, top - FIELD_LABEL_ROOM)) }),
              () => scroll.scrollTo({ y: end })
            );
          }}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="always"
          showsVerticalScrollIndicator={false}
        >
          {top}
          <Image
            source={mode === 'dark' ? darkLogo : lightLogo}
            style={styles.logo}
            contentFit="contain"
            accessibilityLabel="VerseMate"
            testID="auth-logo"
          />
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          {children}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

/** "Don't have an account? Create New Account": a question, then the gold link that answers it */
export function AuthSwitchLink({
  prompt,
  action,
  onPress,
  testID,
}: {
  prompt: string;
  action: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  return (
    <View style={styles.switchRow}>
      <Text style={styles.switchPrompt}>{prompt} </Text>
      <Tappable
        onPress={onPress}
        testID={testID}
        accessibilityRole="link"
        hitSlop={{ top: spacing.md, bottom: spacing.md }}
      >
        <Text style={styles.switchAction}>{action}</Text>
      </Tappable>
    </View>
  );
}

/** Wraps the gold button: it sits a little further from the last field than fields do from each other */
export function AuthSubmit({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={createStyles(colors).submit}>{children}</View>;
}

/** What went wrong when the form was sent */
export function AuthError({ message }: { message: string }) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  return (
    <View style={styles.error}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    safeArea: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: pageSpecs.sidePadding,
      paddingTop: pageSpecs.sectionGap,
      paddingBottom: pageSpecs.topGap,
    },
    logo: {
      width: LOGO.width,
      height: LOGO.height,
      alignSelf: 'center',
      marginBottom: pageSpecs.sectionGap,
    },
    header: {
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: pageSpecs.sectionGap,
    },
    title: {
      ...typography.title,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    subtitle: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    switchRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      marginTop: spacing.xxl,
    },
    switchPrompt: {
      ...typography.body,
      color: colors.textSecondary,
    },
    // Text that can be tapped is gold
    switchAction: {
      ...typography.body,
      color: colors.goldText,
    },
    error: {
      marginBottom: pageSpecs.fieldGap,
      padding: spacing.md,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.error,
    },
    errorText: {
      ...typography.label,
      color: colors.error,
    },
    // The gold button sits a little further from the last field than fields sit from each other
    submit: {
      marginTop: spacing.sm,
    },
    // Takes whatever height is left, so its content rests on the bottom of the screen
    footer: {
      flexGrow: 1,
      justifyContent: 'flex-end',
      paddingTop: pageSpecs.sectionGap,
    },
  });

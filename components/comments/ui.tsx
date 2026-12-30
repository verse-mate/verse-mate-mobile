/**
 * The small parts the comment screens share: a text link, a card with a message, and a box that
 * grows with its text.
 */

import {
  type ComponentRef,
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  type TextInputInstance,
  type TextInputProps,
  useWindowDimensions,
  View,
  type ViewProps,
} from 'react-native';
import { Card, FailureLine, text, usePalette } from '@/components/reading-plans/ui';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  lineHeights,
  pageSpecs,
  spacing,
} from '@/theme/tokens';
import { announce } from '@/utils/announce';
import { openLink } from '@/utils/open-link';
import { takeFocus } from '@/utils/take-focus';

export function TextLink({
  title,
  onPress,
  testID,
}: {
  title: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="link"
      onPress={onPress}
      style={styles.link}
      hitSlop={TOUCH_REACH}
      testID={testID}
    >
      <Text style={[text.label, { color: colors.goldText }]}>{title}</Text>
    </Tappable>
  );
}

/** A link to a page on the web, which says so to a screen reader */
export function PageLink({ title, url, testID }: { title: string; url: string; testID: string }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="link"
      accessibilityLabel={`${title}, ${t('comments.opensInBrowser')}`}
      onPress={() => void openLink(url)}
      style={styles.link}
      hitSlop={TOUCH_REACH}
      testID={testID}
    >
      <Text style={[text.label, { color: colors.goldText }]}>{title}</Text>
    </Tappable>
  );
}

/** The web's screen readers read an alert when it appears; on a phone it has to be said */
export function Said({ words, children }: { words: string; children: ReactNode }) {
  useEffect(() => {
    if (Platform.OS !== 'web') announce(words);
  }, [words]);
  return children;
}

const TYPING_PAUSE_MS = 1000;

/** Says words that follow what is being typed once the typing pauses, not at every letter */
export function useSaidAfterPause(words: string | null) {
  useEffect(() => {
    if (!words) return;
    const pause = setTimeout(() => announce(words), TYPING_PAUSE_MS);
    return () => clearTimeout(pause);
  }, [words]);
}

export function SaidFailure({ message }: { message: string }) {
  return (
    <Said words={message}>
      <FailureLine message={message} />
    </Said>
  );
}

export function LinkRow({ children, ...rest }: ViewProps) {
  return (
    <View {...rest} style={styles.linkRow}>
      {children}
    </View>
  );
}

export function MessageCard({
  icon,
  title,
  body,
  children,
  takesFocus = false,
  testID,
}: {
  icon: IconName;
  title: string;
  body: string;
  children?: ReactNode;
  /** Moves the screen reader (and on the web the focus) to the message when it appears */
  takesFocus?: boolean;
  testID: string;
}) {
  const { colors } = usePalette();
  const words = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (!takesFocus) return;
    const frame = requestAnimationFrame(() => takeFocus(words.current));
    return () => cancelAnimationFrame(frame);
  }, [takesFocus]);

  return (
    <Card>
      <View style={styles.message} testID={testID}>
        <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
        <View style={styles.messageWords}>
          <View
            ref={words}
            accessible
            accessibilityRole="alert"
            tabIndex={-1}
            style={[styles.messageText, NO_RING]}
          >
            <Text style={[text.body, { color: colors.textPrimary }]}>{title}</Text>
            <Text style={[text.label, { color: colors.textSecondary }]}>{body}</Text>
          </View>
          {children}
        </View>
      </View>
    </Card>
  );
}

const FIELD_LINES = 5;
const BORDERS = 2;

/** Longer texts scroll inside the box */
const useTallest = () => ({
  maxHeight: FIELD_LINES * lineHeights.body * useWindowDimensions().fontScale + spacing.xxl,
});

export function GrowingField({
  ref,
  value,
  invalid,
  style,
  ...rest
}: TextInputProps & { ref?: Ref<TextInputInstance>; value: string; invalid?: boolean }) {
  const { colors } = usePalette();
  const tallest = useTallest();
  const input = useRef<TextInputInstance>(null);
  useImperativeHandle(ref, () => input.current as TextInputInstance);

  const emptied = useRemeasuredWhenEmptied(value);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the text
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !input.current) return;
    const box = input.current as unknown as HTMLElement;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + BORDERS}px`;
  }, [value]);

  return (
    <FocusTextInput
      {...rest}
      ref={input}
      multiline
      rows={Platform.OS === 'web' ? 1 : undefined}
      value={value}
      invalid={invalid}
      placeholderTextColor={colors.textTertiary}
      style={[
        styles.field,
        { color: colors.textPrimary, borderColor: colors.borderSecondary },
        fieldSurfaceOf(colors, colors.card),
        tallest,
        invalid && { borderColor: colors.error },
        emptied,
        style,
      ]}
    />
  );
}

/**
 * An iPhone keeps the height of the text a box had when the app empties it, until something else
 * in its layout changes. This changes it right after, by nothing that can be seen.
 */
function useRemeasuredWhenEmptied(value: string) {
  const [empty, setEmpty] = useState(value === '');
  useEffect(() => setEmpty(value === ''), [value]);
  return Platform.OS === 'ios' && empty ? styles.emptied : null;
}

/** What was written, when it can no longer be changed but can still be copied */
export function WrittenText({ value, label }: { value: string; label: string }) {
  const { colors } = usePalette();
  const tallest = useTallest();
  return (
    <ScrollView
      style={[
        styles.kept,
        { borderColor: colors.borderSecondary },
        fieldSurfaceOf(colors, colors.card),
        tallest,
      ]}
      contentContainerStyle={styles.keptText}
    >
      <Text
        selectable
        accessibilityLabel={`${label}. ${value}`}
        style={[text.body, { color: colors.textPrimary }]}
        testID="comment-box-kept"
      >
        {value}
      </Text>
    </ScrollView>
  );
}

const NO_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
const LINK_REACH = (controlSpecs.height - lineHeights.bodySmall) / 2;
const TOUCH_REACH = { top: LINK_REACH, bottom: LINK_REACH };
const WEB_REACH =
  Platform.OS === 'web' ? { paddingVertical: LINK_REACH, marginVertical: -LINK_REACH } : null;

const styles = StyleSheet.create({
  link: { alignSelf: 'flex-start', ...WEB_REACH },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl },
  message: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: pageSpecs.boxPadding,
    alignItems: 'flex-start',
  },
  messageWords: { flex: 1, gap: spacing.xs },
  messageText: { gap: spacing.xs },
  field: {
    borderWidth: 1,
    borderRadius: controlSpecs.radius,
    paddingVertical: spacing.md - 1,
    paddingHorizontal: spacing.lg,
    fontSize: fontSizes.body,
    lineHeight: lineHeights.body,
    minHeight: controlSpecs.height,
    textAlignVertical: 'top',
  },
  emptied: { minWidth: 0 },
  kept: { flexGrow: 0, borderWidth: 1, borderRadius: controlSpecs.radius },
  keptText: { paddingVertical: spacing.md - 1, paddingHorizontal: spacing.lg },
});

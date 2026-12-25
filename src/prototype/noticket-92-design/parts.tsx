import { type ReactNode, useLayoutEffect, useRef } from 'react';
import type { TextInputInstance } from 'react-native';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Chevron, RowCard, text, usePalette } from '@/components/reading-plans/ui';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Switch } from '@/components/ui/Switch';
import { Tappable } from '@/components/ui/Tappable';
import { useInputFocus } from '@/hooks/use-input-focus';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  iconSizes,
  lineHeights,
  pageSpecs,
  pillSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

const CHECK = 26;
const TWO_LINE_ROW = 64;
const FIELD_LINES = 5;

export function ActionRow({
  icon,
  title,
  hint,
  last,
  bare,
  onPress,
}: {
  icon: IconName;
  title: string;
  hint?: string;
  last?: boolean;
  bare?: boolean;
  onPress: () => void;
}) {
  const { colors } = usePalette();
  return (
    <RowCard bare={bare} last={last} label={hint ? `${title}. ${hint}` : title} onPress={onPress}>
      <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
      <View style={[styles.flex, styles.rowText]}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
        {hint ? <Text style={[text.label, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
      <Chevron />
    </RowCard>
  );
}

export function PickRow({
  title,
  detail,
  picked,
  many,
  last,
  bare,
  onPress,
}: {
  title: string;
  detail?: string;
  picked: boolean;
  many?: boolean;
  last?: boolean;
  bare?: boolean;
  onPress: () => void;
}) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole={many ? 'checkbox' : 'radio'}
      aria-checked={picked}
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      onPress={onPress}
      style={[
        styles.pick,
        !bare && styles.pickInCard,
        {
          borderBottomColor: colors.border,
          borderBottomWidth: last || bare ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={[styles.flex, styles.rowText]}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
        {detail ? (
          <Text style={[text.label, { color: colors.textSecondary }]}>{detail}</Text>
        ) : null}
      </View>
      <View
        style={[
          styles.check,
          picked
            ? { backgroundColor: colors.gold, borderColor: colors.gold }
            : { borderColor: colors.textTertiary },
        ]}
      >
        {picked ? <Icon name="checkmark" size={iconSizes.small} color={colors.onGold} /> : null}
      </View>
    </Tappable>
  );
}

export function DeleteCommentsRow({
  chosen,
  onChange,
}: {
  chosen: boolean;
  onChange: (chosen: boolean) => void;
}) {
  const { colors } = usePalette();
  return (
    <View style={[styles.box, { backgroundColor: colors.card }]}>
      <PickRow
        many
        bare
        title="Also delete my comments"
        detail={
          chosen
            ? 'They disappear for everyone, and can’t be brought back'
            : 'If you don’t, they stay for the others'
        }
        picked={chosen}
        onPress={() => onChange(!chosen)}
      />
    </View>
  );
}

export function Field({
  value,
  onChange,
  label,
  placeholder,
  editable = true,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  editable?: boolean;
  invalid?: boolean;
}) {
  const { colors } = usePalette();
  const focus = useInputFocus();
  const input = useRef<TextInputInstance>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the text
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !input.current) return;
    const node = input.current as unknown as HTMLTextAreaElement;
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight + 2}px`;
  }, [value]);
  return (
    <TextInput
      ref={input}
      multiline
      rows={1}
      value={value}
      editable={editable}
      onChangeText={onChange}
      accessibilityLabel={label}
      placeholder={placeholder}
      placeholderTextColor={colors.textTertiary}
      {...focus.inputProps}
      style={[
        styles.field,
        { color: colors.textPrimary, borderColor: colors.borderSecondary },
        fieldSurfaceOf(colors, colors.card),
        focus.focusStyle,
        invalid && { borderColor: colors.error },
      ]}
    />
  );
}

export function TextLink({ title, onPress }: { title: string; onPress?: () => void }) {
  const { colors } = usePalette();
  return (
    <Tappable accessibilityRole="link" onPress={onPress} style={styles.link}>
      <Text style={[text.label, { color: colors.goldText }]}>{title}</Text>
    </Tappable>
  );
}

export function Message({
  icon,
  title,
  body,
  children,
}: {
  icon: IconName;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  const { colors } = usePalette();
  return (
    <Card>
      <View accessibilityRole="alert" style={styles.message}>
        <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
        <View style={[styles.flex, styles.messageWords]}>
          <Text style={[text.body, { color: colors.textPrimary }]}>{title}</Text>
          {body ? <Text style={[text.label, { color: colors.textSecondary }]}>{body}</Text> : null}
          {children}
        </View>
      </View>
    </Card>
  );
}

export function StartTag({ label }: { label: string }) {
  const { colors } = usePalette();
  return (
    <View style={[styles.tag, { backgroundColor: colors.control }]}>
      <Icon name="calendar-outline" size={iconSizes.caption} color={colors.textSecondary} />
      <Text numberOfLines={1} style={[styles.tagText, { color: colors.textSecondary }]}>
        {label}
      </Text>
    </View>
  );
}

export function SwitchRow({
  title,
  hint,
  on,
  onChange,
}: {
  title: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const { colors } = usePalette();
  return (
    <Card>
      <Tappable
        accessibilityRole="switch"
        accessibilityLabel={title}
        aria-checked={on}
        onPress={() => onChange(!on)}
        style={styles.switchRow}
      >
        <View style={[styles.flex, styles.switchText]}>
          <Text style={[text.body, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>{hint}</Text>
        </View>
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Switch value={on} />
        </View>
      </Tappable>
    </Card>
  );
}

const LINK_REACH = (controlSpecs.height - lineHeights.bodySmall) / 2;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rowText: { paddingVertical: spacing.sm },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: controlSpecs.height,
  },
  pickInCard: { paddingHorizontal: pageSpecs.boxPadding },
  check: {
    width: CHECK,
    height: CHECK,
    borderRadius: radii.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: { borderRadius: controlSpecs.radius, paddingHorizontal: spacing.lg },
  field: {
    borderWidth: 1,
    borderRadius: controlSpecs.radius,
    paddingVertical: spacing.md - 1,
    paddingHorizontal: spacing.lg,
    fontSize: fontSizes.body,
    lineHeight: lineHeights.body,
    minHeight: controlSpecs.height,
    maxHeight: FIELD_LINES * lineHeights.body + spacing.xxl,
    textAlignVertical: 'top',
  },
  link: { alignSelf: 'flex-start', paddingVertical: LINK_REACH, marginVertical: -LINK_REACH },
  message: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: pageSpecs.boxPadding,
    alignItems: 'flex-start',
  },
  messageWords: { gap: spacing.xs },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    height: pillSpecs.tag.height,
    paddingHorizontal: pillSpecs.tag.paddingHorizontal,
    borderRadius: pillSpecs.radius,
  },
  tagText: {
    fontSize: pillSpecs.tag.labelFontSize,
    fontWeight: pillSpecs.tag.labelFontWeight,
  },
  switchText: { paddingVertical: spacing.md, gap: 2 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: TWO_LINE_ROW,
    paddingHorizontal: pageSpecs.boxPadding,
  },
});

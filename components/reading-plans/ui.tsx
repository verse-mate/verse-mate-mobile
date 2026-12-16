import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { planCovers } from '@/components/reading-plans/covers';
import { useTheme } from '@/contexts/ThemeContext';
import type { CoverStyle, RunSchedule } from '@/lib/reading-plans/types';
import {
  fontSizes,
  fontWeights,
  getHeaderSpecs,
  getProgressBarSpecs,
  getTabSpecs,
  spacing,
} from '@/theme/tokens';

export const usePalette = () => {
  const { colors, mode } = useTheme();
  return {
    colors,
    mode,
    header: getHeaderSpecs(mode),
    tabs: getTabSpecs(mode),
    progress: getProgressBarSpecs(mode),
  };
};

type Colors = ReturnType<typeof useTheme>['colors'];

const coverColors = (style: CoverStyle, mode: 'light' | 'dark', colors: Colors) => {
  if (mode === 'dark') {
    const fill = {
      ink: colors.black,
      graphite: colors.backgroundOverlay,
      soft: colors.backgroundElevated,
      muted: colors.gray100,
    }[style];
    return { fill, text: colors.textPrimary, border: colors.borderSecondary };
  }
  const fill = {
    ink: colors.black,
    graphite: colors.gray700,
    soft: colors.gray50,
    muted: colors.gray100,
  }[style];
  const text = style === 'ink' || style === 'graphite' ? colors.white : colors.textPrimary;
  return { fill, text, border: colors.borderSecondary };
};

export function LightStatusBar() {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );
  return focused ? <StatusBar style="light" /> : null;
}

export function Header({
  title,
  onBack,
  onMenu,
  right,
}: {
  title: string;
  onBack?: () => void;
  onMenu?: () => void;
  right?: ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { header } = usePalette();
  return (
    <View
      style={[styles.header, { backgroundColor: header.backgroundColor, paddingTop: insets.top }]}
    >
      <LightStatusBar />
      <View style={styles.headerSide}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('reading_plans.common.goBack')}
            hitSlop={8}
            onPress={onBack}
            style={styles.iconButton}
            testID="plans-back"
          >
            <Ionicons name="arrow-back" size={header.iconSize} color={header.iconColor} />
          </Pressable>
        ) : null}
        {onMenu ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('reading_plans.common.openMenu')}
            hitSlop={8}
            onPress={onMenu}
            style={styles.iconButton}
            testID="plans-menu"
          >
            <Ionicons name="menu" size={header.iconSize} color={header.iconColor} />
          </Pressable>
        ) : null}
      </View>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[
          styles.headerTitle,
          {
            color: header.titleColor,
            fontSize: header.titleFontSize,
            fontWeight: header.titleFontWeight,
          },
        ]}
      >
        {title}
      </Text>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

export function StreakCounter({ count, onPress }: { count: number; onPress?: () => void }) {
  const { t } = useTranslation();
  const { header } = usePalette();
  const content = (
    <>
      <Ionicons name="flame-outline" size={20} color={header.iconColor} />
      <Text style={[styles.streakCount, { color: header.titleColor }]}>{count}</Text>
    </>
  );
  const label = t('reading_plans.common.streakLabel', { count });
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} style={styles.streak} testID="plans-streak">
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={styles.streak}
      testID="plans-streak"
    >
      {content}
    </Pressable>
  );
}

export function Tabs<T extends string>({
  items,
  active,
  onChange,
}: {
  items: { key: T; label: string }[];
  active: T;
  onChange: (key: T) => void;
}) {
  const { colors, tabs } = usePalette();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.tabs,
        { backgroundColor: colors.background, borderBottomColor: colors.borderSecondary },
      ]}
    >
      {items.map((item) => {
        const on = item.key === active;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(item.key)}
            style={styles.tabTarget}
            testID={`plans-tab-${item.key}`}
          >
            <View
              style={[
                styles.tab,
                {
                  borderRadius: tabs.borderRadius,
                  backgroundColor: on ? tabs.active.backgroundColor : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color: on ? tabs.active.textColor : colors.textSecondary,
                    fontWeight: on ? fontWeights.semibold : fontWeights.regular,
                  },
                ]}
              >
                {item.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const COVER_SIZES = {
  card: { width: 148, height: 96 },
  row: { width: 64, height: 64 },
  hero: { width: '100%' as const, height: 168 },
};

export function PlanCover({
  title,
  coverStyle,
  size,
  slug,
}: {
  title: string;
  coverStyle: CoverStyle;
  size: keyof typeof COVER_SIZES;
  slug?: string;
}) {
  const { colors, mode } = usePalette();
  const c = coverColors(coverStyle, mode, colors);
  const picture = slug && size !== 'hero' ? planCovers[slug] : undefined;
  if (picture) {
    return (
      <Image
        accessible={false}
        accessibilityLabel=""
        source={picture}
        contentFit="cover"
        testID="plan-cover-image"
        style={[
          styles.coverFrame,
          COVER_SIZES[size],
          { backgroundColor: c.fill, borderColor: c.border },
        ]}
      />
    );
  }
  return (
    <View
      accessible={false}
      style={[styles.cover, COVER_SIZES[size], { backgroundColor: c.fill, borderColor: c.border }]}
    >
      {size === 'hero' ? (
        <Text numberOfLines={3} style={[styles.coverTitleHero, { color: c.text }]}>
          {title}
        </Text>
      ) : (
        <View style={styles.coverIcon}>
          <Ionicons name="book-outline" size={size === 'row' ? 24 : 28} color={c.text} />
        </View>
      )}
    </View>
  );
}

export function PlanProgress({ percent, label }: { percent: number; label?: string }) {
  const { t } = useTranslation();
  const { progress, colors, mode } = usePalette();
  const trackColor = mode === 'dark' ? colors.border : progress.backgroundColor;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? t('reading_plans.common.percentComplete', { percent })}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={[
        styles.track,
        {
          backgroundColor: trackColor,
          height: progress.height,
          borderRadius: progress.height / 2,
        },
      ]}
    >
      <View
        style={{
          width: `${percent}%`,
          height: '100%',
          backgroundColor: progress.fillColor,
          borderRadius: progress.height / 2,
        }}
      />
    </View>
  );
}

export function StatusChip({
  schedule,
}: {
  schedule: Exclude<NonNullable<RunSchedule>, { kind: 'behind' }>;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const label =
    schedule.kind === 'on_track'
      ? t('reading_plans.common.onTrack')
      : t('reading_plans.common.daysAhead', { count: schedule.count });
  return (
    <View
      style={[styles.chip, { backgroundColor: colors.backgroundSecondary }]}
      testID="plan-status"
    >
      <Ionicons
        name={
          schedule.kind === 'on_track' ? 'checkmark-circle-outline' : 'arrow-forward-circle-outline'
        }
        size={16}
        color={colors.textSecondary}
      />
      <Text style={[styles.chipText, { color: colors.textPrimary }]}>{label}</Text>
    </View>
  );
}

export function RowCard({
  children,
  onPress,
  label,
  last,
  testID,
}: {
  children: ReactNode;
  onPress?: () => void;
  label?: string;
  last?: boolean;
  testID?: string;
}) {
  const { colors } = usePalette();
  return (
    <Pressable
      accessible={!!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={!onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        {
          borderBottomColor: colors.borderSecondary,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  const { colors } = usePalette();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.backgroundElevated, borderColor: colors.borderSecondary },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Chevron() {
  const { colors } = usePalette();
  return <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />;
}

export function PrimaryButton({
  title,
  onPress,
  disabled,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Button
      title={title}
      variant="auth"
      fullWidth
      onPress={onPress}
      disabled={disabled}
      testID={testID}
    />
  );
}

export function SecondaryButton({
  title,
  onPress,
  testID,
}: {
  title: string;
  onPress: () => void;
  testID?: string;
}) {
  return <Button title={title} variant="outlineGold" fullWidth onPress={onPress} testID={testID} />;
}

export function DangerButton({
  title,
  onPress,
  disabled,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.danger,
        { borderColor: colors.error, opacity: pressed || disabled ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.dangerText, { color: colors.error }]}>{title}</Text>
    </Pressable>
  );
}

export function Page({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.pageContent,
          { paddingBottom: footer ? spacing.lg : insets.bottom + spacing.xxl },
        ]}
      >
        {children}
      </ScrollView>
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.borderSecondary,
              paddingBottom: insets.bottom + spacing.md,
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}

export function Notice({
  icon,
  title,
  body,
  action,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const { colors } = usePalette();
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={48} color={colors.textTertiary} />
      <Text style={[styles.noticeTitle, { color: colors.textPrimary }]}>{title}</Text>
      <Text style={[styles.noticeBody, { color: colors.textSecondary }]}>{body}</Text>
      {action ? <View style={styles.noticeAction}>{action}</View> : null}
    </View>
  );
}

export function Loading() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <View style={styles.notice}>
      <ActivityIndicator
        color={colors.goldText}
        accessibilityLabel={t('reading_plans.common.loading')}
      />
    </View>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Notice
      icon="cloud-offline-outline"
      title={t('reading_plans.errors.loadTitle', { what })}
      body={t('reading_plans.errors.loadBody')}
      action={
        <SecondaryButton
          title={t('reading_plans.common.retry')}
          onPress={onRetry}
          testID="plans-retry"
        />
      }
    />
  );
}

export function WrongDate() {
  const { t } = useTranslation();
  return (
    <Notice
      icon="calendar-outline"
      title={t('reading_plans.errors.wrongDateTitle')}
      body={t('reading_plans.errors.wrongDateBody')}
    />
  );
}

export function FailureLine({ message }: { message: string }) {
  const { colors } = usePalette();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.failure,
        { backgroundColor: colors.backgroundElevated, borderColor: colors.error },
      ]}
    >
      <Ionicons name="alert-circle" size={20} color={colors.error} />
      <Text style={[text.label, styles.flex, { color: colors.textPrimary }]}>{message}</Text>
    </View>
  );
}

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityLabel={t('reading_plans.common.closeSheet')}
        style={[styles.backdrop, { backgroundColor: colors.backdrop }]}
        onPress={onClose}
      />
      <View
        accessibilityViewIsModal
        style={[
          styles.sheet,
          { backgroundColor: colors.background, paddingBottom: insets.bottom + spacing.lg },
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <View style={styles.sheetHead}>
          <Text
            accessibilityRole="header"
            style={[styles.sheetTitle, { color: colors.textPrimary }]}
          >
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('reading_plans.common.close')}
            hitSlop={8}
            onPress={onClose}
            style={styles.iconButton}
            testID="plans-sheet-close"
          >
            <Ionicons name="close" size={24} color={colors.textSecondary} />
          </Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

export const text = StyleSheet.create({
  title: { fontSize: fontSizes.heading1, fontWeight: fontWeights.semibold, lineHeight: 30 },
  titleSm: { fontSize: 17, fontWeight: fontWeights.semibold, lineHeight: 22 },
  body: { fontSize: fontSizes.body, lineHeight: 24 },
  label: { fontSize: fontSizes.bodySmall, lineHeight: 20 },
  caption: { fontSize: fontSizes.caption, lineHeight: 16 },
  section: { fontSize: fontSizes.bodySmall, fontWeight: fontWeights.semibold, lineHeight: 20 },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.sm,
  },
  headerSide: { width: 88, flexDirection: 'row', alignItems: 'center' },
  headerRight: { justifyContent: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  streak: {
    minWidth: 44,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    paddingHorizontal: spacing.sm,
  },
  streakCount: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.semibold,
    fontVariant: ['tabular-nums'],
  },
  tabs: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabTarget: { minHeight: 44, justifyContent: 'center' },
  tab: { minHeight: 36, paddingHorizontal: spacing.lg, justifyContent: 'center' },
  tabText: { fontSize: fontSizes.bodySmall },
  coverFrame: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  cover: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  coverIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  coverTitleHero: {
    fontSize: fontSizes.heading2,
    fontWeight: fontWeights.semibold,
    lineHeight: 26,
  },
  track: { width: '100%', overflow: 'hidden' },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  card: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: 16,
  },
  chipText: { fontSize: fontSizes.bodySmall, fontWeight: fontWeights.medium },
  danger: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
  },
  dangerText: { fontSize: fontSizes.body, fontWeight: fontWeights.semibold },
  pageContent: { padding: spacing.lg, gap: spacing.lg },
  failure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  notice: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: 48,
    gap: spacing.sm,
  },
  noticeTitle: {
    fontSize: fontSizes.heading2,
    fontWeight: fontWeights.semibold,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  noticeBody: { fontSize: fontSizes.body, lineHeight: 24, textAlign: 'center' },
  noticeAction: { alignSelf: 'stretch', marginTop: spacing.lg },
  backdrop: { ...StyleSheet.absoluteFill },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '80%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: spacing.sm,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
  },
  sheetTitle: { fontSize: fontSizes.heading3, fontWeight: fontWeights.semibold },
});

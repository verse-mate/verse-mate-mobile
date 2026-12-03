import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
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
import { Toast } from '@/components/ui/Toast';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fontSizes,
  fontWeights,
  getHeaderSpecs,
  getProgressBarSpecs,
  getTabSpecs,
  spacing,
} from '@/theme/tokens';
import type { CoverStyle, RunStatus } from './api';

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

const coverColors = (
  style: CoverStyle,
  mode: 'light' | 'dark',
  colors: ReturnType<typeof useTheme>['colors']
) => {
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

export function Header({
  title,
  back,
  menu,
  right,
}: {
  title: string;
  back?: boolean;
  menu?: boolean;
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { header } = usePalette();
  return (
    <View
      style={[styles.header, { backgroundColor: header.backgroundColor, paddingTop: insets.top }]}
    >
      <View style={styles.headerSide}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
            onPress={() => router.back()}
            style={styles.iconButton}
          >
            <Ionicons name="arrow-back" size={header.iconSize} color={header.iconColor} />
          </Pressable>
        ) : null}
        {menu ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open menu"
            hitSlop={8}
            onPress={() => router.push('/noticket-54/menu/with-plans')}
            style={styles.iconButton}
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

export function StreakCounter({ count, onPress }: { count: number; onPress: () => void }) {
  const { header } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Streak, ${count} ${count === 1 ? 'day' : 'days'}`}
      onPress={onPress}
      hitSlop={6}
      style={styles.streak}
    >
      <Ionicons name="flame-outline" size={20} color={header.iconColor} />
      <Text style={[styles.streakCount, { color: header.titleColor }]}>{count}</Text>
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

export function PlanCover({
  title,
  style,
  size,
}: {
  title: string;
  style: CoverStyle;
  size: 'card' | 'row' | 'hero';
}) {
  const { colors, mode } = usePalette();
  const c = coverColors(style, mode, colors);
  const dims = {
    card: { width: 148, height: 96 },
    row: { width: 64, height: 64 },
    hero: { width: '100%' as const, height: 168 },
  }[size];
  return (
    <View
      accessible={false}
      style={[styles.cover, dims, { backgroundColor: c.fill, borderColor: c.border }]}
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

export function PlanProgress({ percent, label }: { percent: number; label: string }) {
  const { progress, colors, mode } = usePalette();
  const trackColor = mode === 'dark' ? colors.border : progress.backgroundColor;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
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

export function StatusChip({ status }: { status: Exclude<RunStatus, { kind: 'behind' }> }) {
  const { colors } = usePalette();
  const label =
    status.kind === 'on_track'
      ? 'On track'
      : `${status.count} ${status.count === 1 ? 'day' : 'days'} ahead`;
  return (
    <View style={[styles.chip, { backgroundColor: colors.backgroundSecondary }]}>
      <Ionicons
        name={
          status.kind === 'on_track' ? 'checkmark-circle-outline' : 'arrow-forward-circle-outline'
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
}: {
  children: ReactNode;
  onPress?: () => void;
  label?: string;
  last?: boolean;
}) {
  const { colors } = usePalette();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      onPress={onPress}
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

export function PrimaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return <Button title={title} variant="auth" fullWidth onPress={onPress} />;
}

export function SecondaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return <Button title={title} variant="outlineGold" fullWidth onPress={onPress} />;
}

export function DangerButton({ title, onPress }: { title: string; onPress: () => void }) {
  const { colors } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.danger,
        { borderColor: colors.error, opacity: pressed ? 0.7 : 1 },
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
  const { colors } = usePalette();
  return (
    <View style={styles.notice}>
      <ActivityIndicator color={colors.goldText} accessibilityLabel="Loading" />
    </View>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Notice
      icon="cloud-offline-outline"
      title={`Couldn't load ${what}`}
      body="Check your connection and try again."
      action={<SecondaryButton title="Retry" onPress={onRetry} />}
    />
  );
}

export function WrongDate() {
  return (
    <Notice
      icon="calendar-outline"
      title="Check your device's date"
      body="Your phone's date doesn't match today's date. Set it to update automatically in your device settings, then come back."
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

export function StaticToast({ message }: { message: string }) {
  return <Toast visible message={message} icon="alert-circle" duration={24 * 60 * 60 * 1000} />;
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
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityLabel="Close sheet"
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
            accessibilityLabel="Close"
            hitSlop={8}
            onPress={onClose}
            style={styles.iconButton}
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
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  card: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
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
  backdrop: { ...StyleSheet.absoluteFillObject },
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

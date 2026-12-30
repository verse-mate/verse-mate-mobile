import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  createContext,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Animated,
  type HostInstance,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Button } from '@/components/Button';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DialogBackdrop } from '@/components/ui/DialogBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon, type IconName } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { Private } from '@/components/ui/Private';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { SwitcherIndicator, SwitcherLabel, useSwitcherSlide } from '@/components/ui/SwitcherSlide';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useTheme } from '@/contexts/ThemeContext';
import { useDrawerMotion } from '@/hooks/use-drawer-motion';
import { ElevatedSurface, useSurfaceTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { useTabletWindow } from '@/hooks/use-page-margin';
import type { RunSchedule } from '@/lib/reading-plans/types';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  coverSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  getHeaderSpecs,
  getProgressBarSpecs,
  getTabSpecs,
  iconSizes,
  iconSpecs,
  interaction,
  labelWeightOf,
  lineHeights,
  pageSpecs,
  pillSpecs,
  radii,
  shapeSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import { announce } from '@/utils/announce';
import { planCovers } from './covers';

// Inside a `Sheet` the colours are the ones for a floating surface (`useSurfaceTheme`)
export const usePalette = () => {
  const { colors, mode } = useSurfaceTheme();
  return {
    colors,
    mode,
    header: getHeaderSpecs(mode),
    tabs: getTabSpecs(mode),
    progress: getProgressBarSpecs(mode),
  };
};

/**
 * Sets the clock and battery colour for the page in front: light on the dark theme, dark on the
 * light theme. The theme can be chosen in Settings, so this follows the app's theme, not the
 * phone's.
 */
export function PageStatusBar() {
  const { mode } = useTheme();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );
  return focused ? <StatusBar style={mode === 'dark' ? 'light' : 'dark'} /> : null;
}

export function Header({
  title,
  onBack,
  right,
  backgroundColor,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  /** The page's colour when it is not the plans list colour (the devotional is a reading page) */
  backgroundColor?: string;
}) {
  const { t } = useTranslation();
  const { header } = usePalette();
  return (
    <>
      <PageStatusBar />
      {/* The app's one page header, on the same colour as the plans page under it */}
      <PageHeader
        title={title}
        onBack={onBack}
        backTestID="plans-back"
        backAccessibilityLabel={t('common.go_back')}
        right={right}
        backgroundColor={backgroundColor ?? header.listBackgroundColor}
      />
    </>
  );
}

export function StreakCounter({ count, onPress }: { count: number; onPress?: () => void }) {
  const { t } = useTranslation();
  const { header } = usePalette();
  const content = (
    <>
      <Icon name="flame-outline" size={pageSpecs.rowIconSize} color={header.iconColor} />
      <Text
        maxFontSizeMultiplier={header.maxFontScale}
        style={[styles.streakCount, { color: header.titleColor }]}
      >
        {count}
      </Text>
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
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={styles.streak}
      testID="plans-streak"
    >
      {content}
    </Tappable>
  );
}

const TIGHT_TABS_BELOW = 390;
const TAB_PADDING = 2;
const LETTER_WIDTH = 0.55;

function tightLabelScale(labels: string[], width: number) {
  const { inset, labelFontSize } = pillSpecs.switcher;
  const around =
    pageSpecs.sidePadding * 2 + inset * (labels.length + 1) + TAB_PADDING * 2 * labels.length;
  const names = labels.join('').length * LETTER_WIDTH * labelFontSize;
  return Math.max(1, (width - around) / names);
}

const neverChanges = () => () => {};
const inTheApp = () => true;
const inTheWebExport = () => false;

export function Tabs<T extends string>({
  items,
  active,
  onChange,
  testIDPrefix = 'plans-tab',
}: {
  items: { key: T; label: string }[];
  active: T;
  onChange: (key: T) => void;
  /** Each tab's testID is this prefix and the tab's key */
  testIDPrefix?: string;
}) {
  const { colors, header } = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const hydrated = useSyncExternalStore(neverChanges, inTheApp, inTheWebExport);
  const tight = hydrated && width / Math.min(fontScale, header.maxFontScale) < TIGHT_TABS_BELOW;
  const labelScale = tight
    ? Math.min(
        header.maxFontScale,
        tightLabelScale(
          items.map((item) => item.label),
          width
        )
      )
    : header.maxFontScale;
  // The gold pill slides to the tab that was tapped
  const slide = useSwitcherSlide(
    Math.max(
      0,
      items.findIndex((item) => item.key === active)
    ),
    items.length
  );
  return (
    <View style={[styles.tabs, { backgroundColor: colors.backgroundPage }]}>
      {/* Tab switcher: tabs on a track, the selected one gold. On a page the track is `tabTrack` */}
      <View
        accessibilityRole="tablist"
        style={[styles.tabTrack, { backgroundColor: colors.tabTrack }]}
      >
        <SwitcherIndicator slide={slide} color={colors.gold} />
        {items.map((item, index) => {
          const on = item.key === active;
          return (
            <Tappable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(item.key)}
              onLayout={slide.onTabLayout(index)}
              style={[styles.tabArea, tight && styles.tabAreaTight]}
              testID={`${testIDPrefix}-${item.key}`}
            >
              <View style={[styles.tab, on && !slide.ready && { backgroundColor: colors.gold }]}>
                <SwitcherLabel
                  slide={slide}
                  index={index}
                  activeColor={colors.onGold}
                  inactiveColor={colors.textPrimary}
                  numberOfLines={1}
                  maxFontSizeMultiplier={labelScale}
                  style={[
                    styles.tabText,
                    on
                      ? { color: colors.onGold, fontWeight: fontWeights.onGold }
                      : { color: colors.textPrimary, fontWeight: labelWeightOf(colors) },
                  ]}
                >
                  {item.label}
                </SwitcherLabel>
              </View>
            </Tappable>
          );
        })}
      </View>
    </View>
  );
}

const COVER_SHADE = 0.6;
const COVER_SHADE_EDGE = 0.8;

/** The round cover and the round button at the two ends of the plan bar: one tap target */
export const PLAN_BAR_CIRCLE = 44;

const COVER_SIZES = {
  card: { width: 216, height: 144 },
  moment: { width: 148, height: 96 },
  // The picture at the start of a plan's row in a card. Its corners are tighter than the card's
  // (8 inside 14), so the card's corner wraps it: a corner inside another has to be the smaller
  row: { width: 64, height: 64, borderRadius: radii.md },
  // The picture at the start of the plan bar on a reading page: a circle the size of the
  // bar's round button, so the two ends of the pill match
  mini: { width: PLAN_BAR_CIRCLE, height: PLAN_BAR_CIRCLE, borderRadius: radii.full },
  // The banner on a plan's own page has the pictures' own shape, so the whole picture shows and
  // the words sit under its subject rather than across it
  hero: { width: '100%' as const, flexGrow: 1, flexDirection: 'row' as const },
};

/**
 * A plan's cover picture (see ./covers). The pictures have no words in them. A plan the app has
 * no picture for yet (the server can add plans between releases) gets a plain block instead, the
 * colour of a button; on the banner the block is darkened so the white name still reads.
 *
 * As a card or a row thumbnail it is only the picture; the plan's name is beside or below it.
 * As the banner on the plan's page it carries the name itself, in white along the bottom edge
 * over a shadow that rises from it, and the number of days in a small dark pill in the top right
 * corner, so the page does not repeat them underneath. The words are white in both themes
 * because the pictures are the same in both.
 */
export function PlanCover({
  slug,
  title,
  detail,
  size,
}: {
  slug: string;
  title: string;
  /** A short label in the banner's top right corner, e.g. "30 days" */
  detail?: string;
  size: keyof typeof COVER_SIZES;
}) {
  const { colors } = usePalette();
  const shadeId = useId();
  const hero = size === 'hero';
  const picture: number | undefined = planCovers[slug];
  return (
    <View
      accessible={false}
      style={[styles.cover, COVER_SIZES[size], { backgroundColor: colors.control }]}
    >
      {picture ? (
        <Image
          source={picture}
          style={styles.coverPicture}
          contentFit="cover"
          testID="plan-cover-image"
        />
      ) : hero ? (
        <View
          pointerEvents="none"
          style={[styles.coverPicture, { backgroundColor: colors.black, opacity: COVER_SHADE }]}
        />
      ) : (
        <Icon
          name="book-outline"
          size={size === 'card' || size === 'moment' ? iconSizes.dialog : iconSizes.control}
          color={colors.textTertiary}
        />
      )}
      {hero ? (
        <>
          <View style={styles.coverShape} />
          <View style={styles.coverContent}>
            <View style={styles.coverTop}>
              {detail ? (
                <View style={styles.coverChip}>
                  <Text style={[text.label, { color: colors.white }]}>{detail}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.coverWords}>
              <View pointerEvents="none" style={styles.coverShade}>
                <Svg width="100%" height="100%">
                  <Defs>
                    <LinearGradient id={shadeId} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={colors.black} stopOpacity={0} />
                      <Stop offset="0.35" stopColor={colors.black} stopOpacity={COVER_SHADE} />
                      <Stop offset="1" stopColor={colors.black} stopOpacity={COVER_SHADE_EDGE} />
                    </LinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill={`url(#${shadeId})`} />
                </Svg>
              </View>
              <Text
                accessibilityRole="header"
                style={[styles.coverTitleHero, { color: colors.white }]}
              >
                {title}
              </Text>
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

export function PlanProgress({ percent, label }: { percent: number; label?: string }) {
  const { t } = useTranslation();
  const { progress } = usePalette();
  const trackColor = progress.onCardBackgroundColor;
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
  return schedule.kind === 'on_track' ? (
    <Tag
      icon="checkmark-circle-outline"
      label={t('reading_plans.common.onTrack')}
      testID="plan-status"
    />
  ) : (
    <Tag
      icon="arrow-forward-circle-outline"
      label={t('reading_plans.common.daysAhead', { count: schedule.count })}
      testID="plan-status"
    />
  );
}

/** A label, not a choice: the quiet tag */
export function Tag({ icon, label, testID }: { icon: IconName; label: string; testID: string }) {
  const { colors } = usePalette();
  return (
    <View style={[styles.chip, { backgroundColor: colors.control }]} testID={testID}>
      <Icon name={icon} size={iconSizes.caption} color={colors.textSecondary} />
      <Text style={[styles.chipText, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

export function RowCard({
  children,
  onPress,
  role = 'button',
  label,
  last,
  bare,
  cover,
  ref,
  testID,
}: {
  children: ReactNode;
  onPress?: () => void;
  role?: 'button' | 'link';
  label?: string;
  last?: boolean;
  /**
   * A row laid straight into a drawer rather than a card: the drawer already sets the side
   * margin, and drawers have no dividers
   */
  bare?: boolean;
  /**
   * A row that starts with a plan's cover: the cover sits the same 12 from the card's left,
   * top and bottom edges, so the card's corner wraps it evenly
   */
  cover?: boolean;
  /** To move the focus to the row, also to one that is not pressed */
  ref?: Ref<HostInstance>;
  testID?: string;
}) {
  const { colors } = usePalette();
  const row = [
    styles.row,
    bare && styles.rowBare,
    cover && styles.rowCover,
    // A line inside a card is `border`, one step lighter than the page's hairline
    {
      borderBottomColor: colors.border,
      borderBottomWidth: last || bare ? 0 : StyleSheet.hairlineWidth,
    },
  ];
  if (!onPress) {
    return (
      <View
        ref={ref}
        tabIndex={ref ? -1 : undefined}
        accessible={!!label}
        role={label ? 'group' : undefined}
        accessibilityLabel={label}
        testID={testID}
        style={row}
      >
        {children}
      </View>
    );
  }
  return (
    <Tappable
      ref={ref}
      accessibilityRole={role}
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={row}
    >
      {children}
    </Tappable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  const { colors } = usePalette();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.control }, style]}
    >
      {children}
    </View>
  );
}

export function Chevron() {
  const { colors } = usePalette();
  return <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />;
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
      variant="primary"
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
      variant="quiet"
      fullWidth
      onPress={onPress}
      disabled={disabled}
      testID={testID}
    />
  );
}

export function DangerButton({
  title,
  icon,
  onPress,
  disabled,
  testID,
}: {
  title: string;
  icon: IconName;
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
        {
          backgroundColor: colors.control,
          opacity: disabled
            ? interaction.disabledOpacity
            : pressed
              ? interaction.pressedOpacity
              : 1,
        },
      ]}
    >
      <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.error} />
      <Text style={[styles.dangerText, { color: colors.error }]}>{title}</Text>
    </Pressable>
  );
}

/**
 * A page is a column of sections: `sectionGap` (32) between one section and the next. Put a
 * page's content in `Section`s, which space their own items `itemGap` (12) apart.
 */
export function Page({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  // On a tablet-sized window the room kept for the home bar is gap enough under the button
  const tabletWindow = useTabletWindow();
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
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
              backgroundColor: colors.backgroundPage,
              borderTopColor: colors.borderSecondary,
              paddingBottom: tabletWindow
                ? Math.max(insets.bottom, spacing.md)
                : insets.bottom + spacing.md,
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}

/**
 * One section of a page: an optional label (the app's group header, 8 above the content)
 * and the section's boxes, rows or lines of text, 12 apart.
 */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View>
      {title ? <SectionLabel>{title}</SectionLabel> : null}
      <View style={styles.sectionItems}>{children}</View>
    </View>
  );
}

export function Notice({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const { colors } = usePalette();
  return (
    <View style={styles.notice}>
      <Icon name={icon} size={iconSizes.dialog} color={colors.textTertiary} />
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
      <ActivityIndicator color={colors.goldText} accessibilityLabel={t('common.loading')} />
    </View>
  );
}

/** Takes the place of what was loading, so a screen reader is told */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  const { t } = useTranslation();
  const title = t('reading_plans.errors.loadTitle', { what });
  useEffect(() => announce(title), [title]);
  return (
    <Notice
      icon="cloud-offline-outline"
      title={title}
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
      style={[styles.failure, { backgroundColor: colors.card, borderColor: colors.error }]}
    >
      <Icon name="alert-circle" size={pageSpecs.rowIconSize} color={colors.error} />
      <Text style={[text.label, styles.flex, { color: colors.textPrimary }]}>{message}</Text>
    </View>
  );
}

type Heading = { title: string; onBack?: () => void };

const SheetHeading = createContext<(heading: Heading | null) => void>(() => {});

/** A step inside a sheet that stays open: it has its own title, and may go back to the one before */
export function SheetStep({ title, onBack, children }: Heading & { children: ReactNode }) {
  const show = useContext(SheetHeading);
  const back = useRef(onBack);
  back.current = onBack;
  const goesBack = !!onBack;
  useLayoutEffect(() => {
    show({ title, onBack: goesBack ? () => back.current?.() : undefined });
    return () => show(null);
  }, [show, title, goesBack]);
  return children;
}

/**
 * A bottom sheet. One with several steps stays open while a `SheetStep` inside it changes the
 * heading; the focus moves to the new title. It stays above the phone's keyboard.
 */
export function Sheet({
  title,
  onClose,
  onClosing,
  masked = false,
  overOthers = false,
  children,
}: {
  title: string;
  onClose: () => void;
  /** It begins to leave the screen, and is still there until `onClose` */
  onClosing?: () => void;
  /** Keeps the whole sheet, its title included, out of the screen recordings */
  masked?: boolean;
  /** For one that opens by itself, whatever is on the screen. It has no field to write in */
  overOthers?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const modalSideInsets = useModalSideInsets();
  // Rises on the shared spring. Its owner takes it away the moment `onClose` runs, so the close
  // button, the backdrop and a drag down animate it out first (`motion.dismiss`).
  const motion = useDrawerMotion(true, onClose, onClosing);
  const close = () => motion.dismiss();
  const [step, setStep] = useState<Heading | null>(null);
  const Content = masked ? Private : View;
  if (!motion.mounted) return null;
  const Layer = overOthers ? LayerOverOthers : DialogLayer;
  return (
    <Layer onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.sheetHolder, modalSideInsets]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}>
          <DialogBackdrop accessibilityLabel={t('common.close')} onPress={close}>
            <BlurredBackdrop />
          </DialogBackdrop>
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.backgroundElevated,
              paddingBottom: Math.max(insets.bottom, drawerSpecs.bottomGap),
            },
            floatingEdge(colors, 'bottom'),
            motion.sheetStyle,
          ]}
        >
          <Content style={styles.sheetSteps}>
            <DrawerHeader
              title={step?.title ?? title}
              titleTakesFocus
              onBack={step?.onBack}
              backAccessibilityLabel={t('common.back')}
              backTestID="plans-sheet-back"
              onClose={close}
              panHandlers={motion.panHandlers}
              closeAccessibilityLabel={t('common.close')}
              closeTestID="plans-sheet-close"
            />
            <ElevatedSurface>
              <SheetHeading.Provider value={setStep}>
                <View style={styles.sheetContent}>{children}</View>
              </SheetHeading.Provider>
            </ElevatedSurface>
          </Content>
        </Animated.View>
      </KeyboardAvoidingView>
    </Layer>
  );
}

type LayerProps = { onRequestClose: () => void; children: ReactNode };

function DialogLayer({ onRequestClose, children }: LayerProps) {
  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible
      transparent
      animationType="none"
      onRequestClose={onRequestClose}
    >
      {children}
    </Modal>
  );
}

/** An iPhone refuses a second dialog while one is open, and does not try again when it closes */
function WindowLayer({ children }: LayerProps) {
  useEffect(() => Keyboard.dismiss(), []);
  return (
    <FullWindowOverlay>
      <View style={StyleSheet.absoluteFill}>{children}</View>
    </FullWindowOverlay>
  );
}

const LayerOverOthers = Platform.OS === 'ios' ? WindowLayer : DialogLayer;

export const text = StyleSheet.create({
  title: {
    fontSize: fontSizes.heading1,
    fontWeight: fontWeights.semibold,
    lineHeight: lineHeights.heading1,
  },
  titleSm: {
    fontSize: fontSizes.bodyLarge,
    fontWeight: fontWeights.semibold,
    lineHeight: lineHeights.bodyLarge,
  },
  // A row's title in a list: 16 regular, like every list row in the app
  rowTitle: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.regular,
    lineHeight: lineHeights.body,
  },
  body: { fontSize: fontSizes.body, lineHeight: lineHeights.body },
  label: { fontSize: fontSizes.bodySmall, lineHeight: lineHeights.bodySmall },
  caption: { fontSize: fontSizes.caption, lineHeight: lineHeights.caption },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  streak: {
    minWidth: 44,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  streakCount: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.semibold,
    fontVariant: ['tabular-nums'],
  },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: pillSpecs.switcher.topGap,
    paddingBottom: pillSpecs.switcher.bandGap,
  },
  tabTrack: {
    // Full width, like every other tab switcher
    flex: 1,
    flexDirection: 'row',
    gap: pillSpecs.switcher.inset,
    height: pillSpecs.switcher.height,
    padding: pillSpecs.switcher.inset,
    borderRadius: pillSpecs.radius,
  },
  tabArea: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    height: pillSpecs.switcher.height,
    marginVertical: -pillSpecs.switcher.inset,
    justifyContent: 'center',
  },
  tabAreaTight: { flexBasis: 'auto' },
  tab: {
    height: pillSpecs.switcher.tabHeight,
    paddingHorizontal: TAB_PADDING,
    borderRadius: pillSpecs.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: pillSpecs.switcher.labelFontSize,
    fontWeight: pillSpecs.switcher.labelFontWeight,
  },
  cover: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverPicture: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  coverShade: { position: 'absolute', top: 0, right: 0, bottom: -1, left: 0 },
  coverShape: { paddingTop: '66.67%' },
  coverContent: { flex: 1, alignSelf: 'stretch', justifyContent: 'space-between' },
  coverTop: { zIndex: 1, padding: spacing.md, alignItems: 'flex-end' },
  coverWords: { padding: pageSpecs.boxPadding, paddingTop: spacing.huge, marginTop: -spacing.xxxl },
  coverTitleHero: { ...typography.title },
  coverChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    backgroundColor: coverSpecs.chip,
  },
  track: { width: '100%', overflow: 'hidden' },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: pageSpecs.boxPadding,
  },
  rowBare: { paddingHorizontal: 0 },
  rowCover: { paddingLeft: spacing.md, paddingVertical: spacing.md },
  card: { borderRadius: radii.lg, borderWidth: 1, overflow: 'hidden' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: pillSpecs.tag.height,
    paddingHorizontal: pillSpecs.tag.paddingHorizontal,
    borderRadius: pillSpecs.radius,
  },
  chipText: {
    flexShrink: 1,
    fontSize: pillSpecs.tag.labelFontSize,
    fontWeight: pillSpecs.tag.labelFontWeight,
  },
  // Removes something: red icon and label on the usual grey button, no outline
  // (the same as `DrawerWideButton` with `destructive`)
  danger: {
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSpecs.height,
    borderRadius: controlSpecs.radius,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  dangerText: {
    fontSize: controlSpecs.labelFontSize,
    fontWeight: controlSpecs.labelFontWeight,
  },
  pageContent: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: pageSpecs.topGap,
    gap: pageSpecs.sectionGap,
  },
  sectionItems: { gap: pageSpecs.itemGap },
  failure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  footer: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  notice: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.huge,
    gap: spacing.sm,
  },
  noticeTitle: {
    fontSize: fontSizes.heading2,
    fontWeight: fontWeights.semibold,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  noticeBody: { fontSize: fontSizes.body, lineHeight: lineHeights.body, textAlign: 'center' },
  // As wide as the page on a phone; on a wider window it stops growing and stays centred
  noticeAction: {
    width: '100%',
    maxWidth: pageSpecs.emptyActionMaxWidth,
    marginTop: spacing.lg,
  },
  sheetHolder: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '80%',
    borderTopLeftRadius: shapeSpecs.drawerRadius,
    borderTopRightRadius: shapeSpecs.drawerRadius,
  },
  sheetSteps: { flexShrink: 1 },
  // Callers lay out their own rows; the sheet sets the gap under the header and the drawer's
  // side margin, so nothing inside adds side padding of its own
  sheetContent: {
    flexShrink: 1,
    paddingTop: drawerSpecs.titleToContent,
    paddingHorizontal: drawerSpecs.sidePadding,
  },
});

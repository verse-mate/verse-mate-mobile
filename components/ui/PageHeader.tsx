/**
 * PageHeader
 *
 * The one top bar for pages opened from the menu (Bookmarks, Notes, Highlights, Settings,
 * Downloads, About, Giving, Help and their sub-pages): a back arrow on the page margin, the
 * title centred while there is room, an optional slot on the right, and the app's hairline
 * underneath.
 *
 * It has no background of its own unless one is passed, so it always sits on the page's surface
 * and never reads as a band of a different colour. Sizes and colours come from the header and
 * icon tokens. The safe area at the top is handled here.
 */

import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { getHeaderSpecs, iconSpecs, pageSpecs, typography } from '@/theme/tokens';

/** The tap area of a header icon; the icon itself is drawn on the page margin */
const TAP_BOX = 44;

export interface PageHeaderProps {
  title: string;
  /** Leave out for a page with no way back */
  onBack?: () => void;
  backTestID?: string;
  /** Defaults to the app's "Go back" */
  backAccessibilityLabel?: string;
  /** Something on the right (an action, a counter). The title stays centred while there is room */
  right?: ReactNode;
  /** Only when the header must differ from the page under it */
  backgroundColor?: string;
  testID?: string;
  titleTestID?: string;
}

export function PageHeader({
  title,
  onBack,
  backTestID,
  backAccessibilityLabel,
  right,
  backgroundColor,
  testID,
  titleTestID,
}: PageHeaderProps) {
  const { t } = useTranslation();
  const { mode } = useTheme();
  const insets = useSafeAreaInsets();
  // Anything that is not the dark theme is drawn as light
  const header = getHeaderSpecs(mode === 'dark' ? 'dark' : 'light');
  const contentColor = header.iconColor;
  const titleColor = header.titleColor;
  const lineColor = header.lineColor;
  const [rightWidth, setRightWidth] = useState(TAP_BOX);

  const sideWidth = Math.max(TAP_BOX, right ? rightWidth : 0);

  return (
    <View
      style={[
        styles.header,
        { paddingTop: insets.top, borderBottomColor: lineColor },
        backgroundColor ? { backgroundColor } : null,
      ]}
      testID={testID}
    >
      <View style={[styles.row, { minHeight: header.height }]}>
        <View style={[styles.side, styles.sideStart, { flexBasis: sideWidth }]}>
          {onBack ? (
            <Tappable
              onPress={onBack}
              hitSlop={8}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={backAccessibilityLabel ?? t('common.go_back')}
              testID={backTestID}
            >
              <Icon name={iconSpecs.back} size={iconSpecs.backSize} color={contentColor} />
            </Tappable>
          ) : null}
        </View>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          maxFontSizeMultiplier={header.maxFontScale}
          style={[styles.title, { color: titleColor, fontWeight: header.titleFontWeight }]}
          testID={titleTestID}
        >
          {title}
        </Text>
        <View style={[styles.side, styles.sideEnd, { flexBasis: sideWidth }]}>
          {right ? (
            <View onLayout={({ nativeEvent }) => setRightWidth(nativeEvent.layout.width)}>
              {right}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    // Hairline under the top bar, the same on every screen
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    // The arrow (24 in a 44 tap area) is drawn on the page margin
    paddingHorizontal: pageSpecs.sidePadding - (TAP_BOX - iconSpecs.backSize) / 2,
  },
  // Both sides grow alike, so the title is centred until it needs the room beside it
  side: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sideStart: {
    flexShrink: 1000,
    minWidth: TAP_BOX,
  },
  sideEnd: {
    justifyContent: 'flex-end',
  },
  iconButton: {
    width: TAP_BOX,
    height: TAP_BOX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: typography.screenTitle.fontSize,
    fontWeight: typography.screenTitle.fontWeight,
  },
});

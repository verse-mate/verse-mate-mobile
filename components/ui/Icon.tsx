/**
 * Icon
 *
 * Every icon in the app. One family (Lucide line icons), one line weight (`iconStroke`), sizes
 * from `iconSizes`, so an icon looks the same wherever it appears. Screens never import an icon
 * library; they write `<Icon name="…" />`.
 *
 * Names say what the icon is for. A name ending in `-outline` is the line form; the same name
 * without it is the solid form, used only to show a state (a saved bookmark, a chapter with a
 * note, a ticked "done" circle) or a button's glyph (play, pause, the clear ✕ of a search field).
 * In a solid icon the inner marks (the tick in the circle, the lines on the page) are drawn in
 * `knockout`, the colour of the surface behind the icon.
 *
 * To add an icon: import its Lucide drawing and add a line to the table below; if it has a solid
 * form, say which of its shapes are filled and which are knocked out.
 *
 * The two sign-in logos (Apple, Google) are brand marks, not icons of ours, and keep their own
 * glyphs.
 */

import { Ionicons } from '@expo/vector-icons';
import { __iconData as iAlarmClock } from 'lucide-react-native/icons/alarm-clock';
import { __iconData as iArrowLeft } from 'lucide-react-native/icons/arrow-left';
import { __iconData as iArrowLeftRight } from 'lucide-react-native/icons/arrow-left-right';
import { __iconData as iArrowRight } from 'lucide-react-native/icons/arrow-right';
import { __iconData as iAward } from 'lucide-react-native/icons/award';
import { __iconData as iBan } from 'lucide-react-native/icons/ban';
import { __iconData as iBell } from 'lucide-react-native/icons/bell';
import { __iconData as iBellOff } from 'lucide-react-native/icons/bell-off';
import { __iconData as iBookHeart } from 'lucide-react-native/icons/book-heart';
import { __iconData as iBookOpen } from 'lucide-react-native/icons/book-open';
import { __iconData as iBookmark } from 'lucide-react-native/icons/bookmark';
import { __iconData as iCalendar } from 'lucide-react-native/icons/calendar';
import { __iconData as iCalendarCheck } from 'lucide-react-native/icons/calendar-check';
import { __iconData as iCheck } from 'lucide-react-native/icons/check';
import { __iconData as iChevronDown } from 'lucide-react-native/icons/chevron-down';
import { __iconData as iChevronLeft } from 'lucide-react-native/icons/chevron-left';
import { __iconData as iChevronRight } from 'lucide-react-native/icons/chevron-right';
import { __iconData as iChevronUp } from 'lucide-react-native/icons/chevron-up';
import { __iconData as iCircle } from 'lucide-react-native/icons/circle';
import { __iconData as iCircleArrowRight } from 'lucide-react-native/icons/circle-arrow-right';
import { __iconData as iCircleCheck } from 'lucide-react-native/icons/circle-check';
import { __iconData as iCircleExclamationPoint } from 'lucide-react-native/icons/circle-exclamation-point';
import { __iconData as iCircleQuestionMark } from 'lucide-react-native/icons/circle-question-mark';
import { __iconData as iCircleStop } from 'lucide-react-native/icons/circle-stop';
import { __iconData as iCircleX } from 'lucide-react-native/icons/circle-x';
import { __iconData as iClock } from 'lucide-react-native/icons/clock';
import { __iconData as iCloud } from 'lucide-react-native/icons/cloud';
import { __iconData as iCloudDownload } from 'lucide-react-native/icons/cloud-download';
import { __iconData as iCloudOff } from 'lucide-react-native/icons/cloud-off';
import { __iconData as iCopy } from 'lucide-react-native/icons/copy';
import { __iconData as iCornerDownRight } from 'lucide-react-native/icons/corner-down-right';
import { __iconData as iDownload } from 'lucide-react-native/icons/download';
import { __iconData as iEllipsis } from 'lucide-react-native/icons/ellipsis';
import { __iconData as iEye } from 'lucide-react-native/icons/eye';
import { __iconData as iEyeOff } from 'lucide-react-native/icons/eye-off';
import { __iconData as iFileText } from 'lucide-react-native/icons/file-text';
import { __iconData as iFlag } from 'lucide-react-native/icons/flag';
import { __iconData as iFlame } from 'lucide-react-native/icons/flame';
import { __iconData as iFolder } from 'lucide-react-native/icons/folder';
import { __iconData as iHeart } from 'lucide-react-native/icons/heart';
import { __iconData as iHighlighter } from 'lucide-react-native/icons/highlighter';
import { __iconData as iInfo } from 'lucide-react-native/icons/info';
import { __iconData as iKeyRound } from 'lucide-react-native/icons/key-round';
import { __iconData as iLifeBuoy } from 'lucide-react-native/icons/life-buoy';
import { __iconData as iLightbulb } from 'lucide-react-native/icons/lightbulb';
import { __iconData as iLink } from 'lucide-react-native/icons/link';
import { __iconData as iList } from 'lucide-react-native/icons/list';
import { __iconData as iLock } from 'lucide-react-native/icons/lock';
import { __iconData as iLogIn } from 'lucide-react-native/icons/log-in';
import { __iconData as iLogOut } from 'lucide-react-native/icons/log-out';
import { __iconData as iMenu } from 'lucide-react-native/icons/menu';
import { __iconData as iMessageCircle } from 'lucide-react-native/icons/message-circle';
import { __iconData as iMessageSquareMore } from 'lucide-react-native/icons/message-square-more';
import { __iconData as iMic } from 'lucide-react-native/icons/mic';
import { __iconData as iMinus } from 'lucide-react-native/icons/minus';
import { __iconData as iMoon } from 'lucide-react-native/icons/moon';
import { __iconData as iPalette } from 'lucide-react-native/icons/palette';
import { __iconData as iPause } from 'lucide-react-native/icons/pause';
import { __iconData as iPlay } from 'lucide-react-native/icons/play';
import { __iconData as iPlus } from 'lucide-react-native/icons/plus';
import { __iconData as iRefreshCw } from 'lucide-react-native/icons/refresh-cw';
import { __iconData as iRotateCw } from 'lucide-react-native/icons/rotate-cw';
import { __iconData as iSearch } from 'lucide-react-native/icons/search';
import { __iconData as iSend } from 'lucide-react-native/icons/send';
import { __iconData as iSettings } from 'lucide-react-native/icons/settings';
import { __iconData as iShare } from 'lucide-react-native/icons/share';
import { __iconData as iShieldCheck } from 'lucide-react-native/icons/shield-check';
import { __iconData as iSmartphone } from 'lucide-react-native/icons/smartphone';
import { __iconData as iSquarePen } from 'lucide-react-native/icons/square-pen';
import { __iconData as iSun } from 'lucide-react-native/icons/sun';
import { __iconData as iSunMoon } from 'lucide-react-native/icons/sun-moon';
import { __iconData as iSunrise } from 'lucide-react-native/icons/sunrise';
import { __iconData as iTrash } from 'lucide-react-native/icons/trash';
import { __iconData as iTriangleExclamationPoint } from 'lucide-react-native/icons/triangle-exclamation-point';
import { __iconData as iUser } from 'lucide-react-native/icons/user';
import { __iconData as iUserPlus } from 'lucide-react-native/icons/user-plus';
import { __iconData as iUserX } from 'lucide-react-native/icons/user-x';
import { __iconData as iVolume2 } from 'lucide-react-native/icons/volume-2';
import { __iconData as iX } from 'lucide-react-native/icons/x';
import type { ComponentType } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, Line, Path, Polygon, Polyline, Rect } from 'react-native-svg';
import { useTheme } from '@/contexts/ThemeContext';
import { iconSizes, iconStroke } from '@/theme/tokens';

/** A Lucide drawing: a list of SVG shapes, each a tag and its attributes */
interface Drawing {
  node: readonly (readonly [string, Record<string, unknown>, ...unknown[]])[];
}
interface Entry {
  drawing: Drawing;
  /** Solid form: `true` fills every shape; otherwise the shapes to fill and the ones to knock out */
  solid?: true | { fill: readonly number[]; knockout: readonly number[] };
}

const ICONS = {
  add: { drawing: iPlus },
  'ban-outline': { drawing: iBan },
  remove: { drawing: iMinus },
  'alarm-outline': { drawing: iAlarmClock },
  'alert-circle': { drawing: iCircleExclamationPoint },
  'alert-circle-outline': { drawing: iCircleExclamationPoint },
  'arrow-back': { drawing: iArrowLeft },
  'arrow-forward': { drawing: iArrowRight },
  'arrow-forward-circle-outline': { drawing: iCircleArrowRight },
  book: { drawing: iBookOpen },
  'book-heart-outline': { drawing: iBookHeart },
  'book-outline': { drawing: iBookOpen },
  bookmark: { drawing: iBookmark, solid: true },
  'bookmark-outline': { drawing: iBookmark },
  'calendar-outline': { drawing: iCalendar },
  'calendar-check-outline': { drawing: iCalendarCheck },
  'chatbox-ellipses-outline': { drawing: iMessageSquareMore },
  'chatbubble-outline': { drawing: iMessageCircle },
  checkmark: { drawing: iCheck },
  'checkmark-circle': { drawing: iCircleCheck, solid: { fill: [0], knockout: [1] } },
  'checkmark-circle-outline': { drawing: iCircleCheck },
  'chevron-back': { drawing: iChevronLeft },
  'chevron-down': { drawing: iChevronDown },
  'chevron-forward': { drawing: iChevronRight },
  'chevron-up': { drawing: iChevronUp },
  close: { drawing: iX },
  'close-circle': { drawing: iCircleX, solid: { fill: [0], knockout: [1, 2] } },
  'cloud-download-outline': { drawing: iCloudDownload },
  'cloud-offline-outline': { drawing: iCloudOff },
  'cloud-outline': { drawing: iCloud },
  'color-palette-outline': { drawing: iPalette },
  'copy-outline': { drawing: iCopy },
  'create-outline': { drawing: iSquarePen },
  'document-text': { drawing: iFileText, solid: { fill: [0], knockout: [1, 2, 3, 4] } },
  'document-text-outline': { drawing: iFileText },
  'download-outline': { drawing: iDownload },
  'ellipse-outline': { drawing: iCircle },
  'ellipsis-horizontal': { drawing: iEllipsis },
  'eye-off-outline': { drawing: iEyeOff },
  'eye-outline': { drawing: iEye },
  'flag-outline': { drawing: iFlag },
  'flame-outline': { drawing: iFlame },
  'folder-outline': { drawing: iFolder },
  heart: { drawing: iHeart, solid: true },
  'heart-outline': { drawing: iHeart },
  'help-buoy': { drawing: iLifeBuoy },
  'help-circle-outline': { drawing: iCircleQuestionMark },
  'highlighter-outline': { drawing: iHighlighter },
  'information-circle-outline': { drawing: iInfo },
  'key-outline': { drawing: iKeyRound },
  'link-outline': { drawing: iLink },
  list: { drawing: iList },
  'lock-closed': { drawing: iLock },
  'lock-closed-outline': { drawing: iLock },
  'log-in-outline': { drawing: iLogIn },
  'log-out-outline': { drawing: iLogOut },
  menu: { drawing: iMenu },
  mic: { drawing: iMic, solid: { fill: [2], knockout: [] } },
  'mic-outline': { drawing: iMic },
  'moon-outline': { drawing: iMoon },
  'notifications-off-outline': { drawing: iBellOff },
  'notifications-outline': { drawing: iBell },
  pause: { drawing: iPause, solid: true },
  play: { drawing: iPlay, solid: true },
  person: { drawing: iUser },
  'person-add-outline': { drawing: iUserPlus },
  'person-outline': { drawing: iUser },
  'person-remove-outline': { drawing: iUserX },
  'phone-portrait-outline': { drawing: iSmartphone },
  refresh: { drawing: iRotateCw },
  'refresh-outline': { drawing: iRotateCw },
  'return-down-forward': { drawing: iCornerDownRight },
  'ribbon-outline': { drawing: iAward },
  search: { drawing: iSearch },
  'search-outline': { drawing: iSearch },
  send: { drawing: iSend },
  'settings-outline': { drawing: iSettings },
  'share-outline': { drawing: iShare },
  'shield-checkmark-outline': { drawing: iShieldCheck },
  'stop-circle-outline': { drawing: iCircleStop },
  'sunny-outline': { drawing: iSun },
  'sunrise-outline': { drawing: iSunrise },
  'swap-horizontal-outline': { drawing: iArrowLeftRight },
  'sync-outline': { drawing: iRefreshCw },
  // The Theme setting: follow the device (sun and moon), by the light in the room (bulb)
  'theme-ambient-outline': { drawing: iLightbulb },
  'theme-auto-outline': { drawing: iSunMoon },
  'time-outline': { drawing: iClock },
  'trash-outline': { drawing: iTrash },
  'volume-high': { drawing: iVolume2 },
  'volume-medium-outline': { drawing: iVolume2 },
  'warning-outline': { drawing: iTriangleExclamationPoint },
} as const satisfies Record<string, Entry>;

/** Brand marks: drawn by their own glyphs, never restyled */
const BRAND = {
  'logo-apple': 'logo-apple',
  'logo-google': 'logo-google',
} as const;

export type IconName = keyof typeof ICONS | keyof typeof BRAND;

// biome-ignore lint/suspicious/noExplicitAny: the SVG shapes take different props; the table only passes what Lucide ships
const SHAPES: Record<string, ComponentType<any>> = {
  circle: Circle,
  ellipse: Ellipse,
  line: Line,
  path: Path,
  polygon: Polygon,
  polyline: Polyline,
  rect: Rect,
};

export interface IconProps {
  name: IconName;
  /** One of `iconSizes`; the default is the size of an icon on a row or in a button */
  size?: number;
  /** Defaults to the primary text colour */
  color?: string;
  /** Solid icons only: the colour of the marks inside the shape. Defaults to the page background */
  knockout?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Only for an icon that says something on its own; otherwise screen readers skip it */
  accessibilityLabel?: string;
}

export function Icon({
  name,
  size = iconSizes.control,
  color,
  knockout,
  style,
  testID,
  accessibilityLabel,
}: IconProps) {
  const { colors, mode } = useTheme();
  const tint = color ?? colors.textPrimary;

  if (name in BRAND) {
    return (
      <Ionicons
        name={BRAND[name as keyof typeof BRAND]}
        size={size}
        color={tint}
        style={style as never}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }

  const entry: Entry = ICONS[name as keyof typeof ICONS];
  const solid = entry.solid;
  const inner = knockout ?? colors.background;
  // The drawing is 24 units wide, so this keeps the line the same thickness in points at any size
  const strokeWidth = (iconStroke(size, mode) * 24) / size;

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={tint}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      testID={testID}
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no'}
    >
      {entry.drawing.node.map(([tag, attrs], index) => {
        const Shape = SHAPES[tag];
        if (!Shape) return null;
        const { key, ...shape } = attrs;
        const paint = {
          fill: solid === true || solid?.fill.includes(index) ? tint : 'none',
          stroke: solid !== true && solid?.knockout.includes(index) ? inner : tint,
        };
        return <Shape key={String(key ?? index)} {...shape} {...paint} />;
      })}
    </Svg>
  );
}

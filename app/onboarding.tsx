import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import PagerView from '@/components/common/PagerView';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useFold } from '@/contexts/FoldContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { takeInterrupted } from '@/lib/plan-groups/invitation-link';
import {
  controlSpecs,
  fontWeights,
  getColors,
  iconSizes,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';
import { isFoldable } from '@/utils/foldable';

/**
 * The phone slides are built from the design's separate layers rather than one flat picture per
 * slide: a sand background that stays still, and on top of it each slide's own words and
 * phone picture, which are the only things that move when you swipe.
 *
 * Positions and sizes are in the design's own pixels (a 1284 x 2778 frame); the screen scales
 * that frame to cover itself, anchored to the top, so the headline is never cut off.
 */
const ARTWORK = { width: 1284, height: 2778 };

type Layer = { source: number; x: number; y: number; width: number; height: number };

/**
 * The words of a slide: a two-line headline and, under it, one sentence saying where to tap.
 * They are real text in the app's own font (they used to be pictures of text in another one),
 * sized in the design's pixels like everything else on the slide, so they keep their place
 * above the phone on every screen. The sand is the same in both themes, so the two browns are
 * fixed too: a deep one for the headline, a softer one for the sentence.
 */
const WORDS = {
  x: 64,
  y: 196,
  width: 1156,
  titleSize: 104,
  titleLineHeight: 116,
  titleLetterSpacing: -2.3,
  titleWeight: '700' as const,
  titleColor: '#33291E',
  gap: 34,
  bodySize: 54,
  bodyLineHeight: 75,
  bodyLetterSpacing: -0.3,
  bodyColor: '#5E5142',
};

/** A sentence with the name of a tab or a setting in bold, written "Tap <b>Study</b> for…" */
const withBold = (sentence: string) =>
  sentence.split(/<b>(.*?)<\/b>/).map((piece, index) =>
    index % 2 === 1 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one fixed sentence
      <Text key={index} style={{ fontWeight: fontWeights.semibold }}>
        {piece}
      </Text>
    ) : (
      piece
    )
  );

const phonePicture = (source: number, y: number, height: number): Layer => ({
  source,
  x: 212,
  y,
  width: 860,
  height,
});

const phoneBackground = require('../assets/images/onboarding/background.jpg');

/**
 * iPhone Duo shows itself on the slides, as a tablet shows a tablet: the same screen of the app on
 * the Duo's outer display (shown while it is closed) and on its inner one (once it is open), each
 * in a drawn Duo frame. All the pictures of one kind share a size, frame included.
 */
const DUO_PICTURE = {
  closed: { width: 1124, height: 1600 },
  open: { width: 1149, height: 1600 },
};
const duoPictures = (closed: number, open: number) => ({ closed, open });

/**
 * Phone pictures 1 to 9 are screenshots set into the design's own phone frame (the frame of the
 * first slide, so the nine share one position and size): the app as it looks now, and on 8 the
 * widget in the device's own widget gallery.
 *
 * `words` names the slide's headline and sentence under `onboarding.slides` in the locale files.
 * `tabletPicture` is the same screen on a tablet, in the design's tablet frame (see TABLET).
 * `duoPictures` are the same screen on iPhone Duo (see DUO_PICTURE).
 */
const slides: {
  words: string;
  headlineOnly?: boolean;
  picture: Layer;
  tabletPicture?: number;
  duoPictures?: { closed: number; open: number };
}[] = [
  {
    words: 'explore',
    picture: phonePicture(require('../assets/images/onboarding/phone1.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet1.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed1.webp'),
      require('../assets/images/onboarding/duo-open1.webp')
    ),
  },
  {
    words: 'words',
    picture: phonePicture(require('../assets/images/onboarding/phone2.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet2.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed2.webp'),
      require('../assets/images/onboarding/duo-open2.webp')
    ),
  },
  {
    words: 'study',
    picture: phonePicture(require('../assets/images/onboarding/phone3.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet3.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed3.webp'),
      require('../assets/images/onboarding/duo-open3.webp')
    ),
  },
  {
    words: 'visuals',
    picture: phonePicture(require('../assets/images/onboarding/phone4.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet4.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed4.webp'),
      require('../assets/images/onboarding/duo-open4.webp')
    ),
  },
  {
    words: 'topics',
    picture: phonePicture(require('../assets/images/onboarding/phone5.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet5.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed5.webp'),
      require('../assets/images/onboarding/duo-open5.webp')
    ),
  },
  {
    words: 'jesus',
    picture: phonePicture(require('../assets/images/onboarding/phone6.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet6.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed6.webp'),
      require('../assets/images/onboarding/duo-open6.webp')
    ),
  },
  {
    words: 'listen',
    picture: phonePicture(require('../assets/images/onboarding/phone7.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet7.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed7.webp'),
      require('../assets/images/onboarding/duo-open7.webp')
    ),
  },
  {
    words: 'widget',
    picture: phonePicture(require('../assets/images/onboarding/phone8.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet8.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed8.webp'),
      require('../assets/images/onboarding/duo-open8.webp')
    ),
  },
  {
    words: 'version',
    picture: phonePicture(require('../assets/images/onboarding/phone9.webp'), 724, 1782),
    tabletPicture: require('../assets/images/onboarding/tablet9.webp'),
    duoPictures: duoPictures(
      require('../assets/images/onboarding/duo-closed9.webp'),
      require('../assets/images/onboarding/duo-open9.webp')
    ),
  },
  {
    // The last slide has a globe instead of a phone, and a headline with no sentence under it.
    // The globe is our own drawing: white dots laid on a sphere, from public-domain map data
    words: 'free',
    headlineOnly: true,
    picture: {
      source: require('../assets/images/onboarding/globe.webp'),
      x: 153,
      y: 945,
      width: 978,
      height: 978,
    },
  },
];

/**
 * The design lays a faint sand wash over the bottom of every slide, on top of the phone picture:
 * clear at its top edge, 10% sand at the bottom of the frame. It belongs to the still layers.
 */
const ARTWORK_WASH = { y: 1778, height: 1000, color: '#CCB795', opacity: 0.1 };

/**
 * Tablets show the same ten slides, built from the same layers: a still sand background, and on
 * it each slide's words (real text, in every language) and a picture of the app on a tablet.
 * (They used to be six flat pictures of an older design, with English words painted in.)
 *
 * The numbers are the design's pixels: a 2064 x 2752 frame held upright, 2752 x 2064 on its side.
 * Unlike the phone's, the frame is not stretched to cover the screen. Tablets and their windows
 * come in too many shapes for that, so the words keep the design's size and the picture takes
 * whatever room is left between them and the buttons.
 */
const TABLET = {
  /** Every tablet picture is this size, tablet frame included */
  picture: { width: 1454, height: 2024 },
  /** Headline and sentence at the phone's sizes: two lines of each and the gap between them */
  wordsHeight: 2 * WORDS.titleLineHeight + WORDS.gap + 2 * WORDS.bodyLineHeight,
  headlineHeight: 2 * WORDS.titleLineHeight,
  /** From the words down to the picture, and from the picture down to the buttons */
  wordsToPicture: 80,
  pictureToControls: 60,
  /** Upright: the words across the top, the picture under them */
  portrait: {
    frame: { width: 2064, height: 2752 },
    background: require('../assets/images/onboarding/background-tablet.jpg'),
    wordsTop: 116,
    wordsWidth: 1600,
    globeWidth: 1400,
  },
  /** On its side: the words on the left at mid-height, the picture on the right */
  landscape: {
    frame: { width: 2752, height: 2064 },
    background: require('../assets/images/onboarding/background-tablet-landscape.jpg'),
    wordsLeft: 86,
    wordsWidth: 1100,
    pictureLeft: 1272,
    pictureRight: 2580,
    pictureTop: 120,
    // The last slide has no tablet on it: its headline goes across the top, the globe under it
    lastWordsTop: 116,
    lastWordsWidth: 2592,
    globeWidth: 1200,
  },
};

/**
 * A phone screen that is short for its width: iPhone Duo closed and open, and older 16:9 phones.
 * The phone's layout, where the design frame covers the screen, does not suit it: the phone picture
 * ran off the bottom under the buttons (on an open iPhone Duo only its top showed). So a slide is
 * arranged the way a tablet's is, with the phone's own words and pictures: the picture whole, in
 * the room between the words and the buttons. On its side (iPhone Duo open), the words stand to
 * the left of the picture and the two are centred together, so they read as one group.
 */
const SHORT_PHONE = {
  /**
   * Upright, the words are sized as on a phone this wide (the design's 1284 across), until the
   * screen is short even for that: then by its height, as if the design were this tall.
   */
  frameHeight: 2100,
  /**
   * On its side, the words are a third as tall as the picture beside them (or as large as the
   * room beside it allows, if that is less). At a phone's size they looked lost next to it.
   */
  wordsShare: 1 / 3,
};

type Box = { left: number; top: number; width: number; height: number };

export const ONBOARDING_KEY = 'HAS_SEEN_ONBOARDING';

const DOT_SIZE = 8;
/** The space a dot takes in the row: itself and the gap to the next (4 on each side) */
const DOT_STEP = DOT_SIZE + 8;
/** The current slide's dot is a short bar */
const DOT_CURRENT_WIDTH = 20;
/**
 * Skip and Next sit this far from the row of dots, on every phone width, so the three read as
 * one group. (At the page margins they drifted apart from the dots on a wide phone.)
 */
const CONTROLS_TO_DOTS = spacing.xl * 2;

/**
 * The change of the controls between the last two slides, as shares of that one swipe: the dots
 * are up and out of the way by DOTS_CLEAR, the buttons start changing shape at SHAPE_START, the
 * old label has faded by OLD_LABEL_GONE and the new one starts to show at NEW_LABEL_START.
 */
const DOTS_CLEAR = 0.5;
const SHAPE_START = 0.15;
const OLD_LABEL_GONE = 0.4;
const NEW_LABEL_START = 0.55;

/** One part of the change: 0 before `from`, 1 after `to`, easing gently in and out between. */
const part = (progress: number, from: number, to: number) => {
  'worklet';
  const t = Math.min(1, Math.max(0, (progress - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const PaginationDot = ({
  index,
  scrollOffset,
}: {
  index: number;
  scrollOffset: SharedValue<number>;
}) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const animatedStyle = useAnimatedStyle(() => {
    const width = interpolate(
      scrollOffset.value,
      [index - 1, index, index + 1],
      [DOT_SIZE, DOT_CURRENT_WIDTH, DOT_SIZE],
      Extrapolation.CLAMP
    );

    const opacity = interpolate(
      scrollOffset.value,
      [index - 1, index, index + 1],
      [0.4, 1, 0.4],
      Extrapolation.CLAMP
    );

    return {
      width,
      opacity,
    };
  });

  return <Animated.View style={[styles.dot, animatedStyle]} />;
};

/**
 * The headline and sentence of one slide. `scale` turns the design's pixels into points; where
 * the words sit and how wide they may run is the caller's, since it differs by device.
 */
const SlideWords = ({
  title,
  body,
  scale,
  left,
  top,
  width,
}: {
  title: string;
  body: string | null;
  scale: number;
  left: number;
  top: number;
  width: number;
}) => (
  <View style={{ position: 'absolute', left, top, width }}>
    {/* Sized with the artwork, not with the phone's text size: bigger words would run into the phone picture */}
    <Text
      accessibilityRole="header"
      allowFontScaling={false}
      numberOfLines={2}
      adjustsFontSizeToFit
      minimumFontScale={0.8}
      style={{
        textAlign: 'center',
        color: WORDS.titleColor,
        fontWeight: WORDS.titleWeight,
        fontSize: WORDS.titleSize * scale,
        lineHeight: WORDS.titleLineHeight * scale,
        letterSpacing: WORDS.titleLetterSpacing * scale,
      }}
    >
      {title}
    </Text>
    {body ? (
      <Text
        allowFontScaling={false}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={{
          textAlign: 'center',
          marginTop: WORDS.gap * scale,
          color: WORDS.bodyColor,
          fontSize: WORDS.bodySize * scale,
          lineHeight: WORDS.bodyLineHeight * scale,
          letterSpacing: WORDS.bodyLetterSpacing * scale,
        }}
      >
        {withBold(body)}
      </Text>
    ) : null}
  </View>
);

export default function OnboardingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const pagerRef = useRef<PagerView>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [skipLabelWidth, setSkipLabelWidth] = useState<number | null>(null);
  const insets = useSafeAreaInsets();
  const { width: fullWidth, height: windowHeight } = useWindowDimensions();
  // The slides keep clear of the side insets (iPhone Duo's system rail), so they are that much
  // narrower than the window. The root layout does this for every other screen; this one does it
  // itself, so its sand can run on under the rail (see the root layout)
  const windowWidth = fullWidth - insets.left - insets.right;
  const washId = useId();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { isTablet, isLandscape } = useDeviceInfo();
  const slideCount = slides.length;
  // iPhone Duo: which of its two displays the app is on. The hinge says so, and says it again the
  // moment the phone is opened or closed, so the pictures change with it
  const { hinge } = useFold();
  const duoOpen = hinge?.status === 'fullyOpen' || hinge?.status === 'partiallyOpen';
  const duo = isFoldable() ? (duoOpen ? 'open' : 'closed') : null;

  // The design frame, scaled to cover the screen and anchored to its top
  const artworkScale = Math.max(windowWidth / ARTWORK.width, windowHeight / ARTWORK.height);
  const artworkLeft = (windowWidth - ARTWORK.width * artworkScale) / 2;
  // Where a layer of the design sits inside a slide (slides start under the status bar)
  const place = (layer: Layer) => ({
    position: 'absolute' as const,
    left: artworkLeft + layer.x * artworkScale,
    top: layer.y * artworkScale - insets.top,
    width: layer.width * artworkScale,
    height: layer.height * artworkScale,
  });

  // Tablets: the words at the design's size, the picture in the room that is left. Everything is
  // measured from the top of the screen here; a slide starts under the status bar, so what is
  // drawn inside one is moved up by that much (see `inSlide`).
  const tablet = isLandscape ? TABLET.landscape : TABLET.portrait;
  const tabletScale = Math.min(
    windowWidth / tablet.frame.width,
    windowHeight / tablet.frame.height
  );
  const controlsTop = windowHeight - (insets.bottom + spacing.sm + controlSpecs.height);
  // A phone too short for the design frame: its phone picture would run under the buttons (see
  // SHORT_PHONE). The picture may dip half a button into their row, as it does on some phones.
  const phonePictureBottom = (slides[0].picture.y + slides[0].picture.height) * artworkScale;
  const shortPhone = !isTablet && phonePictureBottom - controlsTop > controlSpecs.height / 2;
  // Tablets and short phones fit the picture into the room that is left; other phones cover the
  // screen with the design frame
  const fitted = isTablet || shortPhone;
  const tabletTop = (designTop: number) =>
    Math.max(insets.top + pageSpecs.sidePadding, designTop * tabletScale);
  const centred = (width: number) => {
    const fitted = Math.min(width, windowWidth - pageSpecs.sidePaddingTablet * 2);
    return { left: (windowWidth - fitted) / 2, width: fitted };
  };
  const tabletBottom = controlsTop - TABLET.pictureToControls * tabletScale;
  const tabletLayout = (last: boolean): { words: Box; picture: Box } => {
    if (isLandscape && !last) {
      const across = windowWidth / TABLET.landscape.frame.width;
      const top = tabletTop(TABLET.landscape.pictureTop);
      const wordsHeight = TABLET.wordsHeight * tabletScale;
      return {
        words: {
          left: TABLET.landscape.wordsLeft * across,
          width: TABLET.landscape.wordsWidth * across,
          top: (top + tabletBottom - wordsHeight) / 2,
          height: wordsHeight,
        },
        picture: {
          left: TABLET.landscape.pictureLeft * across,
          width: (TABLET.landscape.pictureRight - TABLET.landscape.pictureLeft) * across,
          top,
          height: tabletBottom - top,
        },
      };
    }
    // Upright, and the last slide either way: words across the top, the picture under them
    const wordsTop = tabletTop(
      isLandscape ? TABLET.landscape.lastWordsTop : TABLET.portrait.wordsTop
    );
    const wordsHeight = (last ? TABLET.headlineHeight : TABLET.wordsHeight) * tabletScale;
    const wordsWidth = isLandscape ? TABLET.landscape.lastWordsWidth : TABLET.portrait.wordsWidth;
    const pictureTop = wordsTop + wordsHeight + TABLET.wordsToPicture * tabletScale;
    return {
      words: { ...centred(wordsWidth * tabletScale), top: wordsTop, height: wordsHeight },
      picture: {
        // The tablet picture may be as wide as the page; the globe keeps the design's width
        ...centred(last ? tablet.globeWidth * tabletScale : windowWidth),
        top: pictureTop,
        height: tabletBottom - pictureTop,
      },
    };
  };
  // Short phones: the same two arrangements, in points of this screen (see SHORT_PHONE)
  const shortTop = insets.top + pageSpecs.sidePaddingTablet;
  // On its side: the picture as tall as the room allows, and as wide as that makes it
  const sidePictureHeight = controlsTop - pageSpecs.sidePadding - shortTop;
  const shortPicture = duo ? DUO_PICTURE[duo] : slides[0].picture;
  const sidePictureWidth = (sidePictureHeight * shortPicture.width) / shortPicture.height;
  const besidePicture = windowWidth - pageSpecs.sidePadding * 2 - spacing.xxxl - sidePictureWidth;
  const shortScale = isLandscape
    ? Math.min(
        besidePicture / WORDS.width,
        (sidePictureHeight * SHORT_PHONE.wordsShare) / TABLET.wordsHeight
      )
    : Math.min(windowWidth / ARTWORK.width, (windowHeight - insets.top) / SHORT_PHONE.frameHeight);
  const shortLayout = (last: boolean): { words: Box; picture: Box } => {
    const top = shortTop;
    // The last slide's dots rise above the buttons, so its picture stops higher
    const bottom = controlsTop - (last ? controlSpecs.gap * 2 + DOT_SIZE : pageSpecs.sidePadding);
    const wordsHeight = (last ? TABLET.headlineHeight : TABLET.wordsHeight) * shortScale;
    if (isLandscape && !last) {
      // The words, a gap and the picture, centred as one group
      const wordsWidth = WORDS.width * shortScale;
      const left = (windowWidth - wordsWidth - spacing.xxxl - sidePictureWidth) / 2;
      return {
        words: {
          left,
          width: wordsWidth,
          top: (top + bottom - wordsHeight) / 2,
          height: wordsHeight,
        },
        picture: {
          left: left + wordsWidth + spacing.xxxl,
          width: sidePictureWidth,
          top,
          height: sidePictureHeight,
        },
      };
    }
    const pictureTop = top + wordsHeight + pageSpecs.sidePaddingTablet;
    return {
      words: { ...centred(WORDS.width * shortScale), top, height: wordsHeight },
      picture: {
        // The phone picture may be as wide as the page; the globe keeps the size it has beside the
        // words on a phone
        ...centred(last ? slides[slideCount - 1].picture.width * shortScale : windowWidth),
        top: pictureTop,
        height: bottom - pictureTop,
      },
    };
  };
  const fitScale = shortPhone ? shortScale : tabletScale;
  const fittedSlide = shortPhone ? shortLayout(false) : tabletLayout(false);
  const fittedLastSlide = shortPhone ? shortLayout(true) : tabletLayout(true);
  // Open on its side, iPhone Duo is as wide as a tablet on its side and takes that background
  const background = isTablet || (shortPhone && isLandscape) ? tablet.background : phoneBackground;
  const washHeight = ARTWORK_WASH.height * (fitted ? fitScale : artworkScale);
  const washTop = fitted ? windowHeight - washHeight : ARTWORK_WASH.y * artworkScale;
  const inSlide = (box: Box) => ({
    position: 'absolute' as const,
    left: box.left,
    top: box.top - insets.top,
    width: box.width,
    height: box.height,
  });

  // Shared value to track scroll position (0 to slides.length - 1)
  const scrollOffset = useSharedValue(0);

  // Track onboarding start
  useEffect(() => {
    analytics.track(AnalyticsEvent.ONBOARDING_STARTED, {
      deviceType: isTablet ? 'tablet' : 'phone',
    });
  }, [isTablet]);

  // biome-ignore lint/suspicious/noExplicitAny: PagerView event type is not strictly typed
  const onPageScroll = (e: any) => {
    'worklet';
    scrollOffset.value = e.nativeEvent.position + e.nativeEvent.offset;
  };

  const handleNext = async () => {
    if (currentPage < slideCount - 1) {
      pagerRef.current?.setPage(currentPage + 1);
    } else {
      await completeOnboarding('completed');
    }
  };

  const completeOnboarding = async (
    method: 'skipped' | 'completed' | 'login' = 'completed',
    otherwise = '/bible/1/1'
  ) => {
    const targetPath = takeInterrupted() ?? otherwise;
    try {
      // Track completion
      analytics.track(AnalyticsEvent.ONBOARDING_COMPLETED, {
        method,
        finalSlideIndex: currentPage,
      });

      // Still save to permanent storage
      await AsyncStorage.setItem(ONBOARDING_KEY, 'true');

      // biome-ignore lint/suspicious/noExplicitAny: router.replace accepts specific strings but we are passing a generic string
      router.replace(targetPath as any);
    } catch (error) {
      console.error('Failed to save onboarding status', error);
      // biome-ignore lint/suspicious/noExplicitAny: router.replace accepts specific strings but we are passing a generic string
      router.replace(targetPath as any);
    }
  };

  const handleLogin = async () => {
    await completeOnboarding('login', '/auth/login?fromOnboarding=true');
  };

  const isLastSlide = currentPage === slideCount - 1;

  // The two shapes each button moves between
  const rowWidth = windowWidth - pageSpecs.sidePadding * 2;
  // Skip is its word with some room round it to tap
  const skipWidth = (skipLabelWidth ?? 34) + spacing.md * 2;
  // Where Skip and Next start: CONTROLS_TO_DOTS from the dots, or at the page margin when the
  // phone is too narrow (or the word too long) for that
  const dotsWidth = (slideCount - 1) * DOT_STEP + DOT_CURRENT_WIDTH + 8;
  const besideDots = (rowWidth - dotsWidth) / 2 - CONTROLS_TO_DOTS;
  const skipInset = Math.max(0, besideDots - (skipWidth - spacing.md));
  const nextInset = Math.max(0, besideDots - controlSpecs.height);
  const loginWidth = (rowWidth - controlSpecs.gap) / 3;
  const getStartedWidth = rowWidth - controlSpecs.gap - loginWidth;
  const roundRadius = controlSpecs.height / 2;
  // How far the dots rise: from the middle of the buttons to one gap above them
  const dotsRise = controlSpecs.height / 2 + controlSpecs.gap + DOT_SIZE / 2;
  const darkFill = getColors('dark').control;
  const lastStepStart = slideCount - 2;

  // The dots leave first, so the widening buttons never run into them
  const dotsStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -dotsRise * part(scrollOffset.value - lastStepStart, 0, DOTS_CLEAR) },
    ],
  }));
  const leftButtonStyle = useAnimatedStyle(() => {
    const grow = part(scrollOffset.value - lastStepStart, SHAPE_START, 1);
    return {
      left: skipInset * (1 - grow),
      width: skipWidth + (getStartedWidth - skipWidth) * grow,
      borderRadius: roundRadius + (controlSpecs.radius - roundRadius) * grow,
      // Skip is plain text; its fill only comes in as it widens into Get Started
      backgroundColor: interpolateColor(grow, [0, 1], [`${darkFill}00`, darkFill]),
    };
  });
  const rightButtonStyle = useAnimatedStyle(() => {
    const grow = part(scrollOffset.value - lastStepStart, SHAPE_START, 1);
    return {
      right: nextInset * (1 - grow),
      width: controlSpecs.height + (loginWidth - controlSpecs.height) * grow,
      borderRadius: roundRadius + (controlSpecs.radius - roundRadius) * grow,
      backgroundColor: interpolateColor(grow, [0, 1], [darkFill, colors.white]),
    };
  });
  // The old label is gone before the new one arrives, so the two never show through each other
  const skipLabelStyle = useAnimatedStyle(() => ({
    opacity: 1 - part(scrollOffset.value - lastStepStart, 0, OLD_LABEL_GONE),
  }));
  const nextIconStyle = useAnimatedStyle(() => ({
    opacity: 1 - part(scrollOffset.value - lastStepStart, 0, OLD_LABEL_GONE),
  }));
  const getStartedLabelStyle = useAnimatedStyle(() => ({
    opacity: part(scrollOffset.value - lastStepStart, NEW_LABEL_START, 1),
  }));
  const loginLabelStyle = useAnimatedStyle(() => ({
    opacity: part(scrollOffset.value - lastStepStart, NEW_LABEL_START, 1),
  }));

  const dots = (
    <View style={styles.pagination}>
      {Array.from({ length: slideCount }, (_, index) => (
        <PaginationDot
          // biome-ignore lint/suspicious/noArrayIndexKey: slides array is static and never reordered
          key={index}
          index={index}
          scrollOffset={scrollOffset}
        />
      ))}
    </View>
  );

  return (
    <View style={styles.container}>
      {/* The slides are sand-coloured, so the clock and battery are dark (see also _layout) */}
      <StatusBar style="dark" />
      {/*
        The swiping area starts under the status bar, not at the top of the screen: iOS dims the
        top of anything that scrolls beneath the status bar, which put a dark band across the
        picture. What is behind the status bar is therefore always drawn still.
      */}
      {/* The sand background fills the whole screen and never moves. That includes the side insets
          the slides keep clear of, so iPhone Duo's system rail sits on sand too */}
      <Image
        source={background}
        style={[styles.picture, { height: windowHeight }]}
        contentFit="cover"
        contentPosition="top"
      />
      <PagerView
        style={[
          styles.pagerView,
          { marginTop: insets.top, marginLeft: insets.left, width: windowWidth },
        ]}
        initialPage={0}
        ref={pagerRef}
        onPageSelected={(e) => setCurrentPage(e.nativeEvent.position)}
        onPageScroll={onPageScroll}
      >
        {slides.map((slide, index) => {
          const title = t(`onboarding.slides.${slide.words}.title`);
          const body = slide.headlineOnly ? null : t(`onboarding.slides.${slide.words}.body`);
          if (fitted) {
            const layout = slide.headlineOnly ? fittedLastSlide : fittedSlide;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: slides array is static and never reordered
              <View key={index} style={styles.slide}>
                <SlideWords
                  title={title}
                  body={body}
                  scale={fitScale}
                  left={layout.words.left}
                  top={layout.words.top - insets.top}
                  width={layout.words.width}
                />
                {/* As large as its room allows, whole and centred in it */}
                <Image
                  source={
                    (shortPhone ? duo && slide.duoPictures?.[duo] : slide.tabletPicture) ||
                    slide.picture.source
                  }
                  style={inSlide(layout.picture)}
                  contentFit="contain"
                />
              </View>
            );
          }
          return (
            // Only the words and the phone picture travel with the swipe
            // biome-ignore lint/suspicious/noArrayIndexKey: slides array is static and never reordered
            <View key={index} style={styles.slide}>
              <SlideWords
                title={title}
                body={body}
                scale={artworkScale}
                left={artworkLeft + WORDS.x * artworkScale}
                top={WORDS.y * artworkScale - insets.top}
                width={WORDS.width * artworkScale}
              />
              <Image source={slide.picture.source} style={place(slide.picture)} />
            </View>
          );
        })}
      </PagerView>
      {/* On a tablet the wash is the same strip, measured up from the bottom of the screen */}
      <View
        pointerEvents="none"
        style={[styles.wash, { top: washTop, width: fullWidth, height: washHeight }]}
      >
        {/* Sized in points, not "100%": a tablet can be turned, and a percentage kept the width the
            strip had before the turn, which left a visible edge down the screen */}
        <Svg width={fullWidth} height={washHeight}>
          <Defs>
            <LinearGradient id={washId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={ARTWORK_WASH.color} stopOpacity={0} />
              <Stop offset="1" stopColor={ARTWORK_WASH.color} stopOpacity={ARTWORK_WASH.opacity} />
            </LinearGradient>
          </Defs>
          <Rect width={fullWidth} height={washHeight} fill={`url(#${washId})`} />
        </Svg>
      </View>

      {/*
        Controls. Skip is plain text, so the round Next button is the one main action. From the
        second-to-last slide to the last one they change shape with the swipe rather than being
        swapped: Skip widens into Get Started (its dark fill comes in as it widens), the round Next
        button widens into Log In and turns white, and the dots rise from between the buttons to
        sit above them. It all follows the finger, so it runs backwards just the same.
      */}
      <View
        style={[
          styles.controlsContainer,
          { left: insets.left, width: windowWidth, paddingBottom: insets.bottom + spacing.sm },
        ]}
      >
        {/* Never shown: only tells us how wide the word "Skip" is in this language */}
        <Text
          style={[styles.buttonLabel, styles.measure]}
          onLayout={(e) => setSkipLabelWidth(Math.ceil(e.nativeEvent.layout.width))}
        >
          {t('onboarding.skip')}
        </Text>
        <View style={styles.controlsRow}>
          <Animated.View pointerEvents="none" style={[styles.dotsLayer, dotsStyle]}>
            {dots}
          </Animated.View>

          <Animated.View style={[styles.leftButton, leftButtonStyle]}>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={isLastSlide ? t('onboarding.get_started') : t('onboarding.skip')}
              onPress={() => completeOnboarding(isLastSlide ? 'completed' : 'skipped')}
              style={styles.buttonFace}
            >
              <Animated.View style={[styles.buttonFace, skipLabelStyle]}>
                <Text style={[styles.buttonLabel, styles.skipLabel]} numberOfLines={1}>
                  {t('onboarding.skip')}
                </Text>
              </Animated.View>
              <Animated.View style={[styles.buttonFace, getStartedLabelStyle]}>
                <Text
                  style={[styles.buttonLabel, styles.wideLabel, { width: getStartedWidth }]}
                  numberOfLines={1}
                >
                  {t('onboarding.get_started')}
                </Text>
              </Animated.View>
            </Tappable>
          </Animated.View>

          <Animated.View style={[styles.rightButton, rightButtonStyle]}>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={isLastSlide ? t('onboarding.login') : t('onboarding.next')}
              onPress={isLastSlide ? handleLogin : handleNext}
              style={styles.buttonFace}
            >
              <Animated.View style={[styles.buttonFace, nextIconStyle]}>
                <Icon name="arrow-forward" size={iconSizes.header} color={colors.white} />
              </Animated.View>
              <Animated.View style={[styles.buttonFace, loginLabelStyle]}>
                <Text
                  style={[
                    styles.buttonLabel,
                    styles.wideLabel,
                    styles.loginLabel,
                    { width: loginWidth },
                  ]}
                  numberOfLines={1}
                >
                  {t('onboarding.login')}
                </Text>
              </Animated.View>
            </Tappable>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

/**
 * The slides are sand-coloured artwork, the same in both themes, with a phone drawn on them.
 * The controls sit on the sand under the drawn phone: Skip as dark text, Next as a dark disc with
 * a white arrow, and dark page dots between them. The dark comes from the dark theme's button
 * fill in both themes. Get Started is the dark, primary button; Log In is white.
 */
const createStyles = (colors: ReturnType<typeof getColors>) => {
  const dark = getColors('dark');
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.black,
    },
    pagerView: {
      flex: 1,
    },
    slide: {
      flex: 1,
      overflow: 'hidden',
    },
    // A picture at full-screen size, wherever it is drawn
    picture: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    wash: {
      position: 'absolute',
      left: 0,
    },
    controlsContainer: {
      position: 'absolute',
      bottom: 0,
      paddingHorizontal: pageSpecs.sidePadding,
      alignItems: 'center',
    },
    pagination: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    // Dark like the buttons: solid for the current slide, see-through for the others (the dot
    // fades between the two as the slides move)
    dot: {
      height: DOT_SIZE,
      borderRadius: radii.full,
      backgroundColor: dark.control,
      marginHorizontal: 4,
    },
    // One row as tall as a button; everything in it is placed, so it can change shape freely
    controlsRow: {
      width: '100%',
      height: controlSpecs.height,
    },
    // The dots are centred on the screen, between the buttons until the last slide lifts them
    dotsLayer: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Skip, which becomes Get Started (the primary button): moves out to the left edge as it grows
    leftButton: {
      position: 'absolute',
      top: 0,
      height: controlSpecs.height,
      overflow: 'hidden',
    },
    // Next, which becomes Log In (the secondary button): moves out to the right edge as it grows
    rightButton: {
      position: 'absolute',
      top: 0,
      height: controlSpecs.height,
      overflow: 'hidden',
    },
    // Fills its button and centres what is in it
    buttonFace: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonLabel: {
      color: colors.white,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
    },
    // As wide as the finished button, so the words never wrap while the button is still narrow
    wideLabel: {
      textAlign: 'center',
    },
    loginLabel: {
      color: colors.black,
    },
    // Skip as plain text, in the buttons' dark
    skipLabel: {
      color: dark.control,
    },
    measure: {
      position: 'absolute',
      opacity: 0,
    },
  });
};

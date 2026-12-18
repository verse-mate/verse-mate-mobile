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
import { useTheme } from '@/contexts/ThemeContext';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import {
  controlSpecs,
  fontWeights,
  getColors,
  iconSizes,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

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
 * Phone pictures 1 to 7 and 9 are screenshots of the app as it looks now, set into the design's
 * own phone frame (the frame of the first slide, so those eight share one position and size).
 * 8 (the widget in the phone's own widget gallery) is still the design's original.
 *
 * `words` names the slide's headline and sentence under `onboarding.slides` in the locale files.
 */
const phoneSlides: { words: string; headlineOnly?: boolean; picture: Layer }[] = [
  {
    words: 'explore',
    picture: phonePicture(require('../assets/images/onboarding/phone1.webp'), 724, 1782),
  },
  {
    words: 'words',
    picture: phonePicture(require('../assets/images/onboarding/phone2.webp'), 724, 1782),
  },
  {
    words: 'study',
    picture: phonePicture(require('../assets/images/onboarding/phone3.webp'), 724, 1782),
  },
  {
    words: 'visuals',
    picture: phonePicture(require('../assets/images/onboarding/phone4.webp'), 724, 1782),
  },
  {
    words: 'topics',
    picture: phonePicture(require('../assets/images/onboarding/phone5.webp'), 724, 1782),
  },
  {
    words: 'jesus',
    picture: phonePicture(require('../assets/images/onboarding/phone6.webp'), 724, 1782),
  },
  {
    words: 'listen',
    picture: phonePicture(require('../assets/images/onboarding/phone7.webp'), 724, 1782),
  },
  {
    words: 'widget',
    picture: phonePicture(require('../assets/images/onboarding/phone8.webp'), 724, 1781),
  },
  {
    words: 'version',
    picture: phonePicture(require('../assets/images/onboarding/phone9.webp'), 724, 1782),
  },
  {
    // The last slide has a world map instead of a phone, and a headline with no sentence under it
    words: 'free',
    headlineOnly: true,
    picture: {
      source: require('../assets/images/onboarding/map.webp'),
      x: 39,
      y: 1327,
      width: 1206,
      height: 678,
    },
  },
];

/**
 * The design lays a faint sand wash over the bottom of every slide, on top of the phone picture:
 * clear at its top edge, 10% sand at the bottom of the frame. It belongs to the still layers.
 */
const ARTWORK_WASH = { y: 1778, height: 1000, color: '#CCB795', opacity: 0.1 };

const tabletSlides = [
  require('../assets/images/onboarding/slide1-tablet.jpg'),
  require('../assets/images/onboarding/slide2-tablet.jpg'),
  require('../assets/images/onboarding/slide3-tablet.jpg'),
  require('../assets/images/onboarding/slide4-tablet.jpg'),
  require('../assets/images/onboarding/slide5-tablet.jpg'),
  require('../assets/images/onboarding/slide6-tablet.jpg'),
];

const tabletLandscapeSlides = [
  require('../assets/images/onboarding/slide1-tablet-landscape.jpg'),
  require('../assets/images/onboarding/slide2-tablet-landscape.jpg'),
  require('../assets/images/onboarding/slide3-tablet-landscape.jpg'),
  require('../assets/images/onboarding/slide4-tablet-landscape.jpg'),
  require('../assets/images/onboarding/slide5-tablet-landscape.jpg'),
  require('../assets/images/onboarding/slide6-tablet-landscape.jpg'),
];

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

/** The headline and sentence of one phone slide, placed and sized in the design's pixels */
const SlideWords = ({
  title,
  body,
  scale,
  left,
  topInset,
}: {
  title: string;
  body: string | null;
  scale: number;
  left: number;
  topInset: number;
}) => (
  <View
    style={{
      position: 'absolute',
      left: left + WORDS.x * scale,
      top: WORDS.y * scale - topInset,
      width: WORDS.width * scale,
    }}
  >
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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const washId = useId();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { isTablet, isLandscape } = useDeviceInfo();
  // Tablets still use one flat picture per slide
  const tabletPictures = isTablet ? (isLandscape ? tabletLandscapeSlides : tabletSlides) : null;
  const slideCount = tabletPictures ? tabletPictures.length : phoneSlides.length;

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
    targetPath = '/bible/1/1'
  ) => {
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
      {tabletPictures ? (
        // One flat picture per slide: the strip behind the status bar is the top of the first
        // picture (they all share the same plain top), and each slide is shifted up to meet it
        <View pointerEvents="none" style={[styles.topStrip, { height: insets.top }]}>
          <Image
            source={tabletPictures[0]}
            style={[styles.picture, { height: windowHeight }]}
            contentFit="cover"
            contentPosition="top"
          />
        </View>
      ) : (
        // The sand background fills the whole screen and never moves
        <Image
          source={phoneBackground}
          style={[styles.picture, { height: windowHeight }]}
          contentFit="cover"
          contentPosition="top"
        />
      )}
      <PagerView
        style={[styles.pagerView, { marginTop: insets.top }]}
        initialPage={0}
        ref={pagerRef}
        onPageSelected={(e) => setCurrentPage(e.nativeEvent.position)}
        onPageScroll={onPageScroll}
      >
        {tabletPictures
          ? tabletPictures.map((picture, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: slides array is static and never reordered
              <View key={index} style={styles.slide}>
                <Image
                  source={picture}
                  style={[styles.picture, { top: -insets.top, height: windowHeight }]}
                  contentFit="cover"
                  // On a shorter screen the picture loses its bottom, never its headline
                  contentPosition="top"
                  transition={200}
                />
              </View>
            ))
          : phoneSlides.map((slide, index) => (
              // Only the words and the phone picture travel with the swipe
              // biome-ignore lint/suspicious/noArrayIndexKey: slides array is static and never reordered
              <View key={index} style={styles.slide}>
                <SlideWords
                  title={t(`onboarding.slides.${slide.words}.title`)}
                  body={slide.headlineOnly ? null : t(`onboarding.slides.${slide.words}.body`)}
                  scale={artworkScale}
                  left={artworkLeft}
                  topInset={insets.top}
                />
                <Image source={slide.picture.source} style={place(slide.picture)} />
              </View>
            ))}
      </PagerView>
      {tabletPictures ? null : (
        <View
          pointerEvents="none"
          style={[
            styles.wash,
            {
              top: ARTWORK_WASH.y * artworkScale,
              height: ARTWORK_WASH.height * artworkScale,
            },
          ]}
        >
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={washId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={ARTWORK_WASH.color} stopOpacity={0} />
                <Stop
                  offset="1"
                  stopColor={ARTWORK_WASH.color}
                  stopOpacity={ARTWORK_WASH.opacity}
                />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${washId})`} />
          </Svg>
        </View>
      )}

      {/*
        Controls. Skip is plain text, so the round Next button is the one main action. From the
        second-to-last slide to the last one they change shape with the swipe rather than being
        swapped: Skip widens into Get Started (its dark fill comes in as it widens), the round Next
        button widens into Log In and turns white, and the dots rise from between the buttons to
        sit above them. It all follows the finger, so it runs backwards just the same.
      */}
      <View style={[styles.controlsContainer, { paddingBottom: insets.bottom + spacing.sm }]}>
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
    topStrip: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      overflow: 'hidden',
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
      right: 0,
    },
    controlsContainer: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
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

/**
 * HamburgerMenu Component
 *
 * Slide-in menu drawer from right side with menu items for app features.
 * Bookmarks, Notes, and Highlights navigation are fully wired and functional.
 *
 * Features:
 * - Slides in from right (300ms animation)
 * - White background, full height
 * - Menu items with icons: Bookmarks, Notes, Highlights, Settings
 * - Close button (X) in header
 * - Tap backdrop or X to close
 * - Bookmarks item navigates to /bookmarks screen
 * - Notes item navigates to /notes screen
 * - Highlights item navigates to /highlights screen
 * - Haptic feedback on menu item press
 * - Temporary: Login/Signup buttons for auth testing
 *
 * @see Spec lines 52-55, 476-500 (Hamburger menu)
 * @see Task Group 7: Hamburger Menu & Route Configuration
 *
 * @example
 * <HamburgerMenu visible={isOpen} onClose={() => setIsOpen(false)} />
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon, type IconName } from '@/components/ui/Icon';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { FEATURES, useFeature, useMemorizeEnabled } from '@/hooks/features/use-feature';
import { useLogoutWithUnsavedChanges } from '@/hooks/offline';
import { usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import { getSupportConversations } from '@/lib/api/support';
import { coachMeKey } from '@/lib/coach/query-keys';
import { getCoachMe } from '@/src/api/generated/sdk.gen';
import { floatingEdge } from '@/theme/recipes';
import type { getColors } from '@/theme/tokens';
import {
  drawerSpecs,
  fontSizes,
  fontWeights,
  iconSizes,
  interaction,
  radii,
  shadowsOf,
  shapeSpecs,
} from '@/theme/tokens';

interface HamburgerMenuProps {
  /** Whether menu is visible */
  visible: boolean;
  /** Callback when menu should be closed */
  onClose: () => void;
}

interface MenuItem {
  id: string;
  labelKey: string;
  icon: IconName;
  action?:
    | 'auth'
    | 'logout'
    | 'bookmarks'
    | 'notes'
    | 'highlights'
    | 'settings'
    | 'share'
    | 'about'
    | 'giving'
    | 'help'
    | 'reading-plans'
    | 'memorize'
    | 'coaching';
}

const regularMenuItems: MenuItem[] = [
  {
    id: 'reading-plans',
    labelKey: 'menu.reading_plans',
    icon: 'calendar-check-outline',
    action: 'reading-plans',
  },
  { id: 'memorize', labelKey: 'menu.memorize', icon: 'book-heart-outline', action: 'memorize' },
  { id: 'bookmarks', labelKey: 'bookmarks.title', icon: 'bookmark-outline', action: 'bookmarks' },
  { id: 'notes', labelKey: 'notes.title', icon: 'document-text-outline', action: 'notes' },
  {
    id: 'highlights',
    labelKey: 'highlights.title',
    icon: 'highlighter-outline',
    action: 'highlights',
  },
  { id: 'settings', labelKey: 'settings.title', icon: 'settings-outline', action: 'settings' },
  { id: 'share', labelKey: 'menu.share', icon: 'share-outline', action: 'share' },
  { id: 'about', labelKey: 'menu.about', icon: 'information-circle-outline', action: 'about' },
  { id: 'giving', labelKey: 'menu.giving', icon: 'heart-outline', action: 'giving' },
  { id: 'help', labelKey: 'settings.help', icon: 'help-circle-outline', action: 'help' },
];

const MENU_OPEN_MS = 300;
const MENU_CLOSE_MS = 240;

const coachingMenuItem: MenuItem = {
  id: 'coaching',
  labelKey: 'menu.coaching',
  icon: 'person-outline',
  action: 'coaching',
};

export function HamburgerMenu({ visible, onClose }: HamburgerMenuProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { colors, mode } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // As wide as the screen allows, so a long email fits on one line, leaving a strip of the page
  // to tap on to close it.
  // The menu opens in its own window, which the root layout's side insets do not reach. Its rows
  // keep clear of the right inset (iPhone Duo's rail, the notch on a landscape iPhone) and its
  // surface runs on under it to the screen's edge, so the menu stays attached to that edge.
  const rowsWidth = Math.min(
    windowWidth - insets.left - insets.right - drawerSpecs.menuPageStrip,
    drawerSpecs.menuMaxWidth
  );
  const menuWidth = rowsWidth + insets.right;
  const styles = useMemo(
    () => createStyles(colors, menuWidth, insets),
    [colors, menuWidth, insets]
  );
  const { user, isAuthenticated, logout } = useAuth();
  const logoutWithUnsavedChanges = useLogoutWithUnsavedChanges();
  const readingPlansOn = useFeature(FEATURES.readingPlans);
  const memorizeOn = useMemorizeEnabled();
  const plans = usePlanList({ enabled: isAuthenticated });
  const followsAPlan =
    isAuthenticated &&
    ((plans.data?.active.length ?? 0) > 0 ||
      !!plans.data?.completed.some(({ groupId }) => groupId !== null));
  const visibleRegularItems = useMemo(
    () =>
      regularMenuItems.filter(
        (item) =>
          (item.id !== 'reading-plans' || readingPlansOn || followsAPlan) &&
          (item.id !== 'memorize' || memorizeOn)
      ),
    [readingPlansOn, followsAPlan, memorizeOn]
  );

  const webUrl = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, '');
  const coachingAvailable = Platform.OS !== 'web' && !!webUrl;
  const { data: coachMe } = useQuery({
    queryKey: coachMeKey(user?.id),
    queryFn: async ({ signal }) => {
      const { data, response } = await getCoachMe({ signal });
      if (data) return data;
      if (response?.status === 401 || response?.status === 403) return null;
      throw new Error(`coach status unavailable (${response?.status ?? 'no response'})`);
    },
    enabled: visible && isAuthenticated && !!user?.id && coachingAvailable,
    retry: false,
  });
  const showCoaching = coachingAvailable && isAuthenticated && !!coachMe;
  const menuItems = useMemo(
    () => (showCoaching ? [...visibleRegularItems, coachingMenuItem] : visibleRegularItems),
    [showCoaching, visibleRegularItems]
  );

  // Unread State
  const [hasUnreadHelp, setHasUnreadHelp] = useState(false);

  // Shared value for swipe translation
  const translateX = useSharedValue(0);

  // The menu slides in and out, so it stays on screen until its closing slide has finished.
  // `visible` is what the parent asks for; `rendered` is whether the menu is still drawn.
  const [rendered, setRendered] = useState(visible);
  const openProgress = useSharedValue(0);
  const afterCloseRef = useRef<(() => void) | null>(null);

  const finishClose = useCallback(() => {
    setRendered(false);
    const afterClose = afterCloseRef.current;
    afterCloseRef.current = null;
    afterClose?.();
  }, []);

  const isFocused = useIsFocused();
  const shown = visible && isFocused;
  useEffect(() => {
    if (visible && !isFocused) onClose();
  }, [visible, isFocused, onClose]);

  useEffect(() => {
    if (shown) {
      afterCloseRef.current = null;
      translateX.value = 0;
      setRendered(true);
      openProgress.value = withTiming(1, {
        duration: MENU_OPEN_MS,
        easing: Easing.out(Easing.cubic),
      });
      return;
    }
    openProgress.value = withTiming(
      0,
      { duration: MENU_CLOSE_MS, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(finishClose)();
      }
    );
  }, [shown, openProgress, translateX, finishClose]);

  /** Close the menu, then run `next` once it has slid away (for anything that opens over it) */
  const closeThen = useCallback(
    (next: () => void) => {
      afterCloseRef.current = next;
      onClose();
    },
    [onClose]
  );

  const checkUnreadSupport = useCallback(async () => {
    try {
      const lastVisited = await AsyncStorage.getItem('last_visited_help_at');
      const { data } = await getSupportConversations();

      if (data?.conversations) {
        // If never visited, assume unread if there are conversations
        if (!lastVisited) {
          setHasUnreadHelp(data.conversations.length > 0);
          return;
        }

        const lastVisitedTime = new Date(lastVisited).getTime();
        const hasNew = data.conversations.some((c) => {
          if (!c.last_message_at) return false;
          return new Date(c.last_message_at).getTime() > lastVisitedTime;
        });
        setHasUnreadHelp(hasNew);
      }
    } catch (error) {
      console.error('Failed to check unread support:', error);
    }
  }, []);

  // Check for unread support messages
  useEffect(() => {
    if (visible && isAuthenticated) {
      checkUnreadSupport();
    }
  }, [visible, isAuthenticated, checkUnreadSupport]);

  const isAndroid = Platform.OS === 'android';
  const [dialogOpen, setDialogOpen] = useState(false);
  useEffect(() => {
    if (!rendered || !isAndroid) {
      setDialogOpen(false);
      return;
    }
    const frame = requestAnimationFrame(() => setDialogOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [rendered, isAndroid]);
  // The panel is light on the light theme, so the clock and battery over it must be dark
  const statusBarStyle = mode !== 'dark' ? 'dark' : 'light';

  // Animated style for menu container
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - openProgress.value) * menuWidth + translateX.value }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: openProgress.value }));

  /**
   * Handle menu item tap
   */
  const handleItemPress = async (item: MenuItem) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (item.action === 'reading-plans') {
      onClose();
      router.push('/plans');
    } else if (item.action === 'memorize') {
      onClose();
      router.push('/memorize' as never);
    } else if (item.action === 'bookmarks') {
      onClose();
      router.push('/bookmarks');
    } else if (item.action === 'notes') {
      onClose();
      router.push('/notes');
    } else if (item.action === 'highlights') {
      onClose();
      // biome-ignore lint/suspicious/noExplicitAny: Typed routes might be stale
      router.push('/highlights' as any);
    } else if (item.action === 'settings') {
      onClose();
      router.push('/settings' as never);
    } else if (item.action === 'about') {
      onClose();
      router.push('/about');
    } else if (item.action === 'giving') {
      onClose();
      router.push('/giving');
    } else if (item.action === 'help') {
      onClose();
      router.push('/help');
    } else if (item.action === 'coaching') {
      onClose();
      router.push('/coach' as never);
    } else if (item.action === 'share') {
      try {
        const shareUrl = Platform.select({
          ios: 'https://apps.apple.com/app/verse-mate/id6756897180',
          android: 'https://play.google.com/store/apps/details?id=org.versemate.app',
          default: 'https://versemate.org',
        });

        const message =
          Platform.OS === 'ios'
            ? t('menu.share_message')
            : `${t('menu.share_message')} ${shareUrl}`;

        const result = await Share.share({
          message,
          title: t('menu.share'),
          url: shareUrl,
        });

        if (result.action === Share.sharedAction) {
          // Shared successfully
        } else if (result.action === Share.dismissedAction) {
          // Dismissed
        }
      } catch (_error) {
        showToast(t('menu.share_failed'), { kind: 'error' });
      }
    }
  };

  const handleProfilePress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
    router.push('/settings' as never);
  };

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        // Only a drag to the right closes the menu; a vertical drag belongs to the list, which
        // scrolls when its rows do not fit (a coach's menu on a smaller phone)
        .activeOffsetX(10)
        .failOffsetY([-12, 12])
        .onUpdate((event) => {
          translateX.value = Math.max(0, event.translationX);
        })
        .onEnd((event) => {
          const SWIPE_THRESHOLD_DISTANCE = menuWidth * 0.3;
          const SWIPE_THRESHOLD_VELOCITY = 300;

          if (
            event.translationX > SWIPE_THRESHOLD_DISTANCE ||
            event.velocityX > SWIPE_THRESHOLD_VELOCITY
          ) {
            translateX.value = withTiming(menuWidth, { duration: 200 }, () => {
              runOnJS(onClose)();
            });
          } else {
            translateX.value = withSpring(0);
          }
        }),
    [menuWidth, onClose, translateX]
  );

  return (
    <>
      {visible ? <StatusBar style={statusBarStyle} /> : null}
      <Modal
        supportedOrientations={MODAL_ORIENTATIONS}
        visible={isAndroid ? dialogOpen : rendered}
        transparent
        animationType="none"
        onRequestClose={onClose}
        testID="hamburger-menu-modal"
      >
        <GestureHandlerRootView style={{ flex: 1 }}>
          <GestureDetector gesture={panGesture}>
            <View style={styles.backdrop}>
              {/* Only the blur and dim fade; the menu itself stays solid while it slides */}
              <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]} pointerEvents="none">
                <BlurredBackdrop />
              </Animated.View>
              <Pressable
                style={styles.backdropTouchable}
                onPress={onClose}
                testID="menu-backdrop"
              />

              <Animated.View style={[styles.menuContainer, animatedStyle]} testID="hamburger-menu">
                <View style={styles.headerInset}>
                  <DrawerHeader
                    title={t('menu.title')}
                    showHandle={false}
                    onClose={onClose}
                    closeAccessibilityLabel={t('menu.close')}
                    closeTestID="menu-close-button"
                  />
                </View>

                <ScrollView
                  style={styles.menuScrollContent}
                  contentContainerStyle={styles.menuScrollContainer}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                >
                  {/* User Profile Section (Button) */}
                  <Pressable
                    onPress={handleProfilePress}
                    style={({ pressed }) => [styles.userSection, pressed && styles.menuItemPressed]}
                  >
                    <View style={styles.avatarContainer}>
                      <Avatar url={user?.imageSrc} size={40} />
                    </View>
                    <View style={styles.userInfo}>
                      <Text style={styles.userName}>
                        {isAuthenticated && user
                          ? `${user.firstName} ${user.lastName}`
                          : t('menu.guest_user')}
                      </Text>
                      <Text style={styles.userEmail}>
                        {isAuthenticated && user ? user.email : t('menu.sign_in_to_sync')}
                      </Text>
                    </View>
                  </Pressable>

                  {/* Menu Items */}
                  <View style={styles.menuItems}>
                    {menuItems.map((item) => (
                      <Pressable
                        key={item.id}
                        style={({ pressed }) => [
                          styles.menuItem,
                          pressed && styles.menuItemPressed,
                        ]}
                        onPress={() => handleItemPress(item)}
                        accessibilityLabel={t(item.labelKey)}
                        accessibilityRole="button"
                        testID={`menu-item-${item.id}`}
                      >
                        <View style={styles.menuIconContainer}>
                          <Icon
                            name={item.icon}
                            size={iconSizes.header}
                            color={colors.textPrimary}
                          />
                          {item.id === 'help' && hasUnreadHelp && (
                            <View style={styles.unreadBadge} />
                          )}
                        </View>
                        <Text style={styles.menuItemText}>{t(item.labelKey)}</Text>
                      </Pressable>
                    ))}
                  </View>

                  {/* Authentication Action (Login/Logout) */}
                  <View style={styles.footer}>
                    <Pressable
                      style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                      onPress={async () => {
                        // Both of these open over the menu, so they wait for it to slide away
                        if (isAuthenticated) {
                          const logOut = async () => {
                            await logout();
                            const loggedOut = () =>
                              showToast(t('menu.logged_out'), {
                                kind: 'success',
                              });
                            closeThen(() => {
                              if (isAndroid) requestAnimationFrame(loggedOut);
                              else loggedOut();
                            });
                          };
                          await logoutWithUnsavedChanges(logOut, logOut, () =>
                            closeThen(() => router.push('/unsynced-changes'))
                          );
                        } else {
                          closeThen(() => router.push('/auth/login'));
                        }
                      }}
                      testID={isAuthenticated ? 'menu-item-logout' : 'menu-item-login'}
                    >
                      <View style={styles.menuIconContainer}>
                        <Icon
                          // Log Out carries the same icon as the Log Out button on Settings
                          name={isAuthenticated ? 'log-out-outline' : 'key-outline'}
                          size={iconSizes.header}
                          color={isAuthenticated ? colors.error : colors.goldText}
                        />
                      </View>
                      <Text
                        style={[
                          styles.menuItemText,
                          // Log Out ends the session, so it is red; Log In is the gold invitation
                          { color: isAuthenticated ? colors.error : colors.goldText },
                        ]}
                      >
                        {isAuthenticated ? t('settings.logout') : t('auth.login.submit')}
                      </Text>
                    </Pressable>
                  </View>
                </ScrollView>
              </Animated.View>
            </View>
          </GestureDetector>
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}

const createStyles = (
  colors: ReturnType<typeof getColors>,
  menuWidth: number,
  insets: ReturnType<typeof useSafeAreaInsets>
) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      // BlurredBackdrop draws the blur and dim inside it
      justifyContent: 'flex-end',
      flexDirection: 'row',
      paddingTop: Platform.OS === 'ios' ? insets.top : 0,
    },
    backdropTouchable: {
      flex: 1,
    },
    menuContainer: {
      width: menuWidth,
      paddingRight: insets.right,
      height: '100%',
      // Side menu: one step darker than its #222222 rows
      backgroundColor: colors.backgroundSecondary,
      ...shadowsOf(colors).sheet,
      // The menu comes in from the right, so its shadow falls to the left
      shadowOffset: { width: -4, height: 0 },
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderBottomLeftRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'right'),
    },
    // On iOS the backdrop already sits below the status bar
    headerInset: {
      paddingTop: Platform.OS === 'android' ? insets.top : 0,
    },
    menuScrollContent: {
      flex: 1,
    },
    menuScrollContainer: {
      flexGrow: 1,
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
      paddingBottom: Math.max(insets.bottom, drawerSpecs.bottomGap),
    },
    userSection: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      backgroundColor: colors.menuRow,
      borderRadius: radii.lg,
      padding: 16,
      marginBottom: drawerSpecs.sectionGap,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    avatarContainer: {
      width: 40,
      height: 40,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background, // Inner background slightly distinct or same
      borderRadius: radii.full, // Circular
    },
    userInfo: {
      flex: 1,
    },
    userName: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.goldText,
      marginBottom: 2,
    },
    userEmail: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },

    menuItems: {
      gap: 8,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: radii.lg,
      backgroundColor: colors.menuRow,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    menuItemPressed: {
      opacity: interaction.pressedOpacity,
    },
    menuIconContainer: {
      width: 24,
      height: 24,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 16,
      position: 'relative', // Enable absolute positioning for badge
    },
    unreadBadge: {
      position: 'absolute',
      top: -2,
      right: -2,
      width: 8,
      height: 8,
      borderRadius: radii.full,
      backgroundColor: colors.gold,
    },
    menuItemText: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular, // Light weight
      color: colors.textPrimary,
    },
    footer: {
      marginTop: 'auto', // Push to bottom
      paddingTop: drawerSpecs.contentToActions,
    },
  });

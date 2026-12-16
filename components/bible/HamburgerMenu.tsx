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
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  FadeIn,
  FadeOut,
  runOnJS,
  SlideInRight,
  SlideOutRight,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SvgProps } from 'react-native-svg';
import { Avatar } from '@/components/ui/Avatar';
import {
  IconBookmarkFilled,
  IconDocument,
  IconHeart,
  IconHelp,
  IconHighlight,
  IconInfo,
  IconProfile,
  IconReadingPlans,
  IconSettings,
  IconShare,
} from '@/components/ui/icons';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FEATURES, useFeature } from '@/hooks/features/use-feature';
import { usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import { getSupportConversations } from '@/lib/api/support';
import { coachMeKey } from '@/lib/coach/query-keys';
import { useRatingPromptBlocker } from '@/lib/rating-prompt/blockers';
import { getCoachMe } from '@/src/api/generated/sdk.gen';
import type { getColors } from '@/theme/tokens';
import { MessageModal } from './MessageModal';
import { SuccessModal } from './SuccessModal';

interface HamburgerMenuProps {
  /** Whether menu is visible */
  visible: boolean;
  /** Callback when menu should be closed */
  onClose: () => void;
}

interface MenuItem {
  id: string;
  label: string;
  icon: React.FC<SvgProps>;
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
    | 'coaching';
}

const regularMenuItems: MenuItem[] = [
  { id: 'reading-plans', label: 'Reading Plans', icon: IconReadingPlans, action: 'reading-plans' },
  { id: 'bookmarks', label: 'Bookmarks', icon: IconBookmarkFilled, action: 'bookmarks' },
  { id: 'notes', label: 'Notes', icon: IconDocument, action: 'notes' },
  { id: 'highlights', label: 'Highlights', icon: IconHighlight, action: 'highlights' },
  { id: 'settings', label: 'Settings', icon: IconSettings, action: 'settings' },
  { id: 'share', label: 'Share VerseMate', icon: IconShare, action: 'share' },
  { id: 'about', label: 'About', icon: IconInfo, action: 'about' },
  { id: 'giving', label: 'Giving', icon: IconHeart, action: 'giving' },
  { id: 'help', label: 'Help', icon: IconHelp, action: 'help' },
];

const coachingMenuItem: MenuItem = {
  id: 'coaching',
  label: 'Coaching',
  icon: IconProfile,
  action: 'coaching',
};

export function HamburgerMenu({ visible, onClose }: HamburgerMenuProps) {
  const { colors, mode } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const menuWidth = Math.min(windowWidth * 0.85, 340);
  const insets = useSafeAreaInsets();
  const styles = useMemo(
    () => createStyles(colors, menuWidth, insets),
    [colors, menuWidth, insets]
  );
  const { user, isAuthenticated, logout } = useAuth();
  const readingPlansOn = useFeature(FEATURES.readingPlans);
  const plans = usePlanList({ enabled: isAuthenticated });
  const followsAPlan = isAuthenticated && (plans.data?.active.length ?? 0) > 0;
  const visibleRegularItems = useMemo(
    () =>
      regularMenuItems.filter(
        (item) => item.id !== 'reading-plans' || readingPlansOn || followsAPlan
      ),
    [readingPlansOn, followsAPlan]
  );

  // Message Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [modalContent, setModalContent] = useState({ title: '', message: '' });

  // Success Modal State
  const [successModalVisible, setSuccessModalVisible] = useState(false);
  const [successModalContent, setSuccessModalContent] = useState({ title: '', message: '' });
  useRatingPromptBlocker(modalVisible || successModalVisible);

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

  // Reset translation when menu closes (prepares for next open)
  useEffect(() => {
    if (!visible) {
      translateX.value = 0;
    }
  }, [visible, translateX]);

  const isAndroid = Platform.OS === 'android';
  const [dialogOpen, setDialogOpen] = useState(false);
  useEffect(() => {
    if (!visible || !isAndroid) {
      setDialogOpen(false);
      return;
    }
    const frame = requestAnimationFrame(() => setDialogOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [visible, isAndroid]);
  const statusBarStyle = isAndroid && mode !== 'dark' ? 'dark' : 'light';

  // Animated style for menu container
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const showMessage = (title: string, message: string) => {
    setModalContent({ title, message });
    setModalVisible(true);
  };

  const showSuccess = (title: string, message: string) => {
    setSuccessModalContent({ title, message });
    setSuccessModalVisible(true);
  };

  const pendingPortal = useRef<string | null>(null);

  const openPortal = async (portalUrl: string) => {
    try {
      await WebBrowser.openBrowserAsync(`${portalUrl}?in_app=1`);
    } catch (_error) {
      const failed = () =>
        showMessage(
          'Coaching',
          `Could not open the coaching portal. Visit ${portalUrl} in your browser.`
        );
      if (isAndroid) requestAnimationFrame(failed);
      else failed();
    }
  };

  const openPendingPortal = () => {
    const portalUrl = pendingPortal.current;
    pendingPortal.current = null;
    if (portalUrl) void openPortal(portalUrl);
  };

  /**
   * Handle menu item tap
   */
  const handleItemPress = async (item: MenuItem) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (item.action === 'reading-plans') {
      onClose();
      router.push('/plans');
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
      const portalUrl = `${webUrl}/coach`;
      if (isAndroid) await openPortal(portalUrl);
      else pendingPortal.current = portalUrl;
    } else if (item.action === 'share') {
      try {
        const shareUrl = Platform.select({
          ios: 'https://apps.apple.com/app/verse-mate/id6756897180',
          android: 'https://play.google.com/store/apps/details?id=org.versemate.app',
          default: 'https://versemate.org',
        });

        const message =
          Platform.OS === 'ios'
            ? 'Check out VerseMate! Read the Bible with ease.'
            : `Check out VerseMate! Read the Bible with ease. ${shareUrl}`;

        const result = await Share.share({
          message,
          title: 'Share VerseMate',
          url: shareUrl,
        });

        if (result.action === Share.sharedAction) {
          // Shared successfully
        } else if (result.action === Share.dismissedAction) {
          // Dismissed
        }
      } catch (_error) {
        showMessage('Share Error', 'Could not open share dialog.');
      }
    } else {
      showMessage('Coming Soon', `${item.label} feature is coming soon!`);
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
        visible={isAndroid ? dialogOpen : visible}
        transparent
        animationType="none"
        onRequestClose={onClose}
        onDismiss={openPendingPortal}
        testID="hamburger-menu-modal"
      >
        <GestureHandlerRootView style={{ flex: 1 }}>
          <GestureDetector gesture={panGesture}>
            <Animated.View
              style={styles.backdrop}
              entering={FadeIn.duration(300)}
              exiting={FadeOut.duration(300)}
            >
              <Pressable
                style={styles.backdropTouchable}
                onPress={onClose}
                testID="menu-backdrop"
              />

              <Animated.View
                style={[styles.menuContainer, animatedStyle]}
                entering={SlideInRight.duration(300)}
                exiting={SlideOutRight.duration(300)}
                testID="hamburger-menu"
              >
                {/* Header Controls (Menu + Close) */}
                <View style={styles.headerControls}>
                  <Text style={styles.headerTitle}>Menu</Text>
                  <Pressable
                    onPress={onClose}
                    style={styles.closeButton}
                    accessibilityLabel="Close menu"
                    accessibilityRole="button"
                    testID="menu-close-button"
                  >
                    <View style={styles.closeIconContainer}>
                      <Text style={{ fontSize: 24, lineHeight: 24, color: colors.textPrimary }}>
                        ×
                      </Text>
                    </View>
                  </Pressable>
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
                          : 'Guest User'}
                      </Text>
                      <Text style={styles.userEmail}>
                        {isAuthenticated && user ? user.email : 'Sign in to sync your data'}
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
                        accessibilityLabel={item.label}
                        accessibilityRole="button"
                        testID={`menu-item-${item.id}`}
                      >
                        <View style={styles.menuIconContainer}>
                          <item.icon width={24} height={24} color={colors.textPrimary} />
                          {item.id === 'help' && hasUnreadHelp && (
                            <View style={styles.unreadBadge} />
                          )}
                        </View>
                        <Text style={styles.menuItemText}>{item.label}</Text>
                      </Pressable>
                    ))}
                  </View>

                  {/* Authentication Action (Login/Logout) */}
                  <View style={styles.footer}>
                    <Pressable
                      style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                      onPress={async () => {
                        if (isAuthenticated) {
                          await logout();
                          onClose();
                          const loggedOut = () =>
                            showSuccess('Logged Out', 'You have been logged out successfully.');
                          if (isAndroid) requestAnimationFrame(loggedOut);
                          else loggedOut();
                        } else {
                          onClose();
                          router.push('/auth/login');
                        }
                      }}
                      testID={isAuthenticated ? 'menu-item-logout' : 'menu-item-login'}
                    >
                      <View style={styles.menuIconContainer}>
                        <IconProfile
                          width={24}
                          height={24}
                          color={isAuthenticated ? colors.error : colors.goldText}
                        />
                      </View>
                      <Text
                        style={[
                          styles.menuItemText,
                          { color: isAuthenticated ? colors.error : colors.goldText },
                        ]}
                      >
                        {isAuthenticated ? 'Log Out' : 'Log In'}
                      </Text>
                    </Pressable>
                  </View>
                </ScrollView>
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        </GestureHandlerRootView>
      </Modal>

      <MessageModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        title={modalContent.title}
        message={modalContent.message}
      />

      <SuccessModal
        visible={successModalVisible}
        onClose={() => setSuccessModalVisible(false)}
        title={successModalContent.title}
        message={successModalContent.message}
      />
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
      backgroundColor: 'rgba(0,0,0,0.4)', // Slightly darker backdrop
      justifyContent: 'flex-end',
      flexDirection: 'row',
      paddingTop: Platform.OS === 'ios' ? insets.top : 0,
    },
    backdropTouchable: {
      flex: 1,
    },
    menuContainer: {
      width: menuWidth,
      height: '100%',
      backgroundColor: colors.backgroundSecondary, // Using specialized menu background
      shadowColor: '#000',
      shadowOffset: { width: -4, height: 0 },
      shadowOpacity: 0.1,
      shadowRadius: 8,
      elevation: 5,
      paddingHorizontal: 16, // Figma uses padding
      borderTopLeftRadius: 24,
    },
    menuScrollContent: {
      flex: 1,
    },
    menuScrollContainer: {
      flexGrow: 1,
    },
    headerControls: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
      marginTop: Platform.OS === 'android' ? insets.top + 16 : 16,
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: '300', // Light font weight per Figma
      color: colors.textPrimary,
      fontFamily: 'Roboto', // If available, otherwise system font
    },
    closeButton: {
      width: 44,
      height: 44,
      justifyContent: 'center',
      alignItems: 'center',
    },
    closeIconContainer: {
      width: 24,
      height: 24,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.backgroundElevated,
      borderRadius: 4,
    },
    userSection: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      backgroundColor: colors.backgroundElevated,
      borderRadius: 16,
      padding: 16,
      marginBottom: 24,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    avatarContainer: {
      width: 40,
      height: 40,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background, // Inner background slightly distinct or same
      borderRadius: 20, // Circular
    },
    userInfo: {
      flex: 1,
    },
    userName: {
      fontSize: 15,
      fontWeight: '400',
      color: colors.goldText,
      marginBottom: 2,
    },
    userEmail: {
      fontSize: 13,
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
      borderRadius: 12,
      backgroundColor: colors.backgroundElevated,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    menuItemPressed: {
      opacity: 0.7, // Visual feedback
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
      borderRadius: 4,
      backgroundColor: colors.gold,
    },
    menuItemText: {
      fontSize: 14,
      fontWeight: '300', // Light weight
      color: colors.textPrimary,
    },
    footer: {
      marginTop: 'auto', // Push to bottom
      marginBottom: 32,
      paddingTop: 16,
    },
  });

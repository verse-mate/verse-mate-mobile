/**
 * Settings Screen
 *
 * Mobile implementation of the Settings page from web repo.
 * Provides configuration options for Bible version, language preferences,
 * auto-highlights, and user profile management.
 *
 * Features:
 * - Profile Information editing (authenticated users only)
 * - Bible Version selection (available to all users)
 * - Language Preferences (available to all users, synced to backend when authenticated)
 * - Theme Selector (available to all users)
 * - Logout (authenticated users only)
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react'; // NOTE: useCallback is still used for useFocusEffect which requires it
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DeleteAccountFinalModal } from '@/components/account/DeleteAccountFinalModal';
import { DeleteAccountPasswordModal } from '@/components/account/DeleteAccountPasswordModal';
import { DeleteAccountWarningModal } from '@/components/account/DeleteAccountWarningModal';
import { Button } from '@/components/Button';
import { ScriptureVoiceSetting } from '@/components/bible-brain/ScriptureVoiceSetting';
import { FontSizeSelector } from '@/components/settings/FontSizeSelector';
import { LexiconUnderlineToggle } from '@/components/settings/LexiconUnderlineToggle';
import { NativeTextToggle } from '@/components/settings/NativeTextToggle';
import { ThemeSelector } from '@/components/settings/ThemeSelector';
import { UnsyncedChangesRow } from '@/components/settings/UnsyncedChangesRow';
import { Avatar } from '@/components/ui/Avatar';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Switch } from '@/components/ui/Switch';
import { Tappable } from '@/components/ui/Tappable';
import { TextInput } from '@/components/ui/TextInput';
import type { BibleVersion } from '@/constants/bible-versions';
import { bibleVersionGroups, bibleVersions } from '@/constants/bible-versions';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useLogoutWithUnsavedChanges } from '@/hooks/offline';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { notifyLanguageChanged } from '@/hooks/use-preferred-language';
import { useDeleteAccount } from '@/hooks/useDeleteAccount';
import {
  disableDailyVerseNotifications,
  enableDailyVerseNotifications,
} from '@/lib/notifications/push-registration';
import {
  getDailyVerseNotificationEnabledCached,
  isDailyVerseNotificationEnabled,
} from '@/lib/notifications/push-token-storage';
import {
  getBibleLanguages,
  patchUserPreferences,
  putAuthProfile,
} from '@/src/api/generated/sdk.gen';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  iconSpecs,
  lineHeights,
  pageSpecs,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';

interface Language {
  code: string;
  name: string;
  nativeName: string;
}

// Fallback language code → display name mapping for offline use
const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  ro: 'Romanian',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  uk: 'Ukrainian',
  nl: 'Dutch',
  pl: 'Polish',
  ko: 'Korean',
  ja: 'Japanese',
  zh: 'Chinese',
  ar: 'Arabic',
  hi: 'Hindi',
  sv: 'Swedish',
  no: 'Norwegian',
  da: 'Danish',
  fi: 'Finnish',
  hu: 'Hungarian',
  cs: 'Czech',
  el: 'Greek',
  he: 'Hebrew',
  tr: 'Turkish',
  th: 'Thai',
  vi: 'Vietnamese',
  id: 'Indonesian',
};

// Native (endonym) display name per base ISO code, region stripped — the
// language dropdown shows "Native (English)" (e.g. "Español (Spanish)") with
// the region carried only by the underlying code (es-MX), not the label.
const LANGUAGE_NATIVE_NAMES: Record<string, string> = {
  en: 'English',
  ro: 'Română',
  es: 'Español',
  pt: 'Português',
  ru: 'Русский',
  uk: 'Українська',
  fr: 'Français',
  de: 'Deutsch',
  it: 'Italiano',
  hi: 'हिन्दी',
};

// Drop region qualifiers from a free-form language name — a trailing
// "(Region)" or " de Region" — for languages not in the curated maps above.
const stripRegionQualifier = (s: string): string =>
  s
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+de\s+.+$/i, '')
    .trim();

export default function SettingsScreen({
  blockedPeople = 0,
  onOpenBlocked,
}: {
  blockedPeople?: number;
  onOpenBlocked?: () => void;
}) {
  const { showToast } = useToast();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated, logout, restoreSession } = useAuth();
  const { colors } = useTheme();
  const { bibleVersion, setBibleVersion } = useBibleVersion();
  const {
    commentaryInfo,
    topicsInfo,
    downloadedCommentaryLanguages,
    downloadedTopicLanguages,
    isOnline,
  } = useOfflineContext();
  const isDeviceOffline = !isOnline;
  const queryClient = useQueryClient();

  // Bible version state
  const selectedVersionData = bibleVersions.find((version) => version.key === bibleVersion);
  const [showVersionPicker, setShowVersionPicker] = useState(false);

  // Language preferences state
  const [selectedLanguage, setSelectedLanguage] = useState(user?.preferred_language || 'en-US');
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [availableLanguages, setAvailableLanguages] = useState<Language[]>([]);

  // Profile form state
  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [email, setEmail] = useState(user?.email || '');

  // UI state
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [globalError, setGlobalError] = useState<string | null>(null);
  const errorClearTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Track if we need to save on blur
  const hasPendingChangesRef = useRef(false);

  // Delete account state
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showFinalModal, setShowFinalModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState<string | undefined>();
  const { deleteAccount, isDeleting, error: deleteError, clearError } = useDeleteAccount();

  // GH-281: daily verse-of-the-day notification opt-in.
  const [dailyVerseNotif, setDailyVerseNotif] = useState(getDailyVerseNotificationEnabledCached());
  const [dailyVerseNotifBusy, setDailyVerseNotifBusy] = useState(false);
  useEffect(() => {
    void isDailyVerseNotificationEnabled().then(setDailyVerseNotif);
  }, []);
  const handleDailyVerseNotifToggle = async (next: boolean) => {
    if (dailyVerseNotifBusy) return;
    setDailyVerseNotifBusy(true);
    try {
      if (next) {
        const granted = await enableDailyVerseNotifications();
        setDailyVerseNotif(granted);
        if (!granted) {
          showToast(
            'Enable notifications for Verse Mate in your device settings to receive the daily verse.',
            { kind: 'info', duration: 5000 }
          );
        }
      } else {
        await disableDailyVerseNotifications();
        setDailyVerseNotif(false);
      }
    } finally {
      setDailyVerseNotifBusy(false);
    }
  };

  const syncedProfileRef = useRef({ firstName: '', lastName: '', email: '' });
  const syncProfileFields = (account: NonNullable<typeof user>) => {
    const prev = syncedProfileRef.current;
    const next = {
      firstName: account.firstName || '',
      lastName: account.lastName || '',
      email: account.email || '',
    };
    syncedProfileRef.current = next;
    const follow = (key: keyof typeof next) => (current: string) =>
      current === prev[key] ? next[key] : current;
    setFirstName(follow('firstName'));
    setLastName(follow('lastName'));
    setEmail(follow('email'));
  };

  const pendingEmail = typeof user?.pendingEmail === 'string' ? user.pendingEmail : null;
  useEffect(() => {
    if (pendingEmail && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(
        t('settings.pending_email', { email: pendingEmail })
      );
    }
  }, [pendingEmail, t]);

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated && !isDeviceOffline) restoreSession();
      // biome-ignore lint/correctness/useExhaustiveDependencies: refresh on focus and when sign-in or connectivity changes, not on every session change
    }, [isAuthenticated, isDeviceOffline])
  );

  // Update form fields when user session changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: isOffline intentionally included to re-run effect when connectivity changes
  useEffect(() => {
    const loadPersistedLanguage = async () => {
      // Always try AsyncStorage first (works for both offline and logged-out users)
      try {
        const storedLang = await AsyncStorage.getItem('@versemate:preferred_language');
        if (storedLang) {
          setSelectedLanguage(storedLang);
          if (user) syncProfileFields(user);
          return;
        }
      } catch (error) {
        if (__DEV__) console.warn('Failed to load persisted language:', error);
      }

      // Fall back to user's preferred language from session
      if (user) {
        syncProfileFields(user);
        setSelectedLanguage(user.preferred_language || 'en-US');
      }
    };

    loadPersistedLanguage();
  }, [user, isDeviceOffline]);

  // Build offline fallback languages from downloaded commentary/topic data
  const getOfflineLanguages = useCallback((): Language[] => {
    const langMap = new Map<string, Language>();

    // First try: use commentaryInfo/topicsInfo which have full names (requires manifest)
    if (commentaryInfo) {
      for (const info of commentaryInfo) {
        if (info.status === 'downloaded' || info.status === 'update_available') {
          langMap.set(info.key, { code: info.key, name: info.name, nativeName: info.name });
        }
      }
    }
    if (topicsInfo) {
      for (const info of topicsInfo) {
        if (
          (info.status === 'downloaded' || info.status === 'update_available') &&
          !langMap.has(info.key)
        ) {
          langMap.set(info.key, { code: info.key, name: info.name, nativeName: info.name });
        }
      }
    }

    // Second try: use downloaded language code arrays (always available from local DB)
    // These work even without a manifest/network
    if (downloadedCommentaryLanguages) {
      for (const code of downloadedCommentaryLanguages) {
        if (!langMap.has(code)) {
          const shortCode = code.split('-')[0].toLowerCase();
          const displayName =
            LANGUAGE_NAMES[code] || LANGUAGE_NAMES[shortCode] || code.toUpperCase();
          langMap.set(code, { code, name: displayName, nativeName: displayName });
        }
      }
    }
    if (downloadedTopicLanguages) {
      for (const code of downloadedTopicLanguages) {
        if (!langMap.has(code)) {
          const shortCode = code.split('-')[0].toLowerCase();
          const displayName =
            LANGUAGE_NAMES[code] || LANGUAGE_NAMES[shortCode] || code.toUpperCase();
          langMap.set(code, { code, name: displayName, nativeName: displayName });
        }
      }
    }

    return Array.from(langMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [commentaryInfo, topicsInfo, downloadedCommentaryLanguages, downloadedTopicLanguages]);

  // Fetch available languages, cache them, and restore from cache when offline
  // biome-ignore lint/correctness/useExhaustiveDependencies: isAuthenticated intentionally included to re-run effect on auth state change
  useEffect(() => {
    const LANGUAGES_CACHE_KEY = 'versemate:languages_cache';

    const parseLanguages = (
      raw: { language_code: string; name: string; native_name: string }[]
    ): Language[] =>
      raw
        .map((lang) => ({
          code: lang.language_code,
          name: lang.name,
          nativeName: lang.native_name,
        }))
        .sort((a, b) => a.nativeName.localeCompare(b.nativeName));

    const fetchLanguages = async () => {
      // 1. Try fetching from the API
      try {
        const { data, error } = await getBibleLanguages();
        if (error) throw error;
        if (data) {
          const languages = parseLanguages(
            data as { language_code: string; name: string; native_name: string }[]
          );
          setAvailableLanguages(languages);
          // Cache for offline use
          AsyncStorage.setItem(LANGUAGES_CACHE_KEY, JSON.stringify(data)).catch((e) => {
            if (__DEV__) console.warn('Failed to cache languages:', e);
          });
          return;
        }
      } catch (error) {
        if (__DEV__) console.error('Failed to fetch available languages:', error);
      }

      // 2. Try restoring from cache (filtered to downloaded languages when offline)
      try {
        const cached = await AsyncStorage.getItem(LANGUAGES_CACHE_KEY);
        if (cached) {
          const allLanguages = parseLanguages(JSON.parse(cached));
          if (allLanguages.length > 0) {
            if (isDeviceOffline) {
              // Filter to only downloaded languages, using cached names for display
              const downloadedCodes = new Set([
                ...downloadedCommentaryLanguages,
                ...downloadedTopicLanguages,
              ]);
              // Also build a set of short codes (e.g., 'en' from 'en-US')
              const downloadedShortCodes = new Set(
                [...downloadedCodes].map((c) => c.split('-')[0].toLowerCase())
              );
              const filtered = allLanguages.filter((lang) => {
                const shortCode = lang.code.split('-')[0].toLowerCase();
                return downloadedCodes.has(lang.code) || downloadedShortCodes.has(shortCode);
              });
              if (filtered.length > 0) {
                setAvailableLanguages(filtered);
                return;
              }
            } else {
              setAvailableLanguages(allLanguages);
              return;
            }
          }
        }
      } catch (cacheError) {
        if (__DEV__) console.warn('Failed to read languages cache:', cacheError);
      }

      // 3. Last resort: build from downloaded language codes
      const offlineLangs = getOfflineLanguages();
      if (offlineLangs.length > 0) {
        setAvailableLanguages(offlineLangs);
      }
    };

    fetchLanguages();
  }, [
    isAuthenticated,
    getOfflineLanguages,
    isDeviceOffline,
    downloadedCommentaryLanguages,
    downloadedTopicLanguages,
  ]);

  // Sync offline-stored language to backend when coming back online
  useEffect(() => {
    const syncOfflineLanguage = async () => {
      if (!isDeviceOffline && isAuthenticated) {
        try {
          const storedLang = await AsyncStorage.getItem('@versemate:preferred_language');
          // If there's a stored language and it's different from the user's current preference, sync it
          if (storedLang && storedLang !== user?.preferred_language) {
            const { error } = await patchUserPreferences({
              body: { preferred_language: storedLang },
            });

            if (!error) {
              // Clear the offline storage after successful sync
              await AsyncStorage.removeItem('@versemate:preferred_language');
              // No token refresh needed per D-005 — restoreSession() picks up new claims.
              await restoreSession();
            }
          }
        } catch (error) {
          if (__DEV__) console.warn('Failed to sync offline language preference:', error);
        }
      }
    };

    syncOfflineLanguage();
  }, [isDeviceOffline, isAuthenticated, user?.preferred_language, restoreSession]);

  const hasProfileChanges = () => {
    const synced = syncedProfileRef.current;
    const edited = (value: string, accountValue: string, syncedValue: string) =>
      value !== accountValue && value !== syncedValue;
    return (
      edited(firstName, user?.firstName || '', synced.firstName) ||
      edited(lastName, user?.lastName || '', synced.lastName) ||
      edited(email, user?.email || '', synced.email)
    );
  };

  const saveProfile = async () => {
    const hasChanges = hasProfileChanges();

    if (!hasChanges) return;

    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setGlobalError('All fields are required.');
      setSaveStatus('error');
      if (errorClearTimeoutRef.current) clearTimeout(errorClearTimeoutRef.current);
      errorClearTimeoutRef.current = setTimeout(() => {
        setSaveStatus('idle');
        setGlobalError(null);
      }, 5000);
      return;
    }

    setGlobalError(null);
    setSaveStatus('saving');
    if (errorClearTimeoutRef.current) clearTimeout(errorClearTimeoutRef.current);

    const sentEmail = email;
    const keepCurrentEmail = () => {
      const accountEmail = user?.email || '';
      setEmail((current) => (current === sentEmail ? accountEmail : current));
    };
    try {
      const { error, response } = await putAuthProfile({
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
        },
      });

      if (error) {
        if (response?.status === 429) keepCurrentEmail();
        throw error;
      }

      await restoreSession();
      keepCurrentEmail();

      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch (error: unknown) {
      let errorMessage = 'An error occurred while saving your changes.';

      const err = error as { value?: string };

      if (err?.value && typeof err.value === 'string') {
        errorMessage = err.value;
      } else if (typeof error === 'string') {
        errorMessage = error;
      }

      setGlobalError(errorMessage);
      setSaveStatus('error');
      if (errorClearTimeoutRef.current) clearTimeout(errorClearTimeoutRef.current);
      errorClearTimeoutRef.current = setTimeout(() => {
        setSaveStatus('idle');
        setGlobalError(null);
      }, 5000);
    }
  };

  // Track pending changes
  // Note: hasProfileChanges is auto-memoized by React Compiler
  useEffect(() => {
    hasPendingChangesRef.current = hasProfileChanges();
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization
  }, [hasProfileChanges]);

  // Store latest saveProfile in a ref to avoid re-running effect when it changes
  const saveProfileRef = useRef(saveProfile);
  useEffect(() => {
    saveProfileRef.current = saveProfile;
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization
  }, [saveProfile]);

  // Auto-save profile changes
  useEffect(() => {
    if (!isAuthenticated || !user) return;

    const hasChanges = hasProfileChanges();

    if (!hasChanges) return;

    const timer = setTimeout(() => {
      saveProfileRef.current();
    }, 1000);

    return () => clearTimeout(timer);
  }, [isAuthenticated, user, firstName, lastName, email]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        if (hasPendingChangesRef.current && isAuthenticated) {
          saveProfileRef.current();
        }
      };
    }, [isAuthenticated])
  );

  const handleBibleVersionChange = async (version: BibleVersion) => {
    try {
      await setBibleVersion(version.key);
      setShowVersionPicker(false);
    } catch (_error) {
      showToast(t('settings.errors.save_bible_version'), { kind: 'error' });
    }
  };

  const handleLanguageChange = async (languageCode: string) => {
    try {
      setSelectedLanguage(languageCode);
      setShowLanguagePicker(false);

      // Invalidate queries to refresh content in new language
      queryClient.invalidateQueries({
        predicate: (q) => {
          const k = q.queryKey as unknown as (string | undefined)[];
          return (
            Array.isArray(k) &&
            (k[0] === 'topic-details' ||
              k[0] === 'topic-references' ||
              k[0] === 'topic-details-explanation' ||
              k[0] === 'topic-explanation' ||
              k[0] === 'topics' ||
              k[0] === 'bible-explanation' ||
              k[0] === 'getBibleBookExplanationByBookIdByChapterNumber')
          );
        },
      });

      // Always persist to AsyncStorage (for offline, logged-out, and as cache)
      await AsyncStorage.setItem('@versemate:preferred_language', languageCode);
      notifyLanguageChanged();

      // When authenticated and online, also sync to backend
      if (isAuthenticated && !isDeviceOffline) {
        const { error } = await patchUserPreferences({
          body: { preferred_language: languageCode },
        });

        if (error) {
          throw error;
        }

        // Per D-005, no token refresh — restoreSession() pulls fresh claims (e.g. language).
        // Small delay to ensure backend DB consistency before re-fetching.
        await new Promise((resolve) => setTimeout(resolve, 500));
        await restoreSession();
      }
    } catch (error) {
      console.error('Failed to save language preference:', error);
      showToast(t('settings.errors.save_language'), { kind: 'error' });
    }
  };

  const logoutWithUnsavedChanges = useLogoutWithUnsavedChanges();

  const handleLogout = () => {
    const logOut = async () => {
      await logout();
      router.back();
    };
    logoutWithUnsavedChanges(logOut, () =>
      Alert.alert(t('settings.logout_confirm_title'), t('settings.logout_confirm_message'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('settings.logout'), style: 'destructive', onPress: logOut },
      ])
    );
  };

  const handleDeleteAccountPress = () => {
    setShowWarningModal(true);
  };

  const handleWarningContinue = () => {
    setShowWarningModal(false);
    // Check if user has a password (email/password account vs SSO-only)
    // Use authoritative flag from backend, default to true for safety
    const requiresPassword = user?.hasPassword ?? true;

    if (requiresPassword) {
      // Email/password account - show password modal
      setShowPasswordModal(true);
    } else {
      // SSO-only account - skip password modal
      setShowFinalModal(true);
    }
  };

  const handlePasswordConfirm = async (password: string) => {
    // Store password and close password modal
    setDeletePassword(password);
    setShowPasswordModal(false);
    setShowFinalModal(true);
  };

  const handleFinalConfirm = async () => {
    // Call delete account with password (if available)
    const success = await deleteAccount(deletePassword);
    if (success) {
      setShowFinalModal(false);
      setDeletePassword(undefined);
    }
  };

  const handleCancelDelete = () => {
    setShowWarningModal(false);
    setShowPasswordModal(false);
    setShowFinalModal(false);
    setDeletePassword(undefined);
    clearError();
  };

  // "Native (English)" with the region stripped from both — e.g.
  // "Español (Spanish)", not "Español de México (Mexican Spanish)". Prefer the
  // curated maps (clean endonym/English per base ISO), falling back to a
  // region-stripped form of the DB names for any language not in them. The
  // region is preserved in `lang.code` (es-MX), just not shown.
  const formatLanguageDisplay = (lang: Language) => {
    const base = lang.code.toLowerCase().split('-')[0];
    const english = LANGUAGE_NAMES[base] ?? stripRegionQualifier(lang.name);
    const native = LANGUAGE_NATIVE_NAMES[base] ?? stripRegionQualifier(lang.nativeName);
    if (native === english) {
      return english;
    }
    return `${native} (${english})`;
  };

  /**
   * Handle back button press
   */
  const handleBackPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Save any pending changes before navigating away
    if (hasProfileChanges()) {
      await saveProfile();
    }

    router.back();
  };

  // Create theme-aware styles
  const styles = createStyles(colors);

  return (
    <View style={styles.container}>
      {/* Custom Header */}
      <PageHeader
        title={t('settings.title')}
        onBack={handleBackPress}
        backAccessibilityLabel={t('settings.go_back')}
        backTestID="settings-back-button"
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: insets.bottom + spacing.xl },
        ]}
      >
        {/* Profile Information Section - Authenticated Only */}
        {isAuthenticated && user && (
          <View style={styles.section}>
            <SectionLabel>{t('settings.profile_information')}</SectionLabel>
            <View style={styles.profileHeader}>
              <View style={styles.profileIconWrapper}>
                <Avatar url={user.imageSrc} size={48} />
              </View>
              <View style={styles.profileInfo}>
                <View style={styles.profileNameRow}>
                  <Text style={styles.profileName}>{t('settings.profile_details')}</Text>
                  {saveStatus === 'saving' && (
                    <ActivityIndicator
                      size="small"
                      color={colors.textSecondary}
                      style={styles.profileStatusIcon}
                    />
                  )}
                  {saveStatus === 'saved' && (
                    <Icon
                      name="checkmark-circle"
                      size={iconSizes.control}
                      color={colors.goldText}
                      style={styles.profileStatusIcon}
                    />
                  )}
                  {saveStatus === 'error' && (
                    <Icon
                      name="alert-circle"
                      size={iconSizes.control}
                      color={colors.error}
                      style={styles.profileStatusIcon}
                    />
                  )}
                </View>
                {saveStatus === 'error' && globalError ? (
                  <Text style={styles.profileErrorText}>{globalError}</Text>
                ) : (
                  <Text style={styles.profileSubtext}>{t('settings.profile_subtext')}</Text>
                )}
              </View>
            </View>

            <View style={styles.form}>
              <TextInput
                label={t('settings.first_name')}
                value={firstName}
                onChangeText={setFirstName}
                placeholder={t('settings.first_name_placeholder')}
                testID="settings-first-name-input"
              />

              <TextInput
                label={t('settings.last_name')}
                value={lastName}
                onChangeText={setLastName}
                placeholder={t('settings.last_name_placeholder')}
                testID="settings-last-name-input"
              />

              <TextInput
                label={t('settings.email')}
                value={email}
                onChangeText={setEmail}
                placeholder={t('settings.email_placeholder')}
                keyboardType="email-address"
                autoCapitalize="none"
                testID="settings-email-input"
              />
              {pendingEmail ? (
                <Text
                  style={styles.pendingEmailText}
                  testID="settings-pending-email"
                  accessibilityLiveRegion="polite"
                >
                  {t('settings.pending_email', { email: pendingEmail })}
                </Text>
              ) : null}
            </View>
          </View>
        )}

        {blockedPeople > 0 ? (
          <View style={styles.section}>
            <SectionLabel>Friends</SectionLabel>
            <Tappable
              style={[styles.selectButton, styles.manageDownloadsButton]}
              onPress={onOpenBlocked}
              accessibilityLabel={`Blocked People, ${blockedPeople}`}
              accessibilityRole="button"
            >
              <Icon
                name="ban-outline"
                size={pageSpecs.rowIconSize}
                color={colors.textPrimary}
                style={styles.manageDownloadsIcon}
              />
              <View style={styles.manageDownloadsTextContainer}>
                <Text
                  style={[styles.selectButtonText, styles.manageDownloadsTitle]}
                  numberOfLines={1}
                >
                  Blocked People
                </Text>
                <Text style={styles.manageDownloadsSubtitle}>
                  {blockedPeople === 1 ? '1 person' : `${blockedPeople} people`}
                </Text>
              </View>
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </Tappable>
          </View>
        ) : null}

        {/* Bible Version Section */}
        <View style={styles.section}>
          <SectionLabel>{t('settings.bible_version')}</SectionLabel>
          <Tappable
            style={styles.selectButton}
            onPress={() => setShowVersionPicker(!showVersionPicker)}
          >
            <Text style={styles.selectButtonText}>
              {selectedVersionData?.value || t('settings.select_version')}
            </Text>
            <Icon
              name={showVersionPicker ? 'chevron-up' : 'chevron-down'}
              size={iconSpecs.chevronSize}
              color={colors.textSecondary}
            />
          </Tappable>

          {showVersionPicker && (
            <View style={styles.pickerContainer}>
              {/* Versions are grouped by language with a small header per
                  group — mirrors web's settings picker so the two surfaces
                  stay aligned. English appears first (most users' default);
                  the rest follow alphabetically by English language name.
                  nestedScrollEnabled lets Android route the vertical drag
                  to this inner ScrollView instead of the outer settings
                  page so the picker is reachable past the 300px cap. */}
              <ScrollView
                style={styles.pickerScrollView}
                contentContainerStyle={styles.pickerGroupsContent}
                nestedScrollEnabled
              >
                {bibleVersionGroups().map((group) => (
                  <View key={group.code}>
                    <Text style={styles.pickerGroupHeader} testID={`version-group-${group.code}`}>
                      {group.label}
                    </Text>
                    {group.versions.map((version) => (
                      <Tappable
                        key={version.key}
                        style={[
                          styles.pickerItem,
                          styles.pickerItemGrouped,
                          version.key === bibleVersion && styles.pickerItemSelected,
                        ]}
                        onPress={() => handleBibleVersionChange(version)}
                      >
                        <Text
                          style={[
                            styles.pickerItemText,
                            version.key === bibleVersion && styles.pickerItemTextSelected,
                          ]}
                        >
                          {version.value}
                        </Text>
                        {version.key === bibleVersion && (
                          <Icon name="checkmark" size={iconSizes.control} color={colors.goldText} />
                        )}
                      </Tappable>
                    ))}
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Language Preferences Section */}
        <View style={styles.section}>
          <SectionLabel>{t('settings.language_preferences')}</SectionLabel>
          <Tappable
            style={styles.selectButton}
            onPress={() => setShowLanguagePicker(!showLanguagePicker)}
          >
            <Text style={styles.selectButtonText}>
              {(() => {
                const selectedLang = availableLanguages.find(
                  (lang) => lang.code === selectedLanguage
                );
                return selectedLang
                  ? formatLanguageDisplay(selectedLang)
                  : t('settings.select_language');
              })()}
            </Text>
            <Icon
              name={showLanguagePicker ? 'chevron-up' : 'chevron-down'}
              size={iconSpecs.chevronSize}
              color={colors.textSecondary}
            />
          </Tappable>

          {showLanguagePicker && (
            <View style={styles.pickerContainer}>
              <ScrollView style={styles.pickerScrollView} nestedScrollEnabled>
                {availableLanguages.map((language) => (
                  <Tappable
                    key={language.code}
                    style={[
                      styles.pickerItem,
                      language.code === selectedLanguage && styles.pickerItemSelected,
                    ]}
                    onPress={() => handleLanguageChange(language.code)}
                  >
                    <Text
                      style={[
                        styles.pickerItemText,
                        language.code === selectedLanguage && styles.pickerItemTextSelected,
                      ]}
                    >
                      {formatLanguageDisplay(language)}
                    </Text>
                    {language.code === selectedLanguage && (
                      <Icon name="checkmark" size={iconSizes.control} color={colors.goldText} />
                    )}
                  </Tappable>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Which voice reads the Bible aloud. Lives here rather than in
              Manage Downloads because it is a preference, not a download —
              the download screen was the only place the other voices were
              visible at all, which made choosing one feel like a side effect
              of downloading. */}
          <View style={styles.narrationVoice}>
            <Text style={styles.fieldLabel}>Narration voice</Text>
            <ScriptureVoiceSetting />
          </View>
        </View>

        {/* Font Size Section */}
        <FontSizeSelector />

        {/* Reading — lexicon underline toggle (#7) */}
        <LexiconUnderlineToggle />

        {/* Dev-only: drives the native-text-renderer A/B. Renders nothing in
            release builds or where the native module is absent. */}
        <NativeTextToggle />

        {/* Theme Selector Section */}
        <ThemeSelector />

        {/* Home Screen Widget — mobile only (GH-265) */}
        {Platform.OS !== 'web' && (
          <View style={styles.section}>
            <SectionLabel>Home Screen Widget</SectionLabel>
            <Tappable
              style={[styles.selectButton, styles.manageDownloadsButton]}
              onPress={() => router.push('/widget-info')}
              accessibilityLabel="Set up the verse of the day home screen widget"
              accessibilityRole="button"
            >
              <Icon
                name="calendar-outline"
                size={pageSpecs.rowIconSize}
                color={colors.textPrimary}
                style={styles.manageDownloadsIcon}
              />
              <View style={styles.manageDownloadsTextContainer}>
                <Text
                  style={[styles.selectButtonText, styles.manageDownloadsTitle]}
                  numberOfLines={1}
                >
                  Verse of the Day widget
                </Text>
                <Text style={styles.manageDownloadsSubtitle}>
                  Add the verse of the day to your home screen
                </Text>
              </View>
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </Tappable>
          </View>
        )}

        {/* Daily Verse Notification — mobile only (GH-281) */}
        {Platform.OS !== 'web' && (
          <View style={styles.section}>
            <SectionLabel>Notifications</SectionLabel>
            <View style={[styles.selectButton, styles.manageDownloadsButton]}>
              <Icon
                name="notifications-outline"
                size={pageSpecs.rowIconSize}
                color={colors.textPrimary}
                style={styles.manageDownloadsIcon}
              />
              <View style={styles.manageDownloadsTextContainer}>
                <Text
                  style={[styles.selectButtonText, styles.manageDownloadsTitle]}
                  numberOfLines={1}
                >
                  Daily verse notification
                </Text>
                <Text style={styles.manageDownloadsSubtitle}>
                  Get the verse of the day each morning
                </Text>
              </View>
              <Switch
                value={dailyVerseNotif}
                onValueChange={handleDailyVerseNotifToggle}
                disabled={dailyVerseNotifBusy}
                // The same switch as everywhere else in the app: gold when on
                accessibilityLabel="Daily verse notification"
              />
            </View>
          </View>
        )}

        {/* Downloads & Offline — hidden on web (online-only) */}
        {Platform.OS !== 'web' && (
          <View style={styles.section}>
            <SectionLabel>{t('settings.downloads_offline')}</SectionLabel>
            <Tappable
              style={[styles.selectButton, styles.manageDownloadsButton]}
              onPress={() => router.push('/manage-downloads')}
              accessibilityLabel={t('settings.manage_downloads_a11y')}
              accessibilityRole="button"
            >
              <Icon
                name="cloud-download-outline"
                size={pageSpecs.rowIconSize}
                color={colors.textPrimary}
                style={styles.manageDownloadsIcon}
              />
              <View style={styles.manageDownloadsTextContainer}>
                <Text
                  style={[styles.selectButtonText, styles.manageDownloadsTitle]}
                  numberOfLines={1}
                >
                  {t('settings.manage_downloads')}
                </Text>
                <Text style={styles.manageDownloadsSubtitle}>
                  {t('settings.manage_downloads_subtitle')}
                </Text>
              </View>
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </Tappable>
            <UnsyncedChangesRow style={styles.unsyncedRow} />
          </View>
        )}

        {/* Logout and Delete Account - Authenticated Only */}
        {isAuthenticated && (
          <View style={[styles.section, styles.accountButtons]}>
            <DrawerWideButton
              icon="log-out-outline"
              label={t('settings.logout')}
              onPress={handleLogout}
              quiet
              testID="settings-logout-button"
            />
            <DrawerWideButton
              icon="trash-outline"
              label={t('settings.delete_account')}
              onPress={handleDeleteAccountPress}
              destructive
              quiet
              accessibilityLabel={t('settings.delete_account_a11y')}
              accessibilityHint={t('settings.delete_account_hint')}
            />
          </View>
        )}

        {/* Not Authenticated Message */}
        {!isAuthenticated && (
          <View style={styles.notAuthenticatedContainer}>
            <Icon name="person-outline" size={iconSizes.empty} color={colors.textDisabled} />
            <Text style={styles.notAuthenticatedText}>{t('settings.sign_in_message')}</Text>
            <Button
              title={t('auth.login.title')}
              onPress={() => router.push('/auth/login')}
              variant="primary"
              testID="settings-sign-in-button"
            />
          </View>
        )}
      </ScrollView>

      {/* Delete Account Modals */}
      <DeleteAccountWarningModal
        visible={showWarningModal}
        onCancel={handleCancelDelete}
        onContinue={handleWarningContinue}
      />

      <DeleteAccountPasswordModal
        visible={showPasswordModal}
        onCancel={handleCancelDelete}
        onConfirm={handlePasswordConfirm}
        isLoading={isDeleting}
        error={deleteError || undefined}
      />

      <DeleteAccountFinalModal
        visible={showFinalModal}
        onCancel={handleCancelDelete}
        onConfirm={handleFinalConfirm}
        isLoading={isDeleting}
      />
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.backgroundPage,
    },
    scrollView: {
      flex: 1,
    },
    contentContainer: {
      paddingVertical: spacing.lg,
      paddingHorizontal: 0, // Sections will have internal horizontal padding
    },
    // One rhythm for every section: `pageSpecs` (label, 12, content, 32 to the next section)
    section: {
      marginBottom: pageSpecs.sectionGap,
      paddingHorizontal: pageSpecs.sidePadding,
    },
    selectButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      height: controlSpecs.height,
      ...fieldSurfaceOf(colors, colors.card),
    },
    selectButtonText: {
      flex: 1,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    pickerContainer: {
      marginTop: spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: radii.lg,
      maxHeight: 300,
      overflow: 'hidden',
      ...fieldSurfaceOf(colors, colors.card),
    },
    pickerScrollView: {
      maxHeight: 300,
    },
    // The version list's language labels: quiet small caps on the list's own fill, with the space
    // above doing the grouping. No band behind them and no lines between the versions (Alex, 17 Dec).
    pickerGroupHeader: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.xs,
      ...typography.eyebrow,
      color: colors.textSecondary,
    },
    pickerItemGrouped: {
      borderBottomWidth: 0,
    },
    pickerGroupsContent: {
      paddingBottom: spacing.sm,
    },
    pickerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    pickerItemSelected: {
      backgroundColor: colors.control,
    },
    // Every picker on this page: white items, the chosen one on a grey fill in gold
    pickerItemText: {
      flex: 1,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
    },
    pickerItemTextSelected: {
      color: colors.goldText,
      fontWeight: fontWeights.regular,
    },
    profileHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      padding: pageSpecs.boxPadding,
      marginBottom: pageSpecs.fieldGap,
    },
    profileIconWrapper: {
      marginRight: spacing.md,
    },
    profileInfo: {
      flex: 1,
    },
    profileName: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    // Supporting text under a row title: 14, secondary
    profileSubtext: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    profileErrorText: {
      fontSize: fontSizes.caption,
      color: colors.error,
    },
    pendingEmailText: {
      fontSize: fontSizes.caption,
      color: colors.textSecondary,
      marginTop: -12,
      marginBottom: 16,
    },
    form: {
      // Each field carries the gap to the next one; the last one's is taken back so the section
      // ends where its last field ends
      marginBottom: -pageSpecs.fieldGap,
    },
    errorContainer: {
      marginBottom: 16,
      padding: 12,
      backgroundColor: colors.backgroundTint,
      borderRadius: radii.lg,
    },
    errorText: {
      fontSize: fontSizes.caption,
      color: colors.error,
    },
    changeIndicator: {
      fontSize: fontSizes.caption,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 8,
    },
    notAuthenticatedContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.huge,
      paddingHorizontal: spacing.xxl,
      marginHorizontal: pageSpecs.sidePadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    notAuthenticatedText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 16,
      marginBottom: 24,
      lineHeight: lineHeights.body,
    },
    // Log out and Delete account: the app's grey buttons, 12 apart
    accountButtons: {
      gap: pageSpecs.itemGap,
    },
    narrationVoice: {
      marginTop: pageSpecs.fieldGap,
    },
    fieldLabel: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.textSecondary,
      marginBottom: pageSpecs.fieldLabelGap,
    },
    // A row you tap, not a field: it keeps the card's fill, whatever a field looks like
    manageDownloadsButton: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 'auto',
      paddingVertical: pageSpecs.boxPadding,
      backgroundColor: colors.card,
      borderColor: colors.borderSecondary,
    },
    manageDownloadsIcon: {
      marginRight: spacing.md,
    },
    unsyncedRow: {
      marginTop: spacing.sm,
    },
    profileNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    profileStatusIcon: {
      marginLeft: 8,
    },
    manageDownloadsTextContainer: {
      flex: 1,
    },
    // Row titles are the same weight as the pickers' text and the profile row
    manageDownloadsTitle: {
      flex: undefined,
    },
    manageDownloadsSubtitle: {
      fontSize: fontSizes.bodySmall,
      marginTop: 2,
      color: colors.textSecondary,
    },
  });

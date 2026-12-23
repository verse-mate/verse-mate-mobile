/**
 * Auto-Highlight Settings Component
 *
 * Mobile implementation of auto-highlight theme preferences.
 * Allows users to toggle themes on/off and bulk enable/disable.
 * Relevance thresholds are managed by admins only.
 */

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Switch } from '@/components/ui/Switch';
import { Tappable } from '@/components/ui/Tappable';
import {
  getHighlightColor,
  HIGHLIGHT_COLORS,
  type HighlightColor,
} from '@/constants/highlight-colors';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useRedLetterEnabled } from '@/hooks/bible/use-red-letter-enabled';
import { useAutoHighlightsEnabled } from '@/hooks/use-auto-highlights-enabled';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import {
  getHighlightThemes,
  getUserThemePreferences,
  updateUserThemePreference,
} from '@/lib/api/auto-highlights';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  lineHeights,
  radii,
  spacing,
  type ThemeMode,
} from '@/theme/tokens';

interface HighlightTheme {
  theme_id: number;
  theme_name: string;
  theme_color: string;
  theme_description: string | null;
  is_enabled: boolean;
  custom_color: string | null;
  relevance_threshold: number;
  default_relevance_threshold: number;
  admin_override: boolean;
}

interface AutoHighlightSettingsProps {
  isLoggedIn: boolean;
  /** If true, settings are always expanded and cannot be collapsed */
  alwaysExpanded?: boolean;
}

/** Swatch colour of a highlight theme: the same palette the reader paints highlights with. */
function getSwatchColor(name: string, mode: ThemeMode, fallback: string): string {
  return name in HIGHLIGHT_COLORS ? getHighlightColor(name as HighlightColor, mode) : fallback;
}

export function AutoHighlightSettings({
  isLoggedIn,
  alwaysExpanded = false,
}: AutoHighlightSettingsProps) {
  const { showToast } = useToast();
  const { colors, mode } = useTheme();
  const styles = createStyles(colors);
  const queryClient = useQueryClient();
  const { isEnabled: localEnabled, setEnabled: setLocalEnabled } = useAutoHighlightsEnabled();
  const { isEnabled: redLetterEnabled, setEnabled: setRedLetterEnabled } = useRedLetterEnabled();
  const [themes, setThemes] = useState<HighlightTheme[]>([]);
  const [publicThemes, setPublicThemes] = useState<
    { theme_id: number; name: string; color: string; description: string | null }[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(alwaysExpanded);

  // Fetch theme preferences (logged-in) or public themes (logged-out)
  useEffect(() => {
    const fetchData = async () => {
      try {
        setIsLoading(true);
        setError(null);

        if (isLoggedIn) {
          const result = await getUserThemePreferences();
          // API response is wrapped in { success: true, data: [...] }
          const themesData = result.data || result;
          setThemes(themesData as HighlightTheme[]);
        } else {
          const result = await getHighlightThemes();
          const themesData = result.data || [];
          setPublicThemes(
            themesData.map((t: any) => ({
              theme_id: t.theme_id,
              name: t.name,
              color: t.color,
              description: t.description,
            }))
          );
        }
      } catch (err) {
        console.error('Failed to fetch highlight themes:', err);
        setError('Failed to load highlight themes');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [isLoggedIn]);

  const updatePreference = async (
    themeId: number,
    updates: { is_enabled?: boolean; relevance_threshold?: number }
  ) => {
    try {
      await updateUserThemePreference(themeId, updates);

      // Invalidate user preferences query
      queryClient.invalidateQueries({
        predicate: (q) => {
          const k = q.queryKey as unknown as (string | undefined)[];
          return Array.isArray(k) && k[0] === 'user-theme-preferences';
        },
      });

      // Invalidate auto-highlights queries to refresh
      queryClient.invalidateQueries({
        predicate: (q) => {
          const k = q.queryKey as unknown as (string | undefined)[];
          return Array.isArray(k) && k[0] === 'auto-highlights';
        },
      });
    } catch (err) {
      console.error('Failed to update preference:', err);
      setError('Failed to update preference');
      setTimeout(() => setError(null), 3000);
      throw err;
    }
  };

  const handleToggleTheme = async (themeId: number, themeName: string, currentStatus: boolean) => {
    if (!isLoggedIn) return;

    const newStatus = !currentStatus;

    // Optimistic update
    setThemes((prev) =>
      prev.map((theme) =>
        theme.theme_id === themeId ? { ...theme, is_enabled: newStatus } : theme
      )
    );

    try {
      await updatePreference(themeId, { is_enabled: newStatus });

      // Track analytics: AUTO_HIGHLIGHT_SETTING_CHANGED event
      analytics.track(AnalyticsEvent.AUTO_HIGHLIGHT_SETTING_CHANGED, {
        settingId: themeName.toLowerCase().replace(/\s+/g, '-'),
        enabled: newStatus,
      });
    } catch {
      // Revert on error
      setThemes((prev) =>
        prev.map((theme) =>
          theme.theme_id === themeId ? { ...theme, is_enabled: currentStatus } : theme
        )
      );
    }
  };

  const handleToggleAll = async (enable: boolean) => {
    if (!isLoggedIn) return;

    // Optimistic update
    setThemes((prev) => prev.map((theme) => ({ ...theme, is_enabled: enable })));

    try {
      await Promise.all(
        themes.map((theme) => updatePreference(theme.theme_id, { is_enabled: enable }))
      );

      // Track analytics: AUTO_HIGHLIGHT_SETTING_CHANGED event for master toggle
      analytics.track(AnalyticsEvent.AUTO_HIGHLIGHT_SETTING_CHANGED, {
        settingId: 'all-themes',
        enabled: enable,
      });
    } catch {
      showToast(`Failed to ${enable ? 'enable' : 'disable'} all themes`, { kind: 'error' });
      // Revert on error
      setThemes((prev) => prev.map((theme) => ({ ...theme, is_enabled: !enable })));
    }
  };

  // Check if all themes are enabled
  const allEnabled = themes.length > 0 && themes.every((theme) => theme.is_enabled);

  if (isLoading) {
    return (
      <View style={styles.section}>
        {!alwaysExpanded && <Text style={styles.sectionLabel}>Auto-Highlights</Text>}
        <Text style={styles.loadingText}>Loading highlight preferences...</Text>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      {!alwaysExpanded && (
        <View style={styles.headerRow}>
          <Text style={styles.sectionLabel}>Auto-Highlights</Text>
          <Tappable
            hitSlop={10}
            style={styles.toggleButton}
            onPress={() => setIsExpanded(!isExpanded)}
          >
            <Text style={styles.toggleButtonText}>{isExpanded ? 'Hide' : 'Show'}</Text>
            <Icon
              name={isExpanded ? 'chevron-up' : 'chevron-down'}
              size={iconSizes.small}
              color={colors.textSecondary}
            />
          </Tappable>
        </View>
      )}

      {(isExpanded || alwaysExpanded) && (
        <View style={styles.expandedContent}>
          <View style={styles.description}>
            <Text style={styles.descriptionText}>
              Auto-generated highlights help identify key verses, promises, commands, and more
              throughout the Bible.
            </Text>
            {isLoggedIn && (
              <Text style={styles.descriptionText}>
                Toggle themes on or off to customize which highlights you see.
              </Text>
            )}
          </View>

          {/* Jesus's Words (red-letter). Always shown + purely client-side, so
              it works for signed-out users too — backed by the shared
              @versemate/red-letter dataset, independent of the sign-in-gated API
              themes below. Mirrors verse-mate-web's "Jesus's Words" toggle. */}
          <View style={styles.themeItem} testID="red-letter-row">
            <View style={styles.themeHeader}>
              <View style={styles.themeHeaderLeft}>
                <View style={[styles.colorBadge, { backgroundColor: colors.redLetter }]} />
                <Text style={styles.themeName}>{"Jesus's Words"}</Text>
              </View>
              <Switch
                value={redLetterEnabled}
                onValueChange={setRedLetterEnabled}
                testID="toggle-red-letter"
              />
            </View>
            <Text style={styles.themeDescription}>
              Show every verse spoken by Jesus in red (red-letter)
            </Text>
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}

          {/* Logged-out: master toggle backed by local AsyncStorage */}
          {!isLoggedIn && (
            <>
              <View style={styles.masterToggleContainer}>
                <View style={styles.masterToggleContent}>
                  <View style={styles.masterToggleText}>
                    <Text style={styles.masterToggleLabel}>Show Auto-Highlights</Text>
                    <Text style={styles.masterToggleSubtext}>
                      Display AI-generated highlights while reading
                    </Text>
                  </View>
                  <Switch
                    value={localEnabled === true}
                    onValueChange={(value) => {
                      setLocalEnabled(value);
                      queryClient.invalidateQueries({
                        predicate: (q) => {
                          const k = q.queryKey as unknown as (string | undefined)[];
                          return Array.isArray(k) && k[0] === 'auto-highlights';
                        },
                      });
                      analytics.track(AnalyticsEvent.AUTO_HIGHLIGHT_SETTING_CHANGED, {
                        settingId: 'master-toggle',
                        enabled: value,
                      });
                    }}
                    testID="toggle-all-auto-highlights"
                  />
                </View>
              </View>

              {/* Informational theme list (no switches) */}
              {publicThemes.length > 0 && (
                <View>
                  {publicThemes.map((theme) => (
                    <View key={theme.theme_id} style={styles.themeItem}>
                      <View style={styles.themeHeader}>
                        <View style={styles.themeHeaderLeft}>
                          <View
                            style={[
                              styles.colorBadge,
                              { backgroundColor: getSwatchColor(theme.color, mode, colors.border) },
                            ]}
                          />
                          <Text style={styles.themeName}>{theme.name}</Text>
                        </View>
                      </View>
                      {theme.description && (
                        <Text style={styles.themeDescription}>{theme.description}</Text>
                      )}
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.loginPrompt}>
                <Text style={styles.loginPromptText}>
                  Sign in to customize individual themes and relevance preferences.
                </Text>
              </View>
            </>
          )}

          {/* Logged-in: full per-theme control */}
          {isLoggedIn && themes.length > 0 && (
            <>
              {/* Master toggle for all auto-highlights */}
              <View style={styles.masterToggleContainer}>
                <View style={styles.masterToggleContent}>
                  <View style={styles.masterToggleText}>
                    <Text style={styles.masterToggleLabel}>Enable All Auto-Highlights</Text>
                    <Text style={styles.masterToggleSubtext}>
                      Turn all Auto-generated highlights on or off
                    </Text>
                  </View>
                  <Switch
                    value={allEnabled}
                    onValueChange={handleToggleAll}
                    testID="toggle-all-auto-highlights"
                  />
                </View>
              </View>

              <View>
                {themes.map((theme) => (
                  <View key={theme.theme_id} style={styles.themeItem}>
                    <View style={styles.themeHeader}>
                      <View style={styles.themeHeaderLeft}>
                        <View
                          style={[
                            styles.colorBadge,
                            {
                              backgroundColor: getSwatchColor(
                                theme.theme_color,
                                mode,
                                colors.border
                              ),
                            },
                          ]}
                        />
                        <Text style={styles.themeName}>{theme.theme_name}</Text>
                      </View>
                      <Switch
                        value={theme.is_enabled}
                        onValueChange={() =>
                          handleToggleTheme(theme.theme_id, theme.theme_name, theme.is_enabled)
                        }
                        testID={`theme-switch-${theme.theme_id}`}
                      />
                    </View>

                    {theme.theme_description && (
                      <Text style={styles.themeDescription}>{theme.theme_description}</Text>
                    )}
                  </View>
                ))}
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    section: {},
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.sm,
    },
    sectionLabel: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    toggleButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: controlSpecs.radius,
    },
    toggleButtonText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      fontWeight: fontWeights.regular,
    },
    expandedContent: {},
    loadingText: {
      fontSize: fontSizes.body,
      color: colors.textTertiary,
      padding: spacing.lg,
      textAlign: 'center',
    },
    loginPrompt: {
      padding: spacing.lg,
      backgroundColor: colors.card,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      marginBottom: spacing.md,
    },
    loginPromptText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      lineHeight: lineHeights.bodySmall,
    },
    description: {
      padding: spacing.lg,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      marginBottom: spacing.md,
    },
    descriptionText: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.textSecondary,
      lineHeight: lineHeights.bodySmall,
    },
    errorText: {
      fontSize: fontSizes.bodySmall,
      color: colors.error,
      padding: spacing.md,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      marginBottom: spacing.md,
      borderWidth: 1,
      borderColor: colors.error,
    },
    masterToggleContainer: {
      marginBottom: spacing.md,
      padding: spacing.lg,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    masterToggleContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    masterToggleText: {
      flex: 1,
    },
    masterToggleLabel: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    // Supporting text under a row title: 14, secondary, on every row here
    masterToggleSubtext: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      lineHeight: lineHeights.bodySmall,
    },
    themeItem: {
      padding: spacing.lg,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: radii.lg,
      marginBottom: spacing.md,
    },
    themeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.sm,
    },
    themeHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flex: 1,
    },
    colorBadge: {
      width: 16,
      height: 16,
      borderRadius: radii.full,
      borderWidth: 1,
      borderColor: colors.border,
    },
    themeName: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      flex: 1,
    },
    themeDescription: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      lineHeight: lineHeights.bodySmall,
    },
  });

/**
 * Lexicon Underline Toggle
 *
 * Lets the reader turn the gold underline under definable (lexicon) words on
 * or off (MOBILE-1001 #7). Every word can be defined either way (hold it, then Define) —
 * this only controls the visual hint.
 *
 * Follows the same section pattern as FontSizeSelector / ThemeSelector.
 * Persists via the useLexiconUnderlines hook (AsyncStorage).
 */

import * as Haptics from 'expo-haptics';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Switch } from '@/components/ui/Switch';
import { useTheme } from '@/contexts/ThemeContext';
import { useLexiconUnderlines } from '@/hooks/bible/use-lexicon-underlines';
import { fontSizes, fontWeights, type getColors, pageSpecs, radii, spacing } from '@/theme/tokens';

export function LexiconUnderlineToggle() {
  const { colors } = useTheme();
  const { showUnderlines, setShowUnderlines } = useLexiconUnderlines();
  const styles = createStyles(colors);

  const handleToggle = async (value: boolean) => {
    if (Platform.OS !== 'web') {
      await Haptics.selectionAsync();
    }
    await setShowUnderlines(value);
  };

  return (
    <View style={styles.section}>
      <SectionLabel>Reading</SectionLabel>
      <View style={styles.container}>
        <View style={styles.row}>
          <View style={styles.textColumn}>
            <Text style={styles.label}>Underline definable words</Text>
            <Text style={styles.helpText}>
              Show a gold underline under words with a Greek or Hebrew entry. Either way, hold any
              word and tap Define to see its definition.
            </Text>
          </View>
          <Switch
            value={showUnderlines}
            onValueChange={handleToggle}
            accessibilityLabel="Underline definable words"
            testID="lexicon-underline-toggle"
          />
        </View>
      </View>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    section: {
      paddingHorizontal: pageSpecs.sidePadding,
      marginBottom: pageSpecs.sectionGap,
    },
    container: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: radii.lg,
      padding: pageSpecs.boxPadding,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.lg,
    },
    textColumn: {
      flex: 1,
    },
    label: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    helpText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      marginTop: 2,
    },
  });

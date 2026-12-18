import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import type { getColors } from '@/theme/tokens';
import { fontSizes, fontWeights, lineHeights, radii } from '@/theme/tokens';

/**
 * VerseCard Component
 * Displays a Bible verse with reference for VerseMate app
 */
export interface VerseCardProps {
  book: string;
  chapter: number;
  verse: number;
  text: string;
  highlighted?: boolean;
  testID?: string;
}

export const VerseCard: React.FC<VerseCardProps> = ({
  book,
  chapter,
  verse,
  text,
  highlighted = false,
  testID,
}) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const reference = `${book} ${chapter}:${verse}`;

  return (
    <View
      style={[styles.card, highlighted && styles.cardHighlighted]}
      testID={testID}
      accessible={true}
      accessibilityRole="text"
      accessibilityLabel={`${reference}. ${text}`}
      accessibilityHint="Double tap to read full verse details"
    >
      <Text
        style={styles.reference}
        accessibilityRole="header"
        accessibilityLabel={`Reference: ${reference}`}
      >
        {reference}
      </Text>
      <Text style={styles.text} accessibilityRole="text">
        {text}
      </Text>
    </View>
  );
};

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.backgroundElevated,
      borderRadius: radii.lg,
      padding: 16,
      marginVertical: 8,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 2,
    },
    cardHighlighted: {
      backgroundColor: colors.gold,
      borderLeftWidth: 4,
      borderLeftColor: colors.gold,
    },
    reference: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: 8,
    },
    text: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textPrimary,
    },
  });

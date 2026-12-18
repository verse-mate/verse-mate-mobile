import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  iconSizes,
  lineHeights,
  spacing,
} from '@/theme/tokens';

type ContentType = 'chapter' | 'explanation' | 'topic';

interface OfflineContentUnavailableProps {
  contentType: ContentType;
  onDownload?: () => void;
  downloadLabel?: string;
}

const MESSAGES: Record<ContentType, string> = {
  chapter:
    "This chapter isn't available offline. Download a Bible version to read without internet.",
  explanation:
    'Explanations are not available offline. Download commentaries to read them without internet.',
  topic: "This topic isn't available offline. Download topics to access them without internet.",
};

export function OfflineContentUnavailable({
  contentType,
  onDownload,
  downloadLabel,
}: OfflineContentUnavailableProps) {
  const { colors } = useTheme();

  const handleGoToDownloads = () => {
    router.push('/manage-downloads');
  };

  return (
    <View style={styles.container} testID="offline-content-unavailable">
      <Icon
        name="cloud-offline-outline"
        size={iconSizes.dialog}
        color={colors.textTertiary}
        style={styles.icon}
      />
      <Text style={[styles.title, { color: colors.textPrimary }]}>You&apos;re offline</Text>
      <Text style={[styles.message, { color: colors.textSecondary }]}>{MESSAGES[contentType]}</Text>
      {onDownload && (
        <Tappable
          style={[styles.button, { backgroundColor: colors.gold }]}
          onPress={onDownload}
          testID="offline-download-button"
        >
          <Icon name="download-outline" size={iconSizes.control} color={colors.onGold} />
          <Text
            style={[styles.buttonText, { color: colors.onGold, fontWeight: fontWeights.onGold }]}
          >
            {downloadLabel || 'Download'}
          </Text>
        </Tappable>
      )}
      <Tappable
        style={[styles.secondaryButton, { backgroundColor: colors.control }]}
        onPress={handleGoToDownloads}
        testID="offline-go-to-downloads"
      >
        <Text style={[styles.secondaryButtonText, { color: colors.textPrimary }]}>
          Manage Downloads
        </Text>
      </Tappable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xxl,
  },
  icon: {
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: fontSizes.bodyLarge,
    fontWeight: fontWeights.semibold,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  message: {
    fontSize: fontSizes.body,
    textAlign: 'center',
    lineHeight: lineHeights.body,
    marginBottom: spacing.xl,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: controlSpecs.radius,
    minHeight: controlSpecs.height,
    marginBottom: spacing.md,
  },
  buttonText: {
    fontSize: fontSizes.body,
    fontWeight: controlSpecs.labelFontWeight,
  },
  secondaryButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: controlSpecs.radius,
    minHeight: controlSpecs.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: fontSizes.body,
    fontWeight: controlSpecs.labelFontWeight,
  },
});

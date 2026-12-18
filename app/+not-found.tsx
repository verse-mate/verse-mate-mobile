import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { fontSizes, fontWeights } from '@/theme/tokens';

export default function NotFoundScreen() {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.code, { color: colors.textSecondary }]}>404</Text>
      <Text style={[styles.title, { color: colors.textPrimary }]}>Page not found</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </Text>
      <Link href="/bible/1/1" style={[styles.link, { color: colors.goldText }]}>
        Go to Bible
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  code: {
    fontSize: fontSizes.displayMedium,
    fontWeight: fontWeights.regular,
    marginBottom: 8,
  },
  title: {
    fontSize: fontSizes.heading1,
    fontWeight: fontWeights.semibold,
    marginBottom: 12,
  },
  description: {
    fontSize: fontSizes.body,
    textAlign: 'center',
    marginBottom: 24,
    maxWidth: 400,
  },
  link: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.semibold,
    textDecorationLine: 'underline',
  },
});

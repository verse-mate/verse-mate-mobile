/**
 * The frame of every Memorize page: the app's header, and what to show while the list is read,
 * when the feature is switched off, and when the verse asked for is not on the list.
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Notice, PageStatusBar, usePalette } from '@/components/reading-plans/ui';
import { PageHeader } from '@/components/ui/PageHeader';
import { useMemorizeEnabled } from '@/hooks/features/use-feature';
import { useMemorizeLoaded } from '@/lib/memorize/store';
import { pageSpecs, spacing } from '@/theme/tokens';

/** Back to where the reader came from, or to the Memorize list when nothing is behind. */
export function goBack() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  if (router.canGoBack()) router.back();
  else router.replace('/memorize');
}

/** A Memorize page's scrolling body: the page margins, and room under the last item. */
export function MemorizeScroll({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.flex}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      {children}
    </ScrollView>
  );
}

export function MemorizePage({
  title,
  children,
  missing,
  band,
  scroll = true,
  testID,
}: {
  title: string;
  children: ReactNode;
  /** Kept in place under the header while the page scrolls: the list's tabs */
  band?: ReactNode;
  /** The verse this page is for is not on the list (removed, or never there) */
  missing?: boolean;
  /**
   * false: the children fill the page and scroll themselves (in MemorizeScroll), as the picker's
   * chapters do inside the chapter pager. The notices below still scroll here.
   */
  scroll?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const enabled = useMemorizeEnabled();
  const loaded = useMemorizeLoaded();

  const body = !enabled ? (
    <Notice
      icon="book-heart-outline"
      title={t('memorize.title')}
      body={t('memorize.unavailable')}
    />
  ) : !loaded ? (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.goldText} />
    </View>
  ) : missing ? (
    <Notice
      icon="book-heart-outline"
      title={t('memorize.title')}
      body={t('memorize.verse.not_found')}
    />
  ) : (
    children
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]} testID={testID}>
      <PageStatusBar />
      <PageHeader
        title={title}
        onBack={goBack}
        backTestID="memorize-back"
        backAccessibilityLabel={t('reading_plans.common.goBack')}
      />
      {enabled ? band : null}
      {!scroll && body === children ? (
        <View style={styles.flex}>{children}</View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <MemorizeScroll>{body}</MemorizeScroll>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingTop: pageSpecs.topGap,
    paddingHorizontal: pageSpecs.sidePadding,
  },
  loading: { paddingVertical: spacing.xxl * 2, alignItems: 'center' },
});

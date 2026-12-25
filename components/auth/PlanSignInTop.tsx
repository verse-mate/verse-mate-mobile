import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { usePlanDetail } from '@/hooks/reading-plans/use-plan-progress';
import { planSlugOf } from '@/lib/auth/return-to';
import { dropPlanStart } from '@/lib/reading-plans/pending-start';
import { fontSizes, iconSizes, lineHeights, radii } from '@/theme/tokens';

export function PlanSignInTop({
  returnTo,
  note,
  testID,
}: {
  returnTo: string;
  note?: string;
  testID: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const plan = usePlanDetail(planSlugOf(returnTo) ?? '').data;

  const close = () => {
    dropPlanStart();
    if (router.canGoBack()) router.back();
    else router.replace(returnTo as never);
  };

  return (
    <View style={styles.top}>
      <Tappable
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel={t('reading_plans.common.close')}
        style={styles.close}
        testID={testID}
      >
        <Icon name="close" size={iconSizes.header} color={colors.textPrimary} />
      </Tappable>
      {plan ? (
        <View
          style={[
            styles.note,
            { borderColor: colors.borderSecondary, backgroundColor: colors.backgroundElevated },
          ]}
        >
          <Icon name="calendar-outline" size={iconSizes.control} color={colors.textSecondary} />
          <Text style={[styles.noteText, { color: colors.textPrimary }]}>
            {note ?? t('reading_plans.plan.signInToStart', { plan: plan.title })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { gap: 12, marginBottom: 16 },
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -10,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  noteText: { flex: 1, fontSize: fontSizes.body, lineHeight: lineHeights.body },
});

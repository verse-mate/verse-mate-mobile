import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { usePlanDetail } from '@/hooks/reading-plans/use-plan-progress';
import { planSlugOf } from '@/lib/auth/return-to';
import { dropPlanStart } from '@/lib/reading-plans/pending-start';

export function PlanSignInTop({ returnTo, testID }: { returnTo: string; testID: string }) {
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
      <TouchableOpacity
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel={t('reading_plans.common.close')}
        style={styles.close}
        testID={testID}
      >
        <Ionicons name="close" size={24} color={colors.textPrimary} />
      </TouchableOpacity>
      {plan ? (
        <View
          style={[
            styles.note,
            { borderColor: colors.borderSecondary, backgroundColor: colors.backgroundElevated },
          ]}
        >
          <Ionicons name="calendar-outline" size={20} color={colors.textSecondary} />
          <Text style={[styles.noteText, { color: colors.textPrimary }]}>
            {t('reading_plans.plan.signInToStart', { plan: plan.title })}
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
    borderRadius: 12,
    borderWidth: 1,
  },
  noteText: { flex: 1, fontSize: 16, lineHeight: 22 },
});

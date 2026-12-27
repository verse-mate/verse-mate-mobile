/** The two sheets of a plan's day: the days missed so far, and what can be done with the plan */

import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import type { Run } from '@/lib/reading-plans/types';
import { drawerSpecs, spacing } from '@/theme/tokens';
import { formatPlanDate } from './format';
import { ActionRow } from './rows';
import { Chevron, RowCard, SecondaryButton, Sheet, text, usePalette } from './ui';

export function MissedSheet({
  run,
  onClose,
  onSelect,
  onCatchUp,
}: {
  run: Run;
  onClose: () => void;
  onSelect: (day: number) => void;
  /** Left out where the dates belong to friends too */
  onCatchUp?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  return (
    <Sheet
      title={t('reading_plans.day.missedDays', { count: run.missedDays.length })}
      onClose={onClose}
    >
      <Text style={[text.label, styles.sheetIntro, { color: colors.textSecondary }]}>
        {t('reading_plans.day.missedSheetIntro')}
      </Text>
      <ScrollView style={styles.missedList}>
        {run.missedDays.map((d) => (
          <RowCard
            key={d.dayNumber}
            bare
            label={t('reading_plans.day.missedDayLabel', {
              day: d.dayNumber,
              date: formatPlanDate(d.date, i18n.language),
              title: d.title,
            })}
            onPress={() => onSelect(d.dayNumber)}
            testID={`plan-missed-day-${d.dayNumber}`}
          >
            <View style={[styles.flex, styles.rowText]}>
              <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
                {t('reading_plans.day.missedDayHeading', {
                  day: d.dayNumber,
                  date: formatPlanDate(d.date, i18n.language, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  }),
                })}
              </Text>
              <Text numberOfLines={1} style={[text.label, { color: colors.textSecondary }]}>
                {d.title}
              </Text>
            </View>
            <Chevron />
          </RowCard>
        ))}
      </ScrollView>
      <View style={styles.sheetAction}>
        {onCatchUp ? (
          <SecondaryButton
            title={t('reading_plans.menu.catchUp')}
            onPress={onCatchUp}
            testID="plan-missed-catch-up"
          />
        ) : (
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.friends.datesStay')}
          </Text>
        )}
      </View>
    </Sheet>
  );
}

export function MenuSheet({
  onClose,
  onSettings,
  onInvite,
  onCatchUp,
  onStop,
}: {
  onClose: () => void;
  onSettings: () => void;
  onInvite?: () => void;
  onCatchUp?: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet title={t('reading_plans.menu.title')} onClose={onClose}>
      <ActionRow
        icon="settings-outline"
        title={t('reading_plans.menu.settings')}
        onPress={onSettings}
        testID="plan-menu-settings"
      />
      {onInvite ? (
        <ActionRow
          icon="person-add-outline"
          title={t('reading_plans.friends.invite')}
          hint={t('reading_plans.friends.inviteHint')}
          onPress={onInvite}
          testID="plan-menu-invite"
        />
      ) : null}
      {onCatchUp ? (
        <ActionRow
          icon="calendar-outline"
          title={t('reading_plans.menu.catchUp')}
          hint={t('reading_plans.menu.catchUpHint')}
          onPress={onCatchUp}
          testID="plan-menu-catch-up"
        />
      ) : null}
      {/* Ends the plan: the app's delete pattern, red icon and label on the grey button, last */}
      <View style={styles.sheetAction}>
        <DrawerWideButton
          icon="stop-circle-outline"
          label={t('reading_plans.menu.stop')}
          destructive
          onPress={onStop}
          testID="plan-menu-stop"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // A row with a supporting line under its title
  rowText: { paddingVertical: spacing.sm },
  // Inside a drawer the drawer sets the side margin
  sheetIntro: { paddingBottom: drawerSpecs.labelToContent },
  missedList: { maxHeight: 420 },
  sheetAction: { paddingTop: drawerSpecs.contentToActions },
});

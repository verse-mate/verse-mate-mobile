/** Picks the day a shared plan begins, from today to two weeks ahead */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { addDays, formatPlanDate } from '@/components/reading-plans/format';
import { PickRow } from '@/components/reading-plans/rows';
import { PrimaryButton, Sheet, text, usePalette } from '@/components/reading-plans/ui';
import { usePlanReader } from '@/hooks/reading-plans/use-plan-progress';
import { drawerSpecs, spacing } from '@/theme/tokens';

const FURTHEST = 14;
const TOMORROW = 1;
const LIST_HEIGHT = 336;
const NAMED = ['reading_plans.friends.today', 'reading_plans.friends.tomorrow'];

export function FirstDaySheet({
  onPick,
  onClose,
}: {
  onPick: (startDate: string) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const { date: today } = usePlanReader();
  const [ahead, setAhead] = useState(TOMORROW);
  const days = Array.from({ length: FURTHEST + 1 }, (_, i) => {
    const date = formatPlanDate(addDays(today, i), i18n.language, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
    return NAMED[i] ? { title: t(NAMED[i]), detail: date } : { title: date };
  });
  return (
    <Sheet title={t('reading_plans.friends.firstDay')} onClose={onClose}>
      <Text style={[text.label, styles.intro, { color: colors.textSecondary }]}>
        {t('reading_plans.friends.firstDayIntro')}
      </Text>
      <ScrollView style={styles.list} accessibilityRole="radiogroup" testID="first-day-list">
        {days.map((day, i) => (
          <PickRow
            key={day.title}
            title={day.title}
            detail={day.detail}
            picked={i === ahead}
            onPress={() => setAhead(i)}
            testID={`first-day-${i}`}
          />
        ))}
      </ScrollView>
      <View style={styles.actions}>
        <Text style={[text.label, styles.center, { color: colors.textSecondary }]}>
          {t('reading_plans.friends.nextInvite')}
        </Text>
        <PrimaryButton
          title={t('reading_plans.friends.startAndInvite')}
          onPress={() => onPick(addDays(today, ahead))}
          testID="first-day-start"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  intro: { paddingBottom: drawerSpecs.labelToContent },
  list: { flexShrink: 1, maxHeight: LIST_HEIGHT },
  actions: { paddingTop: drawerSpecs.contentToActions, gap: spacing.md },
});

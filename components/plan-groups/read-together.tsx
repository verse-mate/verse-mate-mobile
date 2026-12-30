/** The people a finished plan was read with, on its page, and the way to its settings */

import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { PersonPicture } from '@/components/comments/person-picture';
import { ActionRow } from '@/components/reading-plans/rows';
import { Card, Chevron, RowCard, Section, text, usePalette } from '@/components/reading-plans/ui';
import { Private } from '@/components/ui/Private';
import { nameList, type PlanGroup } from '@/lib/plan-groups/group';
import { spacing } from '@/theme/tokens';
import { PeopleFailure } from './people';

const FACE = 28;

export function ReadTogether({
  group,
  failed,
  onRetry,
  onSeePeople,
  onSettings,
}: {
  group: PlanGroup | undefined;
  failed: boolean;
  onRetry: () => void;
  onSeePeople: () => void;
  onSettings: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const names = group ? nameList(group.people, t) : '';
  return (
    <Section title={t('reading_plans.friends.together')}>
      {failed && !group ? <PeopleFailure onRetry={onRetry} /> : null}
      <Card>
        {group ? (
          <Private>
            <RowCard
              label={t('reading_plans.friends.seeThem', { names })}
              onPress={onSeePeople}
              testID="plan-see-people"
            >
              <View style={styles.faces}>
                {group.people.map((person) => (
                  <PersonPicture key={person.id} person={person} size={FACE} />
                ))}
              </View>
              <Text style={[text.body, styles.names, { color: colors.textPrimary }]}>{names}</Text>
              <Chevron />
            </RowCard>
          </Private>
        ) : null}
        <ActionRow
          inCard
          last
          icon="settings-outline"
          title={t('reading_plans.menu.settings')}
          onPress={onSettings}
          testID="plan-page-settings"
        />
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', gap: spacing.xs },
  names: { flex: 1, paddingVertical: spacing.md },
});

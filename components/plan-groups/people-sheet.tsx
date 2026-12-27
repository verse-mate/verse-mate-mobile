/** The people of a shared plan, and what can be done about each: report, block, and remove */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlockDialog } from '@/components/comments/block-dialog';
import { HiddenNameNote } from '@/components/comments/hidden-name-note';
import { OptionSteps } from '@/components/comments/options-sheet';
import { PersonPicture } from '@/components/comments/person-picture';
import { ActionRow } from '@/components/reading-plans/rows';
import { Sheet, text, usePalette } from '@/components/reading-plans/ui';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { firstNameOf, fullNameOf, type Person } from '@/lib/comments/person';
import { daysFinished, type Member, type PlanGroup, youHost } from '@/lib/plan-groups/group';
import { drawerSpecs, spacing } from '@/theme/tokens';
import { LIST_FACE, PersonRow } from './people';

const PERSON_FACE = 72;

export function PeopleSheet({
  group,
  only,
  onClose,
  onBlocked,
  onRemove,
}: {
  group: PlanGroup;
  /** Opens on this person, with no list to go back to */
  only?: string;
  onClose: () => void;
  onBlocked: (person: Person) => void;
  onRemove: (person: Member) => void;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState(only);
  const [blocking, setBlocking] = useState<Member | null>(null);
  const person = group.people.find(({ id }) => id === chosen);
  const title = t('reading_plans.friends.together');
  if (blocking) return <BlockDialog person={blocking} onClose={onClose} onBlocked={onBlocked} />;
  return (
    <Sheet masked title={title} onClose={onClose}>
      {person ? (
        <OptionSteps
          key={person.id}
          about={{ kind: 'person', person }}
          title={title}
          onBack={only ? undefined : () => setChosen(undefined)}
          onClose={onClose}
          onBlock={() => setBlocking(person)}
        >
          {({ report, block }) => (
            <PersonOptions
              person={person}
              onReport={report}
              onBlock={block}
              onRemove={youHost(group) ? () => onRemove(person) : undefined}
            />
          )}
        </OptionSteps>
      ) : (
        <ScrollView style={styles.scrolls}>
          {group.people.map((member) => (
            <View key={member.id}>
              <PersonRow person={member} onPress={() => setChosen(member.id)} />
              {member.you && member.hidden ? (
                <View style={styles.hiddenNote}>
                  <HiddenNameNote />
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}
    </Sheet>
  );
}

function PersonOptions({
  person,
  onReport,
  onBlock,
  onRemove,
}: {
  person: Member;
  onReport: () => void;
  onBlock: () => void;
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const name = firstNameOf(person, t);
  return (
    <>
      <ScrollView style={styles.scrolls}>
        <View style={styles.head}>
          <PersonPicture person={person} size={PERSON_FACE} />
          <Text
            accessibilityRole="header"
            style={[text.titleSm, styles.center, { color: colors.textPrimary }]}
          >
            {fullNameOf(person, t)}
          </Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {daysFinished(person, t)}
          </Text>
        </View>
        <ActionRow
          icon="flag-outline"
          title={t('comments.menu.reportPerson', { name })}
          hint={t('comments.menu.reportHint')}
          onPress={onReport}
          testID="person-report"
        />
        <ActionRow
          icon="ban-outline"
          title={t('comments.menu.block', { name })}
          hint={t('comments.menu.blockHint')}
          onPress={onBlock}
          testID="person-block"
        />
      </ScrollView>
      {onRemove ? (
        <View style={styles.actions}>
          <DrawerWideButton
            destructive
            icon="person-remove-outline"
            label={t('reading_plans.friends.removeFromPlan')}
            onPress={onRemove}
            testID="person-remove"
          />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  scrolls: { flexShrink: 1 },
  head: { alignItems: 'center', gap: spacing.xs, paddingBottom: spacing.lg },
  hiddenNote: { paddingLeft: LIST_FACE + spacing.md, paddingBottom: spacing.md },
  actions: { paddingTop: drawerSpecs.contentToActions },
});

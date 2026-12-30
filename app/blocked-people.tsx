/**
 * The people this account blocked, each with a way to unblock them. Reached from Settings.
 */

import { router } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { PersonPicture } from '@/components/comments/person-picture';
import {
  Card,
  Header,
  Loading,
  Notice,
  Page,
  RowCard,
  SecondaryButton,
  Section,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Private } from '@/components/ui/Private';
import { Tappable } from '@/components/ui/Tappable';
import { useToast } from '@/contexts/ToastContext';
import { useBlockedPeople } from '@/hooks/comments';
import { firstNameOf, fullNameOf, type Person } from '@/lib/comments/person';
import { interaction, spacing } from '@/theme/tokens';
import { announce } from '@/utils/announce';
import { CAN_TAKE_FOCUS, takeFocus } from '@/utils/take-focus';

const FACE = 40;

export default function BlockedPeopleScreen() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { people, isError, refetch, unblock } = useBlockedPeople();
  const goBack = () => router.back();
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={t('comments.blocked.title')} onBack={goBack} />
      {people ? (
        <Page>
          <Section>
            <People people={people} unblock={unblock} />
          </Section>
        </Page>
      ) : isError ? (
        <Notice
          icon="cloud-offline-outline"
          title={t('comments.blocked.loadTitle')}
          body={t('comments.blocked.loadBody')}
          action={
            <SecondaryButton
              title={t('common.retry')}
              onPress={() => void refetch()}
              testID="blocked-people-retry"
            />
          }
        />
      ) : (
        <Loading />
      )}
    </View>
  );
}

function People({
  people,
  unblock,
}: {
  people: Person[];
  unblock: (person: Person) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { showToast } = useToast();
  const [next, setNext] = useState<{ id?: string } | null>(null);
  const nextWords = useRef<ComponentRef<typeof Text>>(null);

  const nobodyLeft = people.length === 0;

  useEffect(() => {
    if (next?.id || (next && nobodyLeft)) takeFocus(nextWords.current);
  }, [next, nobodyLeft]);

  const press = async (person: Person) => {
    const name = firstNameOf(person, t);
    const at = people.indexOf(person);
    try {
      await unblock(person);
    } catch {
      showToast(t('comments.blocked.failed', { name }), { kind: 'error', masked: true });
      return;
    }
    setNext({ id: (people[at + 1] ?? people[at - 1])?.id });
    announce(t('comments.blocked.unblocked', { name }));
  };

  if (nobodyLeft) {
    return (
      <Text
        ref={nextWords}
        {...CAN_TAKE_FOCUS}
        style={[text.body, { color: colors.textSecondary }]}
      >
        {t('comments.blocked.none')}
      </Text>
    );
  }
  return (
    <>
      <Text style={[text.label, { color: colors.textSecondary }]}>
        {t('comments.blocked.about')}
      </Text>
      <Private>
        <Card>
          {people.map((person, index) => (
            <RowCard key={person.id} last={index === people.length - 1}>
              <PersonPicture person={person} size={FACE} />
              <Text
                ref={person.id === next?.id ? nextWords : undefined}
                {...CAN_TAKE_FOCUS}
                style={[text.rowTitle, styles.name, { color: colors.textPrimary }]}
              >
                {fullNameOf(person, t)}
              </Text>
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={t('comments.blocked.unblockPerson', {
                  name: firstNameOf(person, t),
                })}
                onPress={() => void press(person)}
                style={styles.unblock}
                testID={`unblock-${person.id}`}
              >
                <Text style={[text.label, { color: colors.goldText }]}>
                  {t('comments.blocked.unblock')}
                </Text>
              </Tappable>
            </RowCard>
          ))}
        </Card>
      </Private>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  name: { flex: 1, paddingVertical: spacing.lg },
  unblock: {
    minHeight: interaction.minTapSize,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
});

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Card,
  Header,
  Loading,
  Page,
  RowCard,
  Section,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Tappable } from '@/components/ui/Tappable';
import { spacing } from '@/theme/tokens';
import { opens, useBlocked } from '../api';
import { firstName, fullName } from '../copy';
import { PersonPicture } from '../people';

const FACE = 40;

export function BlockedScreen() {
  const { colors } = usePalette();
  const people = useBlocked().data?.people;
  const [unblocked, setUnblocked] = useState<string[]>([]);
  const shown = people?.filter((p) => !unblocked.includes(p.id));
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title="Blocked People" onBack={opens('account/blocked-entry')} />
      {shown ? (
        <Page>
          <Section>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              You and a person you block don’t see each other’s comments. They aren’t told.
            </Text>
            <Card>
              {shown.map((person, i) => (
                <RowCard key={person.id} last={i === shown.length - 1}>
                  <PersonPicture person={person} size={FACE} />
                  <Text style={[text.rowTitle, styles.name, { color: colors.textPrimary }]}>
                    {fullName(person)}
                  </Text>
                  <Tappable
                    accessibilityRole="button"
                    accessibilityLabel={`Unblock ${firstName(person)}`}
                    onPress={() => setUnblocked([...unblocked, person.id])}
                    style={styles.unblock}
                  >
                    <Text style={[text.label, { color: colors.goldText }]}>Unblock</Text>
                  </Tappable>
                </RowCard>
              ))}
            </Card>
          </Section>
        </Page>
      ) : (
        <Loading />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  name: { flex: 1, paddingVertical: spacing.lg },
  unblock: { minHeight: 44, justifyContent: 'center', paddingLeft: spacing.md },
});

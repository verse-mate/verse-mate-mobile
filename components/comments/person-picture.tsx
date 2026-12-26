/**
 * A person's round picture: the picture, their initials when they have none, or a plain person
 * icon when the team hid who they are.
 */

import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '@/components/reading-plans/ui';
import { Avatar } from '@/components/ui/Avatar';
import { initialsOf, isHidden, type Person } from '@/lib/comments/person';
import { fontSizes, fontWeights, lineHeights, radii } from '@/theme/tokens';

const ONE_LETTER_UNDER = 32;

export function PersonPicture({ person, size }: { person: Person; size: number }) {
  const { colors } = usePalette();
  if (isHidden(person)) return <Avatar size={size} fallbackIcon="person-outline" />;
  if (person.picture) return <Avatar url={person.picture} size={size} />;
  const small = size < ONE_LETTER_UNDER;
  const initials = initialsOf(person);
  return (
    <View
      style={[
        styles.initials,
        { width: size, height: size, borderRadius: radii.full, backgroundColor: colors.control },
      ]}
    >
      <Text
        allowFontScaling={false}
        style={[small ? styles.oneLetter : styles.letters, { color: colors.textPrimary }]}
      >
        {small ? initials[0] : initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  initials: { alignItems: 'center', justifyContent: 'center' },
  letters: {
    fontSize: fontSizes.bodySmall,
    lineHeight: lineHeights.bodySmall,
    fontWeight: fontWeights.semibold,
  },
  oneLetter: {
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.caption,
    fontWeight: fontWeights.semibold,
  },
});

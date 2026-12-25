import { Image, StyleSheet, Text, View } from 'react-native';
import { usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { fontSizes, fontWeights, iconSizes, lineHeights, radii } from '@/theme/tokens';
import type { Person } from './api';

const pictures: Record<string, number> = {
  ana: require('./pictures/ana.png'),
  bruno: require('./pictures/bruno.png'),
  'maria-fernanda': require('./pictures/maria-fernanda.png'),
};

const TICK = 18;
const TICK_RING = 2;

const initialsOf = (name: string) => {
  const words = name.split(' ').filter(Boolean);
  const last = words.length > 1 ? words[words.length - 1] : '';
  return `${words[0]?.[0] ?? ''}${last[0] ?? ''}`.toUpperCase();
};

export function PersonPicture({
  person,
  size,
  ticked,
  ring,
}: {
  person: Person;
  size: number;
  ticked?: boolean;
  ring?: string;
}) {
  const { colors } = usePalette();
  const shape = { width: size, height: size, borderRadius: radii.full };
  const picture = person.picture ? pictures[person.picture] : undefined;
  const small = size < 32;
  return (
    <View style={{ width: size, height: size }}>
      {picture ? (
        <Image source={picture} style={[shape, { backgroundColor: colors.control }]} />
      ) : (
        <View style={[styles.initials, shape, { backgroundColor: colors.control }]}>
          <Text
            allowFontScaling={false}
            style={[
              small ? styles.initialsSmall : styles.initialsText,
              { color: colors.textPrimary },
            ]}
          >
            {small ? initialsOf(person.full_name)[0] : initialsOf(person.full_name)}
          </Text>
        </View>
      )}
      {ticked ? (
        <View
          style={[
            styles.tick,
            { backgroundColor: colors.gold, borderColor: ring ?? colors.backgroundPage },
          ]}
        >
          <Icon name="checkmark" size={iconSizes.caption} color={colors.onGold} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: {
    fontSize: fontSizes.bodySmall,
    lineHeight: lineHeights.bodySmall,
    fontWeight: fontWeights.semibold,
  },
  initialsSmall: {
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.caption,
    fontWeight: fontWeights.semibold,
  },
  tick: {
    position: 'absolute',
    right: -TICK_RING * 2,
    bottom: -TICK_RING * 2,
    width: TICK + TICK_RING * 2,
    height: TICK + TICK_RING * 2,
    borderRadius: radii.full,
    borderWidth: TICK_RING,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

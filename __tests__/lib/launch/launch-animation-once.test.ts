import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  claimLaunchAnimation,
  LAUNCH_ANIMATION_SEEN_KEY,
} from '@/lib/launch/launch-animation-once';

describe('claimLaunchAnimation', () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    await AsyncStorage.clear();
  });

  it('plays on the first start of an install and never on a later one', async () => {
    expect(await claimLaunchAnimation(AsyncStorage)).toBe(true);
    expect(await claimLaunchAnimation(AsyncStorage)).toBe(false);
    expect(await claimLaunchAnimation(AsyncStorage)).toBe(false);
  });

  it('counts the animation as seen before it plays, so a start cut short is not replayed', async () => {
    await claimLaunchAnimation(AsyncStorage);
    expect(await AsyncStorage.getItem(LAUNCH_ANIMATION_SEEN_KEY)).not.toBeNull();
  });

  it('does not play when the stored value cannot be read', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read failed'));
    expect(await claimLaunchAnimation(AsyncStorage)).toBe(false);
  });

  it('does not play when it cannot be remembered as seen', async () => {
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('write failed'));
    expect(await claimLaunchAnimation(AsyncStorage)).toBe(false);
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { DeviceEventEmitter, Pressable, Text } from 'react-native';
import { MobileAudioPlayerRoot } from '@/components/bible/MobileAudioPlayerRoot';
import { AudioPlayerProvider, useAudioPlayer } from '@/contexts/AudioPlayerContext';
import { StubAudioEngine } from '@/lib/audio/stubAudioEngine';
import { OPENED_FROM_OUTSIDE } from '@/utils/open-from-outside';

jest.mock('@/hooks/audio/useAudioProgress', () => ({ useAudioProgress: () => ({}) }));
jest.mock('@/components/bible/AudioDockBar', () => ({ AudioDockBar: () => null }));
jest.mock('@/components/bible/AudioFullScreen', () => ({ AudioFullScreen: () => null }));

function Player() {
  const { fullScreenOpen, openFullScreen } = useAudioPlayer();
  return (
    <Pressable onPress={openFullScreen}>
      <Text>{fullScreenOpen ? 'full' : 'small'}</Text>
    </Pressable>
  );
}

it('leaves the full screen when a link or a notification opens a screen', () => {
  render(
    <AudioPlayerProvider engine={new StubAudioEngine()}>
      <Player />
      <MobileAudioPlayerRoot />
    </AudioPlayerProvider>
  );
  fireEvent.press(screen.getByText('small'));
  screen.getByText('full');

  act(() => {
    DeviceEventEmitter.emit(OPENED_FROM_OUTSIDE);
  });

  screen.getByText('small');
});

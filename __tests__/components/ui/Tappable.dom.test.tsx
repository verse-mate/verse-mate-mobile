import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AccessibilityRole } from 'react-native';
import { Tappable } from '@/components/ui/Tappable';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const pressSpaceOn = async (accessibilityRole: AccessibilityRole, disabled = false) => {
  const onPress = jest.fn();
  await act(async () =>
    root.render(
      <Tappable accessibilityRole={accessibilityRole} disabled={disabled} onPress={onPress} />
    )
  );
  const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
  await act(async () => host.firstElementChild?.dispatchEvent(space));
  return { presses: onPress.mock.calls.length, scrolls: !space.defaultPrevented };
};

it.each<AccessibilityRole>(['radio', 'checkbox', 'switch', 'tab'])(
  'is chosen with the space bar, without scrolling the page, when it is a %s',
  async (role) => {
    expect(await pressSpaceOn(role)).toEqual({ presses: 1, scrolls: false });
  }
);

it('leaves the space bar alone on a link and on a choice that is off', async () => {
  expect(await pressSpaceOn('link')).toEqual({ presses: 0, scrolls: true });
  expect(await pressSpaceOn('radio', true)).toEqual({ presses: 0, scrolls: true });
});

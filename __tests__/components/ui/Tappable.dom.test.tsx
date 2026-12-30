import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AccessibilityRole, AccessibilityState } from 'react-native';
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

it('is chosen once while the space bar is held down', async () => {
  const onPress = jest.fn();
  await act(async () => root.render(<Tappable accessibilityRole="checkbox" onPress={onPress} />));
  const press = (repeat: boolean) => {
    const space = new KeyboardEvent('keydown', {
      key: ' ',
      repeat,
      bubbles: true,
      cancelable: true,
    });
    host.firstElementChild?.dispatchEvent(space);
    return space.defaultPrevented;
  };
  await act(async () => {
    press(false);
    expect(press(true)).toBe(true);
  });

  expect(onPress).toHaveBeenCalledTimes(1);
});

it('leaves the space bar to a control inside it', async () => {
  const onPress = jest.fn();
  await act(async () =>
    root.render(
      <Tappable accessibilityRole="radio" onPress={onPress}>
        <Tappable accessibilityRole="link" testID="inside" />
      </Tappable>
    )
  );
  const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
  await act(async () => host.querySelector('[data-testid="inside"]')?.dispatchEvent(space));

  expect(onPress).not.toHaveBeenCalled();
});

it('leaves the space bar alone on a link and on a choice that is off', async () => {
  expect(await pressSpaceOn('link')).toEqual({ presses: 0, scrolls: true });
  expect(await pressSpaceOn('radio', true)).toEqual({ presses: 0, scrolls: true });
});

it.each<[AccessibilityRole, AccessibilityState, string]>([
  ['checkbox', { checked: true }, 'aria-checked'],
  ['radio', { selected: true }, 'aria-checked'],
  ['tab', { selected: true }, 'aria-selected'],
  ['button', { selected: true }, 'aria-pressed'],
  ['button', { expanded: true }, 'aria-expanded'],
  ['button', { busy: true }, 'aria-busy'],
])('says on the page that a %s is %p', async (role, state, attribute) => {
  await act(async () =>
    root.render(<Tappable accessibilityRole={role} accessibilityState={state} />)
  );

  expect(host.firstElementChild?.getAttribute(attribute)).toBe('true');
});

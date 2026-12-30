import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Text } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Tappable } from '@/components/ui/Tappable';

jest.mock('@/contexts/ThemeContext', () => {
  const { getColors } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'dark', colors: getColors('dark') }) };
});

let host: HTMLElement;
let root: Root;

const switches = () => [...host.querySelectorAll('[role="switch"], input')];
const tabStops = () => [...host.querySelectorAll('[tabindex="0"], input, button')];

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('is one tab stop when the row around it is the switch', async () => {
  await act(async () =>
    root.render(
      <Tappable accessibilityRole="switch" aria-checked>
        <Text>Daily reminder</Text>
        <Switch value />
      </Tappable>
    )
  );

  expect(tabStops()).toHaveLength(1);
  expect(switches()).toEqual(tabStops());
});

it('is the switch itself when it can be changed', async () => {
  const onValueChange = jest.fn();
  await act(async () =>
    root.render(
      <Switch value={false} onValueChange={onValueChange} accessibilityLabel="Daily reminder" />
    )
  );

  const [control] = switches();
  expect(control.getAttribute('aria-label')).toBe('Daily reminder');
  expect(control.getAttribute('aria-checked')).toBe('false');
  await act(async () => (control as HTMLElement).click());
  expect(onValueChange).toHaveBeenCalledWith(true);
});

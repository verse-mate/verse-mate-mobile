import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@/components/Button';
import { ThemeProvider } from '@/contexts/ThemeContext';

it('keeps the focus while it is busy, and takes no presses', async () => {
  const onPress = jest.fn();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const draw = (loading: boolean) =>
    act(async () =>
      root.render(
        <ThemeProvider>
          <Button title="Send Report" loading={loading} onPress={onPress} testID="send" />
        </ThemeProvider>
      )
    );
  const button = () => document.querySelector('[data-testid="send"]') as HTMLButtonElement;

  await draw(true);
  await act(async () => button().click());
  expect(button().disabled).toBe(false);
  expect(button().tabIndex).toBe(0);
  expect(button().getAttribute('aria-busy')).toBe('true');
  expect(onPress).not.toHaveBeenCalled();

  await draw(false);
  await act(async () => button().click());
  expect(onPress).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
});

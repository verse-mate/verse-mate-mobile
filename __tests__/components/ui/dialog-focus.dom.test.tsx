import { act, type ReactNode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Text } from 'react-native';
import { DeleteConfirmationModal } from '@/components/bible/DeleteConfirmationModal';
import { Sheet } from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { Tappable } from '@/components/ui/Tappable';
import { drawerSpecs } from '@/theme/tokens';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/ui/BlurredBackdrop', () => ({ BlurredBackdrop: () => null }));
jest.mock('@/components/ui/Icon', () => ({ Icon: () => null }));
jest.mock('@/contexts/ThemeContext', () => {
  const { getColors } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'dark', colors: getColors('dark') }) };
});
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

type Dialog = (props: { visible: boolean; close: () => void }) => ReactNode;

const DIALOGS: [string, Dialog][] = [
  [
    'Stop this plan?',
    ({ visible, close }) => (
      <ConfirmationModal
        visible={visible}
        title="Stop this plan?"
        message="Your progress will be lost."
        onClose={close}
        buttons={[
          { text: 'Keep reading', style: 'cancel', onPress: close },
          { text: 'Stop plan', style: 'destructive', onPress: close },
        ]}
      />
    ),
  ],
  [
    'Missed days',
    ({ visible, close }) =>
      visible ? (
        <Sheet title="Missed days" onClose={close}>
          <Tappable accessibilityRole="button">
            <Text>Move the dates</Text>
          </Tappable>
        </Sheet>
      ) : null,
  ],
  [
    'Delete note?',
    ({ visible, close }) => (
      <DeleteConfirmationModal
        visible={visible}
        title="Delete note?"
        message="This cannot be undone."
        onCancel={close}
        onConfirm={close}
      />
    ),
  ],
];

function Page({ dialog: Dialog }: { dialog: Dialog }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <button type="button" data-testid="opener" onClick={() => setVisible(true)}>
        Open
      </button>
      <Dialog visible={visible} close={() => setVisible(false)} />
    </>
  );
}

let host: HTMLElement;
let root: Root;

const opener = () => document.querySelector('[data-testid="opener"]') as HTMLElement;
const modal = () => document.querySelector('[aria-modal="true"]');

async function finishAnimation() {
  await act(async () => {
    const container = modal()?.parentElement?.parentElement;
    container?.dispatchEvent(new Event('animationend', { bubbles: true }));
  });
}

async function nextFrame() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

async function sheetGone() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, drawerSpecs.motion.closeMs + 50));
  });
}

async function openDialog(dialog: Dialog) {
  await act(async () => root.render(<Page dialog={dialog} />));
  opener().focus();
  await act(async () => opener().click());
  await nextFrame();
  await finishAnimation();
}

describe.each(DIALOGS)('on the web, the dialog "%s"', (title, dialog) => {
  beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  it('moves the focus to its title when it opens', async () => {
    await openDialog(dialog);

    expect(document.activeElement?.textContent).toBe(title);
  });

  it('lets nothing but its title and its two buttons take the focus', async () => {
    await openDialog(dialog);

    const focusable = [...(modal()?.querySelectorAll('[tabindex], button') ?? [])];
    expect(focusable.map((stop) => stop.getAttribute('role'))).toEqual([
      'heading',
      'button',
      'button',
    ]);
  });

  it('closes with Escape and gives the focus back to what opened it', async () => {
    await openDialog(dialog);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' }));
    });
    await finishAnimation();
    await sheetGone();

    expect(modal()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});

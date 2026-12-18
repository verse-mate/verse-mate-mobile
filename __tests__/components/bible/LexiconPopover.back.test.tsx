import { render } from '@testing-library/react-native';
import type { LexEntry } from '@versemate/lexicon';
import type { ReactNode } from 'react';
import { BackHandler } from 'react-native';
import { LexiconPopover } from '@/components/bible/LexiconPopover';
import { ThemeProvider } from '@/contexts/ThemeContext';

const mockDismiss = jest.fn();

jest.mock('@/hooks/use-lemma', () => ({ useLemma: () => ({ data: undefined, isLoading: false }) }));

// The sheet reads the safe-area bottom inset for its bottom gap
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@gorhom/bottom-sheet', () => {
  const { ScrollView, View } = jest.requireActual('react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const Modal = forwardRef(({ children }: { children: ReactNode }, ref: unknown) => {
    useImperativeHandle(ref, () => ({ present: () => {}, dismiss: mockDismiss }));
    return <View>{children}</View>;
  });
  return {
    BottomSheetModal: Modal,
    BottomSheetScrollView: ScrollView,
    BottomSheetBackdrop: View,
    useBottomSheetSpringConfigs: () => ({}),
  };
});

const ENTRY: LexEntry = {
  lemma: 'בָּרַךְ',
  translit: 'barak',
  strongs: 'H1288',
  pos: 'Verb',
  basicGloss: 'to bless',
};

function sheet(visible: boolean) {
  return (
    <ThemeProvider>
      <LexiconPopover
        visible={visible}
        onClose={() => {}}
        surface="bless"
        entry={ENTRY}
        token={{ surface: 'bless', lemma: 'barak' }}
        bookId={1}
      />
    </ThemeProvider>
  );
}

function pressSystemBack() {
  return (BackHandler as unknown as { mockPressBack: () => void }).mockPressBack();
}

describe('LexiconPopover and the Android back button', () => {
  let handlers: Parameters<typeof BackHandler.addEventListener>[1][];

  beforeEach(() => {
    mockDismiss.mockClear();
    handlers = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      handlers.push(handler);
      return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
    });
    Object.assign(BackHandler, {
      mockPressBack: () =>
        [...handlers].reverse().some((h) => h({ type: 'hardwareBackPress', timeStamp: 0 })),
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('closes the open sheet and consumes the press', () => {
    render(sheet(true));
    mockDismiss.mockClear();
    expect(pressSystemBack()).toBe(true);
    expect(mockDismiss).toHaveBeenCalledTimes(1);
  });

  it('leaves back to the screen once the sheet is closed', () => {
    const view = render(sheet(true));
    view.rerender(sheet(false));
    mockDismiss.mockClear();
    expect(pressSystemBack()).toBe(false);
    expect(mockDismiss).not.toHaveBeenCalled();
  });
});

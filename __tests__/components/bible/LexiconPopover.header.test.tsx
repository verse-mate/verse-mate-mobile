import { render, within } from '@testing-library/react-native';
import type { LexEntry } from '@versemate/lexicon';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import { LexiconPopover } from '@/components/bible/LexiconPopover';
import { ThemeProvider } from '@/contexts/ThemeContext';

jest.mock('@/hooks/use-lemma', () => ({ useLemma: () => ({ data: undefined, isLoading: false }) }));

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@gorhom/bottom-sheet', () => {
  const { ScrollView, View } = jest.requireActual('react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const Modal = forwardRef(({ children }: { children: ReactNode }, ref: unknown) => {
    useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} }));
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
  lemma: 'מִדְבָּר',
  translit: 'mid.bar',
  strongs: 'H4057',
  pos: 'Noun',
  basicGloss: 'wilderness',
};

describe('LexiconPopover header', () => {
  it('opens on the word being defined, with no "Lexicon" label above it', () => {
    const view = render(
      <ThemeProvider>
        <LexiconPopover
          visible
          onClose={() => {}}
          surface="of the wilderness"
          entry={ENTRY}
          token={{ surface: 'of the wilderness', lemma: 'midbar' }}
          bookId={4}
          wordChoices={['of the wilderness', 'wilderness']}
          onChooseWord={() => {}}
        />
      </ThemeProvider>
    );

    const headerNode = view.getByTestId('lexicon-popover-header');
    const header = within(headerNode);
    expect(header.queryByText('Lexicon')).toBeNull();
    const texts = header.UNSAFE_getAllByType(Text);
    expect(texts[0].props.children).toBe('of the wilderness');
    const order = headerNode.findAll((node) => typeof node.props.testID === 'string');
    const ids = order.map((node) => node.props.testID);
    expect(ids.indexOf('lexicon-popover-surface')).toBeLessThan(
      ids.indexOf('lexicon-popover-word-choices')
    );
  });
});

import { render, screen, waitFor } from '@testing-library/react-native';
import type { LexEntry } from '@versemate/lexicon';
import { loadStrongsIndex } from '@versemate/lexicon';
import type { ReactNode } from 'react';
import { LexiconPopover } from '@/components/bible/LexiconPopover';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { type LemmaCard, useLemma } from '@/hooks/use-lemma';

jest.mock('@versemate/lexicon', () => ({
  ...jest.requireActual('../../../__mocks__/@versemate/lexicon'),
  loadStrongsIndex: jest.fn(),
}));

jest.mock('@/hooks/use-lemma', () => ({ useLemma: jest.fn() }));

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

const LUKE = 42;
const JAMES = 59;
const JAMES_NOTE = 'James deliberately exploits the ambiguity (v2, v13-14).';

const BUNDLED: LexEntry = {
  lemma: 'πειρασμός',
  translit: 'peirasmos',
  strongs: 'G3986',
  pos: 'Noun (masc.)',
  basicGloss: 'trial, testing',
  semanticRange: ['an external trial that tests character'],
  notes: JAMES_NOTE,
  notesScope: ['james'],
};

const STUB: LexEntry = {
  lemma: 'peirasmos',
  translit: 'peirasmos',
  strongs: 'G3986',
  pos: '',
  basicGloss: '',
};

const CARD: LemmaCard = {
  strongs: 'G3986',
  lemma: 'πειρασμός',
  translit: 'peirasmos',
  pronunciation: null,
  nt_frequency: 21,
  ot_frequency: null,
  loaded: false,
  pos: null,
  basic_gloss: null,
  semantic_range: null,
  notes: null,
  related: null,
  language_code: 'pt',
  source: null,
  is_translated: false,
};

const mockUseLemma = useLemma as jest.MockedFunction<typeof useLemma>;
const mockLoadStrongsIndex = loadStrongsIndex as jest.MockedFunction<typeof loadStrongsIndex>;

function openCard(bookId: number, card: LemmaCard) {
  mockUseLemma.mockReturnValue({ data: card, isLoading: false } as ReturnType<typeof useLemma>);
  render(
    <ThemeProvider>
      <LexiconPopover
        visible
        onClose={() => {}}
        surface="tentação"
        entry={STUB}
        token={{ surface: 'tentação', lemma: 'peirasmos' }}
        bookId={bookId}
        apiLang="pt"
      />
    </ThemeProvider>
  );
}

beforeEach(() => {
  mockLoadStrongsIndex.mockResolvedValue({ G3986: BUNDLED });
});

describe('LexiconPopover lexical note for a non-English reader', () => {
  it('does not show the James note in Luke when the English entry fills in', async () => {
    openCard(LUKE, CARD);
    await waitFor(() =>
      expect(screen.getByText('an external trial that tests character')).toBeTruthy()
    );
    expect(screen.queryByText(JAMES_NOTE)).toBeNull();
  });

  it('shows it in James', async () => {
    openCard(JAMES, CARD);
    await waitFor(() => expect(screen.getByText(JAMES_NOTE)).toBeTruthy());
  });

  it("shows the backend card's own note in Luke", async () => {
    const ownNote = 'Nota própria do cartão traduzido.';
    openCard(LUKE, { ...CARD, notes: ownNote });
    await waitFor(() => expect(screen.getByText(ownNote)).toBeTruthy());
    expect(screen.queryByText(JAMES_NOTE)).toBeNull();
  });
});

describe('LexiconPopover definitions', () => {
  it('lists the senses under Definitions, without a Basic sense section', async () => {
    openCard(JAMES, CARD);
    await waitFor(() =>
      expect(screen.getByText('an external trial that tests character')).toBeTruthy()
    );
    expect(screen.getByText('Definitions')).toBeTruthy();
    expect(screen.queryByText('Basic sense')).toBeNull();
    expect(screen.queryByText('trial, testing')).toBeNull();
  });

  it('falls back to the gloss when a word has no list of senses', async () => {
    mockLoadStrongsIndex.mockResolvedValue({
      G3986: { ...BUNDLED, semanticRange: undefined },
    });
    openCard(JAMES, CARD);
    await waitFor(() => expect(screen.getByText('trial, testing')).toBeTruthy());
    expect(screen.getByText('Definitions')).toBeTruthy();
  });
});

describe("LexiconPopover definitions for a reader's own language", () => {
  it('shows the translated gloss, not the English senses, when the card has no senses', async () => {
    openCard(JAMES, { ...CARD, basic_gloss: 'tentação, provação', is_translated: true });
    await waitFor(() => expect(screen.getByText(JAMES_NOTE)).toBeTruthy());
    expect(screen.getByText('tentação, provação')).toBeTruthy();
    expect(screen.queryByText('an external trial that tests character')).toBeNull();
  });
});

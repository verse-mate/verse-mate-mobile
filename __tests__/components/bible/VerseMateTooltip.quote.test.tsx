import { render, screen } from '@testing-library/react-native';
import { VerseMateTooltip } from '@/components/bible/VerseMateTooltip';
import { ThemeProvider } from '@/contexts/ThemeContext';

jest.mock('@/lib/analytics', () => ({
  analytics: { track: jest.fn() },
  AnalyticsEvent: new Proxy({}, { get: (_, key) => key }),
}));
jest.mock('@/hooks/use-bible-version', () => ({
  useBibleVersion: () => ({ bibleVersion: 'NASB1995' }),
}));
jest.mock('@/hooks/use-device-info', () => ({
  useDeviceInfo: () => ({ isTablet: false, useSplitView: false }),
}));
jest.mock('@/hooks/use-preferred-language', () => ({
  usePreferredLanguage: () => 'en',
}));
jest.mock('@/src/api', () => ({
  useBibleByLine: () => ({ data: undefined, isLoading: false }),
}));
jest.mock('@/components/bible/SignInModal', () => () => null);
jest.mock('@/components/bible/SignUpModal', () => () => null);
jest.mock('@/components/bible/DeleteConfirmationModal', () => ({
  DeleteConfirmationModal: () => null,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const MATTHEW_5_13 =
  '“You are the salt of the earth; but if the salt has become tasteless, how can it be made salty again? It is no longer good for anything, except to be thrown out and trampled under foot by men.';

describe('VerseMateTooltip verse quote', () => {
  it('shows a verse that opens a quotation with a single opening mark', () => {
    render(
      <ThemeProvider>
        <VerseMateTooltip
          source="scroll_to_verse"
          visible
          verseNumber={13}
          highlightGroup={null}
          bookId={40}
          chapterNumber={5}
          bookName="Matthew"
          verseText={MATTHEW_5_13}
          onClose={jest.fn()}
          isLoggedIn={false}
        />
      </ThemeProvider>
    );

    expect(screen.getByText(MATTHEW_5_13)).toBeTruthy();
    expect(screen.queryByText(`"${MATTHEW_5_13}"`)).toBeNull();
  });
});

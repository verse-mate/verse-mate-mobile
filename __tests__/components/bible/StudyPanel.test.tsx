/**
 * StudyPanel Component Tests
 *
 * Smoke tests for the inductive-study renderer. Covers:
 *   - empty / loading states
 *   - collapse-by-default behavior
 *   - Expand All / Collapse All toggle
 *   - per-card toggling
 *   - Copy button invokes the clipboard with the serialized payload
 *
 * Data now flows through the `useStudy` hook (DB-backed study endpoint with a
 * bundled offline fallback), so the hook is mocked to return deterministic
 * study payloads. `getStudyLabels` (fixed Precept-method chrome) resolves from
 * the real `@versemate/studies` package — it's a pure lookup.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import type React from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { keepChapterTogether, StudyPanel } from '@/components/bible/StudyPanel';
import { ThemeProvider } from '@/contexts/ThemeContext';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(() => Promise.resolve()),
}));
// Render markdown children as plain Text so body strings show up in queries.
jest.mock('react-native-markdown-display', () => {
  // biome-ignore lint/correctness/noUnusedVariables: required inside factory
  const React = require('react');
  const { Text } = require('react-native');
  return function MockMarkdown({
    children,
    style,
  }: {
    children: string;
    style?: { body?: object };
  }) {
    return React.createElement(Text, { style: style?.body }, children);
  };
});

// Study data source — the DB-backed hook. Driven per-test.
const mockUseStudy = jest.fn();
jest.mock('@/src/api', () => ({
  useStudy: (...args: unknown[]) => mockUseStudy(...args),
  // Labels are now DB-backed via useStudyLabels; in tests resolve the same
  // bundled chrome the component used before (no network / react-query).
  useStudyLabels: (lang?: string) => jest.requireActual('@versemate/studies').getStudyLabels(lang),
}));

let mockFontSize = 18;
jest.mock('@/hooks/bible/use-font-size', () => ({
  useFontSize: () => ({ fontSize: mockFontSize }),
}));

// Pin the content language so the test doesn't depend on AsyncStorage / auth.
jest.mock('@/hooks/use-preferred-language', () => ({
  usePreferredLanguage: () => 'en-US',
}));

// Keep the real (pure) label lookup for the fixed UI chrome.
jest.mock('@versemate/studies', () => ({
  getStudyLabels: jest.requireActual('@versemate/studies').getStudyLabels,
}));

const renderWithTheme = (component: React.ReactElement) =>
  render(<ThemeProvider>{component}</ThemeProvider>);

const minimalStudy = {
  bookName: 'James',
  title: 'James 1',
  subtitle: 'Testing your faith',
  themeOneLine: 'Faith stands firm under trial.',
  steps: [
    {
      number: 1,
      kind: 'prose' as const,
      title: 'Begin with prayer',
      summary: 'Ask the Author before you read.',
      body: 'Open the chapter prayerfully.',
    },
    {
      number: 2,
      kind: 'qa' as const,
      title: 'Ask who, what, when, where',
      summary: 'Find the 5 Ws.',
      items: [
        { tag: 'WHO', q: 'Who wrote this?', a: 'James, a servant of God.' },
        { q: 'When was it written?', a: 'Early — pre-AD 50.' },
      ],
    },
  ],
  interpretation: {
    intro: 'Reading the movements in order',
    movements: [
      {
        number: 1,
        range: '1:1-12',
        title: 'Trials produce maturity',
        body: 'When trials come, count it joy.',
      },
    ],
  },
  application: {
    intro: 'One question per movement.',
    questions: [{ range: '1:1-12', question: 'What trial are you facing today?' }],
  },
};

describe('StudyPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows loading state before the chapter resolves', () => {
    mockUseStudy.mockReturnValue({ data: undefined, isLoading: true });

    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);

    expect(screen.getByTestId('study-panel-loading')).toBeTruthy();
  });

  it('shows empty state when no study is available', async () => {
    mockUseStudy.mockReturnValue({ data: null, isLoading: false });

    renderWithTheme(<StudyPanel bookId={59} chapter={99} />);

    await waitFor(() => expect(screen.getByTestId('study-panel-empty')).toBeTruthy());
  });

  it('keeps a book with its chapter on one line and lets a longer title wrap', () => {
    const nbsp = '\u00A0';
    expect(keepChapterTogether('Matthew 8')).toBe(`Matthew${nbsp}8`);
    expect(keepChapterTogether('1 Corinthians 13')).toBe(`1${nbsp}Corinthians${nbsp}13`);
    expect(keepChapterTogether('Song of Solomon 2')).toBe(`Song of Solomon${nbsp}2`);
    expect(keepChapterTogether('Colossians 3:18–4:1 and Philemon')).toBe(
      `Colossians 3:18–4:1 and${nbsp}Philemon`
    );
    expect(keepChapterTogether('Jude')).toBe('Jude');
  });

  it('renders title + theme line and starts collapsed', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });

    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);

    await waitFor(() => expect(screen.getByTestId('study-panel-title')).toBeTruthy());

    expect(screen.getByTestId('study-panel-theme')).toBeTruthy();
    // Step 1 card exists (collapsed)
    expect(screen.getByTestId('study-panel-step-1')).toBeTruthy();
    // Body text from the prose step should NOT be visible while collapsed
    expect(screen.queryByText('Open the chapter prayerfully.')).toBeNull();
  });

  it('marks only the listed steps as chapter context', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });

    renderWithTheme(
      <StudyPanel
        bookId={59}
        chapter={1}
        chapterContext={{ steps: new Set([1]), label: 'Chapter context' }}
      />
    );

    await waitFor(() => expect(screen.getByTestId('study-panel-step-1-badge')).toBeTruthy());
    expect(screen.getByText('Chapter context')).toBeTruthy();
    expect(screen.queryByTestId('study-panel-step-2-badge')).toBeNull();
  });

  it('ramps in every top-level card, not just the first frame batch', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });

    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);

    // Cards mount CARDS_PER_FRAME at a time to keep a ~14-card chapter out of one commit (that burst was
    // ~23ms of RN <Text> work in a single 37ms frame). This fixture has six top-level cards — observation
    // intro, two steps, the interpretation intro, one movement, the application card — so the application
    // card sits at index 5 and CANNOT be in the first batch.
    //
    // Which makes it the assertion that matters: it fails if the ramp ever stalls after its first tick.
    // The byline reveal shipped exactly that bug in reverse — it ramped to `Infinity` and was never reset,
    // so every chapter after the first mounted everything at once again with no test to notice.
    await waitFor(() => expect(screen.getByTestId('study-panel-application')).toBeTruthy());
    expect(screen.getByTestId('study-panel-interpretation-intro')).toBeTruthy();
    expect(screen.getByTestId('study-panel-movement-1')).toBeTruthy();
  });

  it('Expand All reveals all card bodies; Collapse All hides them again', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });

    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);

    await waitFor(() => expect(screen.getByTestId('study-panel-toggle-all')).toBeTruthy());

    fireEvent.press(screen.getByTestId('study-panel-toggle-all'));
    // Movement body becomes visible
    expect(screen.getByText('When trials come, count it joy.')).toBeTruthy();
    // Application question visible
    expect(screen.getByText('What trial are you facing today?')).toBeTruthy();

    fireEvent.press(screen.getByTestId('study-panel-toggle-all'));
    // Body re-hidden
    expect(screen.queryByText('When trials come, count it joy.')).toBeNull();
  });

  it('toggling an individual step card overrides bulk state', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });

    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);

    await waitFor(() => expect(screen.getByTestId('study-panel-step-1-toggle')).toBeTruthy());

    fireEvent.press(screen.getByTestId('study-panel-step-1-toggle'));
    // Step 2 is still collapsed
    expect(screen.queryByText(/James, a servant of God\./)).toBeNull();
  });

  it('Copy button writes the serialized payload to the clipboard', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });

    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);

    await waitFor(() => expect(screen.getByTestId('study-panel-copy')).toBeTruthy());

    fireEvent.press(screen.getByTestId('study-panel-copy'));

    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledTimes(1));
    const payload = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0] as string;
    expect(payload).toContain('Inductive Study of James 1');
    expect(payload).toContain('Theme: Faith stands firm under trial.');
    expect(payload).toContain('OBSERVATION — 9 INDUCTIVE STEPS');
    expect(payload).toContain('INTERPRETATION');
    expect(payload).toContain('APPLICATION');
  });

  describe("with the phone's Text Size", () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    const stepHeading = async () => {
      mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });
      renderWithTheme(<StudyPanel bookId={59} chapter={1} />);
      return await screen.findByText('Begin with prayer');
    };

    it('lets a heading grow with a larger setting', async () => {
      jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1.35);
      expect((await stepHeading()).props.allowFontScaling).toBe(true);
    });

    it('keeps a heading at its own size with a smaller setting, so it is never below the text under it', async () => {
      jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(0.82);
      expect((await stepHeading()).props.allowFontScaling).toBe(false);
    });

    it('keeps the reading text at the reader size whatever the setting', async () => {
      jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1.35);
      mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });
      renderWithTheme(<StudyPanel bookId={59} chapter={1} />);
      expect((await screen.findByTestId('study-panel-theme')).props.allowFontScaling).toBe(false);
    });
  });

  it('grows with the reader font-size setting', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });
    const titleSize = async () => {
      await waitFor(() => expect(screen.getByTestId('study-panel-title')).toBeTruthy());
      return StyleSheet.flatten(screen.getByTestId('study-panel-title').props.style).fontSize;
    };

    mockFontSize = 18;
    const view = renderWithTheme(<StudyPanel bookId={59} chapter={1} />);
    const atDefault = await titleSize();
    view.unmount();

    mockFontSize = 27;
    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);
    expect(await titleSize()).toBe(atDefault * 1.5);
    mockFontSize = 18;
  });

  it('sets its prose at the reader font size, like By Line', async () => {
    mockUseStudy.mockReturnValue({ data: minimalStudy, isLoading: false });
    mockFontSize = 23;
    renderWithTheme(<StudyPanel bookId={59} chapter={1} />);
    await waitFor(() => expect(screen.getByTestId('study-panel-title')).toBeTruthy());
    fireEvent.press(screen.getByTestId('study-panel-step-1-toggle'));
    const prose = await screen.findByText('Open the chapter prayerfully.');
    expect(StyleSheet.flatten(prose.props.style).fontSize).toBe(23);
    mockFontSize = 18;
  });
});

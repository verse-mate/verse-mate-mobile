/**
 * One Gospel account of an event: the reference pill, then the scripture.
 *
 * The verses come down with the event — `passages[].verses` on
 * `GET /jesus/events/:slug` carries `verse_number` + `text`. The first port
 * recorded that this array was empty and built a metadata screen instead; it
 * is not empty, and rendering it is what makes an event read like a chapter
 * rather than like a database row.
 *
 * Every verse is TAPPABLE — by its number, exactly as in the reader (the
 * native renderer hit-tests the glyphs) — and opens Verse Insight, which is
 * where highlighting, notes, the lexicon and Verse Insight live — this block
 * deliberately does not reimplement any of that. Reported as "these verses
 * aren't clickable in Jesus feature": scripture that reads like the reader but
 * does nothing when touched is worse than scripture that plainly isn't the
 * reader, because the affordance is implied and then withheld.
 *
 * The text also honours the reader's own font-size preference rather than a
 * fixed size, which is the other half of the same report ("font size
 * changed") — a reader who has scaled scripture up gets it everywhere or the
 * setting is a lie.
 */
import { type AlignedToken, type LexEntry, lookupLemma } from '@versemate/lexicon';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LexiconPopover } from '@/components/bible/LexiconPopover';
import { WordDefinitionTooltip } from '@/components/bible/WordDefinitionTooltip';
import { Icon } from '@/components/ui/Icon';
import { bibleVersions } from '@/constants/bible-versions';
import { useOptionalBibleInteraction } from '@/contexts/BibleInteractionContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useFontSize } from '@/hooks/bible/use-font-size';
import { useLexiconUnderlines } from '@/hooks/bible/use-lexicon-underlines';
import { useNativeText } from '@/hooks/bible/use-native-text';
import { useWordChoices } from '@/hooks/bible/use-word-choices';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { isEnglishVersion, useChapterAlignment } from '@/hooks/use-chapter-alignment';
import { usePageMargin } from '@/hooks/use-page-margin';
import { verseNumberGapPaddingDp } from '@/lib/text/compile-paragraph';
import { ParagraphText } from '@/lib/text/ParagraphText';
import { groupIntoParagraphs } from '@/lib/text/paragraph-breaks';
import type { CompileTheme } from '@/lib/text/types';
import {
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  interaction,
  lineHeights,
  colors as palette,
  pillSpecs,
  spacing,
} from '@/theme/tokens';
import type { JesusEventPassage } from '@/types/jesus';

type Colors = ReturnType<typeof getColors>;

/**
 * The reader's lexicon underlines (ChapterReader's LEX_UNDERLINE_COLOR and
 * LEX_UNDERLINE_THEME_COLOR), kept value for value so a verse reads the same
 * here as in the reader. They are see-through tints of gold and the theme has
 * no token for them yet; when it gets one, both files should take it.
 */
const LEX_UNDERLINE_COLOR = palette.dark.lexiconUnderline;
const LEX_UNDERLINE_THEME_COLOR = palette.dark.lexiconUnderlineStrong;

export function JesusPassageBlock({
  passage,
  onOpen,
  onOpenVerse,
}: {
  passage: JesusEventPassage;
  onOpen: () => void;
  /** Open one verse in the reader. Falls back to the passage when absent. */
  onOpenVerse?: (verseNumber: number) => void;
}) {
  const { colors, mode } = useTheme();
  const { t } = useTranslation();
  const { fontSize } = useFontSize();
  const { useNativeText: nativeText } = useNativeText();
  const [width, setWidth] = useState(0);

  /**
   * Lexicon words — the reader's dotted underlines and their definition card.
   *
   * Same alignment source (`useChapterAlignment`, per book+chapter+version),
   * the same underline preference, the same popover and the same two-step
   * fill (light entry now, full card from `lookupLemma` after) as
   * ChapterReader. Without it a verse read here showed no definitions that
   * the same verse in the reader has.
   */
  const { bibleVersion } = useBibleVersion();
  const alignment = useChapterAlignment(passage.book_id, passage.chapter, bibleVersion);
  const { showUnderlines } = useLexiconUnderlines();
  const lemmaApiLang = isEnglishVersion(bibleVersion)
    ? undefined
    : bibleVersions.find((v) => v.key === bibleVersion)?.language;
  const [lexiconActive, setLexiconActive] = useState<{
    surface: string;
    entry: LexEntry;
    token: AlignedToken;
    isTheme: boolean;
  } | null>(null);
  // Every word without a lexicon entry opens the English dictionary, as in the reader.
  const [wordToDefine, setWordToDefine] = useState<{ word: string; verseNumber: number } | null>(
    null
  );
  const openLexicon = (args: {
    surface: string;
    token: AlignedToken;
    entry: LexEntry;
    isTheme: boolean;
  }) => {
    setLexiconActive(args);
    if (args.entry.notes || args.entry.semanticRange || args.entry.related) return;
    lookupLemma(args.token.lemma, passage.book_id)
      .then((full) => {
        if (!full) return;
        setLexiconActive((current) =>
          current && current.token.lemma === args.token.lemma
            ? { ...current, entry: full }
            : current
        );
      })
      .catch(() => {
        // The light entry is already showing; a failed upgrade keeps the gloss.
      });
  };
  /**
   * Verse Insight, opened IN PLACE.
   *
   * The first version routed to the reader instead, and the tester's words
   * were: "clicking on the verse definitions now send you to the book instead
   * of just the popup and staying in Jesus feature." Being thrown into Matthew
   * mid-event is a context switch nobody asked for — the popup IS the
   * interaction.
   *
   * The event screen wraps each passage in its OWN BibleInteractionProvider:
   * an event told by two Gospels is two different chapters, and highlights,
   * notes and insight are all per-chapter. Optional so the block still renders
   * unprovided, where it degrades to opening the reader.
   */
  const interaction = useOptionalBibleInteraction();
  const pageMargin = usePageMargin();
  const styles = useMemo(
    () => createStyles(colors, fontSize, pageMargin),
    [colors, fontSize, pageMargin]
  );
  const verses = passage.verses ?? [];

  /**
   * Paragraphs and verse numbers exactly as the reader draws them.
   *
   * This used to be one flowing <Text> per account with its own number style
   * (0.7x, on the baseline, no breaks), which the tester noticed next to the
   * reader: "the verse #s in Jesus aren't in the same place as the main
   * bible". Now it is the reader's own pieces: the same paragraph breaks
   * (`groupIntoParagraphs`), the same native renderer (`ParagraphText`) with
   * the same raised 0.85x gold numbers and the same line height.
   */
  const paragraphs = useMemo(
    () => groupIntoParagraphs(verses.map((v) => ({ verseNumber: v.verse_number, text: v.text }))),
    [verses]
  );
  const textTheme = useMemo<CompileTheme>(
    () => ({
      mode,
      lexUnderlineColor: LEX_UNDERLINE_COLOR,
      lexUnderlineThemeColor: LEX_UNDERLINE_THEME_COLOR,
      lexUnderlineThickness: 1,
      lexUnderlineStyle: 'dotted',
      redLetterColor: colors.redLetter,
      selectionColor: colors.selection,
      verseNumberColor: colors.goldText,
      baseFontSize: fontSize,
    }),
    [mode, colors.redLetter, colors.selection, colors.goldText, fontSize]
  );
  const wordChoices = useWordChoices({
    openLexicon,
    openWord: setWordToDefine,
    closeLexicon: () => setLexiconActive(null),
    closeWord: () => setWordToDefine(null),
  });
  const defineLabel = useMemo(
    () => ({ define: t('chapter_reader.selection_define', 'Define') }),
    [t]
  );
  const openVerse = (verseNumber: number) => {
    if (interaction) {
      const verse = verses.find((v) => v.verse_number === verseNumber);
      interaction.openVerseTooltip(verseNumber, null, verse?.text, 'verse_number');
      return;
    }
    (onOpenVerse ?? (() => onOpen()))(verseNumber);
  };

  return (
    <View style={styles.section} testID={`jesus-passage-${passage.display}`}>
      <Pressable
        onPress={onOpen}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
        testID={`jesus-passage-reference-${passage.display}`}
        accessibilityRole="button"
        accessibilityLabel={passage.display}
        hitSlop={10}
      >
        <Icon name="book-outline" size={iconSizes.caption} color={colors.textSecondary} />
        <Text style={styles.pillText} numberOfLines={1}>
          {passage.display}
        </Text>
      </Pressable>

      {verses.length > 0 ? (
        nativeText ? (
          <View
            style={styles.scriptureBlock}
            onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
            testID={`jesus-scripture-${passage.display}`}
          >
            {width > 0
              ? paragraphs.map((group, index) => (
                  <View key={group[0].verseNumber}>
                    <ParagraphText
                      alignment={alignment}
                      onLexiconWordPress={openLexicon}
                      onVerseTap={openVerse}
                      onWordPress={setWordToDefine}
                      onDefineSelection={wordChoices.start}
                      // Define only: these passages span other chapters, and highlights are kept
                      // per chapter in the reader.
                      selectionLabels={defineLabel}
                      showLexUnderlines={showUnderlines}
                      style={styles.paragraph}
                      theme={textTheme}
                      verses={group}
                      width={width}
                      testID={`jesus-paragraph-${passage.book_id}-${passage.chapter}-${group[0].verseNumber}`}
                    />
                    {index < paragraphs.length - 1 && <View style={styles.paragraphGap} />}
                  </View>
                ))
              : null}
          </View>
        ) : (
          <View style={styles.scriptureBlock} testID={`jesus-scripture-${passage.display}`}>
            {paragraphs.map((group, index) => (
              <Text
                key={group[0].verseNumber}
                style={[styles.paragraph, index < paragraphs.length - 1 && styles.paragraphGapText]}
                testID={`jesus-paragraph-${passage.book_id}-${passage.chapter}-${group[0].verseNumber}`}
              >
                {group.map((verse) => (
                  /*
                    Fallback renderer (web, or native text switched off). The
                    whole verse is the tap target here: RN <Text onPress> on the
                    number alone looked pressable and did nothing on device.
                  */
                  <Text
                    key={verse.verseNumber}
                    onPress={() => openVerse(verse.verseNumber)}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      'jesus.event.openVerse',
                      'Open Verse Insight for verse {{number}}',
                      { number: verse.verseNumber }
                    )}
                    testID={`jesus-verse-${passage.book_id}-${passage.chapter}-${verse.verseNumber}`}
                    suppressHighlighting
                  >
                    <Text style={styles.verseNumber}>{verse.verseNumber} </Text>
                    {verse.text}{' '}
                  </Text>
                ))}
              </Text>
            ))}
          </View>
        )
      ) : (
        <Text style={styles.placeholder}>
          {t('jesus.event.openInReader', 'Open in the reader to view this passage.')}
        </Text>
      )}
      {lexiconActive && (
        <LexiconPopover
          visible={true}
          onClose={() => {
            setLexiconActive(null);
            wordChoices.closedSheet('lexicon');
          }}
          surface={lexiconActive.surface}
          entry={lexiconActive.entry}
          token={lexiconActive.token}
          bookId={passage.book_id}
          isTheme={lexiconActive.isTheme}
          apiLang={lemmaApiLang}
          {...wordChoices.sheetProps}
        />
      )}
      {wordToDefine && (
        <WordDefinitionTooltip
          visible={true}
          word={wordToDefine.word}
          bookName={passage.book_name}
          chapterNumber={passage.chapter}
          verseNumber={wordToDefine.verseNumber}
          onClose={() => {
            setWordToDefine(null);
            wordChoices.closedSheet('word');
          }}
          {...wordChoices.sheetProps}
        />
      )}
    </View>
  );
}

function createStyles(colors: Colors, fontSize: number, pageMargin: number) {
  return StyleSheet.create({
    section: { paddingHorizontal: pageMargin, paddingTop: spacing.lg },
    // The reference tag (quiet look), on its own line above the scripture.
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      alignSelf: 'flex-start',
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
    },
    pressed: { opacity: interaction.pressedOpacity },
    pillText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      color: colors.textSecondary,
    },
    scriptureBlock: { marginTop: spacing.sm },
    // ChapterReader `verseTextParagraph`, minus its marginBottom (the gap is
    // drawn between paragraphs instead, as the reader does).
    paragraph: {
      fontSize,
      fontWeight: fontWeights.regular,
      lineHeight: fontSize * lineHeights.scripture,
      color: colors.textBody,
    },
    paragraphGap: { height: spacing.md },
    paragraphGapText: { marginBottom: spacing.md },
    // Fallback path only — the reader's `verseNumberSuperscript`.
    verseNumber: {
      fontSize: fontSize * 0.85,
      fontWeight: fontWeights.semibold,
      color: colors.goldText,
      paddingHorizontal: verseNumberGapPaddingDp(1, fontSize),
    },
    placeholder: {
      marginTop: spacing.sm,
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
    },
  });
}

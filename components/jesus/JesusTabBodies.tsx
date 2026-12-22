/**
 * The Insight bodies for a Jesus event — the same four tabs the Bible side
 * uses, filled from the event graph.
 *
 * Deliberately the same four, so the pill group means the same thing wherever
 * the reader is. Compare stands where Visuals does on a chapter, because "which
 * Gospels tell this, and what does each add" is the question an event raises
 * that a chapter does not.
 *
 * Only Summary and Compare have a generated source of their own. By-Line and
 * Study are assembled from what this event already carries — its facets, in
 * passage order — rather than from a second request.
 */

import type { InductiveStudy } from '@versemate/studies';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { ByLineSection, useByLineExpansion } from '@/components/bible/ByLineSections';
import { createInsightMarkdownStyles } from '@/components/bible/insightMarkdownStyles';
import { StudyPanel } from '@/components/bible/StudyPanel';
import {
  JesusPill,
  JesusPlaceholder,
  PassageTag,
  queryPhase,
  uniqueGospels,
} from '@/components/jesus/JesusParts';
import { ReadingHeader } from '@/components/ui/ReadingHeader';
import { useTheme } from '@/contexts/ThemeContext';
import { useFontSize } from '@/hooks/bible/use-font-size';
import { useJesusCompare } from '@/hooks/jesus';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { usePageMargin } from '@/hooks/use-page-margin';
import { usePreferredLanguage } from '@/hooks/use-preferred-language';
import { covers } from '@/lib/jesus/byline-scope';
import { type AccountStudy, mergeAccountStudies } from '@/lib/jesus/study-merge';
import {
  type EventVerseSpan,
  eventVerseSpan,
  narrowStudyToEvent,
  spanRangeLabel,
} from '@/lib/jesus/study-scope';
import { Markdown } from '@/lib/markdown/Markdown';
import { useBibleByLine, useStudies, useStudy } from '@/src/api';
import {
  fontSizes,
  fontWeights,
  type getColors,
  lineHeights,
  pillSpecs,
  radii,
  readingSpecs,
  spacing,
} from '@/theme/tokens';
import type { JesusEventDetail, JesusEventPassage, JesusReveal } from '@/types/jesus';
import { parseByLineSections } from '@/utils/bible/parseByLineExplanation';

type Colors = ReturnType<typeof getColors>;

/**
 * Text on the Jesus tabs is sized and coloured EXACTLY as the reader's Insight.
 *
 * It used to carry its own scale — prose at 16, By-Line at 14 in grey, labels
 * at 12 — all fixed, so the tabs read smaller than the chapter Insight beside
 * them and ignored the reader's font-size setting. Andy, on build 116: "some of
 * the font gets small on Jesus tabs" and "some of the colors aren't consistent
 * w the other pages — like line by line … make all Jesus same as others".
 *
 * So commentary renders through the reader's own markdown styles, and every
 * other piece of text scales by the same ratio the reader applies (the setting
 * over its 18pt default), which makes 1.0 at the default.
 */
function useTabStyles() {
  const { colors } = useTheme();
  const { fontSize } = useFontSize();
  const pageMargin = usePageMargin();
  return useMemo(
    () => ({
      styles: createStyles(colors, fontSize / fontSizes.bodyLarge, pageMargin),
      md: createInsightMarkdownStyles(colors, fontSize),
    }),
    [colors, fontSize, pageMargin]
  );
}

export const JESUS_TABS = [
  { id: 'summary', label: 'Summary' },
  { id: 'byline', label: 'By Line' },
  { id: 'study', label: 'Study' },
  { id: 'compare', label: 'Compare' },
] as const;

export type JesusTab = (typeof JESUS_TABS)[number]['id'];

export function JesusTabBodies({ tab, detail }: { tab: JesusTab; detail: JesusEventDetail }) {
  if (tab === 'summary') return <SummaryBody detail={detail} />;
  if (tab === 'byline') return <BylineBody detail={detail} />;
  if (tab === 'study') return <StudyBody detail={detail} />;
  return <CompareBody detail={detail} />;
}

// ─── Summary ─────────────────────────────────────────────────────────────────

function SummaryBody({ detail }: { detail: JesusEventDetail }) {
  const { t } = useTranslation();
  const { styles, md } = useTabStyles();
  const { event, reveals, reactions } = detail;

  const where = [event.location, (event.people ?? []).map((p) => p.person).join(', ')]
    .filter(Boolean)
    .join(' · ');

  const groups: { key: keyof typeof reveals; label: string; fallback: string }[] = [
    {
      key: 'says_about_himself',
      label: 'jesus.event.saysAboutHimself',
      fallback: 'What He says about Himself',
    },
    { key: 'demonstrates', label: 'jesus.event.demonstrates', fallback: 'What He demonstrates' },
    { key: 'others_say', label: 'jesus.event.othersSay', fallback: 'What others say' },
    { key: 'narrator_says', label: 'jesus.event.narratorSays', fallback: 'What the narrator says' },
  ];
  const hasReveals = groups.some((g) => reveals?.[g.key]?.length);

  return (
    <View style={styles.body} testID="jesus-summary-body">
      <ReadingHeader
        title={t('jesus.event.summaryOf', 'Summary of {{title}}', { title: event.title })}
        subtitle={where || undefined}
        subtitleTestID="jesus-event-where"
      />

      {detail.explanation?.overview || event.summary ? (
        <View style={styles.prose}>
          <Markdown style={md}>{detail.explanation?.overview ?? event.summary ?? ''}</Markdown>
        </View>
      ) : null}

      {hasReveals ? (
        <>
          <Text style={styles.sectionLabel}>{t('jesus.event.reveals', 'What this reveals')}</Text>
          <View testID="jesus-event-reveals">
            {groups.map((group) => {
              const items = (reveals?.[group.key] ?? []) as JesusReveal[];
              if (!items.length) return null;
              return (
                <View key={group.key} style={styles.group}>
                  <Text style={styles.groupLabel}>{t(group.label, group.fallback)}</Text>
                  {items.map((item) => (
                    <View key={`${group.key}-${item.content}`} style={styles.revealRow}>
                      <Text style={styles.revealText}>{item.content}</Text>
                      {item.source_ref ? (
                        <Text style={styles.reference}>{item.source_ref}</Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      {reactions?.length ? (
        <>
          <Text style={styles.sectionLabel}>
            {t('jesus.event.reactions', 'How people reacted')}
          </Text>
          {reactions.map((reaction) => (
            <View key={`${reaction.who}-${reaction.what}`} style={styles.revealRow}>
              <Text style={styles.revealWho}>{reaction.who}</Text>
              <Text style={styles.revealText}>{reaction.what}</Text>
              {reaction.source_ref ? (
                <Text style={styles.reference}>{reaction.source_ref}</Text>
              ) : null}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

// ─── By-Line ─────────────────────────────────────────────────────────────────

/**
 * Every facet this event carries, in passage order — the closest thing to the
 * chapter reader's line-by-line pass that an event has without a second
 * request. Words and actions are interleaved rather than split into two tabs,
 * because the point of a by-line reading is the order it happened in.
 */
/**
 * One account's line-by-line rows.
 *
 * Its own component because each account is a different chapter and therefore
 * a different fetch — hooks cannot run in a loop over passages.
 *
 * Rows OPEN by default and fold on tap, with Expand All / Collapse All on the
 * tab — the same ByLineSections the reader's own By Line uses, matching web.
 * The very first version here made every verse a closed accordion row, so the
 * tab opened as a bare list of references and reading it cost one tap per
 * verse; a commentary meant to be read straight through must not arrive folded
 * up. Folding is the reader's choice.
 */
function BylineAccount({
  passage,
  labelled,
  first,
  expansion,
}: {
  passage: JesusEventPassage;
  labelled: boolean;
  /** The tab's first account: the header above it already sets the gap */
  first: boolean;
  expansion: ReturnType<typeof useByLineExpansion>;
}) {
  const { t } = useTranslation();
  const { styles, md } = useTabStyles();

  // The reader's own call (ChapterPage's useBibleByLine): same language, same
  // version, so this shares its cache and is not English for everyone.
  const language = usePreferredLanguage();
  const { bibleVersion } = useBibleVersion();
  const query = useBibleByLine(passage.book_id, passage.chapter, bibleVersion, { language });
  const data = query.data as { content?: string } | undefined;

  const rows = useMemo(() => {
    const content = data?.content;
    if (!content) return [];
    return parseByLineSections(content, passage.chapter)
      .filter((section) => section.verseNumber > 0 && covers(passage, section.verseNumber))
      .map((section) => ({
        verse: section.verseNumber,
        markdown: section.markdown,
      }));
  }, [data?.content, passage]);

  return (
    <View testID={`jesus-byline-account-${passage.display}`}>
      {/* One account needs no heading — the tab title already names it. Two or
          more and the reader has to be told which telling is which. */}
      {labelled ? (
        <Text style={[styles.sectionLabel, first ? styles.sectionLabelFirst : null]}>
          {passage.display}
        </Text>
      ) : null}

      {query.isPending ? (
        <Text style={styles.bylineNote}>{t('common.loading', 'Loading…')}</Text>
      ) : rows.length === 0 ? (
        // Named, not omitted: an account that vanishes reads as "this verse has
        // no explanation", which is a different claim from "it is not written
        // yet".
        <Text style={styles.bylineNote} testID={`jesus-byline-empty-${passage.display}`}>
          {t(
            'jesus.event.noBylineForAccount',
            'The line-by-line reading of {{account}} hasn’t been generated yet.',
            { account: passage.display }
          )}
        </Text>
      ) : (
        // `row.markdown` already opens with the reference as its own heading —
        // the same subtree the reader renders — so nothing is printed above it.
        rows.map((row, index) => {
          const id = `${passage.book_id}-${passage.chapter}-${row.verse}`;
          return (
            <ByLineSection
              key={row.verse}
              markdown={row.markdown}
              open={expansion.isOpen(id)}
              onToggle={() => expansion.toggle(id)}
              markdownStyles={md}
              // The first row follows the header or its account label, which set the gap above it
              first={index === 0}
              testID={`jesus-byline-row-${id}`}
            />
          );
        })
      )}
    </View>
  );
}

/**
 * The By-Line tab: the chapter's line-by-line commentary, scoped to this
 * event's verses, one section per Gospel account.
 *
 * Was a list of the event's facet cards — which is the Summary tab's material
 * in a different shape, and is why the tester said "By-Line doesn't have the
 * lines". Web builds this from the same by-line commentary the reader's own
 * By-Line tab shows; so does this now, through the same parser.
 */
function BylineBody({ detail }: { detail: JesusEventDetail }) {
  const { t } = useTranslation();
  const { styles } = useTabStyles();

  const passages = detail.passages ?? [];
  // One fold state for the whole tab, so Expand All / Collapse All covers every account.
  const expansion = useByLineExpansion(detail.event.slug);

  if (passages.length === 0) {
    return (
      <JesusPlaceholder
        message={t('jesus.event.noByline', 'No line-by-line reading for this event yet.')}
        testID="jesus-byline-empty"
      />
    );
  }

  return (
    <View style={styles.body} testID="jesus-byline-body">
      <ReadingHeader
        title={t('jesus.event.bylineOf', 'Line-by-Line Analysis of {{title}}', {
          title: detail.event.title,
        })}
        action={{
          label: expansion.allOpen
            ? t('chapter_reader.collapse_all', 'Collapse All')
            : t('chapter_reader.expand_all', 'Expand All'),
          onPress: () => expansion.setAll(!expansion.allOpen),
          testID: 'jesus-byline-toggle-all',
        }}
      />
      {passages.map((passage, index) => (
        <BylineAccount
          key={passage.display}
          passage={passage}
          labelled={passages.length > 1}
          first={index === 0}
          expansion={expansion}
        />
      ))}
    </View>
  );
}

// ─── Study ───────────────────────────────────────────────────────────────────

/**
 * The event as something to work through: the questions He asks in it, then
 * the chapter's nine-step inductive study narrowed to the event's verses.
 */
function StudyBody({ detail }: { detail: JesusEventDetail }) {
  const { t } = useTranslation();
  const { styles } = useTabStyles();
  const { event } = detail;

  /*
   * One study per Gospel account, picked with a chip row.
   *
   * Reported as "the study material only reflecting 1 of the several gospels
   * that cite this story": the temptation is Matthew 4:1-11, Mark 1:12-13 and
   * Luke 4:1-13, but this tab only ever narrowed the PRIMARY passage's chapter
   * study, so it was a study of Matthew 4 alone — while the scripture above
   * and the By-Line tab both carry every account. Each account is its own
   * chapter and its own study, so each is narrowed to its own verses.
   *
   * A picker rather than stacking them: each is a full nine-step study, and
   * three of them end to end would bury the second and third accounts.
   *
   * "All accounts" comes first and is the default when there is more than one:
   * "Cleansing of the temple study also only shows Matthew detail" — the
   * picker still read the event through one Gospel at a time. AllAccountsStudy
   * lays every account's narrowed study side by side, step by step.
   */
  const passages = detail.passages ?? [];
  const primaryIndex = Math.max(
    0,
    passages.findIndex((p) => p.is_primary)
  );
  const [selected, setSelected] = useState<number | 'all' | null>(null);
  const showAll = passages.length > 1 && (selected === null || selected === 'all');
  const activeIndex =
    typeof selected === 'number' && selected < passages.length ? selected : primaryIndex;
  const active = passages[activeIndex] ?? null;
  // Primary first: the merged study takes its chapter-context steps from it.
  const ordered = useMemo(
    () =>
      passages.length > 0
        ? [passages[primaryIndex], ...passages.filter((_, i) => i !== primaryIndex)]
        : [],
    [passages, primaryIndex]
  );

  /*
   * No Where / When / Period / Accounts / People table.
   *
   * "On Jesus study - let's remove this top part and make consistent w other
   * study pages" — the tester circled exactly those four rows. They restated
   * what the Summary tab already says and gave the Study tab a header no other
   * study page has, which is what made it look like a different kind of page.
   *
   * Web goes further and nests the event's own material (His words, His acts,
   * the reactions, what it reveals) INSIDE the nine-step spine rather than
   * above it — see web's lib/jesusStudyEmbed. That needs per-step slots this
   * app's StudyPanel does not expose yet, so the questions still sit above the
   * spine here rather than inside step 4.
   */

  const questions = (detail.words ?? []).filter((f) => f.type_slug === 'questions');

  return (
    <View style={styles.body} testID="jesus-study-body">
      {/* No title of its own: the study below opens with the shared header ("Inductive Study of …"),
          and a second title above it made this the only tab with two. */}
      {questions.length > 0 ? (
        <>
          <Text style={[styles.sectionLabel, styles.sectionLabelFirst]}>
            {t('jesus.study.questions', 'Questions He asks here')}
          </Text>
          {questions.map((question) => (
            <View key={question.slug} style={styles.facetCard}>
              <Text style={styles.facetQuote}>
                {t('jesus.event.quoted', '“{{text}}”', { text: question.text ?? question.title })}
              </Text>
              {question.reference ? (
                <Text style={styles.reference}>{question.reference}</Text>
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      {passages.length > 1 ? (
        <>
          <Text
            style={[styles.sectionLabel, questions.length > 0 ? null : styles.sectionLabelFirst]}
          >
            {t('jesus.study.accountPicker', 'Study each account')}
          </Text>
          <View style={styles.accountPicker} testID="jesus-study-accounts">
            <JesusPill
              label={t('jesus.study.allAccounts', 'All accounts')}
              active={showAll}
              onPress={() => setSelected('all')}
              testID="jesus-study-account-all"
            />
            {passages.map((passage, index) => (
              <JesusPill
                key={`${passage.display}-${index}`}
                label={passage.display}
                active={!showAll && index === activeIndex}
                onPress={() => setSelected(index)}
                testID={`jesus-study-account-${passage.display}`}
              />
            ))}
          </View>
        </>
      ) : null}

      {showAll ? (
        isEventStudy(detail.study) ? (
          <GeneratedEventStudy study={detail.study} passages={ordered} />
        ) : (
          <AllAccountsStudy passages={ordered} title={event.title} />
        )
      ) : active ? (
        <StudyAccount key={`${active.display}-${activeIndex}`} passage={active} />
      ) : null}
    </View>
  );
}

/**
 * Is this the backend's generated study, in a shape StudyPanel can render?
 * Checked rather than trusted: a malformed row falls back to the merge
 * instead of rendering an empty or crashing panel.
 */
function isEventStudy(value: unknown): value is InductiveStudy {
  if (!value || typeof value !== 'object') return false;
  const study = value as Partial<InductiveStudy>;
  return (
    Array.isArray(study.steps) &&
    study.steps.length > 0 &&
    Array.isArray(study.interpretation?.movements) &&
    Array.isArray(study.application?.questions)
  );
}

/**
 * The generated study of the event across its accounts — read together by the
 * backend rather than laid side by side here, so it can say how the accounts
 * relate. Preferred over the merge whenever the event carries one.
 */
function GeneratedEventStudy({
  study,
  passages,
}: {
  study: InductiveStudy;
  passages: JesusEventPassage[];
}) {
  const { t } = useTranslation();
  const { styles } = useTabStyles();
  const first = passages[0];
  return (
    <StudyPanel
      bookId={first?.book_id ?? 0}
      chapter={first?.chapter ?? 0}
      study={study}
      testID="jesus-study-panel"
      embedded
      header={
        <Text style={styles.studyScope} testID="jesus-study-scope">
          {t('jesus.study.acrossAccounts', 'Across {{accounts}}', {
            accounts: passages.map((p) => p.display).join(' · '),
          })}
        </Text>
      }
    />
  );
}

/**
 * Every account's study at once, merged step by step (lib/jesus/study-merge).
 *
 * Each account is narrowed to its own verses exactly as StudyAccount narrows
 * it; an account whose chapter has no study is left out and named, rather
 * than holding the others back.
 */
function AllAccountsStudy({ passages, title }: { passages: JesusEventPassage[]; title: string }) {
  const { t } = useTranslation();
  const { styles } = useTabStyles();
  const language = usePreferredLanguage();

  const spans = useMemo(
    () =>
      passages
        .map((passage) => ({ passage, span: eventVerseSpan(passage) }))
        .filter((x): x is { passage: JesusEventPassage; span: EventVerseSpan } => Boolean(x.span)),
    [passages]
  );
  const { pending, data: studies } = useStudies(
    spans.map(({ span }) => ({ bookId: span.bookId, chapter: span.chapter })),
    language
  );

  const merged = useMemo(() => {
    if (pending) return null;
    const accounts: AccountStudy[] = [];
    const missing: string[] = [];
    spans.forEach(({ passage, span }, i) => {
      const study = studies[i];
      if (!study) {
        missing.push(passage.display);
        return;
      }
      accounts.push({
        bookName: passage.book_name,
        display: passage.display,
        narrowed: narrowStudyToEvent(study, span),
      });
    });
    return { result: mergeAccountStudies(accounts, title), missing };
  }, [pending, spans, studies, title]);

  if (pending) return <JesusPlaceholder loading testID="jesus-study-loading" />;
  if (!merged?.result) {
    return (
      <Text style={styles.bylineNote} testID="jesus-study-empty-all">
        {t('jesus.study.noStudyForAccount', 'The study of {{account}} hasn’t been generated yet.', {
          account: passages.map((p) => p.display).join(' · '),
        })}
      </Text>
    );
  }
  const { result, missing } = merged;
  const first = spans[0].span;

  return (
    <StudyPanel
      bookId={first.bookId}
      chapter={first.chapter}
      study={result.study}
      testID="jesus-study-panel"
      embedded
      chapterContext={{
        steps: result.chapterScopedSteps,
        label: t('jesus.study.chapterContext', 'Chapter context'),
      }}
      header={
        <View>
          <Text style={styles.studyScope} testID="jesus-study-scope">
            {t('jesus.study.acrossAccounts', 'Across {{accounts}}', {
              accounts: result.accounts.join(' · '),
            })}
          </Text>
          {missing.length > 0 ? (
            <Text style={styles.studyScope} testID="jesus-study-missing">
              {t(
                'jesus.study.noStudyForAccount',
                'The study of {{account}} hasn’t been generated yet.',
                { account: missing.join(' · ') }
              )}
            </Text>
          ) : null}
        </View>
      }
    />
  );
}

/**
 * One account's chapter study, narrowed to that account's verses.
 *
 * Its own component for the same reason BylineAccount is: each account is a
 * different chapter and so a different fetch, and hooks cannot run in a loop.
 */
function StudyAccount({ passage }: { passage: JesusEventPassage }) {
  const { t } = useTranslation();
  const { styles } = useTabStyles();

  /*
   * There is no event-scoped study content and there does not need to be —
   * the study tags almost everything with a verse reference, and an event
   * knows the verses it covers, so keeping only what touches them turns the
   * Luke 2 study into a study of Luke 2:41-52. Same helper web uses.
   */
  const span = useMemo(() => eventVerseSpan(passage), [passage]);
  // In the reader's language, as StudyPanel asks for it.
  const language = usePreferredLanguage();
  const query = useStudy(span?.bookId ?? 0, span?.chapter ?? 0, language);
  const chapterStudy = query.data;
  const narrowed = useMemo(() => {
    if (!chapterStudy || !span) return null;
    const result = narrowStudyToEvent(chapterStudy, span);
    if (!result.narrowed) return result;
    /*
     * The narrowed study keeps the CHAPTER's header: "Inductive Study of
     * Luke 2" over Luke 2's theme line, which is 2:11 ("Today in the city of
     * David…"). Under "The boy in the temple" that read as wrong content, a
     * verse thirty verses before the event. Web titles this study with the
     * passage ("Inductive Study of Luke 2:41-52") and shows no chapter theme,
     * so do the same here.
     */
    return {
      ...result,
      study: { ...result.study, title: span.display, themeOneLine: '' },
    };
  }, [chapterStudy, span]);

  if (!span) return null;
  if (!narrowed) {
    if (query.isPending) return <JesusPlaceholder loading testID="jesus-study-loading" />;
    // Named, not omitted — the same reasoning as an empty By-Line account.
    return (
      <Text style={styles.bylineNote} testID={`jesus-study-empty-${passage.display}`}>
        {t('jesus.study.noStudyForAccount', 'The study of {{account}} hasn’t been generated yet.', {
          account: passage.display,
        })}
      </Text>
    );
  }

  /*
   * Rendered through the app's OWN StudyPanel rather than a Jesus-specific
   * copy, so the nine-step spine, the card chrome and the frame-ramp
   * behaviour are the same ones the reader's Study tab uses.
   */
  return (
    <StudyPanel
      bookId={span.bookId}
      chapter={span.chapter}
      study={narrowed.study}
      testID="jesus-study-panel"
      embedded
      chapterContext={
        narrowed.narrowed
          ? {
              steps: narrowed.chapterScopedSteps,
              label: t('jesus.study.chapterContext', 'Chapter context'),
            }
          : undefined
      }
      header={
        <Text style={styles.studyScope} testID="jesus-study-scope">
          {narrowed.narrowed
            ? t('jesus.study.scopedTo', 'Scoped to {{range}} of this chapter’s study', {
                range: spanRangeLabel(span),
              })
            : t('jesus.study.wholeChapter', 'This chapter’s study')}
        </Text>
      }
    />
  );
}

// ─── Compare ─────────────────────────────────────────────────────────────────

function CompareBody({ detail }: { detail: JesusEventDetail }) {
  const { t } = useTranslation();
  const { styles, md } = useTabStyles();
  const compare = useJesusCompare(detail.event.slug, true);
  const phase = queryPhase(compare);

  if (phase === 'offline') {
    return (
      <JesusPlaceholder
        message={t('jesus.offline.message', "You're offline — this needs a connection.")}
        testID="jesus-compare-offline"
      />
    );
  }
  if (phase === 'loading') return <JesusPlaceholder loading testID="jesus-compare-loading" />;
  if (!compare.data?.accounts?.length) {
    return (
      <JesusPlaceholder
        message={t('jesus.event.noCompare', 'No comparison available.')}
        testID="jesus-compare-empty"
      />
    );
  }

  return (
    <View style={styles.body} testID="jesus-compare-body">
      <ReadingHeader
        title={t('jesus.event.compareOf', 'Compare: {{title}}', { title: detail.event.title })}
      />

      {/* Rendered like Summary's overview. It used to be a bare <Text> under
          `prose` — a margin-only container style — so it got React Native's
          default black text: invisible in dark mode. */}
      {compare.data.note ? (
        <View style={styles.prose} testID="jesus-compare-note">
          <Markdown style={md}>{compare.data.note}</Markdown>
        </View>
      ) : null}

      {compare.data.shared_by?.length ? (
        <>
          <Text style={styles.sectionLabel}>{t('jesus.compare.sharedBy', 'Told by')}</Text>
          <Text style={styles.reference}>{uniqueGospels(compare.data.shared_by).join(' · ')}</Text>
        </>
      ) : null}

      {compare.data.accounts.map((account) => (
        <View key={account.gospel} style={styles.accountCard}>
          <Text style={styles.accountName}>{account.gospel}</Text>
          {!account.records_it ? (
            <Text style={styles.accountNone}>
              {t('jesus.event.notRecorded', 'Does not record it')}
            </Text>
          ) : (
            // What each Gospel ADDS is carried per passage, not per account —
            // one Gospel can tell an event across two passages and emphasise
            // something different in each.
            (account.passages ?? []).map((passage) => (
              <View key={passage.display} style={styles.accountPassage}>
                <View style={styles.accountTag}>
                  <PassageTag label={passage.display} onBox />
                </View>
                {passage.emphasis ? (
                  <Text style={styles.accountEmphasis}>{passage.emphasis}</Text>
                ) : null}
                {passage.unique_to_account ? (
                  <Text style={styles.accountAdds}>
                    {t('jesus.event.adds', 'Only here: {{adds}}', {
                      adds: passage.unique_to_account,
                    })}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      ))}
    </View>
  );
}

/** Minimal markdown skin for a by-line row — body text, nothing structural. */

function createStyles(colors: Colors, scale: number, pageMargin: number) {
  const size = (base: number) => Math.round(base * scale);
  return StyleSheet.create({
    // Under the tab band: the band keeps part of the gap, this adds the rest
    body: {
      paddingHorizontal: pageMargin,
      paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
    },
    // Holds a <Markdown> using the reader's styles. The header above it sets the gap.
    prose: {},
    // A section of the page: the 20 heading, following the reader's font size like the text under it
    sectionLabel: {
      fontSize: size(fontSizes.heading2),
      fontWeight: fontWeights.semibold,
      lineHeight: size(fontSizes.heading2 * lineHeights.readingHeading),
      color: colors.textHeading,
      marginTop: readingSpecs.sectionGap,
      marginBottom: readingSpecs.headingGap,
    },
    // The first thing under the header or the tabs, which already set the gap above it
    sectionLabelFirst: { marginTop: 0 },
    group: { marginBottom: spacing.lg },
    // A group inside a section: the reading pages' sub-heading
    groupLabel: {
      fontSize: size(fontSizes.bodyLarge),
      fontWeight: fontWeights.semibold,
      lineHeight: size(fontSizes.bodyLarge * lineHeights.readingHeading),
      color: colors.textHeading,
      marginBottom: readingSpecs.headingGap,
    },
    revealRow: { marginBottom: spacing.sm },
    revealWho: { fontSize: size(fontSizes.bodySmall), color: colors.textSecondary },
    revealText: {
      fontSize: size(fontSizes.bodyLarge),
      lineHeight: size(fontSizes.bodyLarge) * lineHeights.reading,
      color: colors.textBody,
    },
    reference: { fontSize: size(fontSizes.caption), color: colors.textTertiary, marginTop: 2 },
    facetCard: {
      marginTop: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
    },
    facetTitle: {
      fontSize: size(fontSizes.bodySmall),
      fontWeight: fontWeights.semibold,
      color: colors.textHeading,
    },
    facetQuote: {
      fontSize: size(fontSizes.bodyLarge),
      lineHeight: size(fontSizes.bodyLarge) * lineHeights.reading,
      color: colors.textBody,
      marginTop: 2,
    },
    bylineNote: {
      fontSize: size(fontSizes.bodySmall),
      color: colors.textTertiary,
      fontStyle: 'italic',
      paddingVertical: spacing.sm,
    },
    accountPicker: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginBottom: readingSpecs.headerGap,
    },
    // Sits in the shared header, between the title and its subtitle
    studyScope: {
      fontSize: size(fontSizes.caption),
      color: colors.textTertiary,
      marginTop: readingSpecs.metaGap,
    },
    accountCard: {
      marginTop: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
    },
    // Text inside a box is reading size, like the question boxes and the Study tab's boxes
    accountName: {
      fontSize: size(fontSizes.bodyLarge),
      fontWeight: fontWeights.semibold,
      lineHeight: size(fontSizes.bodyLarge * lineHeights.readingHeading),
      color: colors.textHeading,
    },
    accountNone: {
      fontSize: size(fontSizes.bodySmall),
      color: colors.textTertiary,
      marginTop: readingSpecs.metaGap,
    },
    accountPassage: { marginTop: spacing.sm },
    // The tag sits on its own line above the text it labels
    accountTag: { marginBottom: pillSpecs.tag.titleGap },
    accountAdds: {
      fontSize: size(fontSizes.bodyLarge),
      lineHeight: size(fontSizes.bodyLarge) * lineHeights.reading,
      color: colors.textSecondary,
      marginTop: spacing.sm,
    },
    accountEmphasis: {
      fontSize: size(fontSizes.bodyLarge),
      lineHeight: size(fontSizes.bodyLarge) * lineHeights.reading,
      color: colors.textBody,
    },
  });
}

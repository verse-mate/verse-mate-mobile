/**
 * StudyPanel Component
 *
 * Renders the Hendricks OIA / Precept-method inductive Bible study for a
 * given chapter, mirroring the web app's StudyPanel.tsx.
 *
 * Data is loaded async via `getStudyFor` from the `@versemate/studies`
 * package — chapters are code-split (each is its own bundler chunk) so we
 * pay one fetch on first visit per chapter, then hit the in-package CACHE.
 *
 * Behavior parity with web:
 *   - Default state: every section collapsed.
 *   - Bulk Expand All / Collapse All toggle.
 *   - Per-card overrides win over bulk state once the user touches a card.
 *   - Copy / Share buttons emit the same plain-text payload as web.
 *   - Step kinds with sub-items (qa, lists) nest collapsibles per item.
 *
 * State persistence is in-memory only (BibleExplanationsPanel keeps this
 * tab mounted, so state survives tab switches). Switching chapters resets
 * to default-collapsed, since the IDs are chapter-scoped on web too.
 */

import type { InductiveStudy } from '@versemate/studies';
import type {
  StepBullets,
  StepContrasts,
  StepKeywords,
  StepLists,
  StepProse,
  StepQA,
  StepSegments,
  StudyApplication,
  StudyMovement,
  StudyStep,
} from '@versemate/studies/types';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { ReadingAction, ReadingHeader } from '@/components/ui/ReadingHeader';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useFontSize } from '@/hooks/bible/use-font-size';
import { usePageMargin } from '@/hooks/use-page-margin';
import { usePreferredLanguage } from '@/hooks/use-preferred-language';
import { Markdown } from '@/lib/markdown/Markdown';
import { useStudy, useStudyLabels } from '@/src/api';
import {
  fontSizes,
  fontWeights,
  type getColors,
  iconSpecs,
  lineHeights,
  pageSpecs,
  pillSpecs,
  radii,
  readingSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import { quoteScripture } from '@/utils/bible/quoteScripture';

export interface StudyPanelProps {
  bookId: number;
  chapter: number;
  testID?: string;
  /**
   * A study to render INSTEAD of fetching this chapter's.
   *
   * The Jesus event screen passes the chapter study already narrowed to the
   * event's verses (see lib/jesus/study-scope). Everything below this seam —
   * the nine-step spine, the card chrome, the frame ramp — is identical, which
   * is the point: the Jesus Study tab and the reader's Study tab render through
   * one component and cannot drift apart.
   *
   * `undefined` fetches as before. `null` means "narrowed to nothing".
   */
  study?: InductiveStudy | null;
  /** Rendered above the first card — e.g. "Luke 2:41-52" scope note. */
  header?: React.ReactNode;
  /**
   * Observation steps shown WHOLE because nothing in them could be scoped to
   * the caller's verses (the prayer step, untagged prose, the five W's). The
   * Jesus event screen passes these so each such card carries a "Chapter
   * context" pill — without it a narrowed study shows e.g. Luke 2's shepherds
   * under "The boy in the temple" with nothing saying why. Web marks the same
   * cards (JesusStudyBody's ChapterContextBadge).
   */
  chapterContext?: { steps: ReadonlySet<number>; label: string };
  /**
   * The panel sits inside a page that already sets the side and top padding (the Jesus event tabs),
   * so it adds none of its own and its text lines up with the rest of that page.
   */
  embedded?: boolean;
}

type Colors = ReturnType<typeof getColors>;
type Styles = ReturnType<typeof createStyles>;
type MarkdownStyles = ReturnType<typeof createMarkdownStyles>;

/**
 * Top-level cards mounted per frame on a first visit.
 *
 * ## Why this exists
 *
 * This panel was the last unramped Insight surface, and it owned the worst frame left in the reader.
 * An atrace of a RELEASE build attributed a 37.05ms `Choreographer#doFrame` almost entirely to React
 * Native's own text views — not to `VMText`:
 *
 *     12.79ms  n=55   createViewUnsafe(RCTText)
 *      3.49ms  n=68   ReactTextView.setText(ReactTextUpdate)
 *      3.01ms  n=68   ReactTextViewManager.updateState
 *      1.22ms  n=28   Constructing StaticLayout
 *
 * ~23 of 37ms in RN `<Text>`. The bodies here already render through `Markdown`, so those nodes are
 * card *chrome*: every `Card` mounts a heading, an optional subheading, an optional step-number or
 * verse-range label, and an `Ionicons` chevron — which is itself a `<Text>` glyph. With a chapter's
 * observation steps, interpretation movements and the application card, that is ~14 cards landing in
 * ONE commit.
 *
 * Three is deliberately small. The point is not to finish sooner — it is that no single frame carries
 * the whole burst, which is the only thing that shortens the *max* frame, and max frame is the metric
 * that matches what a reader actually perceives.
 *
 * Chrome-only, so the ramp is safe: a card's body is already gated behind `open`, and collapsed cards
 * are what get mounted here.
 */
const CARDS_PER_FRAME = 3;

export function StudyPanel({
  bookId,
  chapter,
  testID = 'study-panel',
  study: studyOverride,
  header,
  chapterContext,
  embedded = false,
}: StudyPanelProps) {
  const { colors } = useTheme();
  const { fontSize } = useFontSize();
  // Embedded, the host page owns the margin (and it is the phone's); on its own, the reading page's
  const pageMargin = usePageMargin();
  const sideMargin = embedded ? pageSpecs.sidePadding : pageMargin;
  const styles = useMemo(
    () => createStyles(colors, fontSize, sideMargin),
    [colors, fontSize, sideMargin]
  );
  // The body text's size and line height, for the quote rule that is sized to it
  const bodySize = fontSize;
  const bodyLine = fontSize * lineHeights.reading;
  const markdownStyles = useMemo(() => createMarkdownStyles(colors, fontSize), [colors, fontSize]);

  // Study language follows the same content-language axis as AI explanations.
  // The DB-backed study endpoint serves the translation for this language when
  // one exists and falls back to English; useStudy additionally falls back to
  // the bundled package offline. See useStudy in src/api/hooks.ts.
  const language = usePreferredLanguage();
  // Fixed Precept-method UI chrome, localized per language. DB-backed
  // (useStudyLabels) so a new language's chrome ships without an app release,
  // with the bundled @versemate/studies map as offline/English fallback.
  const labels = useStudyLabels(language);
  // Skip the fetch entirely when the caller supplied a study — the Jesus
  // screen has already fetched and narrowed it, and refetching here would
  // render the WHOLE chapter under an event heading.
  const supplied = studyOverride !== undefined;
  const { data: studyData, isLoading } = useStudy(
    supplied ? 0 : bookId,
    supplied ? 0 : chapter,
    language
  );
  const study: InductiveStudy | null = supplied ? (studyOverride ?? null) : (studyData ?? null);
  const loading = supplied ? false : isLoading;

  // Bulk state drives the default for every section. Per-card overrides
  // win when the user toggles individually after a bulk action.
  const [bulkState, setBulkState] = useState<'expanded' | 'collapsed'>('collapsed');
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  // How many top-level cards may mount. Ramped per frame — see CARDS_PER_FRAME.
  const [cardLimit, setCardLimit] = useState(CARDS_PER_FRAME);

  // Reset open/closed state when the chapter changes — IDs (step-1, step-2,
  // etc.) are generic across chapters, so without a reset the previous
  // chapter's expanded sections would bleed into the new chapter.
  useEffect(() => {
    setBulkState('collapsed');
    setOverrides({});
    setCardLimit(CARDS_PER_FRAME);
  }, [bookId, chapter]);

  // One card batch per frame until every card is mounted.
  //
  // Reset above on chapter change, NOT left at its final value: the byline reveal had exactly this bug
  // in reverse — it ramped to `Infinity` and the next chapter inherited "reveal everything", so the
  // ramp silently stopped working after the first chapter and the burst came back.
  useEffect(() => {
    if (!study) return;
    const total = totalTopLevelCards(study);
    if (cardLimit >= total) return;
    const handle = requestAnimationFrame(() => {
      setCardLimit((current) => Math.min(current + CARDS_PER_FRAME, total));
    });
    return () => cancelAnimationFrame(handle);
  }, [cardLimit, study]);

  const isOpen = useCallback(
    (id: string): boolean => {
      if (id in overrides) return overrides[id];
      return bulkState === 'expanded';
    },
    [bulkState, overrides]
  );
  const toggle = useCallback((id: string) => {
    setOverrides((prev) => {
      const wasOpen = id in prev ? prev[id] : false;
      return { ...prev, [id]: !wasOpen };
    });
  }, []);

  // Copy / Share feedback (checkmark flash after copy)
  const [copied, setCopied] = useState(false);
  const onCopy = useCallback(async () => {
    if (!study) return;
    try {
      await Clipboard.setStringAsync(buildStudyCopyText(study));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore — clipboard occasionally fails on simulator
    }
  }, [study]);
  const onShare = useCallback(async () => {
    if (!study) return;
    try {
      await Share.share({
        title: `Inductive Study of ${study.title}`,
        message: buildStudyCopyText(study),
      });
    } catch {
      // ignore — user dismissal also throws
    }
  }, [study]);

  if (loading) {
    return (
      <View style={styles.emptyContainer} testID={`${testID}-loading`}>
        <Text style={styles.emptyText}>Loading…</Text>
      </View>
    );
  }

  if (!study) {
    return (
      <View style={styles.emptyContainer} testID={`${testID}-empty`}>
        <Text style={styles.emptyText}>No study available for this chapter yet.</Text>
      </View>
    );
  }

  // Build the full id list for bulk Expand-All / Collapse-All. Mirrors web.
  const allIds: string[] = [];
  allIds.push('observation-intro');
  for (const s of study.steps) {
    allIds.push(`step-${s.number}`);
    if (s.kind === 'qa') {
      s.items.forEach((_, i) => {
        allIds.push(`step-${s.number}-qa-${i}`);
      });
    }
    if (s.kind === 'lists') {
      s.lists.forEach((_, i) => {
        allIds.push(`step-${s.number}-list-${i}`);
      });
    }
  }
  if (study.interpretation.intro) allIds.push('interpretation-intro');
  study.interpretation.movements.forEach((m, i) => {
    allIds.push(`mv-${m.number ?? i}`);
  });
  allIds.push('application');

  const allOpen = allIds.every((id) => isOpen(id));
  const setAll = (open: boolean) => {
    setBulkState(open ? 'expanded' : 'collapsed');
    setOverrides({});
  };

  // Flat mount order for the ramp, as explicit offsets rather than a counter incremented during
  // render. A mutable counter would read correctly today and break silently under React Compiler,
  // which is free to memoize the `.map` callbacks independently of the surrounding expression.
  const observationIntroIndex = 0;
  const stepsStartIndex = 1;
  const interpretationIntroIndex = stepsStartIndex + study.steps.length;
  const movementsStartIndex = interpretationIntroIndex + (study.interpretation.intro ? 1 : 0);
  const applicationIndex = movementsStartIndex + study.interpretation.movements.length;
  /** Has this card's turn come? Section headings are exempt — one `<Text>` each, and they anchor scroll position. */
  const mounted = (index: number) => index < cardLimit;

  return (
    <View style={[styles.container, embedded ? styles.containerEmbedded : null]} testID={testID}>
      {/* The same header as every Insight tab: title, icons, subtitle, text action */}
      <ReadingHeader
        title={`${labels.inductiveStudyOf} ${study.title}`}
        titleTestID={`${testID}-title`}
        scale={fontSize / fontSizes.bodyLarge}
        subtitle={study.subtitle || undefined}
        icons={
          <>
            <Tappable
              onPress={onCopy}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Copy study"
              testID={`${testID}-copy`}
              hitSlop={8}
            >
              <Icon
                name={copied ? 'checkmark' : 'copy-outline'}
                size={readingSpecs.titleIconSize}
                color={copied ? colors.goldText : colors.textSecondary}
              />
            </Tappable>
            <Tappable
              onPress={onShare}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Share study"
              testID={`${testID}-share`}
              hitSlop={8}
            >
              <Icon
                name="share-outline"
                size={readingSpecs.titleIconSize}
                color={colors.textSecondary}
              />
            </Tappable>
          </>
        }
      >
        {/* Caller-supplied scope note (Jesus event: which verses this covers). */}
        {header}
      </ReadingHeader>

      {/* The chapter in one sentence, as a quote: the text stays white, the rule is the accent */}
      {study.themeOneLine ? (
        <QuoteBlock fontSize={bodySize} lineHeight={bodyLine}>
          <Text style={styles.body} testID={`${testID}-theme`}>
            {study.themeOneLine}
          </Text>
        </QuoteBlock>
      ) : null}

      {/* Expand All / Collapse All: under the quote, above the first section it acts on */}
      <View style={[styles.toggleAllRow, study.themeOneLine ? styles.toggleAllRowGap : null]}>
        <ReadingAction
          label={allOpen ? labels.collapseAll : labels.expandAll}
          onPress={() => setAll(!allOpen)}
          testID={`${testID}-toggle-all`}
        />
      </View>

      {/* OBSERVATION */}
      <SectionHeading label={labels.observationSection} first colors={colors} styles={styles} />
      {mounted(observationIntroIndex) ? (
        <Card
          open={isOpen('observation-intro')}
          onToggle={() => toggle('observation-intro')}
          heading={labels.aboutObservationTitle}
          colors={colors}
          styles={styles}
          testID={`${testID}-observation-intro`}
        >
          <Text style={styles.body}>{labels.aboutObservationBody.replace(/\*/g, '')}</Text>
        </Card>
      ) : null}
      {study.steps.map((step, stepIdx) =>
        mounted(stepsStartIndex + stepIdx) ? (
          <StepCard
            key={step.number}
            step={step}
            isOpen={isOpen}
            toggle={toggle}
            colors={colors}
            styles={styles}
            markdownStyles={markdownStyles}
            badge={chapterContext?.steps.has(step.number) ? chapterContext.label : undefined}
            testID={`${testID}-step-${step.number}`}
          />
        ) : null
      )}

      {/* INTERPRETATION */}
      <SectionHeading label={labels.interpretationSection} colors={colors} styles={styles} />
      {study.interpretation.intro && mounted(interpretationIntroIndex) ? (
        <Card
          open={isOpen('interpretation-intro')}
          onToggle={() => toggle('interpretation-intro')}
          heading={labels.aboutInterpretationTitle}
          colors={colors}
          styles={styles}
          testID={`${testID}-interpretation-intro`}
        >
          <Text style={styles.body}>{study.interpretation.intro}</Text>
        </Card>
      ) : null}
      {study.interpretation.movements.map((movement, mvIdx) =>
        mounted(movementsStartIndex + mvIdx) ? (
          <Card
            key={movement.number ?? mvIdx}
            open={isOpen(`mv-${movement.number ?? mvIdx}`)}
            onToggle={() => toggle(`mv-${movement.number ?? mvIdx}`)}
            heading={`${labels.movement} ${movement.number} — ${movement.title}`}
            subPill={movement.range}
            colors={colors}
            styles={styles}
            testID={`${testID}-movement-${movement.number ?? mvIdx}`}
          >
            <MovementBody movement={movement} styles={styles} markdownStyles={markdownStyles} />
          </Card>
        ) : null
      )}

      {/* APPLICATION */}
      <SectionHeading label={labels.applicationSection} colors={colors} styles={styles} />
      {mounted(applicationIndex) ? (
        <Card
          open={isOpen('application')}
          onToggle={() => toggle('application')}
          heading={labels.applyOneQuestion}
          colors={colors}
          styles={styles}
          testID={`${testID}-application`}
        >
          {study.application.intro ? (
            <Text style={[styles.body, styles.applicationIntro]}>{study.application.intro}</Text>
          ) : null}
          {study.application.questions.map((q, i) => (
            <ApplicationRow
              key={`${q.range}-${i}`}
              question={q}
              colors={colors}
              styles={styles}
              testID={`${testID}-question-${i + 1}`}
            />
          ))}
        </Card>
      ) : null}
    </View>
  );
}

/**
 * Total top-level cards for a study: observation intro, one per observation step, the optional
 * interpretation intro, one per movement, and the application card.
 *
 * Must agree with the offsets computed in the render body — they are the same layout expressed twice,
 * once as a count and once as positions. Kept adjacent so a future section cannot be added to one and
 * missed in the other without it being obvious.
 */
function totalTopLevelCards(study: InductiveStudy): number {
  return (
    2 +
    study.steps.length +
    (study.interpretation.intro ? 1 : 0) +
    study.interpretation.movements.length
  );
}

// ─── Section heading ─────────────────────────────────────────────────────

interface SectionHeadingProps {
  label: string;
  /** The first section, which sits close under the Expand All line */
  first?: boolean;
  colors: Colors;
  styles: Styles;
}

/**
 * A section heading: the 20 heading over a group of rows, the same heading the Jesus pages use,
 * one step above the row titles under it. A label written as "Name — detail"
 * ("Observation — 9 Inductive Steps") shows the name as the heading and the detail as a short
 * supporting line under it.
 */
function SectionHeading({ label, first = false, styles }: SectionHeadingProps) {
  const [name, ...rest] = label.split(' — ');
  const detail = rest.join(' — ');
  return (
    <View
      style={[styles.sectionHeadingWrap, first ? styles.sectionHeadingFirst : null]}
      accessibilityRole="header"
      accessibilityLabel={label}
      accessible
    >
      <Text style={styles.sectionHeading}>{name}</Text>
      {detail ? <Text style={styles.secondary}>{detail}</Text> : null}
    </View>
  );
}

// ─── Step card ───────────────────────────────────────────────────────────

interface StepCardProps {
  step: StudyStep;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  colors: Colors;
  styles: Styles;
  markdownStyles: MarkdownStyles;
  /** Quiet tag above the heading — "Chapter context" on a narrowed study. */
  badge?: string;
  testID: string;
}

function StepCard({
  step,
  isOpen,
  toggle,
  colors,
  styles,
  markdownStyles,
  badge,
  testID,
}: StepCardProps) {
  const id = `step-${step.number}`;
  const open = isOpen(id);
  return (
    <Card
      open={open}
      onToggle={() => toggle(id)}
      heading={step.title}
      subheading={step.summary}
      stepNumber={step.number}
      badge={badge}
      colors={colors}
      styles={styles}
      testID={testID}
    >
      <StepBody
        step={step}
        isOpen={isOpen}
        toggle={toggle}
        colors={colors}
        styles={styles}
        markdownStyles={markdownStyles}
        testIDPrefix={testID}
      />
    </Card>
  );
}

interface StepBodyProps {
  step: StudyStep;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  colors: Colors;
  styles: Styles;
  markdownStyles: MarkdownStyles;
  testIDPrefix: string;
}

function StepBody({
  step,
  isOpen,
  toggle,
  colors,
  styles,
  markdownStyles,
  testIDPrefix,
}: StepBodyProps) {
  switch (step.kind) {
    case 'prose':
      return <ProseStep step={step} markdownStyles={markdownStyles} />;
    case 'qa':
      return (
        <QAStep
          step={step}
          isOpen={isOpen}
          toggle={toggle}
          colors={colors}
          styles={styles}
          markdownStyles={markdownStyles}
          testIDPrefix={testIDPrefix}
        />
      );
    case 'keywords':
      return <KeywordsStep step={step} styles={styles} />;
    case 'lists':
      return (
        <ListsStep
          step={step}
          isOpen={isOpen}
          toggle={toggle}
          colors={colors}
          styles={styles}
          testIDPrefix={testIDPrefix}
        />
      );
    case 'contrasts':
      return <ContrastsStep step={step} styles={styles} />;
    case 'bullets':
      return <BulletsStep step={step} styles={styles} markdownStyles={markdownStyles} />;
    case 'segments':
      return <SegmentsStep step={step} styles={styles} markdownStyles={markdownStyles} />;
  }
}

// ─── Step-kind renderers ─────────────────────────────────────────────────

function ProseStep({ step, markdownStyles }: { step: StepProse; markdownStyles: MarkdownStyles }) {
  return <Markdown style={markdownStyles}>{step.body}</Markdown>;
}

function QAStep({
  step,
  isOpen,
  toggle,
  colors,
  styles,
  markdownStyles,
  testIDPrefix,
}: {
  step: StepQA;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  colors: Colors;
  styles: Styles;
  markdownStyles: MarkdownStyles;
  testIDPrefix: string;
}) {
  return (
    <View>
      {step.items.map((item, i) => {
        const id = `step-${step.number}-qa-${i}`;
        return (
          <NestedCard
            key={`${item.q}-${i}`}
            open={isOpen(id)}
            onToggle={() => toggle(id)}
            heading={item.q}
            tag={item.tag}
            colors={colors}
            styles={styles}
            testID={`${testIDPrefix}-qa-${i}`}
          >
            <Markdown style={markdownStyles}>{item.a}</Markdown>
          </NestedCard>
        );
      })}
    </View>
  );
}

function KeywordsStep({ step, styles }: { step: StepKeywords; styles: Styles }) {
  const labels = useStudyLabels(usePreferredLanguage());
  // Each keyword is wrapped in its own card (darker background, padding, rounded).
  // The count tag sits on its own line above the word (the tag rule), the word and
  // its Greek share the title line, then the verses listing and the definition.
  return (
    <View style={styles.keywordsContainer}>
      {step.inventory.map((kw, i) => (
        <View key={`${kw.word}-${i}`} style={styles.keywordCard}>
          <View style={styles.tagLine}>
            <Tag label={`×${kw.count}`} styles={styles} onBox />
          </View>
          <View style={styles.keywordHeader}>
            <Text style={styles.heading}>{kw.word}</Text>
            {kw.greek ? <Text style={[styles.secondary, styles.italic]}>{kw.greek}</Text> : null}
          </View>
          <Text style={[styles.secondary, styles.keywordVerses]}>
            <Text style={styles.semibold}>{labels.versesLabel} </Text>
            {kw.verses}
          </Text>
          {kw.definition ? <Text style={styles.body}>{kw.definition}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function ListsStep({
  step,
  isOpen,
  toggle,
  colors,
  styles,
  testIDPrefix,
}: {
  step: StepLists;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  colors: Colors;
  styles: Styles;
  testIDPrefix: string;
}) {
  // VERSE / TRUTH rows. Each row follows the tag rule: the verse tag on its own
  // line, the truth under it from the left edge. The tag is as wide as its
  // reference, so a long one like "1:3, 6, 9, 11, 14, 20, 24, 26" is not cut to
  // a fixed column, and the truth always starts at the same x.
  return (
    <View>
      {step.lists.map((list, listIdx) => {
        const id = `step-${step.number}-list-${listIdx}`;
        const verseCol = list.columns[0] ?? 'VERSE';
        const truthCol = list.columns[1] ?? 'TRUTH';
        return (
          <NestedCard
            key={`${list.title}-${listIdx}`}
            open={isOpen(id)}
            onToggle={() => toggle(id)}
            heading={list.title}
            colors={colors}
            styles={styles}
            testID={`${testIDPrefix}-list-${listIdx}`}
          >
            <View style={styles.listHeaderRow}>
              <Text style={styles.eyebrow}>{String(verseCol).toUpperCase()}</Text>
              <Text style={[styles.eyebrow, styles.listHeaderTruth]}>
                {String(truthCol).toUpperCase()}
              </Text>
            </View>
            {list.rows.map((row, i) => (
              <View key={`${row.ref}-${i}`} style={styles.taggedRow}>
                <View style={styles.tagLine}>
                  <Tag label={row.ref} styles={styles} />
                </View>
                <Text style={styles.body}>{row.truth}</Text>
              </View>
            ))}
          </NestedCard>
        );
      })}
    </View>
  );
}

function ContrastsStep({ step, styles }: { step: StepContrasts; styles: Styles }) {
  // The verse tag (gold) and the type tag (quiet; its word says which kind) share
  // the tag line above the pairing.
  return (
    <View>
      {step.items.map((item, i) => (
        <View key={`${item.verses}-${i}`} style={styles.contrastRow}>
          <View style={styles.tagLine}>
            <Tag label={item.verses} styles={styles} onBox />
            <Tag label={String(item.type).toUpperCase()} styles={styles} onBox />
          </View>
          <Text style={styles.body}>{item.pairing}</Text>
        </View>
      ))}
    </View>
  );
}

function BulletsStep({
  step,
  styles,
  markdownStyles,
}: {
  step: StepBullets;
  styles: Styles;
  markdownStyles: MarkdownStyles;
}) {
  // POSTURE / EYES / WILL pattern: the gold tag on its own line, the text under
  // it from the left edge (the tag rule).
  return (
    <View>
      {step.intro ? <Markdown style={markdownStyles}>{step.intro}</Markdown> : null}
      {step.items.map((item, i) => (
        <View key={`${item.text.slice(0, 30)}-${i}`} style={styles.taggedRow}>
          {item.tag ? (
            <View style={styles.tagLine}>
              <Tag label={item.tag} styles={styles} />
            </View>
          ) : null}
          <Markdown style={markdownStyles}>{item.text}</Markdown>
        </View>
      ))}
      {step.note ? (
        <View style={styles.noteBlock}>
          <Markdown style={markdownStyles}>{step.note}</Markdown>
        </View>
      ) : null}
    </View>
  );
}

function SegmentsStep({
  step,
  styles,
  markdownStyles,
}: {
  step: StepSegments;
  styles: Styles;
  markdownStyles: MarkdownStyles;
}) {
  const labels = useStudyLabels(usePreferredLanguage());
  return (
    <View>
      <View style={styles.themeBlock}>
        <Text style={[styles.eyebrow, styles.themeLabel]}>{labels.chapterThemeLabel}</Text>
        <Text style={styles.heading}>{step.themeHeadline}</Text>
      </View>
      {step.segments.map((seg, i) => (
        <View key={`${seg.title}-${i}`} style={styles.segmentBlock}>
          <Text style={[styles.heading, styles.segmentTitle]}>{seg.title}</Text>
          <Markdown style={markdownStyles}>{seg.body}</Markdown>
        </View>
      ))}
    </View>
  );
}

// ─── Movement (Interpretation) body ──────────────────────────────────────

function MovementBody({
  movement,
  styles,
  markdownStyles,
}: {
  movement: StudyMovement;
  styles: Styles;
  markdownStyles: MarkdownStyles;
}) {
  // The quote rule is sized from the text it sits beside
  const bodyText = StyleSheet.flatten(styles.body);
  return (
    <View>
      {movement.excerpt ? (
        <QuoteBlock
          fontSize={Number(bodyText?.fontSize ?? fontSizes.bodyLarge)}
          lineHeight={Number(bodyText?.lineHeight ?? lineHeights.bodyLarge)}
          style={styles.excerptBlock}
        >
          <Text style={styles.body}>{quoteScripture(movement.excerpt)}</Text>
        </QuoteBlock>
      ) : null}
      <Markdown style={markdownStyles}>{movement.body}</Markdown>
    </View>
  );
}

// ─── Application row ─────────────────────────────────────────────────────

function ApplicationRow({
  question,
  styles,
  testID,
}: {
  question: StudyApplication;
  colors: Colors;
  styles: Styles;
  testID: string;
}) {
  // The verse-range tag on its own line, the question under it from the left
  // edge (the tag rule).
  return (
    <View style={styles.appRow} testID={testID}>
      <View style={styles.tagLine}>
        <Tag label={question.range} styles={styles} />
      </View>
      <Text style={styles.body}>{question.question}</Text>
    </View>
  );
}

// ─── Collapsible primitives ──────────────────────────────────────────────

interface CardProps {
  open: boolean;
  onToggle: () => void;
  heading: string;
  subheading?: string;
  /** Number for the gold circle on Observation step cards. */
  stepNumber?: number;
  /** Verse-range tag on its own line above the heading (interpretation movements). */
  subPill?: string;
  badge?: string;
  colors: Colors;
  styles: Styles;
  testID: string;
  children: React.ReactNode;
}

function Card({
  open,
  onToggle,
  heading,
  subheading,
  stepNumber,
  subPill,
  badge,
  colors,
  styles,
  testID,
  children,
}: CardProps) {
  return (
    <View style={styles.card} testID={testID}>
      <Tappable
        onPress={onToggle}
        style={styles.cardHeaderPressable}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={heading}
        testID={`${testID}-toggle`}
      >
        {/* Tags (a movement's verse range, the "Chapter context" badge) always sit
            on their own line above the heading, so the heading starts at the left
            edge whether or not it wraps. */}
        {subPill || badge ? (
          <View style={styles.tagLine}>
            {subPill ? <Tag label={subPill} styles={styles} /> : null}
            {badge ? <Tag label={badge} styles={styles} testID={`${testID}-badge`} /> : null}
          </View>
        ) : null}
        {/* The step-number circle, the heading's first line and the chevron share
            one first-line box (see createStyles), so they stay centred on each
            other at every reader font size. */}
        <View style={styles.cardHeader}>
          {typeof stepNumber === 'number' ? (
            <View style={styles.stepNumberCircle}>
              <Text style={styles.stepNumberText} maxFontSizeMultiplier={TAG_MAX_FONT_SCALE}>
                {stepNumber}
              </Text>
            </View>
          ) : null}
          <View style={styles.cardHeaderContent}>
            <Text style={[styles.heading, styles.cardHeading]} accessibilityRole="header">
              {heading}
            </Text>
            {subheading ? <Text style={styles.secondary}>{subheading}</Text> : null}
          </View>
          <View style={styles.cardChevron}>
            <Icon
              name={open ? 'chevron-up' : 'chevron-down'}
              size={readingSpecs.chevronSize}
              color={colors.textSecondary}
            />
          </View>
        </View>
      </Tappable>
      {open ? <View style={styles.cardBody}>{children}</View> : null}
    </View>
  );
}

interface NestedCardProps {
  open: boolean;
  onToggle: () => void;
  heading: string;
  tag?: string;
  colors: Colors;
  styles: Styles;
  testID: string;
  children: React.ReactNode;
}

function NestedCard({
  open,
  onToggle,
  heading,
  tag,
  colors,
  styles,
  testID,
  children,
}: NestedCardProps) {
  return (
    <View style={styles.nestedCard} testID={testID}>
      <Tappable
        onPress={onToggle}
        style={styles.nestedHeaderPressable}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={heading}
        testID={`${testID}-toggle`}
      >
        {/* WHO / TO WHOM / etc tag on its own line above the heading (the tag
            rule); the heading starts at the left edge with or without one. */}
        {tag ? (
          <View style={styles.tagLine}>
            <Tag label={tag} styles={styles} />
          </View>
        ) : null}
        <View style={styles.nestedHeader}>
          <Text style={[styles.heading, styles.nestedHeading]}>{heading}</Text>
          <View style={styles.nestedChevron}>
            <Icon
              name={open ? 'chevron-up' : 'chevron-down'}
              size={iconSpecs.chevronSize}
              color={colors.textSecondary}
            />
          </View>
        </View>
      </Tappable>
      {open ? <View style={styles.nestedBody}>{children}</View> : null}
    </View>
  );
}

// ─── Tag ─────────────────────────────────────────────────────────────────

/**
 * Tags are a fixed height, so their label may only grow with the system text
 * size until it fills that height (caption line 16 x 1.5 = the tag's 24).
 */
const TAG_MAX_FONT_SCALE = pillSpecs.tag.height / lineHeights.caption;

/**
 * A tag: verse range, count, label. One size (`pillSpecs.tag`) and one quiet look everywhere: a
 * tag labels the text under it and is not an accent. It is UI, so it does not follow the reader
 * font-size setting, and it always sits on its own line above the text it labels.
 */
function Tag({
  label,
  styles,
  testID,
  onBox,
}: {
  label: string;
  styles: Styles;
  testID?: string;
  /** The tag sits inside a box rather than on the page, so it takes the lighter control grey */
  onBox?: boolean;
}) {
  return (
    <View style={[styles.tag, onBox ? styles.tagOnBox : null]} testID={testID}>
      <Text style={styles.tagText} numberOfLines={1} maxFontSizeMultiplier={TAG_MAX_FONT_SCALE}>
        {label}
      </Text>
    </View>
  );
}

// ─── Copy-text helpers (parity with web buildStudyCopyText) ──────────────

function stripStudyMarkdown(text: string): string {
  return text
    .replace(/^#+\s*/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();
}

/**
 * Serialise an InductiveStudy to plain text for the Copy / Share buttons.
 * Mirrors web/src/components/StudyPanel.tsx::buildStudyCopyText.
 */
export function buildStudyCopyText(study: InductiveStudy): string {
  const lines: string[] = [];
  lines.push(`Inductive Study of ${study.title}`);
  if (study.subtitle) lines.push(study.subtitle);
  if (study.themeOneLine) {
    lines.push('');
    lines.push(`Theme: ${study.themeOneLine}`);
  }
  lines.push('');
  lines.push('OBSERVATION — 9 INDUCTIVE STEPS');
  for (const step of study.steps) {
    lines.push('');
    lines.push(`${step.number}. ${step.title}`);
    if (step.summary) lines.push(`   ${step.summary}`);
    switch (step.kind) {
      case 'prose':
        lines.push('');
        lines.push(stripStudyMarkdown(step.body));
        break;
      case 'qa':
        for (const item of step.items) {
          lines.push('');
          if (item.tag) lines.push(`   [${item.tag}] ${item.q}`);
          else lines.push(`   ${item.q}`);
          lines.push(`   ${stripStudyMarkdown(item.a)}`);
        }
        break;
      case 'keywords':
        for (const row of step.inventory) {
          lines.push('');
          const greek = row.greek ? ` (${row.greek})` : '';
          lines.push(`   ${row.word}${greek} — ×${row.count} — ${row.verses}`);
          if (row.definition) lines.push(`   ${stripStudyMarkdown(row.definition)}`);
        }
        break;
      case 'lists':
        for (const list of step.lists) {
          lines.push('');
          lines.push(`   ${list.title}`);
          for (const r of list.rows) {
            lines.push(`   • ${r.ref} — ${stripStudyMarkdown(r.truth)}`);
          }
        }
        break;
      case 'contrasts':
        for (const item of step.items) {
          lines.push(`   • ${item.verses} (${item.type}) — ${stripStudyMarkdown(item.pairing)}`);
        }
        break;
      case 'bullets':
        if (step.intro) {
          lines.push('');
          lines.push(`   ${stripStudyMarkdown(step.intro)}`);
        }
        for (const item of step.items) {
          const tag = item.tag ? `[${item.tag}] ` : '';
          lines.push(`   • ${tag}${stripStudyMarkdown(item.text)}`);
        }
        if (step.note) {
          lines.push('');
          lines.push(`   ${stripStudyMarkdown(step.note)}`);
        }
        break;
      case 'segments':
        if (step.themeHeadline) {
          lines.push('');
          lines.push(`   Chapter theme: ${step.themeHeadline}`);
        }
        for (const seg of step.segments) {
          lines.push('');
          lines.push(`   ${seg.title}`);
          lines.push(`   ${stripStudyMarkdown(seg.body)}`);
        }
        break;
    }
  }
  lines.push('');
  lines.push('INTERPRETATION');
  for (const mv of study.interpretation.movements) {
    lines.push('');
    lines.push(`Movement ${mv.number} — ${mv.title} (${mv.range})`);
    if (mv.excerpt) lines.push(`   ${quoteScripture(mv.excerpt)}`);
    lines.push('');
    lines.push(stripStudyMarkdown(mv.body));
  }
  lines.push('');
  lines.push('APPLICATION');
  if (study.application.intro) {
    lines.push('');
    lines.push(stripStudyMarkdown(study.application.intro));
  }
  for (const q of study.application.questions) {
    lines.push('');
    lines.push(`${q.range} — ${q.question}`);
  }
  return lines.join('\n');
}

// ─── Styles ──────────────────────────────────────────────────────────────

/**
 * Apart from the loading / empty message (app body text), the panel uses these text styles and
 * no others. The title is the shared `ReadingHeader`, the same on every Insight tab.
 *
 *   section    20 semibold   the three section names (Observation, Interpretation, Application)
 *   heading    18 semibold   every card, nested-card and box heading
 *   body       18 regular    everything that is read (answers, truths, questions, intros, excerpts)
 *   secondary  14 regular    short supporting lines (step summary, verse lists, a section's detail)
 *   eyebrow    12 semibold   quiet uppercase labels: a table's column names, the theme label
 *   tag label  12 semibold   tags and the step number, quiet grey
 *
 * Gold marks what can be tapped (Expand All) and the quote rule.
 *
 * A heading is the body size in semibold, never smaller than the text under it. Italic is not a
 * style of its own: it appears only where the content emphasises a word, and on a Greek word.
 *
 * The first five are reading text and follow the reader's font-size setting (`readerFontSize`,
 * 18 by default; the sizes above are at that default), with line heights that scale too so lines
 * never collide at larger sizes. The last two are UI and stay fixed.
 */
const createStyles = (colors: Colors, readerFontSize: number, sideMargin: number) => {
  const scale = readerFontSize / fontSizes.bodyLarge;
  const headingSize = readerFontSize;
  const secondarySize = fontSizes.bodySmall * scale;
  const headingLine = headingSize * lineHeights.readingHeading;
  const sectionHeadingSize = fontSizes.heading2 * scale;

  // Step number circle: the same size as a tag, so every pill on the screen is one height.
  const stepCircleSize = pillSpecs.tag.height;
  // The circle, the heading's first line and the chevron are each centred in this box. Whichever
  // of the circle and the line of text is shorter is pushed down by half the difference, so the
  // number stays level with the first line of a wrapped heading at any reader font size.
  const firstLine = Math.max(stepCircleSize, headingLine);

  return StyleSheet.create({
    container: {
      paddingHorizontal: sideMargin,
      // Sits under a tab band: the band keeps part of the gap, this adds the rest
      paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
      paddingBottom: spacing.xxl,
    },
    containerEmbedded: {
      paddingHorizontal: 0,
      paddingTop: 0,
    },
    emptyContainer: {
      padding: spacing.xl,
      alignItems: 'center',
    },
    emptyText: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },

    // ── Text ──
    heading: {
      fontSize: headingSize,
      fontWeight: fontWeights.semibold,
      lineHeight: headingLine,
      color: colors.textHeading,
    },
    body: {
      fontSize: readerFontSize,
      fontWeight: fontWeights.regular,
      lineHeight: readerFontSize * lineHeights.reading,
      color: colors.textBody,
    },
    secondary: {
      fontSize: secondarySize,
      fontWeight: fontWeights.regular,
      lineHeight: secondarySize * lineHeights.reading,
      color: colors.textSecondary,
    },
    sectionHeading: {
      fontSize: sectionHeadingSize,
      fontWeight: fontWeights.semibold,
      lineHeight: sectionHeadingSize * lineHeights.readingHeading,
      color: colors.textHeading,
    },
    eyebrow: {
      ...typography.eyebrow,
      textTransform: 'uppercase',
      color: colors.textSecondary,
    },
    italic: {
      fontStyle: 'italic',
    },
    semibold: {
      fontWeight: fontWeights.semibold,
    },

    // ── Tags ──
    // A row of one or more tags, on its own line above the text it labels.
    tagLine: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginBottom: pillSpecs.tag.titleGap,
    },
    tag: {
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      // As wide as its label, and never wider than the row (a long reference is cut with "…").
      maxWidth: '100%',
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
    },
    // Inside a box, which is the tab track's grey itself: one step lighter so the tag still shows
    tagOnBox: { backgroundColor: colors.control },
    tagText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      lineHeight: lineHeights.caption,
      color: colors.textSecondary,
    },

    // ── Title icons ──
    iconButton: {
      width: readingSpecs.titleIconBox,
      height: readingSpecs.titleIconBox,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Name and its quiet detail on one line, on the same baseline
    // The name, then its detail on a quieter line under it: two sizes side by side read badly
    sectionHeadingWrap: {
      rowGap: spacing.xs,
      marginTop: readingSpecs.sectionGap,
      marginBottom: readingSpecs.headingGap,
    },
    sectionHeadingFirst: {
      marginTop: spacing.lg,
    },
    toggleAllRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    toggleAllRowGap: {
      marginTop: spacing.md,
    },
    applicationIntro: {
      marginBottom: spacing.md,
    },

    // ── Card ──
    // Divider rule: hairlines run edge to edge. The panel (or the Jesus tab it is embedded in)
    // pads its content by the page margin, so every block that draws a line reaches back out
    // to the screen edges and pads itself by the same amount. Nested blocks do the same, so
    // the text column never moves.
    card: {
      marginHorizontal: -sideMargin,
      paddingHorizontal: sideMargin,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSecondary,
    },
    cardHeaderPressable: {
      paddingVertical: spacing.md,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    // Heading with its summary under it. Sits to the right of the step number when there is one, so
    // both lines share the same left edge without a hand-set indent.
    cardHeaderContent: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xs,
    },
    cardHeading: {
      marginTop: (firstLine - headingLine) / 2,
    },
    cardChevron: {
      height: firstLine,
      justifyContent: 'center',
    },
    cardBody: {
      paddingBottom: spacing.md,
    },
    stepNumberCircle: {
      width: stepCircleSize,
      height: stepCircleSize,
      borderRadius: pillSpecs.radius,
      marginTop: (firstLine - stepCircleSize) / 2,
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumberText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      lineHeight: lineHeights.caption,
      color: colors.textSecondary,
    },

    // ── NestedCard ──
    nestedCard: {
      marginHorizontal: -sideMargin,
      paddingHorizontal: sideMargin,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSecondary,
    },
    nestedHeaderPressable: {
      paddingVertical: spacing.md,
    },
    nestedHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    nestedHeading: {
      flex: 1,
    },
    nestedChevron: {
      height: headingLine,
      justifyContent: 'center',
    },
    nestedBody: {
      paddingBottom: spacing.sm,
    },

    // ── A tag with its text under it, as a divided row (list rows, bullets) ──
    taggedRow: {
      marginHorizontal: -sideMargin,
      paddingHorizontal: sideMargin,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSecondary,
    },

    // ── Boxes (keywords, contrasts, segments): one look ──
    keywordsContainer: {
      gap: spacing.sm,
      paddingTop: spacing.xs,
    },
    // Content boxes inside an opened row: a faint fill and no outline, so they sit back and the
    // gold-washed chapter theme is the one box that stands out.
    keywordCard: {
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
    },
    keywordHeader: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      columnGap: spacing.sm,
      marginBottom: spacing.xs,
    },
    keywordVerses: {
      marginBottom: spacing.xs,
    },
    contrastRow: {
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
      marginBottom: spacing.sm,
    },
    segmentBlock: {
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
      marginBottom: spacing.sm,
    },
    segmentTitle: {
      marginBottom: spacing.xs,
    },
    noteBlock: {
      marginTop: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
    },

    // ── Lists: the two column names, as a legend above the rows ──
    listHeaderRow: {
      flexDirection: 'row',
      gap: spacing.md,
      marginHorizontal: -sideMargin,
      paddingHorizontal: sideMargin,
      paddingBottom: spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSecondary,
    },
    listHeaderTruth: {
      flex: 1,
    },

    // ── Segments: chapter theme ──
    themeBlock: {
      marginBottom: spacing.md,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.goldTint,
    },
    themeLabel: {
      marginBottom: spacing.xs,
    },

    // ── Movement excerpt ──
    excerptBlock: {
      marginBottom: spacing.sm,
    },

    // ── Application ──
    appRow: {
      paddingVertical: spacing.sm,
    },
  });
};

const createMarkdownStyles = (colors: Colors, readerFontSize: number) => {
  return {
    // Same as `styles.body`: prose and plain rows read as one text style.
    body: {
      fontSize: readerFontSize,
      color: colors.textBody,
      lineHeight: readerFontSize * lineHeights.reading,
    },
    paragraph: {
      marginBottom: spacing.sm,
    },
    strong: {
      fontWeight: fontWeights.semibold,
      color: colors.textHeading,
    },
    em: {
      fontStyle: 'italic' as const,
    },
    blockquote: {
      // Drawn by QuoteBlock (gold rule sized to the text); only the spacing is set here
      marginVertical: spacing.sm,
    },
    link: {
      color: colors.goldText,
      textDecorationLine: 'underline' as const,
    },
  };
};

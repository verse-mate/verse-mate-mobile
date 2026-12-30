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
import { PixelRatio, Share, StyleSheet, Text, type TextProps, View } from 'react-native';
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
  // The Jesus tab it can be embedded in pads by the same page margin
  const sideMargin = pageMargin;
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
        title={`${labels.inductiveStudyOf} ${keepChapterTogether(study.title)}`}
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
          <BodyText style={styles.body} testID={`${testID}-theme`}>
            {study.themeOneLine}
          </BodyText>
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
          <BodyText style={styles.body}>{labels.aboutObservationBody.replace(/\*/g, '')}</BodyText>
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
          <BodyText style={styles.body}>{study.interpretation.intro}</BodyText>
        </Card>
      ) : null}
      {study.interpretation.movements.map((movement, mvIdx) =>
        mounted(movementsStartIndex + mvIdx) ? (
          <Card
            key={movement.number ?? mvIdx}
            open={isOpen(`mv-${movement.number ?? mvIdx}`)}
            onToggle={() => toggle(`mv-${movement.number ?? mvIdx}`)}
            heading={`${labels.movement} ${movement.number} — ${movement.title}`}
            range={movement.range}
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
            <BodyText style={[styles.body, styles.applicationIntro]}>
              {inlineEmphasis(study.application.intro, styles)}
            </BodyText>
          ) : null}
          <View style={styles.boxes}>
            {study.application.questions.map((q, i) => (
              <ApplicationRow
                key={`${q.range}-${i}`}
                question={q}
                colors={colors}
                styles={styles}
                testID={`${testID}-question-${i + 1}`}
              />
            ))}
          </View>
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
      <LabelText style={styles.sectionHeading}>{name}</LabelText>
      {detail ? <LabelText style={styles.secondary}>{detail}</LabelText> : null}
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
            <View style={[styles.box, styles.boxOfProse]}>
              <Markdown style={markdownStyles}>{item.a}</Markdown>
            </View>
          </NestedCard>
        );
      })}
    </View>
  );
}

function KeywordsStep({ step, styles }: { step: StepKeywords; styles: Styles }) {
  const labels = useStudyLabels(usePreferredLanguage());
  // A glossary, one box per word. The count tag sits on its own line above the word (the tag
  // rule), the word and its Greek share the title line, then the verses and the definition.
  return (
    <View style={styles.boxes}>
      {step.inventory.map((kw, i) => (
        <View key={`${kw.word}-${i}`} style={styles.box}>
          <View style={styles.tagLine}>
            <Tag label={`×${kw.count}`} styles={styles} />
          </View>
          <View style={styles.keywordHeader}>
            <LabelText style={styles.heading}>{kw.word}</LabelText>
            {kw.greek ? (
              <LabelText style={[styles.secondary, styles.italic]}>{kw.greek}</LabelText>
            ) : null}
          </View>
          <LabelText style={[styles.secondary, styles.keywordVerses]}>
            <Text style={styles.semibold}>{labels.versesLabel} </Text>
            {kw.verses}
          </LabelText>
          {kw.definition ? (
            <BodyText style={styles.body}>{inlineEmphasis(kw.definition, styles)}</BodyText>
          ) : null}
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
  // Each list folds under its title, which stays on the page. Its rows are boxes: a verse tag on
  // its own line with the truth under it, the same shape as a contrast or a question to apply.
  return (
    <View>
      {step.lists.map((list, listIdx) => {
        const id = `step-${step.number}-list-${listIdx}`;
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
            <View style={styles.boxes}>
              {list.rows.map((row, i) => (
                <View key={`${row.ref}-${i}`} style={styles.box}>
                  <View style={styles.tagLine}>
                    <Tag label={row.ref} styles={styles} />
                  </View>
                  <BodyText style={styles.body}>{inlineEmphasis(row.truth, styles)}</BodyText>
                </View>
              ))}
            </View>
          </NestedCard>
        );
      })}
    </View>
  );
}

function ContrastsStep({ step, styles }: { step: StepContrasts; styles: Styles }) {
  // One box per pairing. The verse tag and the kind tag ("Contrast", "Comparison") share the tag
  // line above it.
  return (
    <View style={styles.boxes}>
      {step.items.map((item, i) => (
        <View key={`${item.verses}-${i}`} style={styles.box}>
          <View style={styles.tagLine}>
            <Tag label={item.verses} styles={styles} />
            <Tag label={sentenceCase(String(item.type))} styles={styles} />
          </View>
          <BodyText style={styles.body}>{inlineEmphasis(item.pairing, styles)}</BodyText>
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
  // Posture / Eyes / Will: one box each, the tag on its own line and the text under it. A
  // closing note is one more box, without a tag.
  return (
    <View>
      {step.intro ? <Markdown style={markdownStyles}>{step.intro}</Markdown> : null}
      <View style={styles.boxes}>
        {step.items.map((item, i) => (
          <View key={`${item.text.slice(0, 30)}-${i}`} style={[styles.box, styles.boxOfProse]}>
            {item.tag ? (
              <View style={styles.tagLine}>
                <Tag label={sentenceCase(item.tag)} styles={styles} />
              </View>
            ) : null}
            <Markdown style={markdownStyles}>{item.text}</Markdown>
          </View>
        ))}
      </View>
      {step.note ? (
        <View style={[styles.box, styles.boxOfProse, styles.noteBlock]}>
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
  // The chapter theme is the one gold-washed box; each segment under it is an ordinary box with a
  // small heading and its text.
  return (
    <View>
      <View style={styles.themeBlock}>
        <LabelText style={[styles.secondary, styles.kicker]}>
          {sentenceCase(labels.chapterThemeLabel)}
        </LabelText>
        <LabelText style={styles.heading}>{inlineEmphasis(step.themeHeadline, styles)}</LabelText>
      </View>
      <View style={styles.boxes}>
        {step.segments.map((seg, i) => (
          <View key={`${seg.title}-${i}`} style={[styles.box, styles.boxOfProse]}>
            <LabelText style={[styles.heading, styles.segmentTitle]}>{seg.title}</LabelText>
            <Markdown style={markdownStyles}>{seg.body}</Markdown>
          </View>
        ))}
      </View>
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
          <BodyText style={styles.body}>{quoteScripture(movement.excerpt)}</BodyText>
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
  // One box per question: the verse-range tag on its own line, the question under it.
  return (
    <View style={styles.box} testID={testID}>
      <View style={styles.tagLine}>
        <Tag label={question.range} styles={styles} />
      </View>
      <BodyText style={styles.body}>{inlineEmphasis(question.question, styles)}</BodyText>
    </View>
  );
}

// ─── Collapsible primitives ──────────────────────────────────────────────

interface CardProps {
  open: boolean;
  onToggle: () => void;
  heading: string;
  subheading?: string;
  /** Step number, a plain grey figure before the heading (Observation steps). */
  stepNumber?: number;
  /** Verse-range tag on its own line above the heading (interpretation movements). */
  range?: string;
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
  range,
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
        {/* Tags (a movement's verse range, the "Chapter context" badge) sit on their own line
            above the heading, so the heading starts at the left edge whether or not it wraps. */}
        {range || badge ? (
          <View style={styles.tagLine}>
            {range ? <Tag label={range} styles={styles} /> : null}
            {badge ? <Tag label={badge} styles={styles} testID={`${testID}-badge`} /> : null}
          </View>
        ) : null}
        {/* The step number, the heading's first line and the chevron share one line height, so
            they stay level at every reader font size. */}
        <View style={styles.cardHeader}>
          {typeof stepNumber === 'number' ? (
            <View style={styles.stepNumberSlot}>
              <View style={styles.stepNumberCircle}>
                <LabelText
                  style={styles.stepNumberText}
                  numberOfLines={1}
                  maxFontSizeMultiplier={TAG_MAX_FONT_SCALE}
                >
                  {stepNumber}
                </LabelText>
              </View>
            </View>
          ) : null}
          <View style={styles.cardHeaderContent}>
            <LabelText style={styles.heading} accessibilityRole="header">
              {heading}
            </LabelText>
            {subheading ? <LabelText style={styles.secondary}>{subheading}</LabelText> : null}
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
        {/* Who / To whom / etc: a tag on its own line above the question */}
        {tag ? (
          <View style={styles.tagLine}>
            <Tag label={sentenceCase(tag)} styles={styles} />
          </View>
        ) : null}
        <View style={styles.nestedHeader}>
          <LabelText style={[styles.heading, styles.nestedHeading]}>{heading}</LabelText>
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

// ─── Body text ───────────────────────────────────────────────────────────

/**
 * Reading text that is not markdown (a definition, a list row, a question).
 *
 * The prose beside it is drawn by the native text view, which sets it at the reader's own
 * font-size setting and does not also grow with the phone's Text Size. A plain `Text` does both,
 * so on a phone with a non-default Text Size the same paragraph style came out in two sizes from
 * one step to the next. This keeps every paragraph on the one size the reader chose in the app.
 */
function BodyText(props: TextProps) {
  return <Text {...props} allowFontScaling={false} />;
}

/**
 * A heading, a step number or a small grey line. It grows with the phone's Text Size like the rest
 * of the app's headings, but it never goes below the size it was drawn at: the reading text under
 * it stays at the reader's size, and a heading smaller than its own text reads as a caption.
 */
function LabelText(props: TextProps) {
  return <Text {...props} allowFontScaling={PixelRatio.getFontScale() >= 1} />;
}

// ─── Tag ─────────────────────────────────────────────────────────────────

/**
 * Tags are a fixed height, so their label may only grow with the system text
 * size until it fills that height (caption line 16 x 1.5 = the tag's 24).
 */
const TAG_MAX_FONT_SCALE = pillSpecs.tag.height / lineHeights.caption;

/**
 * A tag: verse range, count, label. One size (`pillSpecs.tag`) and one look everywhere: a soft
 * gold wash with gold text, the page's own colour, so the study does not read as all grey. It is
 * UI, so it does not follow the reader font-size setting, and it always sits on its own line
 * above the text it labels.
 */
function Tag({ label, styles, testID }: { label: string; styles: Styles; testID?: string }) {
  return (
    <View style={styles.tag} testID={testID}>
      <LabelText
        style={styles.tagText}
        numberOfLines={1}
        maxFontSizeMultiplier={TAG_MAX_FONT_SCALE}
      >
        {label}
      </LabelText>
    </View>
  );
}

// ─── Labels ──────────────────────────────────────────────────────────────

/**
 * Keeps a book with its chapter on one line ("Matthew 8", "1 Corinthians 13"), so the number never
 * drops to a line of its own. Only the first and last gaps are joined: a longer title still wraps
 * between its other words.
 */
export function keepChapterTogether(title: string): string {
  return title.replace(/^(\d+) /, '$1\u00A0').replace(/ (?=\S+$)/, '\u00A0');
}

/**
 * A label that arrives in capitals ("TO WHOM", "CONTRAST") is shown in sentence case ("To whom"),
 * like every other small label in the app. Anything else is left as written.
 */
function sentenceCase(label: string): string {
  if (label !== label.toUpperCase()) return label;
  const lower = label.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Emphasis inside a one-paragraph field (a truth, a pairing, a question): the content marks it
 * with asterisks, so *word* is drawn italic and **word** semibold instead of showing the marks.
 */
function inlineEmphasis(text: string, styles: Styles): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  if (parts.length === 1) return text;
  const nodes: React.ReactNode[] = [];
  // Each piece is keyed by where it starts in the text
  let start = 0;
  for (const part of parts) {
    const key = start;
    start += part.length;
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      nodes.push(
        <Text key={key} style={styles.strong}>
          {part.slice(2, -2)}
        </Text>
      );
    } else if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) {
      nodes.push(
        <Text key={key} style={styles.italic}>
          {part.slice(1, -1)}
        </Text>
      );
    } else if (part) {
      nodes.push(part);
    }
  }
  return nodes;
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
 *   secondary  14 regular    short supporting lines (step summary, verse references, labels)
 *
 *   tag label  12 semibold   tags, quiet grey: a verse reference, a count, a label such as "Who"
 *
 * A tag always sits on its own line above the text it labels, in sentence case. The step number
 * is not a tag: it is a plain grey figure, so order and labels do not look alike.
 *
 * Two containers, each with one job. Lines divide the rows of the page (steps, movements) and run
 * edge to edge. Inside an opened row there are no lines, and a box means one thing: one item of a
 * set (a key word, a contrast, a segment, a list row, an answer, a question to apply). Running
 * text (an intro, a movement's commentary) sits on the page. A title that folds (step 2's
 * questions, step 4's lists) also sits on the page and is never boxed: only what it opens is.
 *
 * Gold marks what can be tapped (Expand All), the rule beside quoted Scripture and the wash of the
 * chapter-theme box. A quote that is an aside (a Greek note) takes a grey rule.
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
    italic: {
      fontStyle: 'italic',
    },
    strong: {
      fontWeight: fontWeights.semibold,
      color: colors.textHeading,
    },
    semibold: {
      fontWeight: fontWeights.semibold,
    },
    // The quiet line that names the chapter-theme box
    kicker: {
      marginBottom: spacing.xs,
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
      // The gold wash is see-through, so one fill serves a tag on the page and a tag in a box
      backgroundColor: colors.goldTint,
    },
    tagText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      lineHeight: lineHeights.caption,
      color: colors.goldText,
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
    cardChevron: {
      height: headingLine,
      justifyContent: 'center',
    },
    cardBody: {
      paddingBottom: spacing.md,
    },
    // The step number: a round tag, in its own column so every step title starts on the same line.
    // Same wash, label and height as a tag, so like a tag it is UI and does not follow the reader
    // font size; its slot is as tall as the heading's first line, which keeps the two level.
    stepNumberSlot: {
      width: pillSpecs.tag.height,
      height: headingLine,
      justifyContent: 'center',
    },
    stepNumberCircle: {
      width: pillSpecs.tag.height,
      height: pillSpecs.tag.height,
      borderRadius: pillSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.goldTint,
    },
    stepNumberText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      lineHeight: lineHeights.caption,
      color: colors.goldText,
      fontVariant: ['tabular-nums'],
    },

    // ── NestedCard: a row that folds inside a step (a question, a list) ──
    // Its title sits on the page with no line and no box; what it opens is boxed by the caller.
    nestedCard: {
      alignSelf: 'stretch',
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
      paddingBottom: spacing.md,
    },

    // ── What sits inside an opened row: boxes, never lines ──
    // Lines divide the rows of the page (steps, movements). Inside an opened row each pack of
    // text (a key word, a contrast, a question) is one box: a faint fill, no outline.
    boxes: {
      gap: spacing.sm,
    },
    box: {
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
    },
    // A box that ends in a paragraph, which already carries its own space below
    boxOfProse: {
      paddingBottom: spacing.md - spacing.sm,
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
    segmentTitle: {
      marginBottom: spacing.xs,
    },
    // A closing note: one more box, set a little apart from the tagged ones
    noteBlock: {
      marginTop: spacing.sm,
    },
    // The chapter theme: the one gold-washed box
    themeBlock: {
      marginBottom: spacing.md,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.goldTint,
    },

    // ── Movement excerpt ──
    excerptBlock: {
      marginBottom: spacing.sm,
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
      // Drawn by QuoteBlock (rule sized to the text). A quote inside the study's own text is an
      // aside (a Greek note), so its rule is grey; Scripture excerpts are drawn separately in gold.
      marginVertical: spacing.sm,
      borderLeftColor: colors.textTertiary,
    },
    link: {
      color: colors.goldText,
      textDecorationLine: 'underline' as const,
    },
  };
};

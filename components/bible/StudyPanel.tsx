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

import { Ionicons } from '@expo/vector-icons';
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
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { useFontSize } from '@/hooks/bible/use-font-size';
import { usePreferredLanguage } from '@/hooks/use-preferred-language';
import { Markdown } from '@/lib/markdown/Markdown';
import { useStudy, useStudyLabels } from '@/src/api';
import {
  fontSizes as baseFontSizes,
  fontWeights,
  type getColors,
  lineHeights,
  spacing,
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
}: StudyPanelProps) {
  const { colors } = useTheme();
  const { fontSize } = useFontSize();
  const scale = fontSize / baseFontSizes.bodyLarge;
  const styles = useMemo(() => createStyles(colors, scale), [colors, scale]);
  const markdownStyles = useMemo(() => createMarkdownStyles(colors, scale), [colors, scale]);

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
    <View style={styles.container} testID={testID}>
      {/* Title row + Copy / Share */}
      <View style={styles.titleRow}>
        <Text style={styles.title} testID={`${testID}-title`} accessibilityRole="header">
          {labels.inductiveStudyOf} {study.title}
        </Text>
        <View style={styles.titleActions}>
          <Pressable
            onPress={onCopy}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Copy study"
            testID={`${testID}-copy`}
            hitSlop={8}
          >
            <Ionicons
              name={copied ? 'checkmark' : 'copy-outline'}
              size={20}
              color={copied ? colors.goldText : colors.textPrimary}
            />
          </Pressable>
          <Pressable
            onPress={onShare}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Share study"
            testID={`${testID}-share`}
            hitSlop={8}
          >
            <Ionicons name="share-outline" size={20} color={colors.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Caller-supplied scope note (Jesus event: which verses this covers). */}
      {header}

      {/* Subtitle + theme line — small, muted, just below the title row */}
      {study.subtitle ? <Text style={styles.subtitle}>{study.subtitle}</Text> : null}
      {study.themeOneLine ? (
        <Text style={styles.theme} testID={`${testID}-theme`}>
          {study.themeOneLine}
        </Text>
      ) : null}

      {/* Expand All / Collapse All */}
      <View style={styles.expandAllRow}>
        <Pressable
          onPress={() => setAll(!allOpen)}
          accessibilityRole="button"
          testID={`${testID}-toggle-all`}
          hitSlop={6}
        >
          <Text style={styles.expandAllText}>
            {allOpen ? labels.collapseAll : labels.expandAll}
          </Text>
        </Pressable>
      </View>

      {/* OBSERVATION */}
      <SectionHeading label={labels.observationSection} colors={colors} styles={styles} />
      {mounted(observationIntroIndex) ? (
        <Card
          open={isOpen('observation-intro')}
          onToggle={() => toggle('observation-intro')}
          heading={labels.aboutObservationTitle}
          colors={colors}
          styles={styles}
          testID={`${testID}-observation-intro`}
        >
          <Text style={styles.sectionIntro}>{labels.aboutObservationBody.replace(/\*/g, '')}</Text>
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
          <Text style={styles.sectionIntro}>{study.interpretation.intro}</Text>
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
            <Text style={[styles.sectionIntro, styles.applicationIntro]}>
              {study.application.intro}
            </Text>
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
  colors: Colors;
  styles: Styles;
}

function SectionHeading({ label, styles }: SectionHeadingProps) {
  return (
    <View style={styles.sectionHeadingWrap}>
      <Text style={styles.sectionHeadingText} accessibilityRole="header">
        {label}
      </Text>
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
  /** Small pill under the heading — "Chapter context" on a narrowed study. */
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
      return <ContrastsStep step={step} colors={colors} styles={styles} />;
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
  // Each keyword is wrapped in its own card (darker background, padding, rounded)
  // to match the web layout. The word + Greek + count badge sit on the top row,
  // the verses listing comes next, and the definition reads underneath.
  return (
    <View style={styles.keywordsContainer}>
      {step.inventory.map((kw, i) => (
        <View key={`${kw.word}-${i}`} style={styles.keywordCard}>
          <View style={styles.keywordHeader}>
            <Text style={styles.keywordWord}>{kw.word}</Text>
            {kw.greek ? <Text style={styles.keywordGreek}>{kw.greek}</Text> : null}
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>×{kw.count}</Text>
            </View>
          </View>
          <Text style={styles.keywordVerses}>
            <Text style={styles.keywordVersesLabel}>{labels.versesLabel} </Text>
            {kw.verses}
          </Text>
          {kw.definition ? <Text style={styles.keywordDef}>{kw.definition}</Text> : null}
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
  // Two-column VERSE | TRUTH table layout matching the web. The verse pill
  // column is fixed-width (90px) so the truth column always starts at the
  // same x even when long verse refs like "1:3, 6, 9, 11, 14, 20, 24, 26"
  // wrap inside the pill, instead of pushing the truth column out of
  // alignment.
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
              <Text style={[styles.listHeaderCell, styles.listHeaderRef]}>
                {String(verseCol).toUpperCase()}
              </Text>
              <Text style={[styles.listHeaderCell, styles.listHeaderTruth]}>
                {String(truthCol).toUpperCase()}
              </Text>
            </View>
            {list.rows.map((row, i) => (
              <View key={`${row.ref}-${i}`} style={styles.listRow}>
                <View style={styles.listRefPill}>
                  <Text style={styles.listRefPillText} numberOfLines={1}>
                    {row.ref}
                  </Text>
                </View>
                <Text style={styles.listTruth}>{row.truth}</Text>
              </View>
            ))}
          </NestedCard>
        );
      })}
    </View>
  );
}

function ContrastsStep({
  step,
  colors,
  styles,
}: {
  step: StepContrasts;
  colors: Colors;
  styles: Styles;
}) {
  return (
    <View>
      {step.items.map((item, i) => (
        <View key={`${item.verses}-${i}`} style={styles.contrastRow}>
          <View style={styles.contrastMeta}>
            <View style={styles.contrastVersesPill}>
              <Text style={styles.contrastVersesPillText} numberOfLines={1}>
                {item.verses}
              </Text>
            </View>
            <View style={[styles.contrastTypePill, contrastTypePillStyle(item.type, colors)]}>
              <Text
                style={[
                  styles.contrastTypePillText,
                  { color: contrastTypeTextColor(item.type, colors) },
                ]}
              >
                {String(item.type).toUpperCase()}
              </Text>
            </View>
          </View>
          <Text style={styles.contrastPairing}>{item.pairing}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Web styles CONTRAST as solid-gold border and COMPARISON as dashed-gold;
 * other types (Metaphor, Irony, etc.) fall through to comparison.
 */
function contrastTypePillStyle(type: string, colors: Colors) {
  const upper = String(type).toUpperCase();
  const dashed = upper === 'COMPARISON';
  return {
    borderColor: colors.gold,
    borderStyle: dashed ? ('dashed' as const) : ('solid' as const),
  };
}

function contrastTypeTextColor(_type: string, colors: Colors) {
  return colors.goldText;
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
  // POSTURE / EYES / WILL pattern: gold pill in a fixed-width left margin
  // column, body text wraps to the right of it. Matches web's two-column
  // bullet layout (stacking the pill above the text wastes vertical space).
  return (
    <View>
      {step.intro ? <Markdown style={markdownStyles}>{step.intro}</Markdown> : null}
      {step.items.map((item, i) => (
        <View key={`${item.text.slice(0, 30)}-${i}`} style={styles.bulletItem}>
          {item.tag ? (
            <View style={styles.bulletTag}>
              <Text style={styles.bulletTagText}>{item.tag}</Text>
            </View>
          ) : null}
          <View style={styles.bulletBody}>
            <Markdown style={markdownStyles}>{item.text}</Markdown>
          </View>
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
        <Text style={styles.themeLabel}>{labels.chapterThemeLabel}</Text>
        <Text style={styles.themeHeadline}>{step.themeHeadline}</Text>
      </View>
      {step.segments.map((seg, i) => (
        <View key={`${seg.title}-${i}`} style={styles.segmentBlock}>
          <Text style={styles.segmentTitle}>{seg.title}</Text>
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
  return (
    <View>
      {movement.excerpt ? (
        <View style={styles.excerptBlock}>
          <Text style={styles.excerptText}>{quoteScripture(movement.excerpt)}</Text>
        </View>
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
  // Verse-range pill in fixed-width left margin column, question wraps
  // to the right of it (web parity). The flex on appQuestion ensures the
  // question text fills the remaining column width.
  return (
    <View style={styles.appRow} testID={testID}>
      <View style={styles.appRangePill}>
        <Text style={styles.appRangePillText} numberOfLines={1}>
          {question.range}
        </Text>
      </View>
      <Text style={styles.appQuestion}>{question.question}</Text>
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
  /** Verse-range pill rendered to the left of the heading (interpretation movements). */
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
      <Pressable
        onPress={onToggle}
        style={styles.cardHeaderPressable}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={heading}
        testID={`${testID}-toggle`}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderContent}>
            {/* Movement cards show the verse-range pill inline with the
                heading (web parity). Observation step cards show the gold
                step-number circle inline. Both are anchored to the first
                line via alignItems:flex-start so wrapped headings don't
                push the pill/circle down. */}
            <View style={styles.cardHeadingRow}>
              {subPill ? (
                <View style={styles.rangePill}>
                  <Text style={styles.rangePillText} numberOfLines={1}>
                    {subPill}
                  </Text>
                </View>
              ) : null}
              {typeof stepNumber === 'number' ? (
                <View style={styles.stepNumberCircle}>
                  <Text style={styles.stepNumberText}>{stepNumber}</Text>
                </View>
              ) : null}
              <Text style={styles.cardHeading} accessibilityRole="header">
                {heading}
              </Text>
            </View>
            {subheading ? <Text style={styles.cardSubheading}>{subheading}</Text> : null}
            {badge ? (
              <View style={styles.badge} testID={`${testID}-badge`}>
                <Text style={styles.badgeText}>{badge}</Text>
              </View>
            ) : null}
          </View>
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textSecondary}
          />
        </View>
      </Pressable>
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
      <Pressable
        onPress={onToggle}
        style={styles.nestedHeaderPressable}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={heading}
        testID={`${testID}-toggle`}
      >
        <View style={styles.nestedHeader}>
          {/* WHO / TO WHOM / etc tag sits in a fixed-width left margin
              column with the heading text wrapping in the remaining
              column to its right (web parity). When there's no tag the
              heading takes the full row. */}
          <View style={styles.nestedHeaderContent}>
            {tag ? (
              <View style={styles.nestedTag}>
                <Text style={styles.nestedTagText}>{tag}</Text>
              </View>
            ) : null}
            <Text style={styles.nestedHeading}>{heading}</Text>
          </View>
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.textSecondary}
          />
        </View>
      </Pressable>
      {open ? <View style={styles.nestedBody}>{children}</View> : null}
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

const scaledFontSizes = (scale: number) =>
  Object.fromEntries(Object.entries(baseFontSizes).map(([name, size]) => [name, size * scale])) as {
    [Name in keyof typeof baseFontSizes]: number;
  };

const createStyles = (colors: Colors, scale: number) => {
  const fontSizes = scaledFontSizes(scale);
  return StyleSheet.create({
    container: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xxl,
    },
    emptyContainer: {
      padding: spacing.xl,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },

    titleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: spacing.xs,
      gap: spacing.sm,
    },
    title: {
      flex: 1,
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.bold,
      color: colors.textPrimary,
      lineHeight: fontSizes.heading2 * lineHeights.heading,
    },
    titleActions: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    iconButton: {
      padding: 6,
    },
    subtitle: {
      fontSize: fontSizes.bodySmall,
      fontStyle: 'italic',
      color: colors.textSecondary,
      marginBottom: spacing.xs,
    },
    theme: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.goldText,
      lineHeight: fontSizes.body * lineHeights.body,
      marginBottom: spacing.sm,
    },

    expandAllRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginBottom: spacing.sm,
    },
    expandAllText: {
      fontSize: fontSizes.bodySmall,
      color: colors.goldText,
      fontWeight: fontWeights.semibold,
    },

    sectionHeadingWrap: {
      marginTop: spacing.xl,
      marginBottom: spacing.sm,
    },
    sectionHeadingText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.goldText,
      textTransform: 'uppercase',
      letterSpacing: 2,
    },

    sectionIntro: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      lineHeight: fontSizes.bodySmall * lineHeights.body,
    },
    applicationIntro: {
      marginBottom: spacing.md,
    },

    // Card
    card: {
      borderBottomWidth: 1,
      borderBottomColor: colors.gray100,
    },
    cardHeaderPressable: {
      paddingVertical: spacing.md,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    cardHeaderContent: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xs,
    },
    cardHeadingRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      flexWrap: 'wrap',
    },
    cardHeading: {
      flexShrink: 1,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      lineHeight: fontSizes.body * lineHeights.heading,
    },
    cardSubheading: {
      fontSize: fontSizes.bodySmall,
      fontStyle: 'italic',
      color: colors.textSecondary,
      marginTop: spacing.xs,
      paddingLeft: 36, // align under step title (28px circle + ~8px gap)
      lineHeight: fontSizes.bodySmall * lineHeights.body,
    },
    badge: {
      alignSelf: 'flex-start',
      marginTop: spacing.xs,
      marginLeft: 36, // align under step title, like cardSubheading
      paddingHorizontal: 7,
      paddingVertical: 1,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.textSecondary,
    },
    badgeText: {
      fontSize: 11 * scale,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: colors.textSecondary,
    },
    cardBody: {
      paddingBottom: spacing.md,
    },

    // Step number circle
    stepNumberCircle: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.gold,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumberText: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.bold,
      color: colors.onGold,
    },

    // Range pill (interpretation movement cards) — sits inline with the
    // movement heading on the first line via cardHeadingRow's flex layout.
    rangePill: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.gold,
      alignSelf: 'flex-start',
    },
    rangePillText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.onGold,
    },

    // NestedCard
    nestedCard: {
      borderTopWidth: 1,
      borderTopColor: colors.gray100,
    },
    nestedHeaderPressable: {
      paddingVertical: spacing.sm,
    },
    nestedHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    nestedHeaderContent: {
      flex: 1,
      // Tag pill sits in a fixed-width left margin column, heading wraps
      // in the remaining column to its right (web's two-column pattern).
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    nestedHeading: {
      // flex: 1 to fill the column to the right of the fixed-width tag.
      flex: 1,
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      lineHeight: fontSizes.bodySmall * lineHeights.heading,
    },
    nestedTag: {
      width: 88,
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.gold,
    },
    nestedTagText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.onGold,
      letterSpacing: 0.5,
      textAlign: 'center',
    },
    nestedBody: {
      paddingBottom: spacing.sm,
    },

    // Keywords — each row is wrapped in its own elevated card with rounded
    // corners (web parity: darker background, padding, borderRadius).
    keywordsContainer: {
      gap: spacing.sm,
      paddingTop: spacing.xs,
    },
    keywordCard: {
      padding: spacing.md,
      borderRadius: 12,
      backgroundColor: colors.backgroundElevated,
      borderWidth: 1,
      borderColor: colors.gray100,
    },
    keywordHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    keywordWord: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.bold,
      color: colors.textPrimary,
    },
    keywordGreek: {
      fontSize: fontSizes.bodySmall,
      fontStyle: 'italic',
      color: colors.textSecondary,
    },
    countBadge: {
      marginLeft: 'auto',
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.gold,
    },
    countBadgeText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.goldText,
    },
    keywordVerses: {
      fontSize: fontSizes.caption,
      color: colors.textSecondary,
      marginBottom: spacing.xs,
    },
    keywordVersesLabel: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.textSecondary,
      letterSpacing: 1,
    },
    keywordDef: {
      fontSize: fontSizes.bodySmall,
      color: colors.textPrimary,
      lineHeight: fontSizes.bodySmall * lineHeights.body,
    },

    // Lists — 2-column VERSE | TRUTH table. Fixed-width pill column (90px)
    // keeps the truth column's x-position consistent across rows even when
    // a verse ref like "1:3, 6, 9, 11, 14, 20, 24, 26" wraps inside its
    // pill. Without the fixed width, long refs would push every other
    // row's truth column further right and break the table alignment.
    listHeaderRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      paddingBottom: spacing.xs,
      borderBottomWidth: 1,
      borderBottomColor: colors.gray100,
      marginBottom: spacing.xs,
    },
    listHeaderCell: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.goldText,
      letterSpacing: 1,
      textTransform: 'uppercase',
    },
    listHeaderRef: {
      width: 90,
    },
    listHeaderTruth: {
      flex: 1,
    },
    listRow: {
      flexDirection: 'row',
      // Baseline alignment so the pill TEXT's baseline lines up with the
      // body text's first-line baseline — same as the web's
      // `vertical-align: baseline`. With `flex-start` the pill's BOX
      // top-aligns with the body text's line-box, which leaves the pill
      // visually higher because the pill is shorter than the body's
      // line-height. Baseline mode delegates positioning to font metrics
      // and visually centers correctly without magic numbers.
      alignItems: 'baseline',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.gray100,
    },
    listRefPill: {
      width: 90,
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.gold,
    },
    listRefPillText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.onGold,
      textAlign: 'center',
    },
    listTruth: {
      flex: 1,
      fontSize: fontSizes.bodySmall,
      color: colors.textPrimary,
      lineHeight: fontSizes.bodySmall * lineHeights.body,
    },

    // Contrasts
    contrastRow: {
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.sm,
      borderRadius: 8,
      backgroundColor: colors.backgroundElevated,
      borderWidth: 1,
      borderColor: colors.gray100,
      marginBottom: spacing.xs,
    },
    contrastMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.xs,
      flexWrap: 'wrap',
    },
    contrastVersesPill: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.gold,
    },
    contrastVersesPillText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.onGold,
    },
    contrastTypePill: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
    },
    contrastTypePillText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      letterSpacing: 1,
    },
    contrastPairing: {
      fontSize: fontSizes.bodySmall,
      color: colors.textPrimary,
      lineHeight: fontSizes.bodySmall * lineHeights.body,
    },

    // Bullets — POSTURE / EYES / WILL pattern: gold pill in a fixed-width
    // left margin column, body text wraps to the right (web parity).
    //
    // This row deliberately does NOT use `alignItems: 'baseline'` the way `listRow` and `appRow` do. That is
    // not a style preference — baseline alignment is BROKEN for this particular row, and it shipped broken
    // in build 105.
    //
    // Yoga has no baseline function for a plain node, so when asked for one it recurses into the node's FIRST
    // CHILD until it finds a node that provides one. RN's text nodes do provide a baseline (their first
    // line's), which is why `listRow` and `appRow` still align correctly — their bodies are plain <Text>.
    // This row's body is <Markdown>, which now renders through NativeMarkdown into the native VMText view: a
    // measured LEAF with no children and no baseline function. Yoga's fallback for that case is the node's
    // MEASURED HEIGHT, so the row's baseline became the BOTTOM of the whole paragraph and the pill sank with
    // it. Reported from the store build: "the pills like posture eyes or will are at the bottom of the
    // paragraph to the left of it instead of the top to the left of it."
    //
    // A native baseline function on VMText would be the general fix, but Expo module views share a generic
    // shadow node we do not control, so there is nowhere to implement it without dropping to a hand-written
    // Fabric component. Instead the pill is given the body's exact FIRST LINE BOX as its height and centers
    // its own text inside it — visually where baseline alignment used to put it, and without the magic
    // offset `listRow`'s comment warns about, because the height is the same token expression the markdown
    // body uses for its `lineHeight`. The two cannot drift apart.
    bulletItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.gray100,
    },
    bulletTag: {
      width: 88,
      // Matches createMarkdownStyles().body.lineHeight exactly — see the note on bulletItem.
      height: fontSizes.bodySmall * lineHeights.body,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: 999,
      backgroundColor: colors.gold,
    },
    bulletTagText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.onGold,
      letterSpacing: 0.5,
      textAlign: 'center',
    },
    bulletBody: {
      flex: 1,
    },
    noteBlock: {
      marginTop: spacing.sm,
      padding: spacing.md,
      borderRadius: 8,
      backgroundColor: colors.backgroundElevated,
    },

    // Segments
    themeBlock: {
      marginBottom: spacing.md,
      padding: spacing.md,
      borderRadius: 10,
      backgroundColor: colors.backgroundElevated,
      borderLeftWidth: 3,
      borderLeftColor: colors.gold,
    },
    themeLabel: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.goldText,
      textTransform: 'uppercase',
      letterSpacing: 1,
      marginBottom: spacing.xs,
    },
    themeHeadline: {
      fontSize: fontSizes.body,
      fontStyle: 'italic',
      color: colors.textPrimary,
      fontWeight: fontWeights.semibold,
      lineHeight: fontSizes.body * lineHeights.body,
    },
    segmentBlock: {
      padding: spacing.md,
      borderRadius: 8,
      backgroundColor: colors.backgroundElevated,
      borderWidth: 1,
      borderColor: colors.gray100,
      marginBottom: spacing.sm,
    },
    segmentTitle: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: spacing.xs,
    },

    // Movement excerpt
    excerptBlock: {
      borderLeftWidth: 3,
      borderLeftColor: colors.gold,
      paddingLeft: spacing.md,
      paddingVertical: spacing.xs,
      marginBottom: spacing.sm,
    },
    excerptText: {
      fontSize: fontSizes.bodySmall,
      fontStyle: 'italic',
      color: colors.textPrimary,
      lineHeight: fontSizes.bodySmall * lineHeights.body,
    },

    // Application — verse-range pill in fixed-width left margin column,
    // question wraps to the right (web parity).
    appRow: {
      flexDirection: 'row',
      // See `listRow` for the rationale behind baseline alignment.
      alignItems: 'baseline',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
    },
    appRangePill: {
      width: 88,
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.gold,
    },
    appRangePillText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.bold,
      color: colors.onGold,
      textAlign: 'center',
    },
    appQuestion: {
      flex: 1,
      fontSize: fontSizes.bodySmall,
      color: colors.textPrimary,
      lineHeight: fontSizes.bodySmall * lineHeights.body,
    },
  });
};

const createMarkdownStyles = (colors: Colors, scale: number) => {
  const fontSizes = scaledFontSizes(scale);
  return {
    body: {
      fontSize: fontSizes.bodyLarge,
      color: colors.textPrimary,
      lineHeight: fontSizes.bodyLarge * lineHeights.body,
    },
    paragraph: {
      marginBottom: spacing.sm,
    },
    strong: {
      fontWeight: fontWeights.bold,
      color: colors.textPrimary,
    },
    em: {
      fontStyle: 'italic' as const,
    },
    blockquote: {
      borderLeftWidth: 3,
      borderLeftColor: colors.gold,
      paddingLeft: spacing.md,
      marginVertical: spacing.sm,
      backgroundColor: 'transparent',
      fontStyle: 'italic' as const,
    },
    link: {
      color: colors.goldText,
      textDecorationLine: 'underline' as const,
    },
  };
};
